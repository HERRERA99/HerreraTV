// SPDX-License-Identifier: GPL-3.0-or-later
// Channel lists read by pages, shared by the live directory, the player and the guide.
import { useEffect, useState } from 'react';
import { api, message, type Entry, type Listing, type Page } from './api';
import { usePreferences } from './preferences';

export const batch = 80;
/** A list of channels, without the page on screen. */
export type Directory = Pick<Listing, 'kind' | 'category' | 'query' | 'filters'>;
export interface Matches {
  account: number;
  directory: Directory;
  first: Page;
}
export type Choose = (item: Entry, list: Entry[], listing: Listing) => void;

/** Entry of the category list that shows the channels marked by the viewer. */
export const favorites = '\0favorites';

/** Category and search of a channel list, with its first page once it is ready. */
export function useDirectory(account: number, revision: number) {
  const { grouped, safe } = usePreferences();
  const [category, group] = useState('');
  const [query, search] = useState('');
  const [matches, setMatches] = useState<Matches | null>(null);
  const [categories, list] = useState<string[]>([]);
  const [error, fail] = useState('');
  const [attempt, retry] = useState(0);
  const marked = category === favorites;
  useEffect(() => {
    let alive = true;
    const directory: Directory = {
      kind: marked ? 'favorites' : 'live',
      category: marked ? '' : category,
      query: query.trim(),
      filters: { grouped, safe, ...(marked ? { only: 'live' } : {}) },
    };
    const timer = setTimeout(
      () => {
        void api
          .browse(account, { ...directory, offset: 0, limit: batch })
          .then((first) => {
            if (!alive) return;
            fail('');
            if (directory.category && !first.categories.includes(directory.category)) {
              group('');
              return;
            }
            setMatches({ first, account, directory });
            if (!marked) list(first.categories);
          })
          .catch((e: unknown) => {
            if (alive) fail(message(e));
          });
      },
      query ? 200 : 0,
    );
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [account, category, marked, query, grouped, safe, revision, attempt]);
  const current =
    matches?.directory.kind === (marked ? 'favorites' : 'live') &&
    matches.directory.category === (marked ? '' : category) &&
    matches.directory.query === query.trim();
  return {
    category,
    group,
    query,
    search,
    /** Null while the list on hand belongs to another search. */
    matches: current ? matches : null,
    categories,
    error,
    retry: () => {
      retry((n) => n + 1);
    },
  };
}

/** Entries by position. Only the pages around `range` and the one with `pinned` are kept. */
export function usePages({ account, directory, first }: Matches, range: number[], pinned = 0) {
  const { kind, category, query, filters } = directory;
  const [cache, store] = useState<{ first: Page; pages: Map<number, Entry[]> }>({
    first,
    pages: new Map(),
  });
  const [failure, fail] = useState('');
  const [attempt, retry] = useState(0);
  const pages = cache.first === first ? cache.pages : new Map<number, Entry[]>();
  const from = Math.floor((range[0] ?? 0) / batch) * batch;
  const to = Math.floor(Math.max(0, (range[1] ?? 0) - 1) / batch) * batch;
  const held = Math.floor(pinned / batch) * batch;
  useEffect(() => {
    let alive = true;
    // Bound the cache to the visible pages and avoid a request per scroll event.
    const timer = setTimeout(() => {
      const wanted = new Set([held]);
      for (let at = from; at <= to; at += batch) wanted.add(at);
      const missing = [...wanted].filter(
        (at) => at && !(cache.first === first && cache.pages.has(at)),
      );
      if (!missing.length) return;
      void Promise.all(
        missing.map(async (offset) => {
          const page = await api.browse(account, {
            kind,
            query,
            category,
            ...(filters ? { filters } : {}),
            offset,
            limit: batch,
          });
          return [offset, page.items] as const;
        }),
      )
        .then((entries) => {
          if (!alive) return;
          const next = new Map(cache.first === first ? cache.pages : []);
          for (const [offset, items] of entries) next.set(offset, items);
          for (const offset of next.keys())
            if (offset !== held && (offset < from - batch || offset > to + batch))
              next.delete(offset);
          store({ first, pages: next });
          fail('');
        })
        .catch((e: unknown) => {
          if (alive) fail(message(e));
        });
    }, 40);
    return () => {
      clearTimeout(timer);
      alive = false;
    };
  }, [account, from, to, held, first, kind, query, category, filters, cache, attempt]);
  return {
    at: (i: number) => {
      const offset = Math.floor(i / batch) * batch;
      const items = offset === 0 ? first.items : pages.get(offset);
      return { items, item: items?.[i - offset], offset };
    },
    failure,
    retry: () => {
      fail('');
      retry((n) => n + 1);
    },
  };
}
