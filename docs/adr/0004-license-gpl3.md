# ADR-0004: GPL-3.0-or-later license

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

HerreraTV bundles **libmpv** (GPL-2.0-or-later by default) and **ffmpeg** (GPL builds are the
most complete). Distributing them inside our installers requires a compatible license. The
project also wants forks to remain open source.

## Decision

License HerreraTV under **GPL-3.0-or-later**. Every source file may carry the SPDX header
`SPDX-License-Identifier: GPL-3.0-or-later`. Third-party components and their licenses are
listed in `THIRD_PARTY.md` (created when dependencies are added).

## Alternatives considered

- **MIT / Apache-2.0:** usual in Rust, but would force LGPL-only builds of mpv and ffmpeg or
  not bundling them.

## Consequences

- Bundling GPL libmpv and ffmpeg is allowed, with source availability obligations.
- Contributions are accepted under the same license (inbound = outbound, see CONTRIBUTING).
- Some companies avoid GPL code; acceptable for this project.
