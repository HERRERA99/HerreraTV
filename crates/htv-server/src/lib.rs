// SPDX-License-Identifier: GPL-3.0-or-later
//! Local HTTP server of HerreraTV: the `/api/v1` API, stream hub outputs and the DLNA
//! media server.

#[cfg(test)]
mod tests {
    #[test]
    fn crate_builds() {
        assert!(!env!("CARGO_PKG_NAME").is_empty());
    }
}
