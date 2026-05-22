mod commands;
mod context;
mod error;
mod events;
mod paths;
mod prompt;
mod provider;
mod security;
mod session;
mod settings;
mod storage;
mod window;

use commands::{
    cancel_provider, capture_context, capture_region, check_mtime, clear_history,
    get_cursor_position_cmd, get_diagnostics, get_home_dir, get_provider_status, initialize_app,
    list_sessions, read_file, redact_text, replay_last_session, send_message, set_provider,
    start_session,
};
use window::{
    create_main_window, get_screen_size_cmd, get_window_position, set_window_position, toggle_mini,
    LaunchOptions,
};

pub fn run() {
    use tauri::Manager;
    let launch_options = LaunchOptions::from_env_args();

    tauri::Builder::default()
        .setup(move |app| {
            let storage = storage::StorageLayout::new();
            let _ = storage.ensure_dirs();
            app.manage(provider::ProviderState::new());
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
            get_diagnostics,
            get_provider_status,
            set_provider,
            send_message,
            cancel_provider,
            set_window_position,
            toggle_mini,
            get_screen_size_cmd,
            get_window_position,
        ])
        .run(tauri::generate_context!())
        .expect("error while running pointer panel");
}
