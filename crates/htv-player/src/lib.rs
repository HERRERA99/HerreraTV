//! Windows embedded player. See ADR-0002.
#[cfg(windows)]
mod failover;
#[cfg(windows)]
#[allow(unsafe_code)]
mod native;
#[cfg(windows)]
mod playback;
#[cfg(windows)]
mod probe;
#[cfg(windows)]
pub use playback::{Options, Player, Status};
#[cfg(windows)]
pub use probe::{Details, probe};
