// SPDX-License-Identifier: GPL-3.0-or-later
// Choices of this device. They hold no personal data, so local storage is enough.
import { useSyncExternalStore } from 'react';

export interface Preferences {
  /** Language for audio and recommendations, or empty to decide from the catalog. */
  language: string;
  /** Subtitle language, `no` to start without them or empty for the file's default. */
  subtitles: string;
  /** Change to another source of a channel when one fails. */
  auto: boolean;
  /** Show the sources of a channel as a single entry. */
  grouped: boolean;
  /** Hide adult content. */
  safe: boolean;
  spoilers: boolean;
  /** Look for new versions, download them and install them on close. */
  updates: boolean;
}

let active = 0;
export function profileKey(name: string) {
  return active === 0 ? name : 'profile:' + String(active) + ':' + name;
}
export function personalStorage() {
  return active === -1 ? sessionStorage : localStorage;
}
export function switchPreferences(id: number) {
  if (active === -1) {
    for (const key of Object.keys(sessionStorage))
      if (key.startsWith('profile:-1:')) sessionStorage.removeItem(key);
  }
  active = id;
  for (const notify of listeners) notify();
}

const initial: Preferences = {
  language: 'es',
  subtitles: '',
  auto: true,
  grouped: true,
  safe: true,
  spoilers: false,
  updates: true,
};
const listeners = new Set<() => void>();
let raw: string | null = null;
let value = initial;

export function preferences(): Preferences {
  const stored = personalStorage().getItem(profileKey('preferences'));
  if (stored !== raw) {
    raw = stored;
    try {
      value = { ...initial, ...(JSON.parse(stored ?? '{}') as Partial<Preferences>) };
    } catch {
      value = initial;
    }
  }
  return value;
}

export function prefer(change: Partial<Preferences>) {
  personalStorage().setItem(
    profileKey('preferences'),
    JSON.stringify({ ...preferences(), ...change }),
  );
  for (const notify of listeners) notify();
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export const usePreferences = () => useSyncExternalStore(subscribe, preferences);
