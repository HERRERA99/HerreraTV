// SPDX-License-Identifier: GPL-3.0-or-later
//! Application layer of HerreraTV: the commands, queries and events every client uses
//! (desktop UI, phone remote, Telegram bot). See ADR-0008.

use serde::Serialize;

/// Basic information about the running application.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppInfo {
    /// Application name.
    pub name: String,
    /// Application version (`MAJOR.MINOR.PATCH`).
    pub version: String,
}

/// Query: returns the application name and version.
#[must_use]
pub fn app_info() -> AppInfo {
    AppInfo {
        name: htv_core::APP_NAME.to_owned(),
        version: htv_core::VERSION.to_owned(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn app_info_uses_core_values() {
        let info = app_info();
        assert_eq!(info.name, "HerreraTV");
        assert_eq!(info.version, htv_core::VERSION);
    }

    #[test]
    fn app_info_serializes_in_camel_case() {
        let json = serde_json::to_value(app_info()).unwrap();
        assert_eq!(json["name"], "HerreraTV");
        assert!(json.get("version").is_some());
    }
}
