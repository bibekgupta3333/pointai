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

use suggestion::commands::{execute_suggestion, get_suggestion_data, handle_text_selection, trigger_selection_via_clipboard, SuggestionState};

use window::{
    create_bot_window, create_main_window, create_setup_window, focus_main_panel, get_screen_size_cmd,
    get_window_position, set_window_position, show_bot, toggle_bot, toggle_mini, LaunchOptions,
};

pub fn run() {
    use tauri::Emitter;
    use tauri::Manager;
    use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
    let launch_options = LaunchOptions::from_env_args();

    tauri::Builder::default()
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        eprintln!("[pointer] hotkey: Option+Space pressed");
                        // Set cooldown to prevent polling from firing duplicate events
                        let state: tauri::State<accessibility::commands::AccessibilityState> = app.state();
                        state.provider.set_hotkey_cooldown();
                        // Emit only to the main window to avoid duplicate invocation
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.emit("pointer://hotkey-triggered", ());
                        }
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let storage = storage::StorageLayout::new();
            let _ = storage.ensure_dirs();
            app.manage(provider::ProviderState::new());
            app.manage(accessibility::commands::AccessibilityState::new());
            app.manage(SuggestionState::new());
            create_main_window(app, launch_options)?;
            if let Err(e) = create_bot_window(app) {
                eprintln!("[pointer] BOT create failed: {}", e);
            }

            // Register Option+Space global hotkey
            let shortcut = Shortcut::new(Some(Modifiers::ALT), Code::Space);
            match app.global_shortcut().register(shortcut) {
                Ok(_) => eprintln!("[pointer] hotkey Option+Space registered"),
                Err(e) => eprintln!("[pointer] hotkey registration failed: {}", e),
            }

            // Start accessibility monitoring for suggestion popup (always — handles permissions gracefully)
            let trusted = accessibility::macos::trusted_impl();
            eprintln!("[pointer] accessibility trusted: {}", trusted);
            let handle = app.handle().clone();
            let state: tauri::State<'_, accessibility::commands::AccessibilityState> =
                app.state();
            let _ = accessibility::commands::start_accessibility_monitoring(handle, state);

            // Show setup wizard if accessibility not trusted
            if !trusted {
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
            toggle_bot, focus_main_panel, show_bot,
            // Accessibility
            get_frontmost_pid, get_selected_text_cmd, get_selection_bounds_cmd,
            replace_selected_text_cmd, check_accessibility_trusted,
            start_accessibility_monitoring, stop_accessibility_monitoring,
            // Suggestion
            handle_text_selection, trigger_selection_via_clipboard, get_suggestion_data, execute_suggestion,
        ])
        .run(tauri::generate_context!())
        .expect("error while running pointer panel");
}
