# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Project specification, feature tracker and architecture decision records.
- Community files: README (English and Spanish), contributing guide, code of conduct,
  security policy, issue and pull request templates.
- GPL-3.0-or-later license.
- ADR-0006 (Windows only), ADR-0007 (stream hub), ADR-0008 (one application API) and
  ADR-0009 (remote access through a VPN, Telegram as a launcher).
- Feature card template and the first cards (PLY-19, HUB-01).

### Changed

- Specification v2:
  - Windows-only target;
  - resource budgets and playback profiles;
  - stream hub;
  - application API for every client;
  - TV stability features;
  - HDR, refresh-rate switching and media keys;
  - home server and Telegram plan;
  - phases reordered (phone remote moved to v0.3; profiles and plugins moved to the
    backlog).
- The `NET-*` feature IDs were renumbered: NET-01 is now the application layer.
- CI runs on Windows, plus a Linux check of the portable crates.
