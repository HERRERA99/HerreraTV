// SPDX-License-Identifier: GPL-3.0-or-later
//! Decides when a live source is failing and which one to try next. No I/O here, so the
//! rules can be tested with a simulated clock.

use std::{
    collections::VecDeque,
    time::{Duration, Instant},
};

/// Continuous buffering tolerated when another source is available.
const STALL: Duration = Duration::from_secs(5);
/// Buffering pauses in this window mark the source as unstable.
const WINDOW: Duration = Duration::from_secs(75);
const PAUSES: usize = 3;
/// No data for this long with an almost empty buffer means the picture is about to freeze.
const SILENCE: Duration = Duration::from_millis(2500);
const MARGIN: f64 = 1.5;
/// Pauses while a stream settles are normal.
const SETTLE: Duration = Duration::from_secs(6);
/// Playing this long clears the failures of a source.
const PROVEN: Duration = Duration::from_secs(45);

/// Why the player left a source.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Reason {
    /// The connection failed or ended.
    Lost,
    /// Playback stopped waiting for data.
    Stalled,
    /// Too many pauses in a short time.
    Unstable,
    /// The buffer was about to run out.
    Draining,
    /// The viewer chose another source.
    Chosen,
}

impl Reason {
    pub(crate) fn code(self) -> &'static str {
        match self {
            Self::Lost => "lost",
            Self::Stalled => "stalled",
            Self::Unstable => "unstable",
            Self::Draining => "draining",
            Self::Chosen => "chosen",
        }
    }
}

/// One reading of the stream.
#[derive(Clone, Copy)]
pub(crate) struct Sample {
    pub(crate) playing: bool,
    pub(crate) waiting: bool,
    /// Seconds ready to play.
    pub(crate) buffer: f64,
    /// Timestamp of the newest media received. It moves while data arrives, unlike the speed
    /// reported by mpv, which keeps its last value when a connection goes silent.
    pub(crate) end: Option<f64>,
    /// Bytes ready to play.
    pub(crate) stored: f64,
    /// The player is not asking for data. mpv rests with a full buffer, and also while it
    /// plays what came before a clock restart.
    pub(crate) idle: bool,
}

/// Watches one connection.
pub(crate) struct Health {
    started: Option<Instant>,
    waiting: Option<Instant>,
    /// Last arrival of new media.
    heard: Option<Instant>,
    end: Option<f64>,
    stored: f64,
    /// Longest silence that ended before the buffer did. Segmented streams need it.
    calm: Duration,
    pauses: VecDeque<Instant>,
    total: u32,
}

impl Health {
    pub(crate) fn new() -> Self {
        Self {
            started: None,
            waiting: None,
            heard: None,
            end: None,
            stored: 0.,
            calm: Duration::ZERO,
            pauses: VecDeque::new(),
            total: 0,
        }
    }

    /// Buffering pauses since the source settled.
    pub(crate) fn pauses(&self) -> u32 {
        self.total
    }

    /// Time paused by the viewer says nothing about the source.
    pub(crate) fn rest(&mut self) {
        self.waiting = None;
        self.heard = None;
    }

    /// Nothing has arrived for longer than this source usually takes.
    pub(crate) fn silent(&self, now: Instant) -> bool {
        self.heard
            .is_some_and(|t| now - t >= SILENCE.max(self.calm * 5 / 4))
    }

    /// The source has played long enough to be trusted.
    pub(crate) fn proven(&self, now: Instant) -> bool {
        self.started.is_some_and(|t| now - t >= PROVEN) && self.waiting.is_none()
    }

    /// Returns a reason to leave the source.
    pub(crate) fn check(&mut self, now: Instant, sample: Sample) -> Option<Reason> {
        if sample.playing && self.started.is_none() {
            self.started = Some(now);
        }
        let settled = self.started.is_some_and(|t| now - t >= SETTLE);
        let heard = *self.heard.get_or_insert(now);
        let arrived = match (self.end, sample.end) {
            (Some(before), Some(end)) => end != before,
            // There is no timestamp while the buffer holds a clock restart. Playback only
            // takes bytes away, so more of them means that something arrived.
            _ => sample.stored <= 0. || sample.stored > self.stored,
        } || sample.idle;
        self.end = sample.end;
        self.stored = sample.stored;
        if arrived {
            if self.waiting.is_none() && !sample.waiting {
                self.calm = self.calm.max(now - heard);
            }
            self.heard = Some(now);
        }
        if sample.waiting {
            let since = *self.waiting.get_or_insert_with(|| {
                if settled {
                    self.pauses.push_back(now);
                    self.total += 1;
                }
                now
            });
            while self.pauses.front().is_some_and(|t| now - *t > WINDOW) {
                self.pauses.pop_front();
            }
            if self.pauses.len() >= PAUSES {
                return Some(Reason::Unstable);
            }
            // A frozen picture with a silent connection will not recover by waiting longer.
            let dead = settled && self.silent(now);
            return (dead || self.started.is_some() && now - since >= STALL)
                .then_some(Reason::Stalled);
        }
        self.waiting = None;
        (settled && sample.playing && sample.buffer < MARGIN && self.silent(now))
            .then_some(Reason::Draining)
    }
}

/// Interchangeable sources of a channel, the chosen one first.
pub(crate) struct Sources {
    failures: Vec<u32>,
    current: usize,
    total: u32,
}

impl Sources {
    pub(crate) fn new(count: usize) -> Self {
        Self {
            failures: vec![0; count.max(1)],
            current: 0,
            total: 0,
        }
    }

    pub(crate) fn current(&self) -> usize {
        self.current
    }

    pub(crate) fn failures(&self) -> u32 {
        self.total
    }

    pub(crate) fn choose(&mut self, index: usize) -> bool {
        if index >= self.failures.len() {
            return false;
        }
        self.current = index;
        self.failures[index] = 0;
        self.total = 0;
        true
    }

    pub(crate) fn worked(&mut self) {
        self.failures[self.current] = 0;
        self.total = 0;
    }

    /// Record a failure and move on. Returns how long to wait, or None to give up.
    /// With `rotate` unset it insists on the same source.
    pub(crate) fn failed(&mut self, rotate: bool) -> Option<Duration> {
        self.failures[self.current] += 1;
        self.total += 1;
        let count = if rotate { self.failures.len() } else { 1 };
        let limit = (count as u32 * 2).clamp(4, 10);
        if self.total >= limit {
            return None;
        }
        if count > 1 {
            // Fewest failures first, then the nearest in the list.
            let next = (1..count)
                .map(|step| (self.current + step) % count)
                .min_by_key(|i| self.failures[*i]);
            self.current = next.unwrap_or(self.current);
        }
        Some(match self.failures[self.current] {
            0 => Duration::ZERO,
            n => Duration::from_secs(1 << (n - 1).min(2)),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Without a timestamp or a size the prediction stays off.
    const GOOD: Sample = Sample {
        playing: true,
        waiting: false,
        buffer: 4.,
        end: None,
        stored: 0.,
        idle: false,
    };
    const WAIT: Sample = Sample {
        playing: false,
        waiting: true,
        buffer: 0.,
        end: None,
        stored: 0.,
        idle: false,
    };

    struct Clock {
        health: Health,
        now: Instant,
    }
    impl Clock {
        fn new() -> Self {
            Self {
                health: Health::new(),
                now: Instant::now(),
            }
        }
        /// Feed the sample for some seconds, four times per second.
        fn run(&mut self, seconds: f64, mut sample: impl FnMut(f64) -> Sample) -> Option<Reason> {
            for i in 0..(seconds * 4.) as u32 {
                self.now += Duration::from_millis(250);
                if let Some(reason) = self.health.check(self.now, sample(f64::from(i) / 4.)) {
                    return Some(reason);
                }
            }
            None
        }
    }

    #[test]
    fn leaves_a_stalled_source_but_waits_for_the_first_picture() {
        let mut clock = Clock::new();
        // Opening is limited by the session, not by this watch.
        assert_eq!(clock.run(8., |_| WAIT), None);
        assert_eq!(clock.run(20., |_| GOOD), None);
        assert_eq!(clock.run(4., |_| WAIT), None);
        assert_eq!(clock.run(2., |_| WAIT), Some(Reason::Stalled));
    }

    #[test]
    fn leaves_an_unstable_source_after_repeated_pauses() {
        let mut clock = Clock::new();
        assert_eq!(clock.run(10., |_| GOOD), None);
        for _ in 0..2 {
            assert_eq!(clock.run(1., |_| WAIT), None);
            assert_eq!(clock.run(8., |_| GOOD), None);
        }
        assert_eq!(clock.run(1., |_| WAIT), Some(Reason::Unstable));
        assert_eq!(clock.health.pauses(), 3);

        // The same pauses spread over several minutes are acceptable.
        let mut clock = Clock::new();
        assert_eq!(clock.run(10., |_| GOOD), None);
        for _ in 0..6 {
            assert_eq!(clock.run(1., |_| WAIT), None);
            assert_eq!(clock.run(60., |_| GOOD), None);
        }
    }

    #[test]
    fn predicts_a_freeze_from_a_silent_connection() {
        let drain = |from: f64| {
            move |t: f64| Sample {
                buffer: from - t,
                end: Some(100.),
                ..GOOD
            }
        };
        let mut clock = Clock::new();
        assert_eq!(clock.run(10., |_| GOOD), None);
        assert_eq!(clock.run(3., drain(6.)), None);
        assert!(clock.health.silent(clock.now));
        assert_eq!(clock.run(3., drain(3.)), Some(Reason::Draining));

        // The same while the buffer holds a clock restart and has no timestamp.
        let mut clock = Clock::new();
        let restart = |t: f64| Sample {
            buffer: 5. - t,
            stored: 2_000_000. - t * 400_000.,
            ..GOOD
        };
        assert_eq!(clock.run(10., |_| GOOD), None);
        let rest = |t: f64| Sample {
            idle: true,
            ..restart(t)
        };
        assert_eq!(clock.run(5., rest), None);
        assert_eq!(clock.run(5., restart), Some(Reason::Draining));

        // HLS fetches a segment every few seconds and refills in time.
        let mut clock = Clock::new();
        assert_eq!(clock.run(10., |_| GOOD), None);
        for _ in 0..10 {
            assert_eq!(clock.run(6., drain(9.)), None);
            assert_eq!(clock.run(1., |_| GOOD), None);
        }
        assert!(clock.health.proven(clock.now));
        // With such a rhythm, a short silence close to the end is normal.
        assert_eq!(clock.run(5., drain(5.5)), None);
    }

    #[test]
    fn leaves_a_frozen_and_silent_source_without_waiting_longer() {
        let frozen = |_| Sample {
            end: Some(100.),
            ..WAIT
        };
        let mut clock = Clock::new();
        assert_eq!(clock.run(10., |_| GOOD), None);
        assert_eq!(clock.run(2., frozen), None);
        assert_eq!(clock.run(1., frozen), Some(Reason::Stalled));
        // Slow data may still fill the buffer in time.
        let slow = |t: f64| Sample {
            end: Some(100. + t),
            ..WAIT
        };
        let mut clock = Clock::new();
        assert_eq!(clock.run(10., |_| GOOD), None);
        assert_eq!(clock.run(4., slow), None);
        assert_eq!(clock.run(2., slow), Some(Reason::Stalled));
    }

    #[test]
    fn tries_every_source_before_waiting() {
        let mut sources = Sources::new(3);
        assert_eq!(sources.failed(true), Some(Duration::ZERO));
        assert_eq!(sources.current(), 1);
        assert_eq!(sources.failed(true), Some(Duration::ZERO));
        assert_eq!(sources.current(), 2);
        assert_eq!(sources.failed(true), Some(Duration::from_secs(1)));
        assert_eq!(sources.current(), 0);
        sources.worked();
        assert_eq!(sources.failures(), 0);
        // A source that worked is preferred over one that did not.
        assert!(sources.choose(1));
        sources.worked();
        sources.failed(true);
        assert_eq!(sources.current(), 0);
        assert!(!sources.choose(3));
    }

    #[test]
    fn retries_a_single_source_with_backoff() {
        for (count, rotate) in [(1, true), (4, false)] {
            let mut sources = Sources::new(count);
            let waits = std::iter::from_fn(|| sources.failed(rotate))
                .map(|d| d.as_secs())
                .collect::<Vec<_>>();
            assert_eq!(waits, [1, 2, 4]);
            assert_eq!(sources.current(), 0);
        }
    }
}
