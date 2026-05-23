mod accessibility;
mod agent;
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
mod suggestion;
mod window;

use accessibility::commands::{
    check_accessibility_trusted, get_frontmost_pid, get_selected_text_cmd,
    get_selection_bounds_cmd, replace_selected_text_cmd, start_accessibility_monitoring,
    stop_accessibility_monitoring,
};

use commands::{
    cancel_provider, capture_context, capture_region, check_mtime, clear_history,
    delete_credential, get_credential_status, get_cursor_position_cmd, get_diagnostics,
    get_home_dir, get_masked_credential, get_provider_models, get_provider_status,
    initialize_app, list_sessions, open_system_settings, ping_provider, read_file, redact_text,
    replay_last_session, send_message, set_credential, set_model, set_provider, start_session,
};

use suggestion::commands::{execute_suggestion, handle_text_selection};

use window::{
    create_bot_window, create_main_window, create_setup_window, focus_main_panel, get_screen_size_cmd,
    get_window_position, set_window_position, toggle_bot, toggle_mini, LaunchOptions,
};

pub fn run() {
    use tauri::Manager;
    let launch_options = LaunchOptions::from_env_args();

    tauri::Builder::default()
        .setup(move |app| {
            let storage = storage::StorageLayout::new();
            let _ = storage.ensure_dirs();
            app.manage(provider::ProviderState::new());
            app.manage(accessibility::commands::AccessibilityState::new());
            create_main_window(app, launch_options)?;
            let _ = create_bot_window(app);
            // Show setup wizard on first launch if accessibility not trusted
            if !accessibility::macos::trusted_impl() {
                let _ = create_setup_window(app);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            // Legacy
            check_mtime, read_file, get_home_dir,
            // App init
            initialize_app, redact_text,
            // Session
            start_session, replay_last_session, list_sessions, clear_history,
            // Context
            capture_context, capture_region, get_cursor_position_cmd,
            // Diagnostics
            get_diagnostics,
            // Provider
            get_provider_status, set_provider, send_message, cancel_provider,
            // Credentials
            get_credential_status, set_credential, delete_credential, get_masked_credential,
            // Models
            get_provider_models, set_model, ping_provider,
            // System
            open_system_settings,
            // Window
            set_window_position, toggle_mini, get_screen_size_cmd, get_window_position,
            toggle_bot, focus_main_panel,
            // Accessibility
            get_frontmost_pid, get_selected_text_cmd, get_selection_bounds_cmd,
            replace_selected_text_cmd, check_accessibility_trusted,
            start_accessibility_monitoring, stop_accessibility_monitoring,
            // Suggestion
            handle_text_selection, execute_suggestion,
        ])
        .run(tauri::generate_context!())
        .expect("error while running pointer panel");
}
