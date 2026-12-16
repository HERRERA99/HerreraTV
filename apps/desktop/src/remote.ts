// SPDX-License-Identifier: GPL-3.0-or-later
// Link with the phone remote. The desktop decides what a command means, so a phone does the
// same as the keyboard and the viewer sees it on screen.
import { listen } from '@tauri-apps/api/event';
import { useEffect, useSyncExternalStore } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useEffectEvent } from 'react';
import { api, episodeLabel, visibleName, type Entry } from './api';
import { usePreferences } from './preferences';
import { press, presses } from './steer';

export interface RemoteStatus {
  /** Where the phone finds the remote, or null while it is off. */
  address: string | null;
  /** Addresses of this computer, the usual one first. */
  networks: { address: string; name: string }[];
  code: {
    digits: string;
    /** Unix seconds. */
    expires: number;
    /** Modules per side of the QR code, and its dark modules as an SVG path. */
    size: number;
    path: string;
  } | null;
  phones: { id: number; name: string; paired: number }[];
}
export interface RemoteCommand {
  action:
    | 'play'
    | 'pause'
    | 'mute'
    | 'volume'
    | 'seek'
    | 'jump'
    | 'next'
    | 'previous'
    | 'navigate'
    | 'fullscreen'
    | 'source'
    | 'audio'
    | 'subtitles'
    | 'act';
  value: number | null;
}
/** What the phone shows. */
export interface RemotePlaying {
  title: string;
  caption: string;
  live: boolean;
  state: string;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  canSeek: boolean;
  canNext: boolean;
  canBack: boolean;
  fullscreen: boolean;
  /** Labels of the sources the player can switch to, and the one playing. */
  sources: string[];
  source: number;
  audio: RemoteChoice[];
  subtitles: RemoteChoice[];
}
/** An audio or subtitle track. */
export interface RemoteChoice {
  id: number;
  label: string;
  selected: boolean;
}
interface BrowseRequest {
  type: 'browse';
  request: number;
  kind: 'live' | 'movie' | 'series' | 'episodes' | 'open';
  token: string;
  query: string;
  offset: number;
}
type Notice =
  | BrowseRequest
  | { type: 'changed' }
  | { type: 'text'; text: string }
  | ({ type: 'command' } & RemoteCommand);

let status: RemoteStatus | null = null;
const listeners = new Set<() => void>();
export function setRemote(next: RemoteStatus | null) {
  status = next;
  for (const notify of listeners) notify();
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
export const useRemoteStatus = () => useSyncExternalStore(subscribe, () => status);

/**
 * The main actions of what is on screen, such as Play on a title page: controls marked with
 * `data-remote-action`, in the open dialog if there is one. The phone shows them as buttons.
 */
export function mainActions() {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  const scope: ParentNode = dialogs[dialogs.length - 1] ?? document;
  return [...scope.querySelectorAll<HTMLElement>('[data-remote-action]')]
    .filter((e) => !e.matches(':disabled') && !e.closest('[hidden], [inert], [aria-hidden="true"]'))
    .slice(0, 4);
}
const actionLabel = (e: HTMLElement) =>
  ([e.dataset.remoteAction, e.getAttribute('aria-label'), e.textContent].find(Boolean) ?? '')
    .replace(/\s+/g, ' ')
    .trim();

const TYPED =
  'input:is(:not([type]), [type=text], [type=search], [type=email], [type=url]):not([readonly], :disabled), textarea:not([readonly], :disabled)';

/** The text field with the focus, which the phone keyboard can write into. */
function typedField() {
  const active = document.activeElement;
  const text = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
  return text && active.matches(TYPED) ? active : null;
}
const fieldLabel = (field: HTMLInputElement | HTMLTextAreaElement) =>
  [field.getAttribute('aria-label'), field.placeholder, field.labels?.[0]?.textContent, 'Texto']
    .find(Boolean)
    ?.replace(/\s+/g, ' ')
    .trim() ?? 'Texto';

/** Write the phone's text into the focused field as if it had been typed there. */
export function typeText(text: string) {
  const field = typedField();
  if (!field || field.value === text) return;
  // React watches the property of the field itself, so set it through the prototype.
  Reflect.set(Object.getPrototypeOf(field) as object, 'value', text, field);
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

let obey: ((command: RemoteCommand) => void) | null = null;
/** Whether a player is open and takes the keys. */
export const playerOpen = () => obey !== null;

/** Receive the commands while a player is open. */
export function onCommand(handler: (command: RemoteCommand) => void) {
  obey = handler;
  return () => {
    if (obey === handler) obey = null;
  };
}

/** Keep the link with the remote while the library is open. */
export function useRemoteLink(start: (item: Entry, items: Entry[]) => void, generation: number) {
  const launch = useEffectEvent(start);
  const { safe } = usePreferences();
  useEffect(() => {
    let alive = true;
    const choices = new Map<string, { item: Entry; items: Entry[] }>();
    async function browse({ kind, query, offset, token }: BrowseRequest) {
      const choice = choices.get(token);
      let items: Entry[];
      if (kind === 'open') {
        if (!choice || choice.item.kind === 'series' || !alive) return null;
        const { item, items: queue } = choice;
        if (item.kind !== 'live' && !item.variant) {
          const versions = await api.variants(0, item);
          if (!choices.has(token)) return null;
          if (versions.length > 1) {
            choices.delete(token);
            return versions.slice(0, 30).map((version) => {
              const key = crypto.randomUUID();
              choices.set(key, { item: { ...item, variant: version.id }, items: queue });
              return { token: key, label: version.label, series: false };
            });
          }
          const first = versions[0];
          if (first) {
            launch({ ...item, variant: first.id }, queue);
            return [];
          }
        }
        launch(item, queue);
        return [];
      }
      if (kind === 'episodes') {
        if (choice?.item.kind !== 'series') return null;
        const series = choice.item;
        const cached = await api.title(0, 'series', series.id);
        items = cached.episodes.length
          ? cached.episodes
          : (await api.title(0, 'series', series.id, true)).episodes;
      } else {
        items = (
          await api.browse(0, { kind, query, offset, category: '', limit: 30, filters: { safe } })
        ).items;
      }
      if (!alive) return null;
      const page = kind === 'episodes' ? items.slice(offset, offset + 30) : items;
      const rows = page.map((item) => {
        const key = crypto.randomUUID();
        choices.set(key, { item, items });
        return {
          token: key,
          label:
            item.kind === 'episode'
              ? episodeLabel(item) || visibleName(item)
              : item.title + (item.year ? ' · ' + String(item.year) : ''),
          series: item.kind === 'series',
        };
      });
      for (const key of choices.keys()) {
        if (choices.size <= 300) break;
        choices.delete(key);
      }
      return rows;
    }
    let stop: (() => void) | null = null;
    const refresh = () => {
      void api
        .remoteStatus()
        .then((found) => {
          if (alive) setRemote(found);
        })
        .catch(() => undefined);
    };
    void listen<Notice>('remote', ({ payload }) => {
      if (payload.type === 'command') {
        const name = presses[payload.value ?? -1];
        if (payload.action === 'act') {
          const target = mainActions()[payload.value ?? -1];
          target?.focus({ preventScroll: true });
          target?.click();
        } else if (payload.action !== 'navigate') obey?.(payload);
        else if (name) press(name, !!obey);
      } else if (payload.type === 'text') {
        typeText(payload.text);
      } else if (payload.type === 'browse') {
        void browse(payload)
          .catch(() => null)
          .then((rows) => invoke('remote_results', { request: payload.request, rows }))
          .catch(() => undefined);
      } else refresh();
    })
      .then((off) => {
        if (alive) stop = off;
        else off();
      })
      .catch(() => undefined);
    refresh();
    // Tell the phone the main actions of the screen whenever they change.
    let sent = '';
    let timer = 0;
    const report = () => {
      const field = typedField();
      const screen = {
        actions: mainActions().map(actionLabel),
        field: field ? { label: fieldLabel(field), value: field.value } : null,
      };
      const text = JSON.stringify(screen);
      if (text === sent || !alive) return;
      sent = text;
      void invoke('remote_screen', { screen }).catch(() => undefined);
    };
    const later = () => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        report();
      }, 150);
    };
    const observer = new MutationObserver(later);
    // The focus and what is typed do not change the document.
    for (const name of ['focusin', 'focusout', 'input'] as const)
      document.addEventListener(name, later);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['disabled', 'hidden', 'inert', 'aria-hidden', 'open', 'data-remote-action'],
    });
    report();
    return () => {
      alive = false;
      choices.clear();
      stop?.();
      observer.disconnect();
      for (const name of ['focusin', 'focusout', 'input'] as const)
        document.removeEventListener(name, later);
      clearTimeout(timer);
    };
  }, [generation, safe]);
}
