import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEMVER_RE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function writeText(relPath, content) {
  fs.writeFileSync(path.join(ROOT, relPath), content, 'utf8');
}

function detectEol(text) {
  return text.includes('\r\n') ? '\r\n' : '\n';
}

function bumpSemver(current, spec) {
  if (!SEMVER_RE.test(current)) {
    throw new Error(`Invalid current version in package.json: ${current}`);
  }
  const [core] = current.split('-');
  const [maj, min, pat] = core.split('.').map(Number);
  if (spec === 'patch') return `${maj}.${min}.${pat + 1}`;
  if (spec === 'minor') return `${maj}.${min + 1}.0`;
  if (spec === 'major') return `${maj + 1}.0.0`;
  if (!SEMVER_RE.test(spec)) {
    throw new Error(`Unsupported version specifier: ${spec} (use patch | minor | major | x.y.z)`);
  }
  return spec;
}

function updateJsonVersion(relPath, version, updater) {
  const raw = readText(relPath);
  const eol = detectEol(raw);
  const parsed = JSON.parse(raw);
  const changed = updater(parsed, version);
  if (!changed) return false;
  const serialized = `${JSON.stringify(parsed, null, 2).replace(/\n/g, eol)}${eol}`;
  writeText(relPath, serialized);
  return true;
}

function updatePackageLock(version) {
  const relPath = 'package-lock.json';
  const raw = readText(relPath);
  let next = raw.replace(/^(\s*"version":\s*)"[^"]+"/m, `$1"${version}"`);
  next = next.replace(/("packages":\s*\{\s*""\s*:\s*\{[\s\S]*?"version":\s*)"[^"]+"/, `$1"${version}"`);
  if (next === raw) return false;
  writeText(relPath, next);
  return true;
}

function updateCargoToml(version) {
  const relPath = 'src-tauri/Cargo.toml';
  const raw = readText(relPath);
  const next = raw.replace(/^(\[package\][\s\S]*?^version\s*=\s*)"[^"]+"/m, `$1"${version}"`);
  if (next === raw) return false;
  writeText(relPath, next);
  return true;
}

function updateCargoLock(version) {
  const relPath = 'src-tauri/Cargo.lock';
  const raw = readText(relPath);
  const next = raw.replace(
    /(\[\[package\]\]\r?\nname\s*=\s*"app"\r?\nversion\s*=\s*)"[^"]+"/,
    `$1"${version}"`
  );
  if (next === raw) return false;
  writeText(relPath, next);
  return true;
}

export function checkVersionConsistency() {
  const pkg = JSON.parse(readText('package.json'));
  const expected = pkg.version;
  const lock = JSON.parse(readText('package-lock.json'));
  const tauriConf = JSON.parse(readText('src-tauri/tauri.conf.json'));
  const cargoToml = readText('src-tauri/Cargo.toml');
  const cargoMatch = /^\[package\][\s\S]*?^version\s*=\s*"([^"]+)"/m.exec(cargoToml);
  const cargoLock = readText('src-tauri/Cargo.lock');
  const lockAppMatch = /\[\[package\]\]\r?\nname\s*=\s*"app"\r?\nversion\s*=\s*"([^"]+)"/.exec(cargoLock);
  const gradle = readText('android/app/build.gradle');

  const mismatches = [];
  if (!SEMVER_RE.test(expected)) mismatches.push(`package.json invalid: ${expected}`);
  if (lock.version !== expected) mismatches.push(`package-lock.json version=${lock.version}`);
  if (lock.packages?.['']?.version !== expected) {
    mismatches.push(`package-lock.json packages[""].version=${lock.packages?.['']?.version}`);
  }
  if (tauriConf.version !== expected) mismatches.push(`src-tauri/tauri.conf.json=${tauriConf.version}`);
  if ((cargoMatch?.[1] ?? '') !== expected) mismatches.push(`src-tauri/Cargo.toml=${cargoMatch?.[1]}`);
  if ((lockAppMatch?.[1] ?? '') !== expected) mismatches.push(`src-tauri/Cargo.lock(app)=${lockAppMatch?.[1]}`);
  if (!gradle.includes("package.json")) {
    mismatches.push('android/app/build.gradle does not read package.json dynamically');
  }

  return { expected, mismatches };
}

function run() {
  const args = process.argv.slice(2);
  if (args.includes('--check')) {
    const { expected, mismatches } = checkVersionConsistency();
    if (mismatches.length > 0) {
      console.error(`Version mismatch (expected ${expected}):\n- ${mismatches.join('\n- ')}`);
      console.error('Run: npm run version:sync');
      process.exit(1);
    }
    console.log(`All app manifests match v${expected}`);
    return;
  }

  const pkg = JSON.parse(readText('package.json'));
  const targetVersion = args[0] ? bumpSemver(pkg.version, args[0]) : pkg.version;
  const touched = [];

  if (
    updateJsonVersion('package.json', targetVersion, (obj, ver) => {
      if (obj.version === ver) return false;
      obj.version = ver;
      return true;
    })
  ) {
    touched.push('package.json');
  }

  if (updatePackageLock(targetVersion)) touched.push('package-lock.json');

  if (
    updateJsonVersion('src-tauri/tauri.conf.json', targetVersion, (obj, ver) => {
      if (obj.version === ver) return false;
      obj.version = ver;
      return true;
    })
  ) {
    touched.push('src-tauri/tauri.conf.json');
  }

  if (updateCargoToml(targetVersion)) touched.push('src-tauri/Cargo.toml');
  if (updateCargoLock(targetVersion)) touched.push('src-tauri/Cargo.lock');

  if (process.env.npm_lifecycle_event === 'version' && touched.length > 0) {
    execFileSync('git', ['add', ...touched], { cwd: ROOT, stdio: 'inherit' });
  }

  console.log(
    touched.length > 0
      ? `Synced v${targetVersion} -> ${touched.join(', ')}`
      : `All app manifests already at v${targetVersion}`
  );
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  run();
}
