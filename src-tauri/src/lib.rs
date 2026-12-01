#[cfg(desktop)]
use tauri::Manager;
use tauri_plugin_fs::FsExt;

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
    .invoke_handler(tauri::generate_handler![allow_fs_path, show_in_folder, resolve_app_export_dir])
    .setup(|app| {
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
