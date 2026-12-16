// SPDX-License-Identifier: GPL-3.0-or-later
//! Why phones and TVs may not reach HerreraTV: a network marked as public, or a Windows
//! Firewall rule that blocks the application. Both fail without a word on the other side.
//!
//! Reading needs no permission. Changing anything happens only when the viewer presses the
//! button, in a PowerShell window that Windows asks to elevate (UAC), so the viewer confirms it
//! a second time.
use serde::{Deserialize, Deserializer, Serialize};
use std::{path::Path, process::Stdio, time::Duration};
use tokio::process::Command;

type Result<T> = std::result::Result<T, &'static str>;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// PowerShell gives one object instead of a list of one.
fn many<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> std::result::Result<Vec<T>, D::Error> {
    #[derive(Deserialize)]
    #[serde(untagged)]
    enum Many<T> {
        List(Vec<T>),
        One(T),
    }
    Ok(match Option::<Many<T>>::deserialize(deserializer)? {
        Some(Many::List(list)) => list,
        Some(Many::One(one)) => vec![one],
        None => Vec::new(),
    })
}

/// A connected network and how Windows treats it.
#[derive(Clone, Debug, Deserialize, PartialEq)]
struct Profile {
    /// Adapter, such as `Wi-Fi`.
    alias: String,
    /// Network, such as the Wi-Fi name.
    name: String,
    /// `Public`, `Private` or `DomainAuthenticated`.
    category: String,
    index: u32,
}

/// An enabled inbound firewall rule for HerreraTV.
#[derive(Clone, Debug, Deserialize, PartialEq)]
struct Rule {
    id: String,
    name: String,
    /// `Allow` or `Block`.
    action: String,
    /// `Any`, or some of `Domain`, `Private` and `Public` separated by commas.
    profile: String,
}

#[derive(Debug, Default, Deserialize, PartialEq)]
struct Report {
    #[serde(default, deserialize_with = "many")]
    profiles: Vec<Profile>,
    #[serde(default, deserialize_with = "many")]
    rules: Vec<Rule>,
}

/// A change the viewer can ask for.
#[derive(Clone, Copy, Debug, Deserialize, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub(super) enum Fix {
    /// Mark the public networks as private.
    Private,
    /// Remove the rules that block HerreraTV.
    Unblock,
    /// Allow HerreraTV on private networks.
    Allow,
}

/// What the page shows.
#[derive(Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct Health {
    /// Windows answered. Without it nothing else is known.
    checked: bool,
    /// Connected networks marked as public.
    public: Vec<String>,
    /// Names of the rules that block HerreraTV.
    blocked: Vec<String>,
    /// A rule lets HerreraTV receive connections on private networks.
    allowed: bool,
    /// What would solve it.
    fixes: Vec<Fix>,
}

fn applies(rule: &Rule, category: &str) -> bool {
    let category = if category == "DomainAuthenticated" {
        "Domain"
    } else {
        category
    };
    rule.profile
        .split(',')
        .map(str::trim)
        .any(|p| p == "Any" || p == category)
}

fn assess(report: &Report) -> Health {
    let public: Vec<String> = report
        .profiles
        .iter()
        .filter(|p| p.category == "Public")
        .map(|p| {
            if p.name.is_empty() || p.name == p.alias {
                p.alias.clone()
            } else {
                format!("{} ({})", p.name, p.alias)
            }
        })
        .collect();
    let blocked: Vec<String> = report
        .rules
        .iter()
        .filter(|r| r.action == "Block")
        .map(|r| r.name.clone())
        .collect();
    let allowed = report
        .rules
        .iter()
        .any(|r| r.action == "Allow" && applies(r, "Private"));
    let mut fixes = Vec::new();
    if !public.is_empty() {
        fixes.push(Fix::Private);
    }
    if !blocked.is_empty() {
        fixes.push(Fix::Unblock);
    }
    if !allowed {
        fixes.push(Fix::Allow);
    }
    Health {
        checked: true,
        public,
        blocked,
        allowed,
        fixes,
    }
}

/// A PowerShell string that stays one argument whatever it holds.
fn quote(text: &str) -> String {
    format!("'{}'", text.replace('\'', "''"))
}

/// What reads the state. It changes nothing.
fn inspection(program: &Path) -> String {
    let program = quote(&program.to_string_lossy());
    format!(
        "$ErrorActionPreference = 'SilentlyContinue'\n\
         $exe = {program}\n\
         $profiles = @(Get-NetConnectionProfile | ForEach-Object {{ @{{ alias = [string]$_.InterfaceAlias; name = [string]$_.Name; category = [string]$_.NetworkCategory; index = [int]$_.InterfaceIndex }} }})\n\
         $found = @(Get-NetFirewallApplicationFilter -Program $exe | Get-NetFirewallRule) + @(Get-NetFirewallRule -DisplayName '*HerreraTV*')\n\
         $rules = @($found | Where-Object {{ $_ -and $_.Enabled -eq 'True' -and $_.Direction -eq 'Inbound' }} | Sort-Object -Property Name -Unique | ForEach-Object {{ @{{ id = [string]$_.Name; name = [string]$_.DisplayName; action = [string]$_.Action; profile = [string]$_.Profile }} }})\n\
         @{{ profiles = $profiles; rules = $rules }} | ConvertTo-Json -Depth 4 -Compress"
    )
}

/// What applies the chosen changes, as an administrator.
fn repair(program: &Path, report: &Report, fixes: &[Fix]) -> String {
    let exe = quote(&program.to_string_lossy());
    let mut lines = vec!["$ErrorActionPreference = 'Stop'".to_owned()];
    if fixes.contains(&Fix::Private) {
        for profile in report.profiles.iter().filter(|p| p.category == "Public") {
            lines.push(format!(
                "Set-NetConnectionProfile -InterfaceIndex {} -NetworkCategory Private",
                profile.index
            ));
        }
    }
    if fixes.contains(&Fix::Unblock) {
        for rule in report.rules.iter().filter(|r| r.action == "Block") {
            lines.push(format!("Remove-NetFirewallRule -Name {}", quote(&rule.id)));
        }
    }
    if fixes.contains(&Fix::Allow) {
        for protocol in ["TCP", "UDP"] {
            lines.push(format!(
                "New-NetFirewallRule -DisplayName 'HerreraTV ({protocol}, redes privadas)' \
                 -Direction Inbound -Action Allow -Profile Private -Protocol {protocol} -Program {exe} | Out-Null"
            ));
        }
    }
    lines.join("\n")
}

/// `-EncodedCommand` takes UTF-16LE in base64, which no quoting can break.
fn encode(script: &str) -> String {
    use base64::Engine;
    let bytes: Vec<u8> = script.encode_utf16().flat_map(u16::to_le_bytes).collect();
    base64::engine::general_purpose::STANDARD.encode(bytes)
}

fn powershell(arguments: &[&str]) -> Command {
    let mut command = Command::new("powershell.exe");
    command
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
        ])
        .args(arguments)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .creation_flags(CREATE_NO_WINDOW);
    command
}

async fn inspect(program: &Path) -> Option<Report> {
    let encoded = encode(&inspection(program));
    let run = powershell(&["-EncodedCommand", &encoded]).output();
    let output = tokio::time::timeout(Duration::from_secs(20), run)
        .await
        .ok()?
        .ok()?;
    serde_json::from_slice(&output.stdout).ok()
}

async fn health() -> Health {
    let Ok(program) = std::env::current_exe() else {
        return Health::default();
    };
    match inspect(&program).await {
        Some(report) => assess(&report),
        None => Health::default(),
    }
}

/// Read whether the network or the firewall stops phones and TVs.
#[tauri::command]
pub(super) async fn network_health() -> Result<Health> {
    Ok(health().await)
}

/// Apply the changes the viewer chose. Windows asks for confirmation first.
#[tauri::command]
pub(super) async fn network_fix(fixes: Vec<Fix>) -> Result<Health> {
    let program = std::env::current_exe().map_err(|_| "internal")?;
    let report = inspect(&program).await.ok_or("firewall")?;
    let script = repair(&program, &report, &fixes);
    // The outer PowerShell has no rights. It asks Windows to start the elevated one, waits and
    // passes on its result. Declining the prompt makes Start-Process fail.
    let elevate = format!(
        "try {{ $p = Start-Process powershell.exe -Verb RunAs -Wait -PassThru -WindowStyle Hidden \
         -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-EncodedCommand','{}'; exit $p.ExitCode }} \
         catch {{ exit 1223 }}",
        encode(&script)
    );
    let status = powershell(&["-Command", &elevate])
        .status()
        .await
        .map_err(|_| "firewall")?;
    match status.code() {
        Some(0) => Ok(health().await),
        // ERROR_CANCELLED: the viewer said no.
        Some(1223) => Err("elevation"),
        _ => Err("firewall"),
    }
}

/// Open the network page of Windows Settings, where the profile is chosen.
#[tauri::command]
pub(super) async fn open_network_settings() -> Result<()> {
    crate::catalog::open_page("ms-settings:network-status").map_err(|_| "settings")
}

#[cfg(test)]
#[allow(clippy::unwrap_used)]
mod tests {
    use super::*;

    fn report(text: &str) -> Report {
        serde_json::from_str(text).unwrap()
    }

    #[test]
    fn a_healthy_computer_needs_nothing() {
        let found = report(
            r#"{"profiles":{"alias":"Wi-Fi","name":"Casa","category":"Private","index":12},
                "rules":[{"id":"TCP Query User{1}","name":"herreratv.exe","action":"Allow","profile":"Private, Public"}]}"#,
        );
        assert_eq!(found.profiles.len(), 1);
        let health = assess(&found);
        assert!(health.checked && health.allowed);
        assert!(health.public.is_empty() && health.blocked.is_empty() && health.fixes.is_empty());
    }

    #[test]
    fn public_networks_and_blocking_rules_are_found() {
        let found = report(
            r#"{"profiles":[{"alias":"Wi-Fi","name":"Casa","category":"Public","index":12},
                            {"alias":"Ethernet","name":"Red 2","category":"Private","index":4}],
                "rules":[{"id":"UDP Query User{9}","name":"herreratv.exe","action":"Block","profile":"Public"},
                         {"id":"TCP Query User{8}","name":"herreratv.exe","action":"Allow","profile":"Public"}]}"#,
        );
        let health = assess(&found);
        assert_eq!(health.public, ["Casa (Wi-Fi)"]);
        assert_eq!(health.blocked, ["herreratv.exe"]);
        assert!(!health.allowed);
        assert_eq!(health.fixes, [Fix::Private, Fix::Unblock, Fix::Allow]);
        assert_eq!(
            assess(&report(r#"{"profiles":[],"rules":null}"#)).fixes,
            [Fix::Allow]
        );
    }

    #[test]
    fn the_repair_does_only_what_was_chosen() {
        let found = report(
            r#"{"profiles":[{"alias":"Wi-Fi","name":"Casa","category":"Public","index":12}],
                "rules":[{"id":"x'y","name":"herreratv.exe","action":"Block","profile":"Any"}]}"#,
        );
        let exe = Path::new(r"C:\Users\Ana O'Neil\AppData\Local\HerreraTV\herreratv.exe");
        let all = repair(exe, &found, &[Fix::Private, Fix::Unblock, Fix::Allow]);
        assert!(
            all.contains("Set-NetConnectionProfile -InterfaceIndex 12 -NetworkCategory Private")
        );
        assert!(all.contains("Remove-NetFirewallRule -Name 'x''y'"));
        assert!(
            all.contains(r"-Program 'C:\Users\Ana O''Neil\AppData\Local\HerreraTV\herreratv.exe'")
        );
        assert!(all.contains("-Profile Private -Protocol UDP"));
        let only = repair(exe, &found, &[Fix::Unblock]);
        assert!(
            !only.contains("Set-NetConnectionProfile") && !only.contains("New-NetFirewallRule")
        );
        assert!(inspection(exe).contains("ConvertTo-Json"));
        assert!(!inspection(exe).contains("Set-") && !inspection(exe).contains("Remove-"));
    }

    #[test]
    fn scripts_travel_encoded() {
        // "a" in UTF-16LE is 61 00.
        assert_eq!(encode("a"), "YQA=");
    }
}
