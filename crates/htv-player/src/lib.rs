// SPDX-License-Identifier: GPL-3.0-or-later
//! libmpv integration for the HerreraTV desktop app (Windows). See ADR-0002.
//!
//! This crate may contain Windows-only code. Everything else stays portable (ADR-0006).

#[cfg(test)]
mod tests {
    #[test]
    fn crate_builds() {
        assert!(!env!("CARGO_PKG_NAME").is_empty());
    }
}
