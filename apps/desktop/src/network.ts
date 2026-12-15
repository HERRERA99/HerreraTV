// SPDX-License-Identifier: GPL-3.0-or-later
// What Windows says about the network and its firewall, asked once per session.
import { useSyncExternalStore } from 'react';
import { api } from './api';

export type NetworkFix = 'private' | 'unblock' | 'allow';
export interface NetworkHealth {
  /** Windows answered. Without it nothing else is known. */
  checked: boolean;
  /** Connected networks marked as public. */
  public: string[];
  /** Firewall rules that block HerreraTV. */
  blocked: string[];
  /** A rule lets HerreraTV receive connections on private networks. */
  allowed: boolean;
  fixes: NetworkFix[];
}

let health: NetworkHealth | null = null;
let checking: Promise<void> | null = null;
const listeners = new Set<() => void>();
export function publish(next: NetworkHealth | null) {
  health = next;
  for (const notify of listeners) notify();
}
/** Ask Windows once per session, or again when `force`. */
export function check(force = false) {
  if (checking || (health && !force)) return checking;
  checking = api
    .networkHealth()
    .then((found) => {
      publish(found && Array.isArray(found.fixes) ? found : null);
    })
    .catch(() => undefined)
    .finally(() => {
      checking = null;
    });
  return checking;
}
function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}
/** Forget what was found, for tests. */
export function forgetNetworkHealth() {
  health = null;
  checking = null;
}

export const useNetworkHealth = () => useSyncExternalStore(subscribe, () => health);
