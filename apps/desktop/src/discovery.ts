// SPDX-License-Identifier: GPL-3.0-or-later
import {
  api,
  finished,
  mediaKey,
  types,
  type CatalogKind,
  type Entry,
  type Filters,
  type Page,
  type RowKind,
  type Suggestion,
} from './api';

export type Scope = 'home' | CatalogKind;
export interface Collection {
  kind: RowKind;
  category: string;
  name: string;
  filters?: Filters;
}
export interface Shelf extends Collection {
  key: string;
  items: Entry[];
  total?: number;
  /** A selection made for the viewer, with no longer list behind it. */
  closed?: boolean;
}
export interface Discovery {
  rows: Shelf[];
  groups: [CatalogKind, string][];
  categories: string[];
  featured: Entry[];
  /** Titles for "Sorpréndeme". */
  pool: Entry[];
}
export const previewSize = 18;
export const batchSize = 6;

const unique = (items: Entry[]) => [...new Map(items.map((e) => [mediaKey(e), e])).values()];

const headings = {
  'for-you': 'Recomendado para ti',
  'top-movie': 'Películas mejor valoradas',
  'top-series': 'Series mejor valoradas',
  discover: 'Para descubrir hoy',
};

function suggestion({ kind, seed, items }: Suggestion): Shelf {
  const row = { key: kind + (seed ?? ''), category: '', items };
  if (kind === 'top-movie' || kind === 'top-series')
    return {
      ...row,
      kind: kind === 'top-movie' ? 'movie' : 'series',
      name: headings[kind],
      filters: { sort: 'rating' },
    };
  return {
    ...row,
    kind: '',
    name: kind === 'because' ? 'Porque has visto ' + (seed ?? '') : headings[kind],
    closed: true,
  };
}

export async function discover(id: number, scope: Scope): Promise<Discovery> {
  const home = scope === 'home';
  const catalogs: CatalogKind[] = home ? ['movie', 'series'] : [scope];
  // Adult titles never appear among the suggestions, whatever the preferences say.
  const load = (kind: RowKind, filters: Filters = {}): Promise<Page> =>
    api.browse(id, {
      kind,
      category: '',
      query: '',
      offset: 0,
      limit: previewSize,
      filters: { safe: true, ...filters },
    });
  const watching: RowKind = home ? 'continue' : `continue-${scope}`;
  const live = { only: 'live' } as const;
  const [continuing, catalog, latest, suggestions, saved, stations, visited, channels] =
    await Promise.all([
      load(watching),
      Promise.all(catalogs.map((kind) => load(kind))),
      Promise.all(catalogs.map((kind) => load(`new-${kind}`))),
      // Suggestions are optional. The catalog must open without them.
      api.recommend(id, Math.floor(Date.now() / 86_400_000)).catch((): Suggestion[] => []),
      home ? load('favorites') : null,
      home ? load('favorites', live) : null,
      home ? load('recent', live) : null,
      home ? load('live') : null,
    ]);

  const rows: Shelf[] = [];
  const add = (kind: RowKind, name: string, page: Page | null | undefined) => {
    if (page?.items.length)
      rows.push({ key: kind, kind, name, category: '', items: page.items, total: page.total });
  };
  add(watching, 'Continuar viendo', continuing);

  const shelves = suggestions
    .map((s) => ({
      ...s,
      items: home ? s.items : s.items.filter((e) => e.kind === scope),
    }))
    .filter((s) => s.items.length >= (home ? 1 : 5))
    .map(suggestion);
  const personal = shelves.filter((s) => s.key === 'for-you' || s.name.startsWith('Porque'));
  rows.push(...personal);

  const own = unique([...(stations?.items ?? []), ...(visited?.items ?? [])]).slice(0, previewSize);
  if (own.length)
    rows.push({ key: 'live', kind: 'live', name: 'Tus canales', category: '', items: own });

  const groups: [CatalogKind, string][] = [];
  const columns = catalogs.map((kind, i) => {
    const page = catalog[i];
    const fresh = latest[i];
    const categories = page?.categories ?? [];
    if (fresh?.items.length)
      add(`new-${kind}`, home ? 'Novedades en ' + types[kind].toLowerCase() : 'Novedades', fresh);
    else if (home || !categories.length) add(kind, types[kind], page);
    return {
      kind,
      categories: home && categories.length === 1 && !fresh?.total ? [] : categories,
    };
  });
  rows.push(...shelves.filter((s) => !personal.includes(s)));
  add('favorites', 'Favoritos', saved);
  if (!own.length) add('live', 'En directo', channels);

  // Alternate films and shows on Home, even when a provider has hundreds of groups.
  for (let i = 0; i < Math.max(...columns.map((c) => c.categories.length)); i++) {
    for (const { kind, categories } of columns) {
      const name = categories[i];
      if (name) groups.push([kind, name]);
    }
  }
  const pool = unique([
    ...shelves.flatMap((s) => s.items),
    ...latest.flatMap((p) => p.items),
    ...catalog.flatMap((p) => p.items),
  ]).filter((e) => !finished(e));
  const rank = (e: Entry) => (e.metadata?.backdrop ? 8 : e.logo ? 4 : 0) + (e.description ? 2 : 0);
  const featured = pool.toSorted((a, b) => rank(b) - rank(a)).slice(0, 6);
  if (!featured.length) featured.push(...(channels?.items.slice(0, 1) ?? []));
  return { rows, groups, categories: home ? [] : (catalog[0]?.categories ?? []), featured, pool };
}
