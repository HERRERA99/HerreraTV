# ADR-0008 · Local application layer

Accepted · Revised 2026-12-13

The desktop view invokes typed Tauri commands. Shell adapters pass queries and commands
to `htv-api`, which uses `htv-core` for portable rules. The shell supplies platform services
such as playback and credential storage. No network listener is required.

Today `app_info` returns the name and version. Future requests should address source and
media IDs. Validate inputs in Rust, return structured errors, redact provider locations,
and identify playback events by session so late events cannot override a new selection.
Test serialized payloads and keep platform-specific types out of the portable crates.
