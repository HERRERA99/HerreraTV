// SPDX-License-Identifier: GPL-3.0-or-later
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { App } from './App';
import { episodeLabel, resumeAt, time, trackName, type Account, type Entry } from './api';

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
  ...value,
});
const account: Account = {
  id: 7,
  name: 'Salón',
  kind: 'xtream',
  updated: Date.now() / 1000,
  live: 2,
  movie: 1,
  series: 1,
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
const playing = {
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
  error: null as string | null,
  tracks: [
    { kind: 'audio', id: 1, lang: 'spa', title: '', selected: true },
    { kind: 'sub', id: 1, lang: 'eng', title: '', selected: false },
  ],
};

type Args = Record<string, unknown>;
let calls: [string, Args][];
let accounts: Account[];
let status: typeof playing;
const called = (name: string) => calls.filter(([c]) => c === name).map(([, args]) => args);
const actions = () => called('control').filter((a) => a.action !== 'status');

beforeEach(() => {
  localStorage.clear();
  calls = [];
  accounts = [account];
  status = playing;
  // jsdom does not implement modal dialogs or scrolling.
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  Element.prototype.scrollIntoView = () => undefined;
  Object.assign(globalThis, { isTauri: true });
  mockIPC((command, payload) => {
    const args = (payload ?? {}) as Args;
    calls.push([command, args]);
    switch (command) {
      case 'accounts':
        return accounts;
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
        const items = rows[String(args.kind)] ?? [];
        return { items, total: items.length, categories: [] };
      }
      case 'episodes':
        return chapters;
      case 'control':
        return args.action === 'status' ? status : null;
      default:
        return null;
    }
  });
});
afterEach(() => {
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
});
