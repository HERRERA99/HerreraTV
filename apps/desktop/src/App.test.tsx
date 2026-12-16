// SPDX-License-Identifier: GPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { emit } from '@tauri-apps/api/event';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { App } from './App';
import {
  episodeLabel,
  resumeAt,
  time,
  type Account,
  type Entry,
  type Listing,
  type Timetable,
} from './api';
import { trackName } from './labels';
import { forgetLinks } from './links';
import { codes, normalize, placeName } from './languages';
import { forgetNetworkHealth } from './network';
import { prefer } from './preferences';
import { setRemote, type RemoteStatus } from './remote';
import { diagnose, type Status } from './stream';

const entry = (value: Partial<Entry>): Entry => ({
  id: '1',
  kind: 'movie',
  title: 'Abismo',
  category: 'Cine',
  logo: null,
  description: null,
  season: null,
  episode: null,
  seriesId: null,
  series: null,
  favorite: false,
  position: 0,
  duration: 0,
  label: value.title ?? 'Abismo',
  locale: null,
  year: null,
  height: null,
  audio: [],
  rating: null,
  sources: 1,
  ...value,
});
const account: Account = {
  id: 7,
  active: true,
  name: 'Salón',
  kind: 'xtream',
  updated: Date.now() / 1000,
  live: 2,
  movie: 1,
  series: 1,
  guided: Date.now() / 1000,
};
const channels = [
  entry({ id: '1', kind: 'live', title: 'Uno' }),
  entry({ id: '2', kind: 'live', title: 'Dos' }),
];
const chapters = [1, 2].map((n) =>
  entry({
    id: '1' + String(n),
    kind: 'episode',
    title: 'Capítulo ' + String(n),
    season: 1,
    episode: n,
    seriesId: '5',
    series: 'Faro',
  }),
);
const playing: Status = {
  state: 'playing',
  volume: 65,
  muted: false,
  fullscreen: false,
  seekable: true,
  fill: false,
  speed: 1,
  position: 60,
  duration: 600,
  buffered: 90,
  retries: 0,
  width: 1920,
  height: 1080,
  error: null,
  tracks: [
    { kind: 'audio', id: 1, lang: 'spa', title: '', selected: true },
    { kind: 'sub', id: 1, lang: 'eng', title: '', selected: false },
  ],
  source: 0,
  sources: 1,
  switches: 0,
  reason: null,
  stats: {
    speed: 1_250_000,
    buffer: 12.4,
    stored: 6_000_000,
    received: 48_000_000,
    videoBitrate: 4_800_000,
    audioBitrate: 128_000,
    video: 'h264',
    audio: 'aac',
    channels: 'stereo',
    sampleRate: 48000,
    format: 'yuv420p',
    decoder: 'd3d11va',
    transfer: 'bt.1886',
    frames: 25,
    shown: 25,
    dropped: 0,
    sync: 0.002,
    pauses: 0,
    uptime: 90,
  },
};

type Args = Record<string, unknown>;
const listing = (args: Args) => args.listing as Listing;
/** Answers of the commands a test does not care about. */
function fallback(command: string, args: Args): unknown {
  switch (command) {
    case 'accounts':
      return accounts;
    case 'browse':
      return { items: [], total: 0, categories: [] };
    case 'category_rows':
      return (args.groups as unknown[]).map(() => []);
    case 'facets':
      return { genres: [], languages: [], years: [], heights: [], rated: false };
    case 'subscription':
      return { status: null, expires: null, connections: null, active: null, trial: false };
    case 'control':
      return args.action === 'status' ? status : null;
    case 'clear_history':
    case 'refresh_guide':
      return 0;
    case 'update_status':
      return { state: 'idle' };
    case 'check_link':
      return { delay: 120, size: null };
    case 'recommend':
    case 'similar':
    case 'variants':
    case 'on_air':
    case 'schedule':
    case 'play':
      return [];
    default:
      return null;
  }
}
/** Record every call and answer it. `undefined` uses the default answer. */
function serve(answer: (command: string, args: Args) => unknown) {
  mockIPC(
    (command, payload) => {
      const args = (payload ?? {}) as Args;
      calls.push([command, args]);
      return answer(command, args) ?? fallback(command, args);
    },
    { shouldMockEvents: true },
  );
}

let calls: [string, Args][];
let accounts: Account[];
let status: Status;
const called = (name: string) => calls.filter(([c]) => c === name).map(([, args]) => args);
const actions = () => called('control').filter((a) => a.action !== 'status');

beforeEach(() => {
  localStorage.clear();
  forgetLinks();
  prefer({ language: 'es', subtitles: '', auto: true, grouped: true, safe: true, updates: true });
  calls = [];
  accounts = [account];
  status = playing;
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  Element.prototype.scrollIntoView = () => undefined;
  Object.assign(globalThis, { isTauri: true });
  serve((command, args) => {
    switch (command) {
      case 'connect':
        if ((args.source as { password: string }).password === 'mal')
          // Rust commands reject with stable codes instead of Error objects.
          // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
          return Promise.reject('unauthorized');
        return account;
      case 'browse': {
        const rows: Record<string, Entry[]> = {
          live: channels,
          movie: [entry({ position: 100, duration: 600 })],
          series: [entry({ id: '5', kind: 'series', title: 'Faro' })],
        };
        const items = rows[listing(args).kind] ?? [];
        return { items, total: items.length, categories: [] };
      }
      case 'title_info':
        return args.kind === 'series'
          ? {
              item: entry({
                id: '5',
                kind: 'series',
                title: 'Faro',
                enriched: Boolean(args.refresh),
              }),
              episodes: args.refresh
                ? [
                    ...chapters,
                    entry({
                      ...chapters[0],
                      id: '21',
                      season: 2,
                      title: 'Otro capítulo',
                      label: '',
                    }),
                  ]
                : [],
            }
          : {
              item: entry({
                position: 100,
                duration: 600,
                enriched: Boolean(args.refresh),
                metadata: args.refresh
                  ? {
                      director: 'Eva Luna',
                      cast: 'Inés, Luis',
                      genre: 'Aventura',
                      seconds: '6000',
                      year: '2025',
                    }
                  : {},
              }),
              episodes: [],
            };
      default:
        return undefined;
    }
  });
});
afterEach(async () => {
  // The page stops listening to events before the mocks go away.
  cleanup();
  await Promise.resolve();
  clearMocks();
});

const card = async (name: string) => fireEvent.click(await screen.findByTitle(name));

describe('Sources', () => {
  it('keeps the form and explains a rejected Xtream account', async () => {
    accounts = [];
    render(<App />);
    fireEvent.click(await screen.findByText('Xtream Codes'));
    const type = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    type('Nombre de la fuente', 'Salón');
    type('Dirección del servidor', 'http://tv.test');
    type('Usuario', 'ana');
    fireEvent.change(screen.getByPlaceholderText('Contraseña del proveedor'), {
      target: { value: 'mal' },
    });
    fireEvent.click(screen.getByText('Conectar y guardar'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Acceso rechazado');
    expect(screen.getByLabelText('Usuario')).toHaveValue('ana');

    fireEvent.change(screen.getByPlaceholderText('Contraseña del proveedor'), {
      target: { value: 'bien' },
    });
    fireEvent.click(screen.getByText('Conectar y guardar'));
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    expect(JSON.stringify(localStorage)).not.toContain('bien');
  });
});

it('reloads the current section when it is selected again', async () => {
  render(<App />);
  await screen.findByTitle('Abismo');
  fireEvent.click(screen.getByRole('button', { name: 'Inicio' }));
  expect(await screen.findByTitle('Abismo')).toBeInTheDocument();
});

it('windows a large live directory and opens the last channel from the keyboard', async () => {
  serve((command, args) => {
    if (command !== 'browse') return undefined;
    const { kind, offset, limit } = listing(args);
    const total = kind === 'live' ? 50000 : 0;
    const items = Array.from({ length: Math.min(limit, total - offset) }, (_, i) => {
      const id = String(offset + i + 1);
      return entry({ id, kind: 'live', title: 'Canal ' + id });
    });
    return {
      items,
      total,
      categories: Array.from({ length: 500 }, (_, i) => 'Grupo ' + String(i)),
    };
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'En directo' }));
  const list = await screen.findByRole('listbox', { name: 'Canales' });
  const groups = screen.getByRole('listbox', { name: 'Categorías' });
  expect(within(groups).getAllByRole('option').length).toBeLessThan(30);
  expect(within(list).getAllByRole('option').length).toBeLessThan(30);
  fireEvent.keyDown(list, { key: 'End' });
  await within(list).findByText('Canal 50000');
  fireEvent.keyDown(list, { key: 'Enter' });
  await waitFor(() => {
    expect(called('play')[0]).toMatchObject({ request: { media: '50000' } });
  });
  fireEvent.keyDown(window, { key: 'ArrowLeft' });
  await waitFor(() => {
    expect(called('play')[1]).toMatchObject({ request: { media: '49999' } });
  });
});

it('searches like a section, with a row per kind and filters for one kind', async () => {
  localStorage.removeItem('recent-searches');
  const film = entry({ title: 'Abismo' });
  const show = entry({ id: '5', kind: 'series', title: 'Abismo azul' });
  serve((command, args) => {
    if (command !== 'browse') return undefined;
    const { kind, query } = listing(args);
    if (!query) return { items: [], total: 0, categories: [] };
    if (kind === 'movie') return { items: [film], total: 1, categories: ['Drama'] };
    if (kind === 'series') return { items: [show], total: 1, categories: [] };
    return { items: [], total: 0, categories: [] };
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Buscar' }));
  const box = await screen.findByLabelText('Buscar títulos');
  expect(box).toHaveFocus();
  expect(screen.getByText(/Escribe para buscar/)).toBeVisible();
  fireEvent.change(box, { target: { value: 'Abis' } });
  const movies = await screen.findByRole('region', { name: 'Películas · 1' });
  expect(screen.getByRole('region', { name: 'Series · 1' })).toBeVisible();
  expect(screen.queryByRole('region', { name: /Canales/ })).toBeNull();
  fireEvent.keyDown(box, { key: 'ArrowDown' });
  expect(document.activeElement).toBe(movies.querySelector('.card'));

  fireEvent.click(within(movies).getByRole('button', { name: 'Ver todo · Películas · 1' }));
  expect(await screen.findByRole('heading', { name: 'Películas' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Películas', pressed: true })).toBeVisible();
  await screen.findByText('1 resultado');
  expect(called('browse').at(-1)).toMatchObject({ listing: { kind: 'movie', query: 'Abis' } });
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(await screen.findByRole('heading', { name: 'Buscar' })).toBeVisible();

  fireEvent.click(await screen.findByRole('button', { name: /Abismo azul/ }));
  expect(localStorage.getItem('recent-searches')).toBe('["Abis"]');
});

it('opens a full movie page on demand and returns to the filtered catalogue', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Películas' }));
  const search = await screen.findByLabelText('Buscar títulos');
  fireEvent.change(search, { target: { value: 'Abis' } });
  fireEvent.click(await screen.findByRole('button', { name: /Abismo/ }));
  expect(screen.queryByRole('dialog')).toBeNull();
  const page = within(screen.getByRole('main', { name: 'Abismo' }));
  expect(await page.findByText('Eva Luna')).toBeVisible();
  expect(page.getAllByText('1 h 40 min')[0]).toBeVisible();
  expect(called('title_info').filter((a) => a.refresh)).toEqual([
    { id: 0, kind: 'movie', media: '1', refresh: true },
  ]);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.getByLabelText('Buscar títulos')).toHaveValue('Abis');
  expect(screen.getByRole('button', { name: /Abismo/ })).toBeVisible();
});

it('shows dated titles, continues episodes and opens a whole category without losing the rails', async () => {
  const movie = entry({ title: 'Estrella' });
  const more = entry({ title: 'Órbita', id: '2' });
  const chapter = entry({ ...chapters[0], position: 75, duration: 600 });
  serve((command, args) => {
    if (command === 'category_rows') return [[movie, more]];
    if (command === 'recommend') return [{ kind: 'because', seed: 'Faro', items: [more] }];
    if (command !== 'browse') return undefined;
    const { kind } = listing(args);
    const rows: Partial<Record<string, Entry[]>> = {
      continue: [chapter],
      'new-movie': [movie],
      movie: [movie, more],
    };
    const items = rows[kind] ?? [];
    return { items, total: items.length, categories: kind === 'movie' ? ['Aventura'] : [] };
  });
  render(<App />);
  const rail = await screen.findByRole('region', { name: 'Películas · Aventura' });
  expect(screen.getByRole('region', { name: 'Novedades en películas' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Continuar Faro' })).toBeVisible();
  expect(screen.getByRole('region', { name: 'Porque has visto Faro' })).toBeVisible();
  const first = within(rail).getByTitle('Estrella');
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(within(rail).getByTitle('Órbita')).toHaveFocus();
  fireEvent.click(within(rail).getByRole('button', { name: /Ver todo/ }));
  await screen.findByText('2 resultados');
  expect(called('browse').at(-1)).toMatchObject({
    listing: { kind: 'movie', category: 'Aventura', limit: 48, filters: { safe: true } },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Volver a las filas' }));
  expect(rail).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Películas' }));
  expect(await screen.findByRole('region', { name: 'Novedades' })).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Continuar viendo' })).toBeNull();
  expect(called('category_rows')[0]).toEqual({
    id: 0,
    groups: [['movie', 'Aventura']],
    safe: true,
  });
});

it('keeps the series page visible without a modal and switches seasons inline', async () => {
  render(<App />);
  await card('Faro');
  const select = await screen.findByRole('combobox', { name: 'Temporada' });
  expect(screen.queryByRole('dialog')).toBeNull();
  fireEvent.change(select, { target: { value: '2' } });
  expect(screen.getByText('Otro capítulo')).toBeVisible();
  expect(screen.queryByText('Capítulo 1')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Ver T2 · E1' }));
  await waitFor(() => {
    expect(called('play')[0]).toMatchObject({ request: { media: '21' } });
  });
});

it('chooses the most recently watched episode and works from the cached page', async () => {
  const series = entry({ id: '5', kind: 'series', title: 'Faro', enriched: true });
  serve((command, args) => {
    if (command === 'browse' && listing(args).kind === 'series')
      return { items: [series], total: 1, categories: [] };
    if (command === 'title_info')
      return {
        item: series,
        episodes: chapters.map((e, i) => ({ ...e, position: 60, duration: 600, played: i + 1 })),
      };
    return undefined;
  });
  render(<App />);
  await card('Faro');
  expect(await screen.findByText('Continuar T1 · E2')).toBeVisible();
  expect(called('title_info')).toEqual([{ id: 0, kind: 'series', media: '5', refresh: false }]);
});

it('uses only local metadata for M3U movies', async () => {
  accounts = [{ ...account, kind: 'file' }];
  render(<App />);
  await card('Abismo');
  expect(await screen.findByRole('main', { name: 'Abismo' })).toBeVisible();
  expect(called('title_info')).toEqual([{ id: 0, kind: 'movie', media: '1', refresh: false }]);
  expect(screen.queryByLabelText('Actualizar ficha')).toBeNull();
});

it('filters and sorts a catalogue by what it contains', async () => {
  serve((command, args) => {
    if (command === 'facets')
      return {
        genres: [['ciencia-ficcion', 12]],
        languages: [
          ['es', 30],
          ['en', 4],
        ],
        years: [
          [2026, 3],
          [2025, 8],
        ],
        heights: [
          [2160, 2],
          [1080, 9],
        ],
        rated: true,
      };
    return command === 'browse' && listing(args).kind === 'movie'
      ? { items: [entry({ rating: 8.2 })], total: 1, categories: ['Estrenos'] }
      : undefined;
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Películas' }));
  const choose = async (label: string, value: string) =>
    fireEvent.change(await screen.findByRole('combobox', { name: label }), { target: { value } });
  await choose('Género', 'ciencia-ficcion');
  await choose('Idioma', 'es');
  await choose('Año', '2025-2025');
  await choose('Ordenar por', 'rating');
  await waitFor(() => {
    expect(called('browse').at(-1)).toMatchObject({
      listing: {
        kind: 'movie',
        filters: { genre: 'ciencia-ficcion', language: 'es', from: 2025, to: 2025, sort: 'rating' },
      },
    });
  });
  expect(screen.getAllByText('8,2').at(-1)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Quitar filtros' }));
  await waitFor(() => {
    const last = called('browse').at(-1);
    expect(last && listing(last).filters).toEqual({ sort: 'rating', safe: true, grouped: true });
  });
});

it('asks before erasing the history', async () => {
  serve((command, args) =>
    command === 'browse' && listing(args).kind === 'recent'
      ? { items: [entry({ played: Date.now() })], total: 1, categories: [] }
      : undefined,
  );
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Historial' }));
  fireEvent.click(await screen.findByRole('button', { name: /Borrar historial/ }));
  expect(called('clear_history')).toEqual([]);
  const question = screen.getByRole('alertdialog');
  fireEvent.click(within(question).getByRole('button', { name: 'Borrar' }));
  await waitFor(() => {
    expect(called('clear_history')).toEqual([{ id: 0, scope: { type: 'all' } }]);
  });
});

it('shows what is on, the country and the sources of a channel', async () => {
  const now = Math.floor(Date.now() / 1000);
  serve((command, args) => {
    if (command === 'on_air')
      return (args.media as string[]).map((id) => ({
        id,
        items: [
          { start: now - 600, stop: now + 600, title: 'Informativo', description: null },
          { start: now + 600, stop: now + 1200, title: 'Cine', description: null },
        ],
      }));
    if (command === 'browse' && listing(args).kind === 'live')
      return {
        items: [entry({ kind: 'live', title: 'Uno', locale: 'ES', height: 1080, sources: 3 })],
        total: 1,
        categories: [],
      };
    return undefined;
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'En directo' }));
  const row = within(await screen.findByRole('listbox', { name: 'Canales' }));
  expect(await row.findByText('Informativo')).toBeVisible();
  expect(row.getByText('3 fuentes')).toBeVisible();
  expect(row.getByText('Full HD')).toBeVisible();
  expect(row.getByTitle('España')).toBeVisible();
});

it('shows the languages of a movie and reads them from the file on request', async () => {
  let metadata: Record<string, string> = { tmdb: '550' };
  serve((command, args) => {
    if (command === 'browse' && listing(args).kind === 'movie')
      return { items: [entry({})], total: 1, categories: [] };
    if (command === 'title_info')
      return {
        item: entry({ enriched: true, audio: ['es'], metadata }),
        episodes: [],
      };
    if (command === 'probe') metadata = { ...metadata, audios: 'es,en', subs: 'fr' };
    return undefined;
  });
  render(<App />);
  await card('Abismo');
  const audio = within(await screen.findByRole('group', { name: 'Idiomas de audio' }));
  expect(audio.getByText('Español')).toBeVisible();
  expect(audio.queryByText('Inglés')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Comprobar idiomas' }));
  expect(await audio.findByText('Inglés')).toBeVisible();
  expect(
    within(screen.getByRole('group', { name: 'Subtítulos' })).getByText('Francés'),
  ).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Comprobar idiomas' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /TMDB/ }));
  expect(called('open_link')).toEqual([{ id: 0, kind: 'movie', media: '1', site: 'tmdb' }]);
});

it('opens related titles and goes back through them', async () => {
  serve((command, args) => {
    if (command === 'browse' && listing(args).kind === 'movie')
      return { items: [entry({})], total: 1, categories: [] };
    if (command === 'title_info')
      return {
        item: entry({
          id: String(args.media),
          title: args.media === '1' ? 'Abismo' : 'Órbita',
          enriched: true,
        }),
        episodes: [],
      };
    if (command === 'similar' && args.media === '1') return [entry({ id: '2', title: 'Órbita' })];
    return undefined;
  });
  render(<App />);
  await card('Abismo');
  await card('Órbita');
  expect(await screen.findByRole('main', { name: 'Órbita' })).toBeVisible();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(await screen.findByRole('main', { name: 'Abismo' })).toBeVisible();
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByRole('main', { name: 'Abismo' })).toBeNull();
});

describe('Player', () => {
  it('resumes a movie and maps the keyboard to playback', async () => {
    render(<App />);
    await card('Abismo');
    fireEvent.click(screen.getByText(/Continuar · 01:40/));
    const player = await screen.findByRole('region', { name: 'Reproductor' });
    await waitFor(() => {
      expect(called('play')[0]).toMatchObject({ request: { media: '1', start: 100 } });
    });
    await within(player).findByText('09:00');
    for (const key of [' ', 'ArrowRight', 'ArrowDown', 'm', 'f'])
      fireEvent.keyDown(window, { key });
    expect(actions()).toMatchObject([
      { action: 'pause' },
      { action: 'seek', value: 70 },
      { action: 'volume', value: 60 },
      { action: 'mute' },
      { action: 'fullscreen' },
    ]);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'Reproductor' })).not.toBeInTheDocument();
    expect(called('progress').at(-1)).toMatchObject({ position: 60, duration: 600 });
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    // Sound stays off for the rest of the session. Restore it for other tests.
    await card('Uno');
    await waitFor(() => {
      expect(called('play')[1]).toMatchObject({ request: { muted: true } });
    });
    fireEvent.keyDown(window, { key: 'm' });
  });

  it('changes channel with the arrows and stops the previous stream', async () => {
    render(<App />);
    await card('Uno');
    await waitFor(() => {
      expect(called('play')).toHaveLength(1);
    });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(called('play')[1]).toMatchObject({ request: { media: '2', kind: 'live' } });
    });
    expect(actions()).toContainEqual(expect.objectContaining({ action: 'stop' }));
  });

  it('explains a change of source and lets the viewer choose another', async () => {
    const group = ['Uno FHD', 'Uno HD'].map((label, i) =>
      entry({ id: String(i + 1), kind: 'live', title: 'Uno', label }),
    );
    serve((command, args) => {
      if (command === 'play') return group;
      return command === 'browse' && listing(args).kind === 'live'
        ? { items: [group[0]], total: 1, categories: [] }
        : undefined;
    });
    status = { ...playing, sources: 2 };
    render(<App />);
    await card('Uno');
    await waitFor(() => {
      expect(called('play')[0]).toMatchObject({ request: { auto: true, audio: 'es,spa' } });
    });
    fireEvent.click(await screen.findByRole('button', { name: /^Fuentes/ }));
    expect(screen.getByRole('button', { name: /Uno FHD/ })).toHaveAttribute('aria-pressed', 'true');
    status = { ...status, source: 1, switches: 1, reason: 'stalled' };
    expect(await screen.findByText(/La fuente se ha parado\. Ahora: fuente 2 de 2/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Uno FHD/ }));
    expect(actions()).toContainEqual(expect.objectContaining({ action: 'source', value: 0 }));
    fireEvent.click(screen.getByRole('switch', { name: /Cambio automático/ }));
    expect(actions()).toContainEqual(expect.objectContaining({ action: 'auto', value: 0 }));
  });

  it('measures the stream and remembers the languages of the file', async () => {
    render(<App />);
    await card('Abismo');
    fireEvent.click(screen.getByText(/Continuar ·/));
    await screen.findByText('09:00');
    fireEvent.keyDown(window, { key: 'i' });
    const panel = within(await screen.findByRole('region', { name: 'Estado de la emisión' }));
    expect(panel.getByText('Reproducción estable')).toBeVisible();
    expect(panel.getByText('1920 × 1080 · Full HD')).toBeVisible();
    expect(panel.getByText('Tarjeta gráfica')).toBeVisible();
    expect(panel.getByRole('img', { name: /Descarga.*10 Mb\/s/ })).toBeVisible();
    fireEvent.keyDown(window, { key: 'i' });
    expect(called('save_tracks')).toEqual([
      { id: 0, kind: 'movie', media: '1', audio: 'es', subtitles: 'en' },
    ]);
  });

  it('selects tracks and offers the next episode at the end', async () => {
    render(<App />);
    await card('Faro');
    fireEvent.click(await screen.findByText('Ver T1 · E1'));
    await screen.findByText('09:00');
    fireEvent.click(screen.getByLabelText('Audio y subtítulos (C)'));
    fireEvent.click(screen.getByText('Inglés'));
    expect(actions()).toContainEqual(expect.objectContaining({ action: 'sub', value: 1 }));

    status = { ...playing, state: 'ended' };
    expect(await screen.findByText('Siguiente episodio en 8 s')).toBeInTheDocument();
    expect(called('progress').at(-1)).toMatchObject({ position: 600 });
    fireEvent.click(screen.getByText('Reproducir'));
    await waitFor(() => {
      expect(called('play')[1]).toMatchObject({ request: { media: '12', start: 0 } });
    });
  });

  it('retries a failed movie from the last position', async () => {
    render(<App />);
    await card('Abismo');
    fireEvent.click(screen.getByText(/Continuar ·/));
    await screen.findByText('09:00');
    status = { ...playing, state: 'error', error: 'source', position: 240 };
    fireEvent.click(await screen.findByText('Reintentar'));
    await waitFor(() => {
      expect(called('play')[1]).toMatchObject({ request: { start: 240 } });
    });
  });
});

it('formats times, episodes and languages', () => {
  expect([time(59.9), time(3725)]).toEqual(['00:59', '1:02:05']);
  expect(resumeAt(entry({ position: 598, duration: 600 }))).toBe(0);
  expect(chapters.map((e) => episodeLabel(e, false))).toEqual(['T1 · E1', 'T1 · E2']);
  const track = { kind: 'audio', id: 1, selected: true } as const;
  expect(trackName({ ...track, lang: 'ger', title: '5.1' }, 0)).toBe('Alemán · 5.1');
  expect(trackName({ ...track, lang: '', title: '' }, 1)).toBe('Pista 2');
  expect(codes('spa, eng,es')).toEqual(['es', 'en']);
  expect([normalize('cat'), placeName('ca'), placeName('ES')]).toEqual(['ca', 'Catalán', 'España']);
});

it('tells a healthy stream from one about to stop', () => {
  const read = (stats: Partial<Status['stats']>, state: Status['state'] = 'playing') =>
    diagnose({ ...playing, state, stats: { ...playing.stats, ...stats } }, true).health;
  expect(read({})).toBe('good');
  // A full buffer pauses the download. That is not a problem.
  expect(read({ speed: 0, buffer: 20 })).toBe('good');
  expect(read({ speed: 100_000, buffer: 3 })).toBe('fair');
  expect(read({ buffer: 0.4 })).toBe('poor');
  expect(read({ pauses: 3 })).toBe('poor');
  expect(read({}, 'reconnecting')).toBe('poor');
  expect(diagnose(null, true).health).toBe('unknown');
});

it('enables a second source without leaving settings or replacing the first', async () => {
  accounts = [account, { ...account, id: 8, name: 'Segunda', active: false }];
  serve((command, args) =>
    command === 'activate'
      ? accounts.map((a) => (a.id === args.id ? { ...a, active: true } : a))
      : undefined,
  );
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: /Gestionar fuentes/ }));
  const manage = await screen.findByRole('button', { name: 'Gestionar Segunda' });
  fireEvent.click(manage);
  expect(screen.getByRole('button', { name: 'Editar' })).toBeVisible();
  fireEvent.click(manage);
  expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
  fireEvent.click(await screen.findByRole('switch', { name: 'Activar Segunda' }));
  await waitFor(() => {
    expect(screen.getAllByRole('switch', { name: /Activar /, checked: true })).toHaveLength(2);
  });
  expect(called('activate')).toEqual([{ id: 8, active: true }]);
});

it('asks for the source on play, shows which ones work and resumes the shared checkpoint', async () => {
  const film = entry({ sources: 2, position: 82, duration: 900, enriched: true });
  serve((command, args) => {
    if (command === 'browse' && listing(args).kind === 'movie')
      return { items: [film], total: 1, categories: [] };
    if (command === 'title_info') return { item: film, episodes: [] };
    if (command === 'variants')
      return [entry({ id: '7:1', label: 'Salón' }), entry({ id: '8:42', label: 'Segunda' })];
    if (command === 'check_link')
      // Rust commands reject with stable codes instead of Error objects.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      return args.variant === '7:1' ? Promise.reject('gone') : { delay: 90, size: 2_100_000_000 };
    return undefined;
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Películas' }));
  fireEvent.click(await screen.findByRole('button', { name: /Abismo/ }));
  expect(screen.queryByText(/Otras versiones/)).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: /Continuar/ }));
  const picker = within(await screen.findByRole('dialog', { name: 'Elegir fuente' }));
  expect(await picker.findByRole('button', { name: /Salón.*Enlace caído/ })).toBeVisible();
  expect(called('play')).toHaveLength(0);
  fireEvent.click(await picker.findByRole('button', { name: /Segunda.*Disponible.*2,1 GB/ }));
  await waitFor(() => {
    expect(called('play')[0]).toMatchObject({
      request: { id: 0, media: '1', variant: '8:42', start: 82 },
    });
  });
});

it('reviews the manifest before saving an addon', async () => {
  accounts = [];
  serve((command) => {
    if (command === 'inspect_addon')
      return { name: 'Cinema', resources: ['catalog', 'meta', 'stream', 'subtitles'] };
    if (command === 'connect') return { ...account, kind: 'stremio', name: 'Cinema' };
    return undefined;
  });
  render(<App />);
  fireEvent.click(await screen.findByText('Addon de Stremio'));
  const url = 'https://demo.invalid/private/manifest.json';
  fireEvent.change(screen.getByPlaceholderText('https://ejemplo.com/manifest.json'), {
    target: { value: url },
  });
  fireEvent.click(screen.getByText('Revisar addon'));
  expect(await screen.findByRole('status')).toHaveTextContent('Subtítulos');
  expect(called('connect')).toHaveLength(0);
  fireEvent.click(screen.getByText('Instalar addon'));
  await screen.findByRole('navigation');
  expect(called('connect')[0]).toMatchObject({ name: 'Cinema', source: { kind: 'stremio', url } });
  expect(JSON.stringify(localStorage)).not.toContain('private');
});

const provider: Account = {
  ...account,
  kind: 'stremio',
  resources: ['stream'],
  name: 'Cinema',
  id: 88,
};

it('chooses a torrent for an IPTV movie after confirming a Cinemeta match', async () => {
  accounts = [
    account,
    provider,
    { ...provider, id: 89, name: 'Extra' },
    { ...provider, id: 90, active: false },
  ];
  const film = entry({ position: 82, duration: 900, enriched: true });
  serve((command, args) => {
    if (command === 'browse' && listing(args).kind === 'movie')
      return { items: [film], total: 1, categories: [] };
    if (command === 'title_info') return { item: film, episodes: [] };
    if (command === 'search_cinemeta') return [{ name: 'Abismo', year: '2024', id: 'tt12345' }];
    if (command === 'addon_choices')
      return args.addon === 88
        ? [{ key: 34, torrent: true, label: '1080p ESP', seeds: 45, onDemand: false }]
        : [];
    return undefined;
  });
  render(<App />);
  await card('Abismo');
  fireEvent.click(await screen.findByRole('button', { name: /Continuar/ }));
  fireEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Buscar' }),
  );
  fireEvent.click(await screen.findByText(/2024 · tt12345/));
  expect(await screen.findByText('Sin resultados para este título.')).toBeVisible();
  expect(called('addon_choices').map((a) => a.addon)).toEqual([88, 89]);
  expect(screen.getByRole('button', { name: /1080p ESP.*45 semillas/ })).toBeVisible();
  expect(called('check_link')).toHaveLength(0);
  fireEvent.click(await screen.findByText('1080p ESP'));
  await waitFor(() => {
    expect(called('play')[0]).toMatchObject({ request: { media: '1', start: 82, stream: 34 } });
  });
});

it('prefers regular episodes and queries the chosen IPTV episode using its series ID', async () => {
  accounts = [account, provider];
  const series = entry({
    id: '5',
    kind: 'series',
    title: 'Faro',
    enriched: true,
    metadata: { imdb: 'tt789' },
  });
  serve((command, args) => {
    if (command === 'browse' && listing(args).kind === 'series')
      return { items: [series], total: 1, categories: [] };
    if (command === 'title_info')
      return {
        item: series,
        episodes: [entry({ ...chapters[0], id: 'special', season: 0 }), ...chapters],
      };
    if (command === 'addon_choices')
      return [{ key: 45, label: 'HD', torrent: false, seeds: null, onDemand: true }];
    return undefined;
  });
  render(<App />);
  await card('Faro');
  expect(await screen.findByText('Ver T1 · E1')).toBeVisible();
  fireEvent.click(await screen.findByText('Capítulo 2'));
  // Opening these links may start work in the add-on, so it waits to be asked.
  expect(await screen.findByRole('button', { name: /HD.*Sin comprobar/ })).toBeVisible();
  expect(called('check_link')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: 'Comprobar enlaces' }));
  expect(await screen.findByRole('button', { name: /HD.*Disponible/ })).toBeVisible();
  expect(called('check_link')).toEqual([{ kind: 'episode', media: '12', stream: 45 }]);
  fireEvent.click(screen.getByText('Directo'));
  expect(called('addon_choices')[0]).toMatchObject({
    video: 'tt789:1:2',
    media: '12',
    kind: 'episode',
  });
  await waitFor(() => {
    expect(called('play')[0]).toMatchObject({ request: { media: '12', stream: 45 } });
  });
});

it('offers another source after a failure and remembers which one failed', async () => {
  const film = entry({ sources: 3, enriched: true });
  let running = 0;
  let most = 0;
  serve((command, args) => {
    if (command === 'browse' && listing(args).kind === 'movie')
      return { items: [film], total: 1, categories: [] };
    if (command === 'title_info') return { item: film, episodes: [] };
    if (command === 'variants')
      return ['7:1', '7:2', '7:3'].map((id) => entry({ id, label: 'Versión ' + id }));
    if (command === 'check_link') {
      most = Math.max(most, ++running);
      return Promise.resolve().then(() => {
        running--;
        return { delay: 4000, size: null };
      });
    }
    return undefined;
  });
  status = { ...playing, state: 'error', error: 'source', position: 0 };
  render(<App />);
  await card('Abismo');
  fireEvent.click(await screen.findByRole('button', { name: 'Reproducir' }));
  await waitFor(() => {
    expect(screen.getAllByRole('button', { name: /Versión.*Lento.*4 s/ })).toHaveLength(3);
  });
  // Accounts often allow a single connection.
  expect(most).toBe(1);
  fireEvent.click(screen.getByRole('button', { name: /Versión 7:2/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'Elegir otra fuente' }));
  expect(
    await screen.findByRole('button', { name: /Versión 7:2.*Falló al reproducir/ }),
  ).toBeVisible();
  expect(screen.queryByRole('region', { name: 'Reproductor' })).toBeNull();
  // What is known is not asked again.
  expect(called('check_link')).toHaveLength(3);
  status = playing;
  fireEvent.click(screen.getByRole('button', { name: /Versión 7:3/ }));
  await waitFor(() => {
    expect(called('play')[1]).toMatchObject({ request: { variant: '7:3' } });
  });
});

it('keeps the season on screen when the choice of a source is cancelled', async () => {
  accounts = [account, provider];
  render(<App />);
  await card('Faro');
  fireEvent.change(await screen.findByRole('combobox', { name: 'Temporada' }), {
    target: { value: '2' },
  });
  fireEvent.click(screen.getByText('Otro capítulo'));
  fireEvent.click(await screen.findByRole('button', { name: 'Cerrar fuentes' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('Otro capítulo')).toBeVisible();
  expect(called('play')).toHaveLength(0);
});

describe('Guide', () => {
  const hour = 3600;
  let now: number;
  /** Channel 1 has programmes of one hour, channel 3 has a hole and the rest have nothing. */
  let links: Record<string, string>;
  let stored: boolean;
  const timetable = (id: string): Timetable => {
    const show = (from: number, title: string) => ({
      start: now + from * hour,
      stop: now + (from + 1) * hour,
      title,
      description: 'Resumen de ' + title,
    });
    const name = links[id];
    const guide = { account: 7, channel: id, source: 'Salón', name: 'Canal ' + id, active: true };
    if (name)
      return {
        id,
        guide: { ...guide, channel: name, name, manual: true },
        items: stored ? [show(-0.5, 'Programa de ' + name)] : [],
      };
    const items =
      id === '1'
        ? [show(-0.5, 'Informativo'), show(0.5, 'Cine'), show(1.5, 'Concurso')]
        : id === '3'
          ? [show(-0.5, 'Debate'), show(2.5, 'Noche')]
          : [];
    return { id, guide: items.length ? { ...guide, manual: false } : null, items };
  };
  const open = async () => {
    render(<App />);
    const button = await screen.findByRole('button', { name: 'Guía' });
    button.focus();
    fireEvent.click(button);
    return screen.findByRole('grid', { name: 'Guía de programación' });
  };
  const press = (key: string, init = {}) =>
    fireEvent.keyDown(screen.getByRole('grid'), { key, ...init });
  const selected = () => screen.getByRole('gridcell', { selected: true });

  beforeEach(() => {
    now = Math.floor(Date.now() / 1000);
    links = {};
    stored = true;
    serve((command, args) => {
      if (command === 'timetable') return (args.media as string[]).map(timetable);
      if (command === 'guide_channels')
        return [
          { account: 7, source: 'Salón', channel: 'uno.es', name: 'Uno', current: null },
          { account: 8, source: 'Lista', channel: 'dos.es', name: 'Dos', current: 'Cine' },
        ];
      if (command === 'link_guide') {
        const target = args.target as { channel: string } | null;
        if (target) links[args.media as string] = target.channel;
        else links = {};
        return stored;
      }
      if (command !== 'browse' || listing(args).kind !== 'live') return undefined;
      const { offset, limit } = listing(args);
      const total = 50_000;
      return {
        items: Array.from({ length: Math.min(limit, total - offset) }, (_, i) => {
          const id = String(offset + i + 1);
          return entry({ id, kind: 'live', title: 'Canal ' + id });
        }),
        total,
        categories: ['Cine'],
      };
    });
  });

  it('crosses channels and times by keyboard, including holes, and returns from the player', async () => {
    const grid = await open();
    expect(grid).toHaveFocus();
    expect(await within(grid).findByText('Informativo')).toBeVisible();
    expect(selected()).toHaveAccessibleName(/^Informativo, /);
    expect(grid).toHaveAttribute('aria-activedescendant', selected().id);
    expect(screen.getByText('Resumen de Informativo')).toBeVisible();

    press('ArrowRight');
    expect(selected()).toHaveAccessibleName(/^Cine, /);
    // The channel below has nothing listed at that time.
    press('ArrowDown');
    expect(selected()).toHaveAccessibleName(/^Sin programación, /);
    press('ArrowDown');
    expect(selected()).toHaveAccessibleName(/^Sin programación, /);
    for (let i = 0; i < 4 && !selected().getAttribute('aria-label')?.startsWith('Noche'); i++)
      press('ArrowRight');
    expect(selected()).toHaveAccessibleName(/^Noche, /);
    press('Home');
    expect(selected()).toHaveAccessibleName(/^Debate, /);
    press('ArrowUp');
    expect(screen.getByText(/Puedes ver el canal igualmente/)).toBeVisible();

    press('Enter');
    await waitFor(() => {
      expect(called('play')[0]).toMatchObject({ request: { kind: 'live', media: '2' } });
    });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(called('play')[1]).toMatchObject({ request: { media: '3' } });
    });
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    await waitFor(() => {
      expect(screen.getByRole('grid')).toHaveFocus();
    });
    expect(screen.getByRole('heading', { name: 'Sin programación' })).toBeVisible();
  });

  it('mounts only the cells near the viewport of a large catalogue', async () => {
    const grid = await open();
    await within(grid).findByText('Informativo');
    expect(grid).toHaveAttribute('aria-rowcount', '50000');
    expect(within(grid).getAllByRole('row').length).toBeLessThan(40);
    expect(within(grid).getAllByRole('gridcell').length).toBeLessThan(150);
    press('End', { ctrlKey: true });
    expect(await within(grid).findByText('Canal 50000')).toBeVisible();
    await waitFor(() => {
      expect(called('timetable').at(-1)?.media).toContain('50000');
    });
    expect(within(grid).queryByText('Canal 1')).toBeNull();
    for (const { media } of called('timetable'))
      expect((media as string[]).length).toBeLessThan(41);
    press('Enter');
    await waitFor(() => {
      expect(called('play')[0]).toMatchObject({ request: { media: '50000' } });
    });
  });

  it('corrects a match, downloads its programmes and undoes it', async () => {
    const grid = await open();
    await within(grid).findByText('Informativo');
    stored = false;
    press('c');
    const dialog = within(await screen.findByRole('dialog', { name: 'Corregir guía' }));
    expect(dialog.getByText(/Canal 1 \(Salón\), asignada automáticamente/)).toBeVisible();
    expect(dialog.getByLabelText('Buscar en la guía')).toHaveValue('Canal 1');
    await dialog.findByText('Dos');
    const list = dialog.getByRole('listbox');
    fireEvent.keyDown(dialog.getByLabelText('Buscar en la guía'), { key: 'ArrowDown' });
    expect(list).toHaveFocus();
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'Enter' });
    await waitFor(() => {
      expect(called('refresh_guide')).toEqual([{ id: 8, wait: true }]);
    });
    expect(called('link_guide')).toEqual([
      { id: 0, media: '1', target: { account: 8, channel: 'dos.es' } },
    ]);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await screen.findByText(/Corregida/)).toBeVisible();
    expect(within(grid).queryByText('Informativo')).toBeNull();

    stored = true;
    fireEvent.click(screen.getByRole('button', { name: 'Corregir guía' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Volver a la automática' }));
    expect(await within(grid).findByText('Informativo')).toBeVisible();
    expect(called('link_guide').at(-1)).toEqual({ id: 0, media: '1', target: null });
  });

  it('keeps a correction whose download failed and explains it', async () => {
    const grid = await open();
    await within(grid).findByText('Informativo');
    stored = false;
    const answer = calls;
    press('c');
    const option = await screen.findByText('Dos');
    mockIPC((command, payload) => {
      answer.push([command, (payload ?? {}) as Args]);
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      if (command === 'refresh_guide') return Promise.reject('network');
      return command === 'link_guide' ? false : [];
    });
    fireEvent.click(option);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      /La corrección está guardada\. No se pudo contactar/,
    );
    expect(screen.getByRole('dialog')).toBeVisible();
  });
});

/** Answer the question of the system about movement. Without it nothing moves. */
const motion = (reduced: boolean) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
};

describe('Startup', () => {
  beforeEach(() => {
    document.body.insertAdjacentHTML('beforeend', '<div id="startup"></div>');
  });
  afterEach(() => {
    document.getElementById('startup')?.remove();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it.each([
    ['with motion', false],
    ['with reduced motion', true],
  ])('opens the first screen without waiting for the mark, %s', async (_, reduced) => {
    motion(reduced);
    render(<App />);
    const home = await screen.findByRole('button', { name: 'Inicio' });
    // Keys reach the first screen while the mark is still fading.
    expect(document.getElementById('startup')?.className).toBe(reduced ? undefined : 'done');
    home.focus();
    expect(home).toHaveFocus();
    await waitFor(
      () => {
        expect(document.getElementById('startup')).toBeNull();
      },
      { timeout: 3200 },
    );
    expect(home).toHaveFocus();
  });

  it('explains a slow start and opens as soon as it can', async () => {
    vi.useFakeTimers();
    let ready: ((list: Account[]) => void) | undefined;
    serve((command) =>
      command === 'accounts'
        ? new Promise<Account[]>((done) => {
            ready = done;
          })
        : undefined,
    );
    render(<App />);
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('Abriendo tu biblioteca');
    act(() => {
      vi.advanceTimersByTime(9000);
    });
    expect(screen.getByRole('status')).toHaveTextContent('más de lo normal');
    vi.useRealTimers();
    ready?.(accounts);
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
  });

  it('opens on a second try after the library fails', async () => {
    let broken = true;
    serve((command) =>
      // Rust commands reject with stable codes instead of Error objects.
      // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
      command === 'accounts' && broken ? Promise.reject('database') : undefined,
    );
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('biblioteca local');
    const retry = screen.getByRole('button', { name: 'Reintentar' });
    expect(retry).toHaveFocus();
    expect(document.getElementById('startup')).not.toBeNull();
    broken = false;
    fireEvent.click(retry);
    expect(await screen.findByRole('navigation')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe.each([
  ['with motion', false],
  ['with reduced motion', true],
])('Panels and actions %s', (_, reduced) => {
  beforeEach(() => {
    motion(reduced);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the focus back as soon as a player panel closes', async () => {
    render(<App />);
    await card('Abismo');
    fireEvent.click(screen.getByText(/Continuar ·/));
    await screen.findByText('09:00');
    const tool = screen.getByLabelText('Audio y subtítulos (C)');
    tool.focus();
    fireEvent.click(tool);
    const panel = screen.getByRole('region', { name: 'Audio y subtítulos' });
    fireEvent.keyDown(window, { key: 'ArrowDown' });
    expect(panel).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(tool).toHaveFocus();
    // It may still be leaving, but it no longer takes part in anything.
    if (reduced) expect(panel).not.toBeInTheDocument();
    else expect(panel.closest('[inert]')).not.toBeNull();
    await waitFor(() => {
      expect(panel).not.toBeInTheDocument();
    });
    expect(tool).toHaveFocus();
    expect(screen.getByRole('region', { name: 'Reproductor' })).toBeVisible();
  });

  it('saves a title without losing the focus', async () => {
    let favorite = false;
    serve((command, args) => {
      if (command === 'browse' && listing(args).kind === 'movie')
        return { items: [entry({ favorite })], total: 1, categories: [] };
      if (command === 'title_info')
        return { item: entry({ favorite, enriched: true }), episodes: [] };
      if (command === 'favorite') favorite = Boolean(args.value);
      return undefined;
    });
    render(<App />);
    await card('Abismo');
    const page = within(await screen.findByRole('main', { name: 'Abismo' }));
    fireEvent.click(await page.findByRole('button', { name: 'Guardar en listas' }));
    const save = await page.findByRole('button', { name: 'Favoritos' });
    expect(save.querySelector('.reaction')).not.toHaveClass('on');
    save.focus();
    fireEvent.click(save);
    expect(save).toBeEnabled();
    await waitFor(() => {
      expect(save).toHaveAttribute('aria-pressed', 'true');
    });
    expect(save).toHaveFocus();
    expect(save.querySelector('.reaction')).toHaveClass('on');
    fireEvent.click(save);
    await waitFor(() => {
      expect(save.querySelector('.reaction')).toHaveClass('off');
    });
    expect(called('favorite').map((a) => a.value)).toEqual([true, false]);
  });

  it('plays a trailer outside the history and returns to the title', async () => {
    const film = entry({ enriched: true, metadata: { trailer: 'aqz-KE-bpKQ' } });
    serve((command, args) => {
      if (command === 'browse' && listing(args).kind === 'movie')
        return { items: [film], total: 1, categories: [] };
      return command === 'title_info' ? { item: film, episodes: [] } : undefined;
    });
    render(<App />);
    await card('Abismo');
    const open = await screen.findByRole('button', { name: 'Tráiler' });
    const launch = async () => {
      open.focus();
      fireEvent.click(open);
      const dialog = await screen.findByRole('dialog', { name: 'Tráiler de Abismo' });
      const frame = within(dialog).getByTitle<HTMLIFrameElement>(/Vídeo del tráiler/);
      const say = (event: string, info: unknown, origin = 'https://www.youtube-nocookie.com') =>
        fireEvent(
          window,
          new MessageEvent('message', {
            origin,
            source: frame.contentWindow,
            data: JSON.stringify({ event, info }),
          }),
        );
      return { dialog: within(dialog), frame, say };
    };
    const first = await launch();
    let { dialog, say } = first;
    expect(new URL(first.frame.src)).toMatchObject({
      origin: 'https://www.youtube-nocookie.com',
      pathname: '/embed/aqz-KE-bpKQ',
    });
    expect(dialog.getByRole('button', { name: 'Reproducir tráiler' })).toHaveFocus();
    say('onReady', null);
    say('infoDelivery', { playerState: 1, currentTime: 3 });
    expect(dialog.getByRole('button', { name: 'Pausar tráiler' })).toHaveFocus();
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    expect(open).toHaveFocus();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    ({ dialog, say } = await launch());
    say('onError', 100, 'https://evil.example');
    expect(dialog.queryByRole('alert')).toBeNull();
    say('onError', 100);
    expect(dialog.getByRole('alert')).toHaveTextContent('ya no existe');
    expect(dialog.queryByTitle(/Vídeo del tráiler/)).toBeNull();
    const browser = dialog.getByRole('button', { name: 'Abrir en YouTube' });
    expect(browser).toHaveFocus();
    fireEvent.click(browser);
    expect(open).toHaveFocus();
    expect(called('open_link')).toEqual([{ id: 0, kind: 'movie', media: '1', site: 'trailer' }]);
    expect([...called('play'), ...called('progress'), ...called('watched')]).toEqual([]);

    vi.useFakeTimers();
    try {
      open.focus();
      fireEvent.click(open);
      const silent = within(screen.getByRole('dialog'));
      fireEvent.load(silent.getByTitle(/Vídeo del tráiler/));
      expect(silent.getByRole('status')).toHaveTextContent('Cargando tráiler');
      act(() => {
        vi.advanceTimersByTime(5100);
      });
      expect(silent.getByRole('alert')).toHaveTextContent('Revisa tu conexión');
      const again = silent.getByRole('button', { name: 'Reintentar' });
      expect(again).toHaveFocus();
      fireEvent.click(again);
      expect(silent.getByRole('status')).toHaveTextContent('Cargando tráiler');
      expect(silent.getByRole('button', { name: 'Reproducir tráiler' })).toHaveFocus();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('Phone remote', () => {
  const off: RemoteStatus = {
    address: null,
    networks: [{ address: '192.168.1.20', name: 'Wi-Fi' }],
    code: null,
    phones: [],
  };
  let remote: RemoteStatus;
  const code = {
    digits: '402913',
    expires: Date.now() / 1000 + 120,
    size: 21,
    path: 'M0 0h1v1h-1z',
  };
  const answer = (command: string, args: Args) => {
    if (command === 'remote_start') remote = { ...off, address: '192.168.1.20:8790', code };
    else if (command === 'remote_stop') remote = off;
    else if (command === 'remote_revoke')
      remote = { ...remote, phones: remote.phones.filter((p) => p.id !== args.id) };
    return /^remote_(status|start|stop|code|revoke)$/.test(command) ? remote : undefined;
  };
  beforeEach(() => {
    remote = off;
  });
  afterEach(() => {
    setRemote(null);
  });

  it('stays off until asked, shows the code and revokes a phone', async () => {
    serve(answer);
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
    const toggle = await screen.findByRole('switch', { name: /Usar un móvil como mando/ });
    expect(toggle).not.toBeChecked();
    expect(called('remote_start')).toEqual([]);
    fireEvent.click(toggle);
    expect(await screen.findByText('402913')).toBeVisible();
    expect(screen.getByRole('img', { name: /Código QR/ })).toBeVisible();
    expect(screen.getByText('http://192.168.1.20:8790')).toBeVisible();

    remote = { ...remote, code: null, phones: [{ id: 3, name: 'iPhone', paired: 1 }] };
    await act(() => emit('remote', { type: 'changed' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Quitar acceso a iPhone' }));
    await waitFor(() => {
      expect(screen.queryByText('iPhone')).toBeNull();
    });
    expect(called('remote_revoke')).toEqual([{ id: 3 }]);
    expect(document.activeElement).toContainElement(
      screen.getByRole('button', { name: 'Nuevo código' }),
    );
    toggle.focus();
    fireEvent.click(toggle);
    await waitFor(() => {
      expect(toggle).not.toBeChecked();
    });
    expect(toggle).toHaveFocus();
  });

  it('obeys the phone like the keyboard and tells it what is playing', async () => {
    remote = { ...off, address: '192.168.1.20:8790' };
    serve((command, args) => {
      if (command === 'browse' && listing(args).kind === 'live')
        return { items: channels, total: 2, categories: [] };
      return answer(command, args);
    });
    render(<App />);
    await card('Uno');
    const last = () => called('remote_playing').at(-1)?.playing;
    await waitFor(() => {
      expect(last()).toMatchObject({ title: 'Uno', state: 'playing', canNext: true });
    });
    const send = (action: string, value: number | null = null) =>
      act(() => emit('remote', { type: 'command', action, value }));
    await send('play');
    await send('volume', 30);
    await send('mute', 0);
    await send('pause');
    // Already playing and already audible, so two of them change nothing.
    expect(actions()).toMatchObject([{ action: 'volume', value: 30 }, { action: 'pause' }]);
    await send('next');
    await waitFor(() => {
      expect(called('play')[1]).toMatchObject({ request: { media: '2' } });
    });
    await waitFor(() => {
      expect(last()).toMatchObject({ title: 'Dos', volume: 30, canNext: false, canBack: true });
    });
    // Back on the phone's pad leaves the player, as Escape does.
    await send('navigate', 5);
    expect(last()).toBeNull();
    await send('pause');
    expect(called('play')).toHaveLength(2);
  });
});

it('reveals only the requested unwatched episode', async () => {
  prefer({ spoilers: true });
  render(<App />);
  await card('Faro');
  const buttons = await screen.findAllByText('Mostrar detalles');
  expect(screen.queryByText('Capítulo 1')).toBeNull();
  const first = buttons[0];
  if (!first) throw new Error('Missing reveal button');
  fireEvent.click(first);
  expect(screen.getByText('Capítulo 1')).toBeVisible();
  expect(screen.queryByText('Capítulo 2')).toBeNull();
});

it('groups simultaneous broadcasts and replaces rescheduled sports', async () => {
  const start = Math.floor(Date.now() / 1000) - 60;
  let title = 'NBA · Final';
  serve((command, args) => {
    if (command === 'browse' && listing(args).kind === 'live')
      return { items: channels, total: 2, categories: [] };
    if (command === 'timetable')
      return channels.map((c) => ({
        id: c.id,
        items: [
          { title, start, stop: start + 3600, description: null },
          { title: 'F1 · Carrera', start: start + 3600, stop: start + 7200, description: null },
        ],
      }));
    return undefined;
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Deportes' }));
  expect(await screen.findAllByText(title)).toHaveLength(1);
  expect(screen.getByText('Ver Uno')).toBeVisible();
  expect(screen.getByText('F1 · Carrera')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Motor' }));
  expect(screen.queryByText(title)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Todos' }));
  expect(screen.getByText('Ver Dos')).toBeVisible();
  title = 'Tenis · Semifinal';
  fireEvent.click(screen.getByText('Actualizar'));
  expect(await screen.findByText(title)).toBeVisible();
  expect(screen.queryByText('NBA · Final')).toBeNull();
  fireEvent.click(screen.getByText('Ver Dos'));
  await waitFor(() => {
    expect(called('play')[0]).toMatchObject({ request: { media: '2' } });
  });
});

it('keeps favorites and personal lists under one navigation entry', async () => {
  render(<App />);
  const nav = within(await screen.findByRole('navigation'));
  expect(nav.queryByText('Mi lista')).toBeNull();
  expect(nav.queryByText('Sagas')).toBeNull();
  fireEvent.click(nav.getByText('Mis listas'));
  const tabs = within(await screen.findByRole('group', { name: 'Listas' }));
  expect(tabs.getByText('Favoritos')).toHaveAttribute('aria-pressed', 'true');
  fireEvent.change(screen.getByLabelText('Nueva lista'), { target: { value: 'Para el sábado' } });
  fireEvent.click(screen.getByText('Crear lista'));
  expect(await tabs.findByText(/Para el sábado/)).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(tabs.getByText('Favoritos'));
  expect(tabs.getByText(/Para el sábado/)).toBeVisible();
});

describe('Phone remote while playing', () => {
  afterEach(() => {
    setRemote(null);
  });

  it('shares tracks and fullscreen, and obeys the new controls', async () => {
    serve((command, args) => {
      if (command === 'browse' && listing(args).kind === 'live')
        return { items: channels, total: 2, categories: [] };
      if (command.startsWith('remote_'))
        return {
          address: '192.168.1.20:8790',
          networks: [{ address: '192.168.1.20', name: 'Wi-Fi' }],
          code: null,
          phones: [],
        };
      return undefined;
    });
    render(<App />);
    await card('Uno');
    const last = () => called('remote_playing').at(-1)?.playing as Record<string, unknown>;
    await waitFor(() => {
      expect(last()).toMatchObject({
        fullscreen: false,
        audio: [{ id: 1, selected: true }],
        subtitles: [{ id: 1, selected: false }],
      });
    });
    const send = (action: string, value: number | null = null) =>
      act(() => emit('remote', { type: 'command', action, value }));
    await send('fullscreen');
    await send('subtitles', 1);
    await send('audio', 1);
    await waitFor(() => {
      expect(actions()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ action: 'fullscreen' }),
          expect.objectContaining({ action: 'sub', value: 1 }),
          expect.objectContaining({ action: 'audio', value: 1 }),
        ]),
      );
    });
    await waitFor(() => {
      expect(last()).toMatchObject({ subtitles: [{ id: 1, selected: true }] });
    });
  });
});

describe('Phone remote on other screens', () => {
  it('tells the phone the main actions of the screen and presses the one it asks for', async () => {
    const film = entry({ enriched: true, metadata: { trailer: 'aqz-KE-bpKQ' } });
    serve((command, args) => {
      if (command === 'browse' && listing(args).kind === 'movie')
        return { items: [film], total: 1, categories: [] };
      return command === 'title_info' ? { item: film, episodes: [] } : undefined;
    });
    render(<App />);
    await card('Abismo');
    await screen.findByRole('button', { name: 'Tráiler' });
    const last = () => (called('remote_screen').at(-1)?.screen as { actions: string[] }).actions;
    await waitFor(() => {
      expect(last()).toEqual(['Reproducir', 'Tráiler']);
    });
    await act(() => emit('remote', { type: 'command', action: 'act', value: 1 }));
    await screen.findByRole('dialog', { name: 'Tráiler de Abismo' });
    // Inside the trailer, the title page no longer offers anything.
    await waitFor(() => {
      expect(last()).not.toContain('Reproducir');
    });
  });
});

it('writes from the phone keyboard into the search box', async () => {
  const film = entry({ title: 'Abismo' });
  serve((command, args) => {
    if (command !== 'browse') return undefined;
    const { kind, query } = listing(args);
    return kind === 'movie' && query
      ? { items: [film], total: 1, categories: [] }
      : { items: [], total: 0, categories: [] };
  });
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Buscar' }));
  const box = await screen.findByLabelText<HTMLInputElement>('Buscar títulos');
  const last = () => called('remote_screen').at(-1)?.screen as { field: unknown };
  await waitFor(() => {
    expect(last().field).toEqual({ label: 'Buscar títulos', value: '' });
  });
  await act(() => emit('remote', { type: 'text', text: 'Abis' }));
  expect(box.value).toBe('Abis');
  await screen.findByRole('region', { name: 'Películas · 1' });
  await waitFor(() => {
    expect(last().field).toEqual({ label: 'Buscar títulos', value: 'Abis' });
  });
  // Away from a text field, the phone has nothing to write into.
  box.blur();
  await waitFor(() => {
    expect(last().field).toBeNull();
  });
  await act(() => emit('remote', { type: 'text', text: 'Otra' }));
  expect(box.value).toBe('Abis');
});

describe('TV server', () => {
  const off = {
    address: null,
    networks: [{ address: '192.168.1.20', name: 'Wi-Fi' }],
    name: 'HerreraTV (SALON)',
    quality: 'high',
    ffmpeg: 'bundled',
    pipeline: null,
    probing: false,
    sound: null,
    watching: 0,
    failed: false,
  };

  it('announces itself only when asked and tells how to open it on the TV', async () => {
    let cast: Record<string, unknown> = off;
    serve((command, args) => {
      if (command === 'cast_start') cast = { ...off, address: '192.168.1.20:8791' };
      else if (command === 'cast_stop') cast = off;
      else if (command === 'cast_quality') cast = { ...cast, quality: args.quality };
      return command.startsWith('cast_') ? cast : undefined;
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
    const toggle = await screen.findByRole('switch', { name: /Ver esta pantalla en la TV/ });
    expect(toggle).not.toBeChecked();
    expect(called('cast_start')).toEqual([]);
    fireEvent.click(toggle);
    expect(await screen.findByText('Esperando a la TV…')).toBeVisible();
    expect(screen.getByText('HerreraTV (SALON)')).toBeVisible();
    expect(screen.getByText(/abre la app/)).toHaveTextContent('Multimedia');
    fireEvent.change(screen.getByRole('combobox', { name: /Calidad/ }), {
      target: { value: 'medium' },
    });
    await waitFor(() => {
      expect(called('cast_quality')).toEqual([{ quality: 'medium' }]);
    });
    cast = { ...cast, watching: 1, pipeline: 'gpu' };
    await act(() => emit('cast', null));
    expect(await screen.findByText('La TV está viendo esta pantalla.')).toBeVisible();
    expect(screen.getByText(/NVENC/)).toBeVisible();
    fireEvent.click(toggle);
    await waitFor(() => {
      expect(toggle).not.toBeChecked();
    });
  });

  it('says when FFmpeg is missing', async () => {
    serve((command) => (command === 'cast_status' ? { ...off, ffmpeg: null } : undefined));
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
    expect(await screen.findByText(/No se encuentra FFmpeg/)).toHaveTextContent(
      'reinstala la aplicación',
    );
  });
});

describe('Network warning', () => {
  const sick = {
    checked: true,
    public: ['Casa (Wi-Fi)'],
    blocked: ['herreratv.exe'],
    allowed: false,
    fixes: ['private', 'unblock', 'allow'],
  };
  afterEach(() => {
    forgetNetworkHealth();
    setRemote(null);
  });

  it('explains a public network and changes nothing until confirmed', async () => {
    let health: Record<string, unknown> = sick;
    serve((command) => {
      if (command === 'network_health') return health;
      if (command === 'network_fix') {
        health = { ...sick, public: [], blocked: [], allowed: true, fixes: [] };
        return health;
      }
      if (command.startsWith('remote_'))
        return {
          address: '192.168.1.20:8790',
          networks: [{ address: '192.168.1.20', name: 'Wi-Fi' }],
          code: null,
          phones: [],
        };
      return undefined;
    });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
    const warning = await screen.findByRole('region', { name: 'Aviso de red' });
    expect(warning).toHaveTextContent('Puede que el móvil no conecte.');
    expect(warning).toHaveTextContent('«Casa (Wi-Fi)» está marcada como pública');
    const region = within(warning);
    fireEvent.click(region.getByRole('button', { name: '¿Qué hago?' }));
    expect(region.getByText(/Red privada/)).toBeVisible();
    fireEvent.click(region.getByRole('button', { name: 'Corregir…' }));
    expect(region.getByText(/Marcar como privada: Casa \(Wi-Fi\)/)).toBeVisible();
    expect(called('network_fix')).toEqual([]);
    fireEvent.click(region.getByRole('button', { name: 'Corregir ahora' }));
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Aviso de red' })).toBeNull();
    });
    expect(called('network_fix')).toEqual([{ fixes: ['private', 'unblock', 'allow'] }]);
  });
});
