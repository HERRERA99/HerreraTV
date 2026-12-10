// SPDX-License-Identifier: GPL-3.0-or-later

//! HerreraTV desktop entry point.

// Hide the console window in release builds on Windows.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    herreratv_lib::run();
}
