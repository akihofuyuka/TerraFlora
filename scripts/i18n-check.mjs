#!/usr/bin/env node
/**
 * 校验 src/i18n/messages/ 下所有目标语种 JSON 与源语言 zh-CN 的一致性：
 * 1. JSON 语法合法
 * 2. 文件清单一致
 * 3. key 完整（缺失 / 多余 / 类型不匹配）
 * 4. 非空文案校验
 * 5. {placeholder} 命名占位符完全一致
 *
 * 关于「缺失 key」：
 * Crowdin 以 skip_untranslated_strings 导出时不会写入未翻译的 key（避免空串或源语言
 * 文案混入目标语种），运行时由 vue-i18n 按 fallback 链（en-US -> zh-CN）兜底。
 * 因此默认把「缺失 key」记为 warning，不阻断 Crowdin 同步 PR 的 CI；
 * 「空文案 / 占位符不一致 / 多余 key / 文件缺失」仍为 error。
 * 本地需要严格全量对齐时可传 `--strict`（或 `npm run i18n:check -- --strict`）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MESSAGES_ROOT = path.resolve(__dirname, '../src/i18n/messages');
const SOURCE_LOCALE = 'zh-CN';
const PLACEHOLDER_RE = /\{([a-zA-Z0-9_]+)\}/g;
const STRICT = process.argv.includes('--strict');

function flattenJson(obj, prefix = '', out = new Map()) {
  if (obj === null || typeof obj !== 'object' || Array.isArray(obj)) {
    throw new Error(`Expected plain object at "${prefix || '<root>'}"`);
  }
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') {
      out.set(fullKey, value);
    } else if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      flattenJson(value, fullKey, out);
    } else {
      throw new Error(`Unsupported value type at "${fullKey}" (only string or nested object allowed)`);
    }
  }
  return out;
}

function extractPlaceholders(text) {
  const set = new Set();
  for (const m of text.matchAll(PLACEHOLDER_RE)) {
    set.add(m[1]);
  }
  return Array.from(set).sort();
}

function readJsonFile(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  return JSON.parse(raw);
}

function main() {
  if (!fs.existsSync(MESSAGES_ROOT)) {
    console.error(`[i18n:check] Messages directory not found: ${MESSAGES_ROOT}`);
    process.exit(1);
  }

  const localeDirs = fs
    .readdirSync(MESSAGES_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  if (!localeDirs.includes(SOURCE_LOCALE)) {
    console.error(`[i18n:check] Source locale "${SOURCE_LOCALE}" directory not found.`);
    process.exit(1);
  }

  const sourceDir = path.join(MESSAGES_ROOT, SOURCE_LOCALE);
  const sourceFiles = fs
    .readdirSync(sourceDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const errors = [];
  const warnings = [];
  const sourceMaps = new Map();
  let totalSourceKeys = 0;

  for (const file of sourceFiles) {
    const filePath = path.join(sourceDir, file);
    try {
      const parsed = readJsonFile(filePath);
      const flat = flattenJson(parsed);
      sourceMaps.set(file, flat);
      totalSourceKeys += flat.size;
    } catch (err) {
      errors.push(`${SOURCE_LOCALE}/${file}: ${err.message}`);
    }
  }

  const targetLocales = localeDirs.filter((l) => l !== SOURCE_LOCALE);
  for (const locale of targetLocales) {
    const dir = path.join(MESSAGES_ROOT, locale);
    const files = fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort();

    for (const file of sourceFiles) {
      if (!files.includes(file)) {
        errors.push(`${locale}/${file}: missing file`);
      }
    }
    for (const file of files) {
      if (!sourceFiles.includes(file)) {
        errors.push(`${locale}/${file}: unexpected extra file not in ${SOURCE_LOCALE}`);
      }
    }

    for (const file of sourceFiles) {
      if (!files.includes(file)) continue;
      const srcMap = sourceMaps.get(file);
      if (!srcMap) continue;

      const targetPath = path.join(dir, file);
      let targetMap;
      try {
        targetMap = flattenJson(readJsonFile(targetPath));
      } catch (err) {
        errors.push(`${locale}/${file}: ${err.message}`);
        continue;
      }

      for (const [key, srcVal] of srcMap.entries()) {
        if (!targetMap.has(key)) {
          const msg = `${locale}/${file}: missing key "${key}"`;
          if (STRICT) {
            errors.push(msg);
          } else {
            warnings.push(msg);
          }
          continue;
        }
        const targetVal = targetMap.get(key);
        if (srcVal.trim() !== '' && targetVal.trim() === '') {
          errors.push(`${locale}/${file}: empty translation for "${key}"`);
          continue;
        }
        const srcPh = extractPlaceholders(srcVal);
        const dstPh = extractPlaceholders(targetVal);
        if (srcPh.join(',') !== dstPh.join(',')) {
          errors.push(
            `${locale}/${file}: placeholder mismatch at "${key}" (source: [${srcPh.join(', ')}], target: [${dstPh.join(', ')}])`
          );
        }
      }

      for (const key of targetMap.keys()) {
        if (!srcMap.has(key)) {
          errors.push(`${locale}/${file}: extra key "${key}" not present in ${SOURCE_LOCALE}`);
        }
      }
    }
  }

  if (warnings.length > 0) {
    console.warn(
      `[i18n:check] ${warnings.length} missing key(s) will fall back to en-US/zh-CN at runtime` +
        (STRICT ? '' : ' (pass --strict to treat as errors):')
    );
    for (const warning of warnings) {
      console.warn(`  - ${warning}`);
    }
  }

  if (errors.length > 0) {
    console.error(`[i18n:check] Found ${errors.length} issue(s):`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `[i18n:check] OK: ${localeDirs.length} locales (${localeDirs.join(', ')}), ${sourceFiles.length} modules, ${totalSourceKeys} keys verified` +
      (warnings.length > 0 ? `, ${warnings.length} missing key warning(s).` : '.')
  );
}

main();
