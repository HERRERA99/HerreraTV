//! Windows embedded player. See ADR-0002.
#[cfg(windows)]
#[allow(unsafe_code)]
mod native;
#[cfg(windows)]
mod playback;
#[cfg(windows)]
pub use playback::{Options, Player, Status};
