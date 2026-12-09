//! NeoX View: Edit (tags + drawing) and View (runtime) in one window.
//! The backend only does what the web view cannot: TCP to the NetHub memory
//! server and reading/writing project files.

pub mod hub;

use serde_json::Value;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager, State};

#[derive(Default)]
struct HubSlot(Mutex<Option<hub::Handle>>);

#[tauri::command]
fn hub_connect(
    app: AppHandle,
    slot: State<HubSlot>,
    target: hub::Target,
    ranges: Vec<hub::Range>,
) -> Result<(), String> {
    let mut g = slot.0.lock().map_err(|e| e.to_string())?;
    if let Some(old) = g.take() {
        old.stop();
    }
    let emit: hub::Emit = std::sync::Arc::new(move |name: &str, v: Value| {
        let _ = app.emit(name, v);
    });
    let (handle, task) = hub::start(emit, target, ranges);
    tauri::async_runtime::spawn(task);
    *g = Some(handle);
    Ok(())
}

#[tauri::command]
fn hub_disconnect(slot: State<HubSlot>) -> Result<(), String> {
    if let Some(old) = slot.0.lock().map_err(|e| e.to_string())?.take() {
        old.stop();
    }
    Ok(())
}

/// Passes one request to the memory server (e.g. `ports`, `read`, `write_device`).
/// Writes are only sent after the person confirmed them on screen.
#[tauri::command]
async fn hub_request(slot: State<'_, HubSlot>, body: Value) -> Result<Value, String> {
    let fut = {
        let g = slot.0.lock().map_err(|e| e.to_string())?;
        let Some(h) = g.as_ref() else {
            return Err("NetHub에 연결하지 않았음 (실행 화면에서 연결)".into());
        };
        // Clone the sender side so the lock is not held while waiting.
        h.request_owned(body)
    };
    fut.await
}

fn default_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = app.path().app_config_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&d).map_err(|e| format!("{}: {e}", d.display()))?;
    Ok(d)
}

#[tauri::command]
fn project_default_path(app: AppHandle) -> Result<String, String> {
    Ok(default_dir(&app)?
        .join("project.neoxv.json")
        .to_string_lossy()
        .into_owned())
}

#[tauri::command]
fn project_read(path: String) -> Result<Option<String>, String> {
    match std::fs::read_to_string(&path) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(format!("{path}: {e}")),
    }
}

/// Raw bytes of a file the user picked (tag files from other programs may be CP949).
#[tauri::command]
fn file_read_bytes(path: String) -> Result<Vec<u8>, String> {
    std::fs::read(&path).map_err(|e| format!("{path}: {e}"))
}

/// Saves through a temporary file and a rename, keeping the previous file as `.bak`.
#[tauri::command]
fn project_write(path: String, text: String) -> Result<(), String> {
    let p = PathBuf::from(&path);
    if let Some(d) = p.parent() {
        std::fs::create_dir_all(d).map_err(|e| format!("{}: {e}", d.display()))?;
    }
    let tmp = p.with_extension("tmp");
    std::fs::write(&tmp, text).map_err(|e| format!("{}: {e}", tmp.display()))?;
    if p.exists() {
        let _ = std::fs::copy(&p, p.with_extension("bak"));
    }
    std::fs::rename(&tmp, &p).map_err(|e| format!("{path}: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(HubSlot::default())
        .invoke_handler(tauri::generate_handler![
            hub_connect,
            hub_disconnect,
            hub_request,
            file_read_bytes,
            project_default_path,
            project_read,
            project_write,
        ])
        .run(tauri::generate_context!())
        .expect("NeoX View를 시작하지 못함");
}
