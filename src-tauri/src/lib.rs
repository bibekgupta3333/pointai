mod commands;
mod error;
mod events;
mod paths;
mod security;
mod settings;
mod storage;
mod window;

use commands::{check_mtime, get_home_dir, initialize_app, read_file, redact_text};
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
        ])
        .run(tauri::generate_context!())
        .expect("error while running pointer panel");
}
