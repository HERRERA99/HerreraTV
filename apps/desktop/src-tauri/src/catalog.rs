// SPDX-License-Identifier: GPL-3.0-or-later
use crate::{
    player,
    storage::{Account, Entry, Page, Store},
};
use htv_core::sources::{self, Source};
use htv_player::Options;
use std::{
    path::Path,
    sync::{Arc, Mutex},
};
use tauri::{State, WebviewWindow};

type Result<T> = std::result::Result<T, &'static str>;
pub(super) struct Library {
    db: Result<Arc<Store>>,
    // Serialize catalog replacements and deletes, but let reads proceed during downloads.
    writer: Arc<Mutex<()>>,
}
impl Library {
    pub(super) fn new(path: &Path) -> Self {
        Self {
            db: Store::open(path).map(Arc::new),
            writer: Arc::default(),
        }
    }
    fn store(&self) -> Result<Arc<Store>> {
        self.db.clone()
    }
}

async fn background<T: Send + 'static>(
    work: impl FnOnce() -> Result<T> + Send + 'static,
) -> Result<T> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "internal")?
}

#[tauri::command]
pub(super) async fn accounts(state: State<'_, Library>) -> Result<Vec<Account>> {
    let db = state.store()?;
    background(move || db.accounts()).await
}

#[tauri::command]
pub(super) async fn connect(
    state: State<'_, Library>,
    id: Option<i64>,
    name: String,
    source: Option<Source>,
) -> Result<Account> {
    let db = state.store()?;
    let writer = Arc::clone(&state.writer);
    background(move || {
        let _guard = writer.try_lock().map_err(|_| "busy")?;
        let name = name.trim();
        if name.is_empty() || name.chars().count() > 80 {
            return Err("invalid");
        }
        let source = match source {
            Some(s) => s,
            None => db.source(id.ok_or("invalid")?)?,
        };
        let items = sources::load(&source)?;
        db.save(id, name, &source, &items)
    })
    .await
}

#[tauri::command]
pub(super) async fn remove(state: State<'_, Library>, id: i64) -> Result<()> {
    let db = state.store()?;
    let writer = Arc::clone(&state.writer);
    background(move || {
        let _guard = writer.try_lock().map_err(|_| "busy")?;
        db.remove(id)
    })
    .await
}

#[tauri::command]
pub(super) async fn browse(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    category: String,
    query: String,
    offset: u32,
    limit: u32,
) -> Result<Page> {
    let db = state.store()?;
    background(move || db.browse(id, &kind, &category, &query, offset, limit.clamp(1, 100))).await
}

#[tauri::command]
pub(super) async fn episodes(
    state: State<'_, Library>,
    id: i64,
    series: String,
    refresh: bool,
) -> Result<Vec<Entry>> {
    let db = state.store()?;
    let writer = Arc::clone(&state.writer);
    background(move || {
        if !refresh {
            let cached = db.episodes(id, &series)?;
            if !cached.is_empty() {
                return Ok(cached);
            }
        }
        let source = db.source(id)?;
        db.item(id, "series", &series)?;
        let items = sources::episodes(&source, &series)?;
        let _guard = writer.lock().map_err(|_| "database")?;
        let current = db.source(id)?;
        if source.url != current.url
            || source.username != current.username
            || source.password != current.password
        {
            return Err("not_found");
        }
        db.save_episodes(id, &series, &items)
    })
    .await
}

#[tauri::command]
pub(super) async fn favorite(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
    value: bool,
) -> Result<()> {
    let db = state.store()?;
    background(move || db.favorite(id, &kind, &media, value)).await
}

#[tauri::command]
pub(super) async fn progress(
    state: State<'_, Library>,
    id: i64,
    kind: String,
    media: String,
    position: f64,
    duration: f64,
) -> Result<()> {
    let db = state.store()?;
    background(move || db.progress(id, &kind, &media, position, duration)).await
}

#[derive(serde::Deserialize)]
pub(super) struct Request {
    id: i64,
    kind: String,
    media: String,
    session: u32,
    start: f64,
    volume: f64,
    muted: bool,
}

#[tauri::command]
pub(super) fn play(
    window: WebviewWindow,
    state: State<'_, Library>,
    request: Request,
) -> Result<()> {
    let Request {
        id,
        kind,
        media,
        session,
        start,
        volume,
        muted,
    } = request;
    if !matches!(kind.as_str(), "movie" | "episode" | "live") {
        return Err("invalid");
    }
    let item = state.store()?.item(id, &kind, &media)?;
    let options = Options {
        live: kind == "live",
        start,
        volume,
        muted,
    };
    player::open(&window, session, item.url, options)
}

// Windows common dialog only grants a path for a user-selected playlist.
#[tauri::command]
#[allow(unsafe_code)]
pub(super) async fn pick_playlist(window: WebviewWindow) -> Result<Option<String>> {
    use windows_sys::Win32::UI::Controls::Dialogs::*;
    let owner = window.hwnd().map_err(|_| "window")?.0 as isize;
    background(move || {
        let mut path = vec![0u16; 32768];
        let mut dialog = OPENFILENAMEW {
            lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
            hwndOwner: owner as _,
            lpstrFilter: windows_sys::w!("Listas M3U y M3U8\0*.m3u;*.m3u8\0"),
            lpstrFile: path.as_mut_ptr(),
            nMaxFile: path.len() as u32,
            Flags: OFN_FILEMUSTEXIST | OFN_PATHMUSTEXIST | OFN_NOCHANGEDIR | OFN_EXPLORER,
            ..Default::default()
        };
        // SAFETY: the UTF-16 output buffer and filter outlive the modal call.
        if unsafe { GetOpenFileNameW(&mut dialog) } == 0 {
            // SAFETY: read the thread-local result immediately after the common dialog.
            return if unsafe { CommDlgExtendedError() } == 0 {
                Ok(None)
            } else {
                Err("file")
            };
        }
        let end = path.iter().position(|v| *v == 0).ok_or("file")?;
        String::from_utf16(&path[..end])
            .map(Some)
            .map_err(|_| "file")
    })
    .await
}
