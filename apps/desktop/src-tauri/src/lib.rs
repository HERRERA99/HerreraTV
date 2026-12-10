// SPDX-License-Identifier: GPL-3.0-or-later

//! HerreraTV desktop shell: Tauri setup and the IPC adapter over `htv-api`.
//!
//! The UI never calls the core directly: every command here is a thin wrapper around an
//! `htv-api` command or query (ADR-0008).

/// Tauri IPC adapter: one command per `htv-api` operation.
mod commands {
    /// Returns the application name and version.
    #[tauri::command]
    pub(crate) fn app_info() -> htv_api::AppInfo {
        htv_api::app_info()
    }
}

/// Builds and runs the desktop application.
pub fn run() {
    let result = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![commands::app_info])
        .run(tauri::generate_context!());

    if let Err(error) = result {
        // Logging (SYS-08) is not set up yet; stderr is the only channel available.
        #[allow(clippy::print_stderr)]
        {
            eprintln!("HerreraTV failed to start: {error}");
        }
        std::process::exit(1);
    }
}
