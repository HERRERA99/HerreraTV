// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useLayoutEffect, useState } from 'react';
import { api, message, type Account } from './api';
import { updateGuide } from './guide';
import { forgetLinks } from './links';
import { uncover } from './motion';
import { Profiles } from './Profiles';
import { Startup } from './Startup';
import { Welcome } from './Welcome';
import { Library } from './Library';
import { Settings } from './Settings';
import { useUpdates } from './updates';
import { UpdateNotice } from './UpdatePanel';
import './library.css';

const refreshing = new Map<number, Promise<Account>>();
function refresh(account: Account) {
  const pending = refreshing.get(account.id);
  if (pending) return pending;
  const job = api.connect(account.name, null, account.id).finally(() => {
    refreshing.delete(account.id);
  });
  refreshing.set(account.id, job);
  return job;
}

export function App() {
  const [profile, setProfile] = useState({ id: 0, name: 'Principal' });
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [form, setForm] = useState<'new' | Account | null>(null);
  const [busy, wait] = useState(false);
  const [error, setError] = useState('');
  const [generation, update] = useState(0);
  const updates = useUpdates();
  const offer = <UpdateNotice updates={updates} />;
  const [attempt, retry] = useState(0);
  const opened = accounts !== null;
  useLayoutEffect(() => {
    if (opened) uncover();
  }, [opened]);
  async function toggle(a: Account) {
    wait(true);
    setError('');
    try {
      setAccounts(await api.activate(a.id, !a.active));
      forgetLinks();
      update((n) => n + 1);
    } catch (e) {
      setError(message(e));
    } finally {
      wait(false);
    }
  }
  function replace(a: Account) {
    forgetLinks();
    setAccounts((list) => {
      const known = list?.some((x) => x.id === a.id);
      return known ? (list ?? []).map((x) => (x.id === a.id ? a : x)) : [...(list ?? []), a];
    });
    update((n) => n + 1);
  }
  function save(a: Account) {
    replace(a);
    setForm(null);
  }
  useEffect(() => {
    const controller = new AbortController();
    const cancelled = () => controller.signal.aborted;
    void api
      .accounts()
      .then((list) => {
        if (cancelled()) return;
        setAccounts(list);
        const stale = list.filter((a) => a.active && Date.now() - a.updated * 1000 >= 24 * 3600000);
        if (stale.length) {
          wait(true);
          void (async () => {
            const failures: string[] = [];
            for (const a of stale) {
              if (cancelled()) return;
              try {
                const result = await refresh(a);
                if (!cancelled()) replace(result);
              } catch (e) {
                failures.push(a.name + ' · ' + message(e));
              }
            }
            if (!cancelled()) {
              wait(false);
              if (failures.length)
                setError(failures.join(' · ') + ' Se conserva la última biblioteca.');
            }
          })();
        }
      })
      .catch((e: unknown) => {
        if (!cancelled()) setError(message(e));
      });
    return () => {
      controller.abort();
    };
  }, [attempt]);
  useEffect(() => {
    if (!accounts || busy) return;
    const controller = new AbortController();
    const cancelled = () => controller.signal.aborted;
    void (async () => {
      let changed = false;
      for (const a of accounts) {
        if (cancelled()) return;
        if (a.active && (await updateGuide(a).catch(() => 0))) changed = true;
      }
      if (!cancelled() && changed) {
        const list = await api.accounts().catch(() => null);
        if (!cancelled() && list) setAccounts(list);
      }
    })();
    return () => {
      controller.abort();
    };
  }, [accounts, busy]);
  async function manage(a: Account, remove = false) {
    setError('');
    wait(true);
    try {
      if (remove) {
        await api.remove(a.id);
        setAccounts((list) => list?.filter((x) => x.id !== a.id) ?? []);
      } else replace(await refresh(a));
    } catch (e) {
      setError(message(e));
    } finally {
      wait(false);
    }
  }
  if (!accounts)
    return (
      <Startup
        key={attempt}
        error={error}
        offer={offer}
        retry={() => {
          setError('');
          retry(attempt + 1);
        }}
      />
    );
  const first = accounts[0];
  if (!first) return <Welcome saved={save} />;
  const active = accounts.filter((a) => a.active);
  const current: Account = {
    ...(active.find((a) => a.kind === 'xtream' || a.kind === 'stremio') ?? active[0] ?? first),
    id: 0,
    streamAddons: active.filter((a) => a.resources?.includes('stream')),
    name:
      active.length === 1 ? (active[0]?.name ?? '') : String(active.length) + ' fuentes activas',
  };
  if (form)
    return (
      <Welcome
        saved={save}
        cancel={() => {
          setForm(null);
        }}
        {...(form === 'new' ? {} : { editing: form })}
      />
    );
  return (
    <Library
      key={profile.id}
      profile={profile.name}
      account={current}
      generation={generation}
      offer={offer}
      notice={busy ? 'Actualizando biblioteca…' : error}
      dismiss={() => {
        setError('');
      }}
      settings={
        <>
          <Profiles current={profile} select={setProfile} />
          <Settings
            accounts={accounts}
            current={current}
            busy={busy}
            onSelect={(a) => void toggle(a)}
            onForm={setForm}
            manage={manage}
            updates={updates}
            changed={() => {
              update((n) => n + 1);
              void api
                .accounts()
                .then(setAccounts)
                .catch(() => undefined);
            }}
          />
        </>
      }
    />
  );
}
