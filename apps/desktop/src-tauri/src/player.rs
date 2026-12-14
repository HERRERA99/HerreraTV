// SPDX-License-Identifier: GPL-3.0-or-later
use htv_player::{Options, Player, Status};
use std::sync::{LazyLock, Mutex};
use tauri::WebviewWindow;
use tokio::sync::watch;
use tokio_util::sync::CancellationToken;

// Only a single playback window is supported. Late cleanup, property polls
// and slider updates must never affect a newer media session.
static PLAYER: Mutex<Option<(u32, Player)>> = Mutex::new(None);

// Resolution may outlive the page when an add-on is slow.
static CURRENT: Mutex<Option<(u32, CancellationToken)>> = Mutex::new(None);

// Follows `CURRENT`. Background transfers wait for playback to end.
static PLAYING: LazyLock<watch::Sender<bool>> = LazyLock::new(|| watch::Sender::new(false));

pub(super) fn reserve(session: u32) -> Result<CancellationToken, &'static str> {
    let token = CancellationToken::new();
    let mut current = CURRENT.lock().map_err(|_| "player")?;
    if let Some((_, old)) = current.replace((session, token.clone())) {
        old.cancel();
    }
    PLAYING.send_replace(true);
    Ok(token)
}

fn cancel(id: Option<u32>) {
    if let Ok(mut current) = CURRENT.lock()
        && let Some((_, token)) = current.take_if(|(session, _)| id.is_none_or(|v| v == *session))
    {
        token.cancel();
        PLAYING.send_replace(false);
    }
}

/// Tells when playback starts and ends.
pub(super) fn playing() -> watch::Receiver<bool> {
    PLAYING.subscribe()
}

/// A session is open or about to open.
pub(super) fn active() -> bool {
    CURRENT.lock().is_ok_and(|current| current.is_some())
}

pub(super) fn open(
    window: &WebviewWindow,
    session: u32,
    urls: Vec<String>,
    options: Options,
) -> Result<(), &'static str> {
    let current = CURRENT.lock().map_err(|_| "player")?;
    if current.as_ref().map(|(id, _)| *id) != Some(session) {
        return Err("stopped");
    }
    let parent = window.hwnd().map_err(|_| "window")?.0 as isize;
    let mut slot = PLAYER.lock().map_err(|_| "player")?;
    let player = Player::open(parent, urls, options)?;
    *slot = Some((session, player));
    Ok(())
}

pub(super) fn stop() {
    cancel(None);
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
    if matches!(action, "exit" | "stop") {
        cancel(Some(session));
    }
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
