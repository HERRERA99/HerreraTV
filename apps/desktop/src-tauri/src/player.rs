// SPDX-License-Identifier: GPL-3.0-or-later
use htv_player::{Options, Player, Status};
use std::sync::Mutex;
use tauri::WebviewWindow;

// Only a single playback window is supported. Late cleanup, property polls
// and slider updates must never affect a newer media session.
static PLAYER: Mutex<Option<(u32, Player)>> = Mutex::new(None);

pub(super) fn open(
    window: &WebviewWindow,
    session: u32,
    urls: Vec<String>,
    options: Options,
) -> Result<(), &'static str> {
    let parent = window.hwnd().map_err(|_| "window")?.0 as isize;
    let mut slot = PLAYER.lock().map_err(|_| "player")?;
    let player = Player::open(parent, urls, options)?;
    *slot = Some((session, player));
    Ok(())
}

pub(super) fn stop() {
    if let Ok(mut slot) = PLAYER.lock() {
        *slot = None;
    }
}

#[tauri::command]
pub(super) fn control(
    window: WebviewWindow,
    session: u32,
    action: &str,
    value: Option<f64>,
) -> Result<Option<Status>, &'static str> {
    let mut slot = PLAYER.lock().map_err(|_| "player")?;
    if action == "exit" {
        if slot.as_ref().is_none_or(|(id, _)| *id == session) {
            *slot = None;
            drop(slot);
            window.set_fullscreen(false).map_err(|_| "window")?;
        }
        return Ok(None);
    }
    let Some((_, player)) = slot.as_ref().filter(|(id, _)| *id == session) else {
        return if action == "stop" {
            Ok(None)
        } else {
            Err("stopped")
        };
    };
    match action {
        "stop" => *slot = None,
        "fullscreen" => {
            drop(slot);
            window
                .set_fullscreen(!window.is_fullscreen().map_err(|_| "window")?)
                .map_err(|_| "window")?;
        }
        "status" => {
            let mut status = player.status()?;
            drop(slot);
            status.fullscreen = window.is_fullscreen().map_err(|_| "window")?;
            return Ok(Some(status));
        }
        _ => player.control(action, value)?,
    }
    Ok(None)
}
