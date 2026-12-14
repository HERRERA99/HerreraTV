// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { isTauri } from '@tauri-apps/api/core';
import { api, message, type Update } from './api';
import { usePreferences } from './preferences';

const every = 6 * 3_600_000;

/** Follows the updates, which Rust runs in the background. Failures are part of the state. */
export function useUpdates() {
  const [update, show] = useState<Update>({ state: 'idle' });
  const [error, fail] = useState('');
  const automatic = usePreferences().updates;
  useEffect(() => {
    if (!isTauri()) return;
    let current = true;
    const stop = listen<Update>('update', ({ payload }) => {
      current = false;
      show(payload);
    });
    // An event is always newer than this answer.
    void stop.then(api.updateStatus).then((found) => {
      if (current) show(found);
    });
    return () => {
      current = false;
      void stop.then((end) => {
        end();
      });
    };
  }, []);
  useEffect(() => {
    if (!isTauri()) return;
    const run = () => void api.automaticUpdates(automatic);
    run();
    if (!automatic) return;
    const timer = setInterval(run, every);
    return () => {
      clearInterval(timer);
    };
  }, [automatic]);
  return {
    update,
    error,
    check: () => {
      fail('');
      void api.checkUpdate();
    },
    install: () => {
      fail('');
      // The application closes. An answer means that it could not.
      void api.installUpdate().catch((e: unknown) => {
        fail(message(e));
      });
    },
  };
}
export type Updates = ReturnType<typeof useUpdates>;
