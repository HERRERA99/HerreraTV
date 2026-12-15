// SPDX-License-Identifier: GPL-3.0-or-later
//! Domain model and local storage for HerreraTV: sources, playlist parsers, library, EPG
//! and search. No UI, no network servers, no Windows-only code.

pub mod dlna;
pub mod guide;
pub mod naming;
pub mod sources;

/// Name of the application, as shown to users.
pub const APP_NAME: &str = "HerreraTV";

/// Version of the HerreraTV core, taken from the workspace version.
pub const VERSION: &str = env!("CARGO_PKG_VERSION");

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn version_is_semver() {
        let parts: Vec<&str> = VERSION.split('.').collect();
        assert_eq!(parts.len(), 3, "version must be MAJOR.MINOR.PATCH");
        assert!(parts.iter().all(|p| p.parse::<u64>().is_ok()));
    }
}
