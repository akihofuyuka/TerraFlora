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
    return Err("目录未授权访问".to_string());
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
  #[cfg(not(target_os = "windows"))]
  {
    let _ = path;
  }
  Ok(())
}

#[tauri::command]
fn resolve_app_export_dir(app: tauri::AppHandle) -> Result<String, String> {
  let exe = std::env::current_exe().map_err(|e| e.to_string())?;
  let root = exe.parent().ok_or_else(|| "无法定位软件根目录".to_string())?;
  let dir = root.join("exports");
  std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

  let probe = dir.join(".terraflora_write_test");
  std::fs::write(&probe, b"ok").map_err(|e| e.to_string())?;
  let _ = std::fs::remove_file(&probe);

  app
    .fs_scope()
    .allow_directory(&dir, true)
    .map_err(|e| e.to_string())?;

  Ok(dir.to_string_lossy().to_string())
}

#[cfg(desktop)]
#[tauri::command]
async fn download_and_apply_update(
  app: tauri::AppHandle,
  url: String,
  expected_sha256: Option<String>,
) -> Result<String, String> {
  if !url.starts_with("https://") {
    return Err("仅支持 HTTPS 更新下载地址".to_string());
  }
  if UPDATE_IN_PROGRESS.swap(true, Ordering::SeqCst) {
    return Err("更新正在进行中，请稍候".to_string());
  }
  let _guard = UpdateRunningGuard;

  #[cfg(not(target_os = "windows"))]
  {
    let _ = (&app, &expected_sha256);
    return Err("当前桌面系统暂不支持自动替换更新，请手动下载安装包".to_string());
  }

  #[cfg(target_os = "windows")]
  {
    use sha2::{Digest, Sha256};
    use std::io::Write;
    use std::os::windows::process::CommandExt;

    let exe = std::env::current_exe().map_err(|e| format!("无法定位当前程序路径: {e}"))?;
    let dir = exe.parent().ok_or_else(|| "无法定位软件目录".to_string())?;
    let probe = dir.join(".terraflora_update_probe");
    std::fs::write(&probe, b"ok").map_err(|_| "软件所在目录不可写，请手动下载或放入非受保护目录后重试".to_string())?;
    let _ = std::fs::remove_file(&probe);

    let new_exe = std::path::PathBuf::from(format!("{}.new", exe.to_string_lossy()));
    let old_exe = std::path::PathBuf::from(format!("{}.old", exe.to_string_lossy()));
    let _ = std::fs::remove_file(&new_exe);

    let client = reqwest::Client::builder()
      .user_agent("TerraFlora-Updater")
      .connect_timeout(Duration::from_secs(15))
      .timeout(Duration::from_secs(300))
      .build()
      .map_err(|e| format!("初始化下载器失败: {e}"))?;

    let mut res = client
      .get(&url)
      .send()
      .await
      .map_err(|e| format!("连接更新服务器失败: {e}"))?;

    if !res.status().is_success() {
      return Err(format!("下载更新失败: HTTP {}", res.status()));
    }

    let total = res.content_length().unwrap_or(0);
    emit_update_progress(&app, "downloading", 0, total);

    let mut file = std::fs::File::create(&new_exe).map_err(|e| format!("创建临时更新文件失败: {e}"))?;
    let mut hasher = Sha256::new();
    let mut downloaded: u64 = 0;
    let mut head_bytes = [0u8; 2];
    let mut head_len: usize = 0;
    let mut last_emit = Instant::now();

    let download_res: Result<(), String> = async {
      while let Some(chunk) = res.chunk().await.map_err(|e| format!("读取更新数据失败: {e}"))? {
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
        file.write_all(&chunk).map_err(|e| format!("写入更新文件失败: {e}"))?;
        hasher.update(&chunk);
        downloaded += chunk.len() as u64;
        if last_emit.elapsed() >= Duration::from_millis(150) {
          last_emit = Instant::now();
          emit_update_progress(&app, "downloading", downloaded, total);
        }
      }
      file.flush().map_err(|e| format!("刷新写入更新文件失败: {e}"))?;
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
      return Err("下载的文件不是有效的 Windows 可执行文件，已中止替换".to_string());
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
        return Err("程序文件 SHA-256 校验不匹配，已自动清理".to_string());
      }
    }

    let _ = std::fs::remove_file(&old_exe);
    if let Err(e) = std::fs::rename(&exe, &old_exe) {
      let _ = std::fs::remove_file(&new_exe);
      return Err(format!("无法置换当前可执行文件: {e}"));
    }
    if let Err(e) = std::fs::rename(&new_exe, &exe) {
      let _ = std::fs::rename(&old_exe, &exe);
      let _ = std::fs::remove_file(&new_exe);
      return Err(format!("写入新版程序失败，已回滚原版: {e}"));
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
      .map_err(|e| format!("启动重启脚本失败（已替换新版，请手动重开软件）: {e}"))?;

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
    return Err("仅支持打开 HTTP/HTTPS 链接".to_string());
  }
  #[cfg(target_os = "windows")]
  {
    std::process::Command::new("explorer.exe")
      .arg(trimmed)
      .spawn()
      .map_err(|e| format!("无法拉起默认浏览器: {e}"))?;
  }
  Ok(())
}

#[cfg(desktop)]
#[tauri::command]
async fn fetch_https_text(url: String) -> Result<String, String> {
  let trimmed = url.trim();
  if !trimmed.starts_with("https://") {
    return Err("仅支持 HTTPS 请求".to_string());
  }
  let client = reqwest::Client::builder()
    .user_agent("TerraFlora-Updater")
    .connect_timeout(Duration::from_secs(8))
    .timeout(Duration::from_secs(10))
    .build()
    .map_err(|e| format!("初始化请求失败: {e}"))?;

  let mut res = client
    .get(trimmed)
    .send()
    .await
    .map_err(|e| format!("网络请求失败: {e}"))?;

  if !res.status().is_success() {
    return Err(format!("HTTP {}", res.status().as_u16()));
  }

  const MAX_TEXT_BYTES: usize = 65536;
  let mut buf: Vec<u8> = Vec::new();
  while let Some(chunk) = res.chunk().await.map_err(|e| format!("读取响应失败: {e}"))? {
    if buf.len() + chunk.len() > MAX_TEXT_BYTES {
      return Err("响应内容过大".to_string());
    }
    buf.extend_from_slice(&chunk);
  }
  String::from_utf8(buf).map_err(|_| "响应内容不是有效的 UTF-8 文本".to_string())
}

#[cfg(desktop)]
fn resolve_portable_data_dir() -> Option<std::path::PathBuf> {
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
      show_in_folder,
      resolve_app_export_dir,
      download_and_apply_update,
      open_external_url,
      fetch_https_text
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
