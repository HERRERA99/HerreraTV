// SPDX-License-Identifier: GPL-3.0-or-later
//! Stream hub: one upstream connection per channel, fanned out to every local consumer,
//! with reconnection and remuxing. See ADR-0007.

#[cfg(test)]
mod tests {
    #[test]
    fn crate_builds() {
        assert!(!env!("CARGO_PKG_NAME").is_empty());
    }
}
