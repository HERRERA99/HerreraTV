// SPDX-License-Identifier: GPL-3.0-or-later
// What is known about each playback link. Rust makes the requests, and this decides when.
import { useSyncExternalStore } from 'react';
import type { Entry, Reach } from './api';

export type Link =
  { state: 'checking' } | ({ state: 'good' } & Reach) | { state: 'bad'; reason: string };
interface Known {
  link: Link;
  at: number;
}

/** Links change quickly, so an old answer is worth nothing. */
const FRESH = 5 * 60_000;
const known = new Map<string, Known>();
const listeners = new Set<() => void>();
const lanes = new Map<string, { running: number; waiting: [string, () => Promise<void>][] }>();

function learn(key: string, link?: Link) {
  if (link) known.set(key, { link, at: Date.now() });
  else known.delete(key);
  for (const notify of listeners) notify();
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
export const useLink = (key: string) => useSyncExternalStore(subscribe, () => known.get(key)?.link);

/** Names the link of an entry, or is empty when nobody chose one. */
export function linkKey(e: Entry) {
  if (e.stream) return 'stream:' + String(e.stream);
  return e.variant ? ['variant', e.kind, e.variant].join(':') : '';
}

function pump(lane: string, limit: number) {
  const line = lanes.get(lane);
  if (!line) return;
  while (line.running < limit) {
    const job = line.waiting.shift();
    if (!job) return;
    line.running++;
    void job[1]().finally(() => {
      line.running--;
      pump(lane, limit);
    });
  }
}

/** Check a link unless its state is already known. Links of a lane share `limit` requests. */
export function check(
  lane: string,
  limit: number,
  key: string,
  request: () => Promise<Reach>,
  again = false,
) {
  const old = known.get(key);
  if (old?.link.state === 'checking' || (old && !again && Date.now() - old.at < FRESH)) return;
  const line = lanes.get(lane) ?? { running: 0, waiting: [] };
  lanes.set(lane, line);
  learn(key, { state: 'checking' });
  line.waiting.push([
    key,
    async () => {
      try {
        learn(key, { state: 'good', ...(await request()) });
      } catch (e) {
        // Playback has priority over checks. That says nothing about the link.
        learn(key, e === 'busy' ? undefined : { state: 'bad', reason: String(e) });
      }
    },
  ]);
  pump(lane, limit);
}

/** Forget the checks that did not start. */
export function cancelChecks() {
  for (const line of lanes.values()) {
    for (const [key] of line.waiting.splice(0)) learn(key);
  }
}

const broken = /^(source|torrent_(timeout|metadata|file))$/;
/** The player knows better than any check. */
export function reportFailure(e: Entry, error: unknown) {
  const key = linkKey(e);
  if (key && typeof error === 'string' && broken.test(error))
    learn(key, { state: 'bad', reason: 'played' });
}

export function forgetLinks() {
  cancelChecks();
  known.clear();
}
