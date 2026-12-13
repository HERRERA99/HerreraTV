// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api, type Account, type Broadcast, type Entry } from './api';

const batch = 100;
const empty = new Map<string, Broadcast[]>();

// Counts imports, so the lists on screen read the new programmes.
let version = 0;
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
export const useGuideVersion = () => useSyncExternalStore(subscribe, () => version);

/** Unix seconds, refreshed often enough for progress bars. */
export function useNow(period = 30_000) {
  const [now, tick] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const timer = setInterval(() => {
      tick(Date.now() / 1000);
    }, period);
    return () => {
      clearInterval(timer);
    };
  }, [period]);
  return now;
}

/** Current and next programmes by channel. Channels without a guide are left out. */
export function useOnAir(account: number, ids: string[]) {
  const [data, store] = useState(empty);
  const revision = useGuideVersion();
  const key = JSON.stringify(ids);
  useEffect(() => {
    const list = JSON.parse(key) as string[];
    if (!list.length) return;
    let alive = true;
    const load = async () => {
      const parts = [];
      for (let i = 0; i < list.length; i += batch) parts.push(list.slice(i, i + batch));
      // The guide is an extra. Lists work the same without it.
      const found = await Promise.all(
        parts.map((part) => api.onAir(account, part).catch(() => [])),
      );
      if (alive) store(new Map(found.flat().map(({ id, items }) => [id, items])));
    };
    const first = setTimeout(() => void load(), 60);
    const timer = setInterval(() => void load(), 60_000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [account, key, revision]);
  return data;
}

export function current(items: Broadcast[] | undefined, now: number) {
  const live = items?.find((p) => p.start <= now && p.stop > now);
  const next = items?.find((p) => p.start > now);
  return { live, next };
}

export const elapsed = (p: Broadcast, now: number) =>
  Math.min(100, Math.max(0, (100 * (now - p.start)) / Math.max(1, p.stop - p.start)));

/** Programmes of a channel from now on. Empty when the provider has no guide. */
export function useSchedule(account: number, item: Entry) {
  const [list, store] = useState<Broadcast[]>([]);
  const live = item.kind === 'live';
  useEffect(() => {
    if (!live) return;
    let alive = true;
    const load = (fetch: boolean) => {
      void api
        .schedule(account, item.id, fetch)
        .then((found) => {
          if (alive) store(found);
        })
        .catch(() => undefined);
    };
    load(false);
    // Playback goes first, because some providers allow a single connection.
    const first = setTimeout(() => {
      load(true);
    }, 4000);
    const timer = setInterval(() => {
      load(true);
    }, 5 * 60_000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [account, item.id, live]);
  const now = useNow(15_000);
  return { list, now, ...current(list, now) };
}

const guideAge = 6 * 3600;
const attempts = new Map<number, number>();

/** Import the guide when it is old, or right away with `force`. Returns the programmes read. */
export async function updateGuide(account: Account, force = false) {
  const now = Date.now() / 1000;
  // Providers without a guide are asked once every few hours, not on every visit.
  const last = Math.max(account.guided, attempts.get(account.id) ?? 0);
  if (!account.live || (!force && now - last < guideAge)) return 0;
  attempts.set(account.id, now);
  const count = await api.refreshGuide(account.id);
  version++;
  for (const notify of listeners) notify();
  return count;
}
