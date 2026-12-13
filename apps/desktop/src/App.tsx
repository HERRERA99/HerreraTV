// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react';
import { ArrowRight, Plus, RefreshCw, Pencil, Trash2, Check } from 'lucide-react';
import { api, message, sources, type Account } from './api';
import { Welcome } from './Welcome';
import { Library } from './Library';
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
    setAccounts((list) => [a, ...(list ?? []).filter((x) => x.id !== a.id)]);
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
        />
      }
    />
  );
}

interface SettingsProps {
  accounts: Account[];
  current: Account;
  busy: boolean;
  onSelect: (id: number) => void;
  onForm: (value: Account | 'new') => void;
  manage: (a: Account, remove?: boolean) => Promise<void>;
}

function Settings({ accounts, current, busy, onSelect, onForm, manage }: SettingsProps) {
  const [deleting, confirm] = useState<number | null>(null);
  return (
    <>
      <div className="heading">
        <h2>Mis fuentes</h2>
        <button
          className="primary"
          disabled={busy}
          onClick={() => {
            onForm('new');
          }}
        >
          <Plus />
          Añadir fuente
        </button>
      </div>
      <p>La fuente activa se actualiza al abrir la aplicación si han pasado más de 24 horas.</p>
      {accounts.map((a) => (
        <section className="account" key={a.id}>
          <div className="heading">
            <h3>{a.name}</h3>
            {a.id === current.id ? (
              <small>
                <Check size={16} /> Activa
              </small>
            ) : (
              <button
                disabled={busy}
                onClick={() => {
                  onSelect(a.id);
                }}
              >
                Usar fuente
                <ArrowRight size={16} />
              </button>
            )}
          </div>
          <small>
            {sources[a.kind]} · Actualizada el {new Date(a.updated * 1000).toLocaleString('es-ES')}
          </small>
          <p>
            {a.live} canales · {a.movie} películas · {a.series} series
          </p>
          {deleting === a.id ? (
            <>
              <p>
                Se eliminarán de este equipo la cuenta, el catálogo, los favoritos y el historial de
                esta fuente.
              </p>
              <div className="actions">
                <button
                  disabled={busy}
                  onClick={() => {
                    confirm(null);
                  }}
                >
                  Cancelar
                </button>
                <button className="primary" disabled={busy} onClick={() => void manage(a, true)}>
                  Confirmar eliminación
                </button>
              </div>
            </>
          ) : (
            <div className="actions">
              <button disabled={busy} onClick={() => void manage(a)}>
                <RefreshCw size={17} />
                Actualizar
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  onForm(a);
                }}
              >
                <Pencil size={17} />
                Editar
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  confirm(a.id);
                }}
              >
                <Trash2 size={17} />
                Eliminar
              </button>
            </div>
          )}
        </section>
      ))}
    </>
  );
}
