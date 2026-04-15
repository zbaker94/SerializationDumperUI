mod commands;
use commands::process_serialization::process_serialization;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .invoke_handler(tauri::generate_handler![process_serialization])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
