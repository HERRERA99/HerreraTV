// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react';
import { api, message, type Account } from './api';
import { updateGuide } from './guide';
import { Welcome } from './Welcome';
import { Library } from './Library';
import { Settings } from './Settings';
import './library.css';

const accountKey = 'selected-source';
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
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [selected, select] = useState(() => Number(localStorage.getItem(accountKey)));
  const [form, setForm] = useState<'new' | Account | null>(null);
  const [busy, wait] = useState(false);
  const [error, setError] = useState('');
  const [generation, update] = useState(0);
  const current = accounts?.find((a) => a.id === selected) ?? accounts?.[0];
  function choose(id: number) {
    localStorage.setItem(accountKey, String(id));
    select(id);
    setError('');
  }
  function replace(a: Account) {
    setAccounts((list) => {
      const known = list?.some((x) => x.id === a.id);
      return known ? (list ?? []).map((x) => (x.id === a.id ? a : x)) : [...(list ?? []), a];
    });
    update((n) => n + 1);
  }
  function save(a: Account) {
    replace(a);
    choose(a.id);
    setForm(null);
  }
  useEffect(() => {
    let alive = true;
    void api
      .accounts()
      .then((list) => {
        if (!alive) return;
        setAccounts(list);
        const active =
          list.find((a) => a.id === Number(localStorage.getItem(accountKey))) ?? list[0];
        if (active && Date.now() - active.updated * 1000 >= 24 * 3600000) {
          wait(true);
          void refresh(active)
            .then((a) => {
              if (alive) replace(a);
            })
            .catch((e: unknown) => {
              if (alive) setError(message(e) + ' Se conserva la última biblioteca.');
            })
            .finally(() => {
              if (alive) wait(false);
            });
        }
      })
      .catch((e: unknown) => {
        if (alive) setError(message(e));
      });
    return () => {
      alive = false;
    };
  }, []);
  const stale = busy ? undefined : current;
  useEffect(() => {
    if (!stale) return;
    let alive = true;
    // The guide is an extra, so a provider without one is not an error here.
    void updateGuide(stale)
      .then((count) => (count ? api.accounts() : null))
      .then((list) => {
        if (alive && list) setAccounts(list);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [stale]);
  async function manage(a: Account, remove = false) {
    setError('');
    wait(true);
    try {
      if (remove) {
        await api.remove(a.id);
        setAccounts((list) => list?.filter((x) => x.id !== a.id) ?? []);
        if (a.id === current?.id) choose(0);
      } else replace(await refresh(a));
    } catch (e) {
      setError(message(e));
    } finally {
      wait(false);
    }
  }
  if (!accounts)
    return (
      <main className="loading">
        {error ? (
          <>
            <div role="alert">{error}</div>
            <button
              onClick={() => {
                location.reload();
              }}
            >
              Reintentar
            </button>
          </>
        ) : (
          <i className="spin" />
        )}
      </main>
    );
  if (!current) return <Welcome saved={save} />;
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
      key={current.id}
      account={current}
      generation={generation}
      notice={busy ? 'Actualizando biblioteca…' : error}
      dismiss={() => {
        setError('');
      }}
      settings={
        <Settings
          accounts={accounts}
          current={current}
          busy={busy}
          onSelect={choose}
          onForm={setForm}
          manage={manage}
          changed={() => {
            update((n) => n + 1);
            void api
              .accounts()
              .then(setAccounts)
              .catch(() => undefined);
          }}
        />
      }
    />
  );
}
