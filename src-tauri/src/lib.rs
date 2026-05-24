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
mod voice;
mod window;

use accessibility::commands::{
    check_accessibility_trusted, get_frontmost_pid, get_selected_text_cmd,
    get_selection_bounds_cmd, replace_selected_text_cmd, start_accessibility_monitoring,
    stop_accessibility_monitoring,
};

use agent::approval::ApprovalState;

use commands::{
    approve_tool, cancel_provider, capture_context, capture_region, capture_region_centered,
    check_mtime, clear_history, delete_credential, deny_tool, export_session_html,
    get_credential_status, get_cursor_position_cmd, get_diagnostics,
    get_home_dir, get_masked_credential, get_provider_health, get_provider_models,
    get_provider_status, get_settings, initialize_app, is_keychain_available, is_speaking,
    list_sessions, open_system_settings, ping_provider, read_file, redact_text,
    replay_last_session, send_message, set_credential, set_model, set_provider, speak_text,
    start_session, stop_speaking, transcribe_audio, truncate_session, update_settings,
};

use suggestion::commands::{execute_suggestion, get_suggestion_data, handle_text_selection, trigger_selection_via_clipboard, SuggestionState};

use window::{
    create_bot_window, create_main_window, create_setup_window, ensure_visible, focus_main_panel,
    get_screen_size_cmd, get_window_position, get_window_visibility, hide_bot, save_window_state,
    set_window_position, show_bot, toggle_bot, toggle_mini, LaunchOptions,
};

pub fn run() {
    use tauri::Emitter;
    use tauri::Manager;
    use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
    let launch_options = LaunchOptions::from_env_args();
    eprintln!("[pointer] app: launch_options=({}, {})", launch_options.x, launch_options.y);

    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, _shortcut, event| {
                    if event.state == ShortcutState::Pressed {
                        eprintln!("[pointer] hotkey: Option+Space pressed");
                        let state: tauri::State<accessibility::commands::AccessibilityState> = app.state();
                        state.provider.set_hotkey_cooldown();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.emit("pointer://hotkey-triggered", ());
                            eprintln!("[pointer] hotkey: emitted to main window");
                        } else {
                            eprintln!("[pointer] hotkey: main window not found");
                        }
                    }
                })
                .build(),
        )
        .setup(move |app| {
            eprintln!("[pointer] setup: starting");
            let storage = storage::StorageLayout::new();
            match storage.ensure_dirs() {
                Ok(_) => eprintln!("[pointer] setup: storage dirs ready at {:?}", storage.root()),
                Err(e) => eprintln!("[pointer] setup: storage dirs create failed: {}", e),
            }
            app.manage(provider::ProviderState::new());
            app.manage(accessibility::commands::AccessibilityState::new());
            app.manage(SuggestionState::new());
            app.manage(ApprovalState::new());
            eprintln!("[pointer] setup: managed state created");

            match create_main_window(app, launch_options) {
                Ok(_) => eprintln!("[pointer] setup: main window created"),
                Err(e) => eprintln!("[pointer] setup: main window create failed: {}", e),
            }
            match create_bot_window(app) {
                Ok(_) => eprintln!("[pointer] setup: bot window created"),
                Err(e) => eprintln!("[pointer] setup: BOT create failed: {}", e),
            }

            let shortcut = Shortcut::new(Some(Modifiers::ALT), Code::Space);
            match app.global_shortcut().register(shortcut) {
                Ok(_) => eprintln!("[pointer] setup: hotkey Option+Space registered"),
                Err(e) => eprintln!("[pointer] setup: hotkey registration failed: {}", e),
            }

            let trusted = accessibility::macos::trusted_impl();
            eprintln!("[pointer] setup: accessibility trusted={}", trusted);
            let handle = app.handle().clone();
            let state: tauri::State<'_, accessibility::commands::AccessibilityState> =
                app.state();
            match accessibility::commands::start_accessibility_monitoring(handle, state) {
                Ok(_) => eprintln!("[pointer] setup: monitoring started"),
                Err(e) => eprintln!("[pointer] setup: monitoring start failed: {}", e),
            }

            if !trusted {
                match create_setup_window(app) {
                    Ok(_) => eprintln!("[pointer] setup: setup wizard window created"),
                    Err(e) => eprintln!("[pointer] setup: setup wizard create failed: {}", e),
                }
            }
            eprintln!("[pointer] setup: complete");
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
            capture_context, capture_region, capture_region_centered, get_cursor_position_cmd,
            // Diagnostics
            get_diagnostics,
            // Provider
            get_provider_status, set_provider, send_message, cancel_provider,
            // Settings
            get_settings, update_settings,
            // Tool approval
            approve_tool, deny_tool,
            // Credentials
            get_credential_status, is_keychain_available, set_credential, delete_credential, get_masked_credential,
            // Models
            get_provider_models, set_model, ping_provider,
            // Health
            get_provider_health,
            // Voice
            speak_text, stop_speaking, is_speaking, transcribe_audio,
            // Session export
            export_session_html, truncate_session,
            // System
            open_system_settings,
            // Window
            set_window_position, toggle_mini, get_screen_size_cmd, get_window_position,
            toggle_bot, focus_main_panel, show_bot, hide_bot, save_window_state,
            ensure_visible, get_window_visibility,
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
