mod commands;
mod context;
mod error;
mod events;
mod paths;
mod security;
mod session;
mod settings;
mod storage;
mod window;

use commands::{
    capture_context, capture_region, check_mtime, clear_history, get_cursor_position_cmd,
    get_home_dir, initialize_app, list_sessions, read_file, redact_text, replay_last_session,
    start_session,
};
use window::{create_main_window, LaunchOptions};

pub fn run() {
    let launch_options = LaunchOptions::from_env_args();

    tauri::Builder::default()
        .setup(move |app| {
            let storage = storage::StorageLayout::new();
            let _ = storage.ensure_dirs();
            create_main_window(app, launch_options)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            check_mtime,
            read_file,
            get_home_dir,
            initialize_app,
            redact_text,
            start_session,
            replay_last_session,
            list_sessions,
            clear_history,
            capture_context,
            capture_region,
            get_cursor_position_cmd,
        ])
        .run(tauri::generate_context!())
        .expect("error while running pointer panel");
}
