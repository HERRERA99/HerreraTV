// SPDX-License-Identifier: GPL-3.0-or-later
//! DLNA control point: renderer discovery (SSDP) and playback control (UPnP AVTransport
//! and RenderingControl). See ADR-0005.

#[cfg(test)]
mod tests {
    #[test]
    fn crate_builds() {
        assert!(!env!("CARGO_PKG_NAME").is_empty());
    }
}
