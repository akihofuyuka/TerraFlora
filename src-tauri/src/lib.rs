#[cfg(desktop)]
use tauri::Manager;
use tauri::Emitter;
use tauri_plugin_fs::FsExt;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{Duration, Instant};

static UPDATE_IN_PROGRESS: AtomicBool = AtomicBool::new(false);

struct UpdateRunningGuard;
impl Drop for UpdateRunningGuard {
  fn drop(&mut self) {
    UPDATE_IN_PROGRESS.store(false, Ordering::SeqCst);
  }
}

#[derive(Clone, serde::Serialize)]
struct UpdateProgressPayload {
  phase: &'static str,
  downloaded: u64,
  total: u64,
  percent: u8,
}

fn emit_update_progress(app: &tauri::AppHandle, phase: &'static str, downloaded: u64, total: u64) {
  let percent = if total > 0 {
    ((downloaded.saturating_mul(100)) / total).min(100) as u8
  } else {
    0
  };
  let _ = app.emit(
    "update-download-progress",
    UpdateProgressPayload { phase, downloaded, total, percent },
  );
}

fn cleanup_stale_update_files() {
  if let Ok(exe) = std::env::current_exe() {
    let old_exe = std::path::PathBuf::from(format!("{}.old", exe.to_string_lossy()));
    let new_exe = std::path::PathBuf::from(format!("{}.new", exe.to_string_lossy()));
    let _ = std::fs::remove_file(old_exe);
    let _ = std::fs::remove_file(new_exe);
  }
}

fn auto_backup_scope_path(path: &str) -> String {
  let lower = path.to_ascii_lowercase();
  if lower.ends_with(".plr") || lower.ends_with(".wld") {
    let stem = &path[..path.len() - 4];
    let ext = &lower[lower.len() - 3..];
    format!("{stem}.terraflora.{ext}.bak")
  } else {
    format!("{path}.terraflora.bak")
  }
}

/// 用户通过文件夹/文件选择器选中的路径需要运行时加入 fs scope 才能读取
#[derive(Clone, serde::Serialize)]
struct FastDirEntry {
  name: String,
  path: String,
  size: u64,
  modified_ms: u64,
}

fn encode_base64(input: &[u8]) -> String {
  const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
  for chunk in input.chunks(3) {
    let b0 = chunk[0] as usize;
    let b1 = if chunk.len() > 1 { chunk[1] as usize } else { 0 };
    let b2 = if chunk.len() > 2 { chunk[2] as usize } else { 0 };
    let n = (b0 << 16) | (b1 << 8) | b2;
    out.push(TABLE[(n >> 18) & 0x3f] as char);
    out.push(TABLE[(n >> 12) & 0x3f] as char);
    out.push(if chunk.len() > 1 { TABLE[(n >> 6) & 0x3f] as char } else { '=' });
    out.push(if chunk.len() > 2 { TABLE[n & 0x3f] as char } else { '=' });
  }
  out
}

#[tauri::command]
fn fast_list_dir_meta(app: tauri::AppHandle, dir: String) -> Result<Vec<FastDirEntry>, String> {
  let dir_path = std::path::Path::new(&dir);
  if !app.fs_scope().is_allowed(dir_path) {
    return Err("[TF_ERR:DIR_NOT_AUTHORIZED]".to_string());
  }
  let entries = match std::fs::read_dir(dir_path) {
    Ok(rd) => rd,
    Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
    Err(e) => return Err(e.to_string()),
  };
  let mut out = Vec::new();
  for entry in entries.flatten() {
    let Ok(meta) = entry.metadata() else { continue };
    if !meta.is_file() {
      continue;
    }
    let name = entry.file_name().to_string_lossy().to_string();
    let path = entry.path().to_string_lossy().to_string();
    let modified_ms = meta
      .modified()
      .ok()
      .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
      .map(|d| d.as_millis() as u64)
      .unwrap_or(0);
    out.push(FastDirEntry {
      name,
      path,
      size: meta.len(),
      modified_ms,
    });
  }
  Ok(out)
}

#[tauri::command]
fn fast_read_head_batch(
  app: tauri::AppHandle,
  paths: Vec<String>,
  max_bytes: usize,
) -> Vec<Option<String>> {
  use std::io::Read;
  let cap = max_bytes.clamp(1, 8 * 1024 * 1024);
  let scope = app.fs_scope();
  let mut out = Vec::with_capacity(paths.len());

  for p_str in paths {
    let path = std::path::Path::new(&p_str);
    if !scope.is_allowed(path) {
      out.push(None);
      continue;
    }
    let Ok(mut file) = std::fs::File::open(path) else {
      out.push(None);
      continue;
    };
    let hint = file.metadata().map(|m| (m.len() as usize).min(cap)).unwrap_or(cap.min(4096));
    let mut buf = vec![0u8; hint];
    let mut total = 0usize;
    while total < hint {
      match file.read(&mut buf[total..hint]) {
        Ok(0) => break,
        Ok(n) => total += n,
        Err(_) => {
          total = 0;
          break;
        }
      }
    }
    if total == 0 && hint > 0 {
      out.push(None);
    } else {
      out.push(Some(encode_base64(&buf[..total])));
    }
  }
  out
}

#[tauri::command]
fn allow_fs_path(app: tauri::AppHandle, path: String, recursive: bool) -> Result<(), String> {
  let scope = app.fs_scope();
  let p = std::path::Path::new(&path);
  if recursive {
    scope.allow_directory(p, true).map_err(|e| e.to_string())
  } else {
    scope.allow_file(p).map_err(|e| e.to_string())?;
    scope
      .allow_file(std::path::Path::new(&format!("{path}.terraflora.tmp")))
      .map_err(|e| e.to_string())?;
    scope
      .allow_file(std::path::Path::new(&auto_backup_scope_path(&path)))
      .map_err(|e| e.to_string())
  }
}

#[derive(Clone, serde::Serialize)]
struct DetectedGuidePath {
  id: String,
  category: String,
  source: String,
  path: String,
  exists: bool,
  #[serde(skip_serializing_if = "Option::is_none")]
  account_id: Option<String>,
}

fn push_unique_dir(list: &mut Vec<std::path::PathBuf>, candidate: std::path::PathBuf) {
  let norm = candidate.to_string_lossy().to_ascii_lowercase();
  if !list.iter().any(|p| p.to_string_lossy().to_ascii_lowercase() == norm) {
    list.push(candidate);
  }
}

fn collect_steam_roots() -> Vec<std::path::PathBuf> {
  let mut seeds: Vec<std::path::PathBuf> = Vec::new();
  #[cfg(target_os = "windows")]
  {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    if let Ok(output) = std::process::Command::new("reg")
      .args(["query", r"HKCU\Software\Valve\Steam", "/v", "SteamPath"])
      .creation_flags(CREATE_NO_WINDOW)
      .output()
    {
      if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout);
        for line in stdout.lines() {
          if let Some(idx) = line.find("REG_SZ") {
            let raw = line[idx + "REG_SZ".len()..].trim();
            if !raw.is_empty() {
              let p = std::path::PathBuf::from(raw.replace('/', "\\"));
              if p.is_dir() {
                push_unique_dir(&mut seeds, p);
              }
            }
          }
        }
      }
    }
    for env_key in ["ProgramFiles(x86)", "ProgramFiles"] {
      if let Ok(base) = std::env::var(env_key) {
        let p = std::path::PathBuf::from(base).join("Steam");
        if p.is_dir() {
          push_unique_dir(&mut seeds, p);
        }
      }
    }
    for drive in b'C'..=b'Z' {
      let letter = drive as char;
      for rel in ["Steam", "SteamLibrary", "Games\\Steam", "Program Files (x86)\\Steam", "Program Files\\Steam"] {
        let p = std::path::PathBuf::from(format!("{letter}:\\{rel}"));
        if p.is_dir() {
          push_unique_dir(&mut seeds, p);
        }
      }
    }
  }
  #[cfg(target_os = "macos")]
  {
    if let Ok(home) = std::env::var("HOME") {
      let p = std::path::PathBuf::from(home).join("Library/Application Support/Steam");
      if p.is_dir() {
        push_unique_dir(&mut seeds, p);
      }
    }
  }
  #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
  {
    if let Ok(home) = std::env::var("HOME") {
      for rel in [".local/share/Steam", ".steam/steam", ".var/app/com.valvesoftware.Steam/.local/share/Steam"] {
        let p = std::path::PathBuf::from(&home).join(rel);
        if p.is_dir() {
          push_unique_dir(&mut seeds, p);
        }
      }
    }
  }

  let mut libraries = seeds.clone();
  for root in &seeds {
    for vdf_rel in ["steamapps/libraryfolders.vdf", "config/libraryfolders.vdf"] {
      let vdf_path = root.join(vdf_rel);
      let Ok(content) = std::fs::read_to_string(&vdf_path) else { continue };
      for line in content.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with("\"path\"") {
          continue;
        }
        let rest = trimmed["\"path\"".len()..].trim();
        if let Some(stripped) = rest.strip_prefix('"').and_then(|s| s.strip_suffix('"')) {
          let unescaped = stripped.replace("\\\\", "\\");
          let lib_path = std::path::PathBuf::from(unescaped);
          if lib_path.is_dir() {
            push_unique_dir(&mut libraries, lib_path);
          }
        }
      }
    }
  }
  libraries
}

#[tauri::command]
fn detect_terraria_paths(app: tauri::AppHandle) -> Vec<DetectedGuidePath> {
  let mut out: Vec<DetectedGuidePath> = Vec::new();

  let terraria_base: Option<std::path::PathBuf> = {
    #[cfg(target_os = "windows")]
    {
      app.path().document_dir().ok().map(|d| d.join("My Games").join("Terraria"))
    }
    #[cfg(target_os = "macos")]
    {
      let _ = &app;
      std::env::var("HOME")
        .ok()
        .map(|h| std::path::PathBuf::from(h).join("Library/Application Support/Terraria"))
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
      let _ = &app;
      std::env::var("HOME")
        .ok()
        .map(|h| std::path::PathBuf::from(h).join(".local/share/Terraria"))
    }
  };

  if let Some(base) = terraria_base {
    let local_entries = [
      ("saves_root", "saves", base.clone()),
      ("players", "saves", base.join("Players")),
      ("worlds", "saves", base.join("Worlds")),
      ("resource_packs_local", "resourcepacks", base.join("ResourcePacks")),
      ("mods_local", "mods", base.join("tModLoader").join("Mods")),
    ];
    for (id, cat, path) in local_entries {
      out.push(DetectedGuidePath {
        id: id.to_string(),
        category: cat.to_string(),
        source: "local".to_string(),
        exists: path.is_dir(),
        path: path.to_string_lossy().to_string(),
        account_id: None,
      });
    }
  }

  let steam_libs = collect_steam_roots();
  let mut found_rp_steam: Option<std::path::PathBuf> = None;
  let mut found_mods_steam: Option<std::path::PathBuf> = None;
  let mut found_mods_tml_install: Option<std::path::PathBuf> = None;
  let mut found_game: Option<std::path::PathBuf> = None;
  let mut seen_cloud_uids: Vec<String> = Vec::new();

  for lib in &steam_libs {
    // 扫描 Steam 云存档目录: <SteamRoot>/userdata/<uid>/105600/remote
    let userdata_dir = lib.join("userdata");
    if let Ok(entries) = std::fs::read_dir(&userdata_dir) {
      for entry in entries.flatten() {
        let uid = entry.file_name().to_string_lossy().to_string();
        if uid.is_empty() || !uid.chars().all(|c| c.is_ascii_digit()) {
          continue;
        }
        if seen_cloud_uids.iter().any(|u| u == &uid) {
          continue;
        }
        let remote = entry.path().join("105600").join("remote");
        if !remote.is_dir() {
          continue;
        }
        seen_cloud_uids.push(uid.clone());
        out.push(DetectedGuidePath {
          id: format!("steam_cloud_root:{uid}"),
          category: "saves".to_string(),
          source: "steam".to_string(),
          exists: true,
          path: remote.to_string_lossy().to_string(),
          account_id: Some(uid.clone()),
        });
        let cloud_players = remote.join("players");
        if cloud_players.is_dir() {
          out.push(DetectedGuidePath {
            id: format!("steam_cloud_players:{uid}"),
            category: "saves".to_string(),
            source: "steam".to_string(),
            exists: true,
            path: cloud_players.to_string_lossy().to_string(),
            account_id: Some(uid.clone()),
          });
        }
        let cloud_worlds = remote.join("worlds");
        if cloud_worlds.is_dir() {
          out.push(DetectedGuidePath {
            id: format!("steam_cloud_worlds:{uid}"),
            category: "saves".to_string(),
            source: "steam".to_string(),
            exists: true,
            path: cloud_worlds.to_string_lossy().to_string(),
            account_id: Some(uid.clone()),
          });
        }
      }
    }

    if found_rp_steam.is_none() {
      let rp = lib.join("steamapps").join("workshop").join("content").join("105600");
      if rp.is_dir() {
        found_rp_steam = Some(rp);
      }
    }
    if found_mods_steam.is_none() {
      let mods = lib.join("steamapps").join("workshop").join("content").join("1281930");
      if mods.is_dir() {
        found_mods_steam = Some(mods);
      }
    }
    if found_mods_tml_install.is_none() {
      let tml_ws = lib
        .join("steamapps")
        .join("common")
        .join("tModLoader")
        .join("steamapps")
        .join("workshop")
        .join("content")
        .join("1281930");
      if tml_ws.is_dir() {
        found_mods_tml_install = Some(tml_ws);
      }
    }
    if found_game.is_none() {
      let game = lib.join("steamapps").join("common").join("Terraria");
      if game.is_dir() {
        found_game = Some(game);
      }
    }
  }

  if let Some(first_lib) = steam_libs.first() {
    let rp_path = found_rp_steam.unwrap_or_else(|| {
      first_lib.join("steamapps").join("workshop").join("content").join("105600")
    });
    out.push(DetectedGuidePath {
      id: "resource_packs_steam".to_string(),
      category: "resourcepacks".to_string(),
      source: "steam".to_string(),
      exists: rp_path.is_dir(),
      path: rp_path.to_string_lossy().to_string(),
      account_id: None,
    });

    let mods_path = found_mods_steam.unwrap_or_else(|| {
      first_lib.join("steamapps").join("workshop").join("content").join("1281930")
    });
    out.push(DetectedGuidePath {
      id: "mods_steam".to_string(),
      category: "mods".to_string(),
      source: "steam".to_string(),
      exists: mods_path.is_dir(),
      path: mods_path.to_string_lossy().to_string(),
      account_id: None,
    });

    if let Some(tml_ws_path) = found_mods_tml_install {
      out.push(DetectedGuidePath {
        id: "mods_tml_install".to_string(),
        category: "mods".to_string(),
        source: "steam".to_string(),
        exists: true,
        path: tml_ws_path.to_string_lossy().to_string(),
        account_id: None,
      });
    }

    if let Some(game_path) = found_game {
      out.push(DetectedGuidePath {
        id: "game_install".to_string(),
        category: "game".to_string(),
        source: "steam".to_string(),
        exists: true,
        path: game_path.to_string_lossy().to_string(),
        account_id: None,
      });
    }
  }

  out
}

#[tauri::command]
fn open_folder_path(path: String) -> Result<(), String> {
  let trimmed = path.trim();
  if trimmed.is_empty() {
    return Err("[TF_ERR:DIR_NOT_ACCESSIBLE]".to_string());
  }
  let target = std::path::Path::new(trimmed);
  if !target.is_dir() {
    return Err("[TF_ERR:DIR_NOT_ACCESSIBLE]".to_string());
  }
  #[cfg(target_os = "windows")]
  {
    std::process::Command::new("explorer.exe")
      .arg(trimmed)
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  #[cfg(target_os = "macos")]
  {
    std::process::Command::new("open")
      .arg(trimmed)
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
  {
    std::process::Command::new("xdg-open")
      .arg(trimmed)
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  Ok(())
}

#[tauri::command]
fn show_in_folder(path: String) -> Result<(), String> {
  #[cfg(target_os = "windows")]
  {
    use std::os::windows::process::CommandExt;
    std::process::Command::new("explorer.exe")
      .raw_arg(format!("/select,\"{}\"", path))
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  #[cfg(target_os = "macos")]
  {
    std::process::Command::new("open")
      .args(["-R", path.trim()])
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  #[cfg(target_os = "linux")]
  {
    let p = std::path::Path::new(path.trim());
    let dir = if p.is_dir() {
      p
    } else {
      p.parent().unwrap_or(p)
    };
    std::process::Command::new("xdg-open")
      .arg(dir)
      .spawn()
      .map_err(|e| e.to_string())?;
  }
  #[cfg(all(not(target_os = "windows"), not(target_os = "macos"), not(target_os = "linux")))]
  {
    let _ = path;
  }
  Ok(())
}

#[tauri::command]
fn resolve_app_export_dir(app: tauri::AppHandle) -> Result<String, String> {
  let mut candidates: Vec<std::path::PathBuf> = Vec::new();
  #[cfg(target_os = "windows")]
  if let Ok(exe) = std::env::current_exe() {
    if let Some(root) = exe.parent() {
      candidates.push(root.join("exports"));
    }
  }
  if let Ok(dl) = app.path().download_dir() {
    candidates.push(dl.join("TerraFlora-exports"));
  }
  if let Ok(data) = app.path().app_data_dir() {
    candidates.push(data.join("exports"));
  }

  let mut last_err = "[TF_ERR:LOCATE_APP_ROOT_FAILED]".to_string();
  for dir in candidates {
    if let Err(e) = std::fs::create_dir_all(&dir) {
      last_err = e.to_string();
      continue;
    }
    let probe = dir.join(".terraflora_write_test");
    if let Err(e) = std::fs::write(&probe, b"ok") {
      last_err = e.to_string();
      continue;
    }
    let _ = std::fs::remove_file(&probe);
    app
      .fs_scope()
      .allow_directory(&dir, true)
      .map_err(|e| e.to_string())?;
    return Ok(dir.to_string_lossy().to_string());
  }

  Err(last_err)
}

#[cfg(desktop)]
#[tauri::command]
async fn download_and_apply_update(
  app: tauri::AppHandle,
  url: String,
  expected_sha256: Option<String>,
) -> Result<String, String> {
  if !url.starts_with("https://") {
    return Err("[TF_ERR:UPDATE_HTTPS_ONLY]".to_string());
  }
  if UPDATE_IN_PROGRESS.swap(true, Ordering::SeqCst) {
    return Err("[TF_ERR:UPDATE_IN_PROGRESS]".to_string());
  }
  let _guard = UpdateRunningGuard;

  #[cfg(not(target_os = "windows"))]
  {
    let _ = (&app, &expected_sha256);
    return Err("[TF_ERR:UPDATE_UNSUPPORTED_OS]".to_string());
  }

  #[cfg(target_os = "windows")]
  {
    use sha2::{Digest, Sha256};
    use std::io::Write;
    use std::os::windows::process::CommandExt;

    let exe = std::env::current_exe().map_err(|e| format!("[TF_ERR:LOCATE_EXE_FAILED] {e}"))?;
    let dir = exe.parent().ok_or_else(|| "[TF_ERR:LOCATE_APP_DIR_FAILED]".to_string())?;
    let probe = dir.join(".terraflora_update_probe");
    std::fs::write(&probe, b"ok").map_err(|_| "[TF_ERR:UPDATE_DIR_NOT_WRITABLE]".to_string())?;
    let _ = std::fs::remove_file(&probe);

    let new_exe = std::path::PathBuf::from(format!("{}.new", exe.to_string_lossy()));
    let old_exe = std::path::PathBuf::from(format!("{}.old", exe.to_string_lossy()));
    let _ = std::fs::remove_file(&new_exe);

    let client = reqwest::Client::builder()
      .user_agent("TerraFlora-Updater")
      .connect_timeout(Duration::from_secs(15))
      .timeout(Duration::from_secs(300))
      .build()
      .map_err(|e| format!("[TF_ERR:UPDATE_CLIENT_INIT_FAILED] {e}"))?;

    let mut res = client
      .get(&url)
      .send()
      .await
      .map_err(|e| format!("[TF_ERR:UPDATE_CONNECT_FAILED] {e}"))?;

    if !res.status().is_success() {
      return Err(format!("[TF_ERR:UPDATE_HTTP_FAILED|{}]", res.status()));
    }

    let total = res.content_length().unwrap_or(0);
    emit_update_progress(&app, "downloading", 0, total);

    let mut file = std::fs::File::create(&new_exe).map_err(|e| format!("[TF_ERR:UPDATE_TMP_CREATE_FAILED] {e}"))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut head_bytes = [0u8; 2];
    let mut head_len: usize = 0;
    let mut last_emit = Instant::now();

    let download_res: Result<(), String> = async {
      while let Some(chunk) = res.chunk().await.map_err(|e| format!("[TF_ERR:UPDATE_READ_FAILED] {e}"))? {
        if chunk.is_empty() {
          continue;
        }
        if head_len < 2 {
          for &b in chunk.iter() {
            if head_len < 2 {
              head_bytes[head_len] = b;
              head_len += 1;
            } else {
              break;
            }
          }
        }
        file.write_all(&chunk).map_err(|e| format!("[TF_ERR:UPDATE_WRITE_FAILED] {e}"))?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;
        if last_emit.elapsed() >= Duration::from_millis(150) {
          last_emit = Instant::now();
          emit_update_progress(&app, "downloading", downloaded, total);
        }
      }
      file.flush().map_err(|e| format!("[TF_ERR:UPDATE_FLUSH_FAILED] {e}"))?;
      Ok(())
    }
    .await;

    drop(file);
    if let Err(err) = download_res {
      let _ = std::fs::remove_file(&new_exe);
      return Err(err);
    }

    if downloaded < 512 * 1024 || head_len < 2 || &head_bytes != b"MZ" {
      let _ = std::fs::remove_file(&new_exe);
      return Err("[TF_ERR:UPDATE_INVALID_EXE]".to_string());
    }

    emit_update_progress(&app, "verifying", downloaded, total.max(downloaded));
    let actual_sha = hasher
      .finalize()
      .iter()
      .map(|b| format!("{:02x}", b))
      .collect::<String>();

    if let Some(expected) = expected_sha256.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
      if !actual_sha.eq_ignore_ascii_case(expected) {
        let _ = std::fs::remove_file(&new_exe);
        return Err("[TF_ERR:UPDATE_SHA_MISMATCH]".to_string());
      }
    }

    let _ = std::fs::remove_file(&old_exe);
    if let Err(e) = std::fs::rename(&exe, &old_exe) {
      let _ = std::fs::remove_file(&new_exe);
      return Err(format!("[TF_ERR:UPDATE_SWAP_FAILED] {e}"));
    }
    if let Err(e) = std::fs::rename(&new_exe, &exe) {
      let _ = std::fs::rename(&old_exe, &exe);
      let _ = std::fs::remove_file(&new_exe);
      return Err(format!("[TF_ERR:UPDATE_ROLLBACK_FAILED] {e}"));
    }

    emit_update_progress(&app, "installing", downloaded, total.max(downloaded));
    let pid = std::process::id();
    let script = format!(
      "Wait-Process -Id {pid} -Timeout 10 -ErrorAction SilentlyContinue; Start-Process -FilePath $env:TERRAFLORA_RELAUNCH_EXE"
    );
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    std::process::Command::new("powershell")
      .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &script])
      .env("TERRAFLORA_RELAUNCH_EXE", &exe)
      .creation_flags(CREATE_NO_WINDOW)
      .spawn()
      .map_err(|e| format!("[TF_ERR:UPDATE_RELAUNCH_FAILED] {e}"))?;

    let app_for_exit = app.clone();
    std::thread::spawn(move || {
      std::thread::sleep(Duration::from_millis(150));
      app_for_exit.exit(0);
    });

    Ok("restarting".to_string())
  }
}

#[cfg(desktop)]
#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
  let trimmed = url.trim();
  if !trimmed.starts_with("https://") && !trimmed.starts_with("http://") {
    return Err("[TF_ERR:HTTP_OR_HTTPS_ONLY]".to_string());
  }
  #[cfg(target_os = "windows")]
  {
    std::process::Command::new("explorer.exe")
      .arg(trimmed)
      .spawn()
      .map_err(|e| format!("[TF_ERR:OPEN_BROWSER_FAILED] {e}"))?;
  }
  #[cfg(target_os = "macos")]
  {
    std::process::Command::new("open")
      .arg(trimmed)
      .spawn()
      .map_err(|e| format!("[TF_ERR:OPEN_BROWSER_FAILED] {e}"))?;
  }
  #[cfg(target_os = "linux")]
  {
    std::process::Command::new("xdg-open")
      .arg(trimmed)
      .spawn()
      .map_err(|e| format!("[TF_ERR:OPEN_BROWSER_FAILED] {e}"))?;
  }
  Ok(())
}

#[cfg(desktop)]
#[tauri::command]
async fn fetch_https_text(url: String) -> Result<String, String> {
  let trimmed = url.trim();
  if !trimmed.starts_with("https://") {
    return Err("[TF_ERR:HTTPS_REQUEST_ONLY]".to_string());
  }
  let client = reqwest::Client::builder()
    .user_agent("TerraFlora-Updater")
    .connect_timeout(Duration::from_secs(8))
    .timeout(Duration::from_secs(10))
    .build()
    .map_err(|e| format!("[TF_ERR:REQUEST_INIT_FAILED] {e}"))?;

  let mut res = client
    .get(trimmed)
    .send()
    .await
    .map_err(|e| format!("[TF_ERR:REQUEST_FAILED] {e}"))?;

  if !res.status().is_success() {
    return Err(format!("HTTP {}", res.status().as_u16()));
  }

  const MAX_TEXT_BYTES: usize = 65536;
  let mut buf: Vec<u8> = Vec::new();
  while let Some(chunk) = res.chunk().await.map_err(|e| format!("[TF_ERR:RESPONSE_READ_FAILED] {e}"))? {
    if buf.len() + chunk.len() > MAX_TEXT_BYTES {
      return Err("[TF_ERR:RESPONSE_TOO_LARGE]".to_string());
    }
    buf.extend_from_slice(&chunk);
  }
  String::from_utf8(buf).map_err(|_| "[TF_ERR:RESPONSE_INVALID_UTF8]".to_string())
}

fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
  let mut out = Vec::with_capacity(input.len() * 3 / 4);
  let mut buf: u32 = 0;
  let mut bits: u8 = 0;
  for b in input.bytes() {
    let val = match b {
      b'A'..=b'Z' => b - b'A',
      b'a'..=b'z' => b - b'a' + 26,
      b'0'..=b'9' => b - b'0' + 52,
      b'+' => 62,
      b'/' => 63,
      b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
      _ => return Err("Invalid base64 character".to_string()),
    };
    buf = (buf << 6) | (val as u32);
    bits += 6;
    if bits >= 8 {
      bits -= 8;
      out.push(((buf >> bits) & 0xff) as u8);
    }
  }
  Ok(out)
}

#[cfg(desktop)]
#[derive(serde::Deserialize)]
struct WebDavRequest {
  method: String,
  url: String,
  username: String,
  password: String,
  depth: Option<String>,
  content_type: Option<String>,
  body_base64: Option<String>,
}

#[cfg(desktop)]
#[derive(serde::Serialize)]
struct WebDavResponse {
  status: u16,
  ok: bool,
  body_base64: String,
  error: Option<String>,
}

#[cfg(desktop)]
#[tauri::command]
async fn webdav_request(req: WebDavRequest) -> Result<WebDavResponse, String> {
  let trimmed_url = req.url.trim();
  if !trimmed_url.starts_with("http://") && !trimmed_url.starts_with("https://") {
    return Err("WebDAV URL must start with http:// or https://".to_string());
  }
  let method = reqwest::Method::from_bytes(req.method.trim().as_bytes())
    .map_err(|e| format!("Invalid HTTP method: {e}"))?;

  let client = reqwest::Client::builder()
    .user_agent("TerraFlora-WebDAV")
    .connect_timeout(Duration::from_secs(15))
    .timeout(Duration::from_secs(120))
    .build()
    .map_err(|e| format!("Failed to init WebDAV client: {e}"))?;

  let mut builder = client
    .request(method, trimmed_url)
    .basic_auth(req.username, Some(req.password));

  if let Some(depth) = req.depth {
    if !depth.is_empty() {
      builder = builder.header("Depth", depth);
    }
  }
  if let Some(ct) = req.content_type {
    if !ct.is_empty() {
      builder = builder.header(reqwest::header::CONTENT_TYPE, ct);
    }
  }
  if let Some(b64) = req.body_base64 {
    if !b64.is_empty() {
      let bytes = decode_base64(&b64)?;
      builder = builder.body(bytes);
    }
  }

  let mut res = builder.send().await.map_err(|e| format!("WebDAV request failed: {e}"))?;
  let status = res.status().as_u16();
  let ok = res.status().is_success();
  const MAX_WEBDAV_BYTES: usize = 1024 * 1024 * 1024;
  let mut buf: Vec<u8> = Vec::new();
  while let Some(chunk) = res.chunk().await.map_err(|e| format!("Failed to read WebDAV response: {e}"))? {
    if buf.len() + chunk.len() > MAX_WEBDAV_BYTES {
      return Err("WebDAV response exceeds 1 GB limit".to_string());
    }
    buf.extend_from_slice(&chunk);
  }
  Ok(WebDavResponse {
    status,
    ok,
    body_base64: encode_base64(&buf),
    error: if ok { None } else { Some(format!("HTTP {status}")) },
  })
}

#[cfg(desktop)]
fn resolve_portable_data_dir() -> Option<std::path::PathBuf> {
  #[cfg(not(target_os = "windows"))]
  {
    return None;
  }
  #[cfg(target_os = "windows")]
  {
    if cfg!(debug_assertions) {
      return None;
    }
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    // 安装版（含卸载程序或位于受保护系统目录）继续走系统 LocalAppData，绿色便携版全部写入 exe 同级 data/
    if dir.join("uninstall.exe").exists() {
      return None;
    }
    let lower_dir = dir.to_string_lossy().to_ascii_lowercase();
    if lower_dir.contains("\\program files") || lower_dir.contains("\\windows\\") {
      return None;
    }
    let data_dir = dir.join("data");
    let existed = data_dir.exists();
    if std::fs::create_dir_all(&data_dir).is_err() {
      return None;
    }
    let probe = data_dir.join(".terraflora_write_test");
    if std::fs::write(&probe, b"ok").is_err() {
      if !existed {
        let _ = std::fs::remove_dir(&data_dir);
      }
      return None;
    }
    let _ = std::fs::remove_file(&probe);
    Some(data_dir)
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let builder = tauri::Builder::default();
  #[cfg(desktop)]
  let builder = builder.plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
    if let Some(window) = app.get_webview_window("main") {
      let _ = window.unminimize();
      let _ = window.show();
      let _ = window.set_focus();
    }
  }));

  builder
    .plugin(tauri_plugin_fs::init())
    .plugin(tauri_plugin_dialog::init())
    .invoke_handler(tauri::generate_handler![
      allow_fs_path,
      fast_list_dir_meta,
      fast_read_head_batch,
      detect_terraria_paths,
      open_folder_path,
      show_in_folder,
      resolve_app_export_dir,
      download_and_apply_update,
      open_external_url,
      fetch_https_text,
      webdav_request
    ])
    .setup(|app| {
      cleanup_stale_update_files();
      #[cfg(desktop)]
      {
        let portable_data = resolve_portable_data_dir();
        let win_configs = app.config().app.windows.clone();
        for win_cfg in &win_configs {
          if !win_cfg.create {
            let mut builder = tauri::WebviewWindowBuilder::from_config(app.handle(), win_cfg)?;
            if let Some(ref data_dir) = portable_data {
              builder = builder.data_directory(data_dir.clone());
            }
            builder.build()?;
          }
        }
      }
      if cfg!(debug_assertions) {
        app.handle().plugin(
          tauri_plugin_log::Builder::default()
            .level(log::LevelFilter::Info)
            .build(),
        )?;
      }
      Ok(())
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
