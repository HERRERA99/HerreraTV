// SPDX-License-Identifier: GPL-3.0-or-later
//! Desktop entry point. Provider secrets and native playback remain on the Rust side.
#[cfg(windows)]
mod catalog;
#[cfg(windows)]
mod player;
#[cfg(windows)]
mod storage;
#[cfg(windows)]
mod torrent;

#[tauri::command]
fn app_info() -> htv_api::AppInfo {
    htv_api::app_info()
}

/// Builds and runs the desktop application.
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder
        .setup(|app| {
            use tauri::Manager;
            let path = app.path().app_local_data_dir()?.join("library.sqlite3");
            // Video is drawn by a native surface behind the page. The page paints its own
            // background everywhere except in the player.
            if let Some(window) = app.get_webview_window("main") {
                window.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)))?;
            }
            app.manage(catalog::Library::new(&path));
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            catalog::accounts,
            catalog::activate,
            catalog::connect,
            catalog::inspect_addon,
            catalog::streams::addon_choices,
            catalog::streams::check_link,
            catalog::streams::search_cinemeta,
            catalog::pick_playlist,
            catalog::remove,
            catalog::subscription,
            catalog::browse,
            catalog::facets,
            catalog::recommend,
            catalog::similar,
            catalog::variants,
            catalog::refresh_guide,
            catalog::on_air,
            catalog::schedule,
            catalog::timetable,
            catalog::guide_channels,
            catalog::link_guide,
            catalog::watched,
            catalog::dismiss,
            catalog::clear_history,
            catalog::save_tracks,
            catalog::probe,
            catalog::open_link,
            catalog::category_rows,
            catalog::title_info,
            catalog::favorite,
            catalog::progress,
            catalog::play,
            player::control
        ])
        .on_window_event(|_, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                player::stop();
            }
        });
    #[cfg(not(windows))]
    let builder = builder.invoke_handler(tauri::generate_handler![app_info]);
    if let Err(error) = builder.run(tauri::generate_context!()) {
        #[allow(clippy::print_stderr)]
        {
            eprintln!("HerreraTV failed to start: {error}");
        }
        std::process::exit(1);
    }
}
