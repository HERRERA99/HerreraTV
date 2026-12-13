# ADR-0006 · Independent clients

Accepted · Revised 2026-12-13

Target Windows 11 x64 first. The desktop client reads sources and plays them directly.
Its process may close without interrupting other devices. Each installation owns its
local library and session. A provider may limit concurrent streams across devices.

After desktop 1.0, evaluate Kotlin, Compose and Media3 on Google TV, then Android mobile.
Share Android playback while designing for remote focus and touch separately. Keep
`htv-core` and `htv-api` portable and test them on Linux. Measure the cost of a Rust bridge
before committing Android to one.

TV setup may expose a short-lived URL and QR code on explicit request. Require a protected
channel, single-use pairing, on-screen confirmation and expiry. Keep credentials out of
QR codes, history and logs. Close setup on success or cancellation. Validate feasibility
on hardware before shipping. Desktop has no setup listener.
