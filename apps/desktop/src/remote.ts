// SPDX-License-Identifier: GPL-3.0-or-later
// Link with the phone remote. The desktop decides what a command means, so a phone does the
// same as the keyboard and the viewer sees it on screen.
import { listen } from '@tauri-apps/api/event';
import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api';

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
  action: 'play' | 'pause' | 'mute' | 'volume' | 'seek' | 'jump' | 'next' | 'previous';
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
}
type Notice = { type: 'changed' } | ({ type: 'command' } & RemoteCommand);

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

let obey: ((command: RemoteCommand) => void) | null = null;
/** Receive the commands while a player is open. */
export function onCommand(handler: (command: RemoteCommand) => void) {
  obey = handler;
  return () => {
    if (obey === handler) obey = null;
  };
}

/** Keep the link with the remote while the library is open. */
export function useRemoteLink() {
  useEffect(() => {
    let alive = true;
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
      if (payload.type === 'command') obey?.(payload);
      else refresh();
    })
      .then((off) => {
        if (alive) stop = off;
        else off();
      })
      .catch(() => undefined);
    refresh();
    return () => {
      alive = false;
      stop?.();
    };
  }, []);
}
