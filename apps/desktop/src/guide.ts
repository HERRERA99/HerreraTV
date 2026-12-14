// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, message, type Account, type Broadcast, type Entry, type Timetable } from './api';

const batch = 100;
const empty = new Map<string, Broadcast[]>();

// Counts imports and corrections, so the lists on screen read the new programmes.
let version = 0;
const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
function announce() {
  version++;
  for (const notify of listeners) notify();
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
  return importGuide(account.id);
}

async function importGuide(id: number, wait = false) {
  attempts.set(id, Date.now() / 1000);
  const count = await api.refreshGuide(id, wait);
  announce();
  return count;
}

/**
 * Correct the guide of a channel, or undo it without a target. When its programmes are not
 * stored yet, calls `saved` and downloads them.
 */
export async function linkGuide(
  account: number,
  item: Entry,
  target: { account: number; channel: string } | null,
  saved: () => void,
) {
  const stored = await api.linkGuide(
    account,
    item,
    target && { account: target.account, channel: target.channel },
  );
  announce();
  if (stored || !target) return;
  saved();
  await importGuide(target.account, true);
}

/** Programmes of the rows on screen, from `origin` on. Rows are missing while they load. */
export function useTimetable(account: number, ids: string[], origin: number, revision: number) {
  const guide = useGuideVersion();
  const stamp = [account, origin, revision, guide].join();
  const [rows, show] = useState(new Map<string, Timetable>());
  const [failure, fail] = useState('');
  const [attempt, retry] = useState(0);
  // Rows read before an import stay on screen until their replacement arrives.
  const cache = useRef(new Map<string, { stamp: string; row: Timetable }>());
  const key = JSON.stringify(ids);
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      const list = JSON.parse(key) as string[];
      const missing = list.filter((id) => cache.current.get(id)?.stamp !== stamp).slice(0, batch);
      if (!missing.length) return;
      void api
        .timetable(account, missing, origin, origin + 14 * 86400)
        .then((found) => {
          if (!alive) return;
          const next = new Map([...cache.current].filter(([id]) => list.includes(id)));
          for (const row of found) next.set(row.id, { stamp, row });
          cache.current = next;
          show(new Map([...next].map(([id, { row }]) => [id, row])));
          fail('');
        })
        .catch((e: unknown) => {
          if (alive) fail(message(e));
        });
    }, 50);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [account, key, origin, stamp, attempt]);
  return {
    rows,
    failure,
    retry: () => {
      fail('');
      retry((n) => n + 1);
    },
  };
}
