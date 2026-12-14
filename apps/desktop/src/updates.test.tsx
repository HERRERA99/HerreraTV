// SPDX-License-Identifier: GPL-3.0-or-later
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { emit } from '@tauri-apps/api/event';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { App } from './App';
import type { Account, Update } from './api';
import { prefer } from './preferences';

const account: Account = {
  id: 7,
  active: true,
  name: 'Salón',
  kind: 'url',
  updated: Date.now() / 1000,
  live: 1,
  movie: 0,
  series: 0,
  guided: Date.now() / 1000,
};
const channel = {
  id: '1',
  kind: 'live',
  title: 'Uno',
  label: 'Uno',
  category: 'Cine',
  logo: null,
  audio: [],
  sources: 1,
  position: 0,
  duration: 0,
};
const ready: Update = { state: 'ready', version: '0.3.0' };

let found: Update;
let calls: [string, unknown][];
const called = (name: string) => calls.filter(([command]) => command === name);
const change = (update: Update) => act(() => emit('update', update));
const notice = () => screen.queryByRole('region', { name: 'Actualización' });

beforeEach(() => {
  localStorage.clear();
  prefer({ updates: true });
  calls = [];
  found = { state: 'current' };
  Object.assign(globalThis, { isTauri: true });
  mockIPC(
    (command, args) => {
      calls.push([command, args]);
      switch (command) {
        case 'accounts':
          return [account];
        case 'app_info':
          return { name: 'HerreraTV', version: '0.2.0' };
        case 'update_status':
          return found;
        case 'install_update':
          // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
          return Promise.reject('update_copies');
        case 'browse':
          return { items: [channel], total: 1, categories: [] };
        case 'category_rows':
          return (args as { groups: unknown[] }).groups.map(() => []);
        case 'control':
        case 'remote_status':
          return null;
        default:
          return [];
      }
    },
    { shouldMockEvents: true },
  );
});
afterEach(async () => {
  // The page stops listening to events before the mocks go away.
  cleanup();
  await Promise.resolve();
  clearMocks();
});

async function settings() {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'Ajustes' }));
  const heading = await screen.findByRole('heading', { name: 'Actualizaciones' });
  return within(heading.nextElementSibling as HTMLElement);
}

it('offers a downloaded version and explains why it could not be installed', async () => {
  found = ready;
  render(<App />);
  const offer = within(await screen.findByRole('region', { name: 'Actualización' }));
  expect(offer.getByRole('status')).toHaveTextContent(
    'HerreraTV 0.3.0 está lista. Si lo dejas para luego, se instalará al cerrar la aplicación.',
  );
  fireEvent.click(offer.getByRole('button', { name: 'Reiniciar y actualizar' }));
  expect(await offer.findByText(/Cierra las demás ventanas/)).toBeVisible();
  fireEvent.click(offer.getByRole('button', { name: 'Más tarde' }));
  expect(notice()).toBeNull();
  expect(screen.getByRole('navigation')).toBeVisible();
});

it('shows the version, the download and the result in settings', async () => {
  const panel = await settings();
  expect(await panel.findByText('HerreraTV 0.2.0')).toBeVisible();
  expect(panel.getByText('Tienes la última versión.')).toBeVisible();
  fireEvent.click(panel.getByRole('button', { name: 'Buscar actualizaciones' }));
  expect(called('check_update')).toHaveLength(1);

  await change({ state: 'downloading', version: '0.3.0', received: 10, total: 40 });
  expect(panel.getByText('Descargando la versión 0.3.0…')).toBeVisible();
  expect(panel.getByRole('progressbar')).toHaveAttribute('value', '10');
  expect(panel.getByRole('button', { name: 'Buscar actualizaciones' })).toBeDisabled();
  expect(notice()).toBeNull();

  await change(ready);
  expect(panel.getByText(/0\.3\.0 está lista/)).toBeVisible();
  expect(panel.getByRole('button', { name: 'Reiniciar y actualizar' })).toBeEnabled();
});

it.each([
  ['update_network', /No se pudo conectar con GitHub/],
  ['update_signature', /su firma no es válida/],
  ['update_manifest', /no ha devuelto una versión válida/],
])('keeps working after %s and only reports it in settings', async (error, text) => {
  found = { state: 'failed', error };
  render(<App />);
  expect(await screen.findByRole('navigation')).toBeVisible();
  expect(notice()).toBeNull();
  expect(screen.queryByText(text)).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Ajustes' }));
  expect(await screen.findByText(text)).toBeVisible();
  expect(screen.getByRole('button', { name: 'Buscar actualizaciones' })).toBeEnabled();
});

it('leaves the notice behind the player until playback ends', async () => {
  render(<App />);
  fireEvent.click(await screen.findByRole('button', { name: 'En directo' }));
  fireEvent.keyDown(await screen.findByTitle('Uno'), { key: 'Enter' });
  fireEvent.click(screen.getByTitle('Uno'));
  await waitFor(() => {
    expect(called('play')).not.toHaveLength(0);
  });
  await change(ready);
  // The stylesheet hides everything inside an inert library.
  expect(notice()?.closest('[inert]')).not.toBeNull();
  fireEvent.keyDown(window, { key: 'Escape' });
  await waitFor(() => {
    expect(notice()?.closest('[inert]')).toBeNull();
  });
  expect(notice()).not.toBeNull();
});

it('offers the new version when the library does not open', async () => {
  found = ready;
  mockIPC(
    (command) =>
      command === 'accounts'
        ? // eslint-disable-next-line @typescript-eslint/prefer-promise-reject-errors
          Promise.reject('database')
        : found,
    { shouldMockEvents: true },
  );
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Reintentar' })).toHaveFocus();
  expect(notice()).toBeVisible();
});

it('asks before everything when automatic updates are off', async () => {
  prefer({ updates: false });
  found = { state: 'idle' };
  const panel = await settings();
  expect(called('automatic_updates')).toEqual([['automatic_updates', { enabled: false }]]);
  expect(panel.getByText(/automáticas están desactivadas/)).toBeVisible();
  await change(ready);
  expect(panel.getByText(/Reinicia para instalarla/)).toBeVisible();

  fireEvent.click(panel.getByRole('switch', { name: /Actualizar automáticamente/ }));
  await waitFor(() => {
    expect(called('automatic_updates').at(-1)?.[1]).toEqual({ enabled: true });
  });
});

it('explains a copy that cannot update itself', async () => {
  found = { state: 'unsupported' };
  const panel = await settings();
  expect(await panel.findByText(/no procede del instalador publicado/)).toBeVisible();
  expect(panel.getByRole('button', { name: 'Buscar actualizaciones' })).toBeDisabled();
});
