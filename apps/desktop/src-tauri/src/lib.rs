// SPDX-License-Identifier: GPL-3.0-or-later
//! Desktop entry point. Provider secrets and native playback remain on the Rust side.
#[cfg(windows)]
mod cast;
#[cfg(windows)]
mod catalog;
#[cfg(windows)]
mod firewall;
#[cfg(windows)]
mod player;
#[cfg(windows)]
mod remote;
#[cfg(windows)]
mod storage;
#[cfg(windows)]
mod torrent;
#[cfg(windows)]
mod update;

#[tauri::command]
fn app_info() -> htv_api::AppInfo {
    htv_api::app_info()
}

/// Builds and runs the desktop application.
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(windows)]
    let builder = builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(|app| {
            use tauri::Manager;
            let data = app.path().app_local_data_dir()?;
            // Video is drawn by a native surface behind the page. The page paints its own
            // background everywhere except in the player.
            if let Some(window) = app.get_webview_window("main") {
                window.set_background_color(Some(tauri::window::Color(0, 0, 0, 0)))?;
            }
            app.manage(catalog::Library::new(data.join("library.sqlite3")));
            app.manage(update::Updates::new(app.handle(), &data));
            app.manage(remote::Remote::new(app.handle().clone()));
            app.manage(cast::Cast::new(app.handle().clone(), &data));
            // Start before the page asks, without holding the window.
            let app = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let _ = app.state::<catalog::Library>().store().await;
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_info,
            catalog::accounts,
            catalog::list_titles,
            catalog::select_profile,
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
            player::control,
            remote::remote_status,
            remote::remote_results,
            remote::remote_start,
            remote::remote_stop,
            remote::remote_code,
            remote::remote_revoke,
            remote::remote_playing,
            remote::remote_screen,
            cast::cast_status,
            cast::cast_start,
            cast::cast_stop,
            cast::cast_quality,
            firewall::network_health,
            firewall::network_fix,
            firewall::open_network_settings,
            update::update_status,
            update::check_update,
            update::automatic_updates,
            update::install_update,
            update::open_releases
        ])
        .on_window_event(|window, event| {
            if matches!(event, tauri::WindowEvent::CloseRequested { .. }) {
                use tauri::Manager;
                player::stop();
                window.state::<remote::Remote>().stop();
                window.state::<cast::Cast>().stop();
                // Last, because it may install a version and end the process.
                update::closing(window.app_handle());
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
