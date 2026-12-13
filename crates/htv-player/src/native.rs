// SPDX-License-Identifier: GPL-3.0-or-later
//! Native handles are created, polled and destroyed on one worker thread.
use crate::playback::Result;
use libloading::os::windows::{
    LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR, LOAD_LIBRARY_SEARCH_SYSTEM32, Library,
};
use std::{
    ffi::{CStr, CString, c_char, c_void},
    path::PathBuf,
    ptr,
};
use windows_sys::Win32::{Foundation::RECT, UI::WindowsAndMessaging::*};

type Handle = *mut c_void;
type Command = unsafe extern "C" fn(Handle, *const *const c_char) -> i32;
type Get = unsafe extern "C" fn(Handle, *const c_char) -> *mut c_char;
const FAILED: &str = "player";

#[repr(C)]
struct Event {
    id: i32,
    _error: i32,
    _reply: u64,
    data: Handle,
}

fn library_path() -> Result<PathBuf> {
    #[cfg(debug_assertions)]
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../vendor/mpv/libmpv-2.dll");
    #[cfg(not(debug_assertions))]
    let path = std::env::current_exe()
        .map_err(|_| "runtime")?
        .with_file_name("libmpv-2.dll");
    path.canonicalize().map_err(|_| "runtime")
}

fn string(s: &str) -> Result<CString> {
    CString::new(s).map_err(|_| FAILED)
}

pub(super) struct Native {
    parent: Handle,
    surface: Handle,
    client: Handle,
    destroy: unsafe extern "C" fn(Handle),
    command: Command,
    get: Get,
    free: unsafe extern "C" fn(Handle),
    wait: unsafe extern "C" fn(Handle, f64) -> *const Event,
    _library: Library,
    size: (i32, i32),
}

impl Native {
    /// Without a parent window the client only reads the file, with no picture or sound.
    pub(super) fn open(
        parent: Option<isize>,
        source: &str,
        options: &[(&str, &str)],
    ) -> Result<Self> {
        // SAFETY: pinned x64 mpv client ABI, absolute local library. Resolve every
        // symbol before creating handles and retain the module until after teardown.
        unsafe {
            let library = Library::load_with_flags(
                library_path()?,
                LOAD_LIBRARY_SEARCH_DLL_LOAD_DIR | LOAD_LIBRARY_SEARCH_SYSTEM32,
            )
            .map_err(|_| "runtime")?;
            macro_rules! sym {
                ($name:literal,$ty:ty) => {
                    *library.get::<$ty>($name).map_err(|_| "runtime")?
                };
            }
            let create = sym!(b"mpv_create", unsafe extern "C" fn() -> Handle);
            let init = sym!(b"mpv_initialize", unsafe extern "C" fn(Handle) -> i32);
            let set = sym!(
                b"mpv_set_option_string",
                unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> i32
            );
            let mut player = Self {
                parent: parent.unwrap_or_default() as Handle,
                surface: ptr::null_mut(),
                client: ptr::null_mut(),
                destroy: sym!(b"mpv_terminate_destroy", unsafe extern "C" fn(Handle)),
                get: sym!(b"mpv_get_property_string", Get),
                free: sym!(b"mpv_free", unsafe extern "C" fn(Handle)),
                command: sym!(b"mpv_command", Command),
                wait: sym!(
                    b"mpv_wait_event",
                    unsafe extern "C" fn(Handle, f64) -> *const Event
                ),
                _library: library,
                size: (0, 0),
            };
            if parent.is_some() {
                player.surface = CreateWindowExW(
                    WS_EX_NOACTIVATE,
                    windows_sys::w!("STATIC"),
                    ptr::null(),
                    // No WS_CLIPSIBLINGS: it would clip the video away under the webview.
                    WS_CHILD | WS_CLIPCHILDREN | WS_DISABLED,
                    0,
                    0,
                    1,
                    1,
                    player.parent,
                    ptr::null_mut(),
                    ptr::null_mut(),
                    ptr::null(),
                );
                if player.surface.is_null() {
                    return Err("window");
                }
                player.pump()?;
            }
            player.client = create();
            if player.client.is_null() {
                return Err(FAILED);
            }
            let wid = (player.surface as isize).to_string();
            let output: &[(&str, &str)] = if parent.is_some() {
                &[
                    ("wid", &wid),
                    ("vo", "gpu-next"),
                    ("gpu-api", "d3d11"),
                    ("hwdec", "auto-safe"),
                ]
            } else {
                &[("vo", "null"), ("ao", "null"), ("pause", "yes")]
            };
            let common = [
                ("config", "no"),
                ("load-scripts", "no"),
                ("input-default-bindings", "no"),
                ("ytdl", "no"),
                ("terminal", "no"),
                ("osc", "no"),
                ("osd-level", "0"),
                ("tls-verify", "yes"),
                (
                    "user-agent",
                    concat!("HerreraTV/", env!("CARGO_PKG_VERSION")),
                ),
                ("title", "HerreraTV"),
                ("audio-client-name", "HerreraTV"),
            ];
            for (key, value) in common.iter().chain(output).chain(options) {
                if set(
                    player.client,
                    string(key)?.as_ptr(),
                    string(value)?.as_ptr(),
                ) < 0
                {
                    return Err(FAILED);
                }
            }
            if init(player.client) < 0 {
                return Err(FAILED);
            }
            player.run(&["loadfile", source])?;
            Ok(player)
        }
    }

    pub(super) fn run(&self, args: &[&str]) -> Result<()> {
        let strings = args
            .iter()
            .map(|arg| string(arg))
            .collect::<Result<Vec<_>>>()?;
        let mut argv: Vec<_> = strings.iter().map(|arg| arg.as_ptr()).collect();
        argv.push(ptr::null());
        // SAFETY: mpv_command consumes a null-terminated vector synchronously.
        if unsafe { (self.command)(self.client, argv.as_ptr()) } < 0 {
            return Err("action");
        }
        Ok(())
    }

    pub(super) fn property(&self, name: &str) -> String {
        let Ok(key) = string(name) else {
            return String::new();
        };
        // SAFETY: mpv allocates a terminated string or returns null. Copy before freeing.
        unsafe {
            let value = (self.get)(self.client, key.as_ptr());
            if value.is_null() {
                return String::new();
            }
            let result = CStr::from_ptr(value).to_string_lossy().into_owned();
            (self.free)(value.cast());
            result
        }
    }

    /// Drain pending events. Returns why the file ended and whether one finished loading.
    pub(super) fn events(&self) -> (Option<i32>, bool) {
        let mut loaded = false;
        // SAFETY: mpv event and payload remain valid until the next wait_event.
        // END_FILE's first member is mpv_end_file_reason (32-bit C enum).
        unsafe {
            while let Some(event) = (self.wait)(self.client, 0.).as_ref() {
                match event.id {
                    0 => break,
                    8 => loaded = true,
                    7 if !event.data.is_null() => {
                        let reason = *event.data.cast::<i32>();
                        if reason != 5 {
                            return (Some(reason), loaded);
                        } // Ignore internal playlist redirects.
                    }
                    _ => {}
                }
            }
        }
        (None, loaded)
    }

    /// Fill the parent's client area, behind the transparent webview that draws the controls.
    /// The surface is disabled, so every pointer and key event belongs to the webview.
    pub(super) fn pump(&mut self) -> Result<()> {
        // SAFETY: dispatch only messages from the owning worker's queue. Win32
        // fills the local RECT before it is read. The surface belongs to this worker.
        unsafe {
            let mut msg = MSG::default();
            while PeekMessageW(&mut msg, ptr::null_mut(), 0, 0, PM_REMOVE) != 0 {
                TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }
            let mut client = RECT::default();
            if GetClientRect(self.parent, &mut client) == 0 {
                return Err("window");
            }
            let size = (client.right, client.bottom);
            // A minimized window reports an empty area. Keep the last surface.
            if size == self.size || size.0 < 1 || size.1 < 1 {
                return Ok(());
            }
            if SetWindowPos(
                self.surface,
                HWND_BOTTOM,
                0,
                0,
                size.0,
                size.1,
                SWP_SHOWWINDOW | SWP_NOACTIVATE,
            ) == 0
            {
                return Err("window");
            }
            self.size = size;
        }
        Ok(())
    }
}

impl Drop for Native {
    fn drop(&mut self) {
        // SAFETY: sole owner, release in reverse order, including partial initialization.
        unsafe {
            if !self.surface.is_null() {
                ShowWindow(self.surface, SW_HIDE);
            }
            if !self.client.is_null() {
                (self.destroy)(self.client)
            }
            if !self.surface.is_null() {
                DestroyWindow(self.surface);
            }
        }
    }
}
