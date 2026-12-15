// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState, useRef, type ReactNode } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { message, type Entry } from './api';
import { profileKey, personalStorage, usePreferences } from './preferences';

interface Ref {
  id: string;
  kind: string;
}
interface List {
  id: string;
  name: string;
  items: Ref[];
}
const key = () => profileKey('lists');
function read(): List[] {
  try {
    return JSON.parse(personalStorage().getItem(key()) ?? '[]') as List[];
  } catch {
    return [];
  }
}
function move<T>(rows: T[], from: number, to: number) {
  const copy = rows.slice();
  const item = copy.splice(from, 1)[0];
  if (item !== undefined) copy.splice(to, 0, item);
  return copy;
}
function useLists() {
  const [lists, set] = useState(read);
  useEffect(() => {
    const sync = () => {
      set(read());
    };
    window.addEventListener('lists-changed', sync);
    return () => {
      window.removeEventListener('lists-changed', sync);
    };
  }, []);
  const [error, fail] = useState('');
  function save(data: List[]) {
    try {
      personalStorage().setItem(key(), JSON.stringify(data));
      window.dispatchEvent(new Event('lists-changed'));
      fail('');
    } catch {
      fail('No hay espacio para guardar la lista.');
    }
  }
  return { lists, save, error };
}
function Name({ initial = '', submit }: { initial?: string; submit: (value: string) => void }) {
  const [value, edit] = useState(initial);
  return (
    <form
      className="actions"
      onSubmit={(e) => {
        e.preventDefault();
        submit(value.trim());
        if (!initial) edit('');
      }}
    >
      <input
        aria-label={initial ? 'Nombre de la lista' : 'Nueva lista'}
        maxLength={70}
        placeholder="Nueva lista"
        value={value}
        onChange={(e) => {
          edit(e.target.value);
        }}
      />
      <button disabled={!value.trim() || value.trim() === initial}>
        {initial ? 'Renombrar' : 'Crear lista'}
      </button>
    </form>
  );
}
function DeleteList({ name, remove }: { name: string; remove: () => void }) {
  const [asking, ask] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return asking ? (
    <div className="confirm" role="alertdialog" aria-label={'Eliminar ' + name}>
      <span>¿Eliminar «{name}»? Se conservarán tus favoritos y el progreso.</span>
      <button
        autoFocus
        onClick={() => {
          ask(false);
          requestAnimationFrame(() => trigger.current?.focus());
        }}
      >
        Cancelar
      </button>
      <button className="primary" onClick={remove}>
        Confirmar eliminación
      </button>
    </div>
  ) : (
    <button
      ref={trigger}
      onClick={() => {
        ask(true);
      }}
    >
      Eliminar lista
    </button>
  );
}
export function SaveList({ item, children }: { item: Entry; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { lists, save, error } = useLists();
  const ref = { id: item.id, kind: item.kind };
  return (
    <>
      <button onClick={() => dialog.current?.showModal()}>Guardar en listas</button>
      <dialog className="list-save" ref={dialog} aria-label="Guardar en listas">
        <header className="heading">
          <h3>Guardar en listas</h3>
          <button onClick={() => dialog.current?.close()}>Listo</button>
        </header>
        <p>{item.title}</p>
        {children}
        {lists.map((list) => {
          const without = list.items.filter((x) => x.kind !== item.kind || x.id !== item.id);
          const included = without.length !== list.items.length;
          return (
            <label key={list.id}>
              <input
                type="checkbox"
                checked={included}
                onChange={() => {
                  save(
                    lists.map((x) =>
                      x.id === list.id
                        ? { ...list, items: included ? without : [...without, ref] }
                        : x,
                    ),
                  );
                }}
              />
              {list.name}
            </label>
          );
        })}
        <Name
          submit={(name) => {
            save([...lists, { name, id: crypto.randomUUID(), items: [ref] }]);
          }}
        />
        {error && <p role="alert">{error}</p>}
      </dialog>
    </>
  );
}
export function CustomLists({
  open,
  revision,
  children,
}: {
  open: (e: Entry) => void;
  revision: number;
  children: ReactNode;
}) {
  const { lists, save, error } = useLists();
  const [chosen, select] = useState('');
  const current = lists.find((l) => l.id === chosen);
  const [titles, show] = useState<Entry[]>([]);
  const [problem, fail] = useState('');
  const { safe } = usePreferences();
  useEffect(() => {
    let alive = true;
    if (current?.items.length)
      void invoke<Entry[]>('list_titles', { items: current.items, safe })
        .then((rows) => {
          if (alive) {
            show(rows);
            fail('');
          }
        })
        .catch((e: unknown) => {
          if (alive) fail(message(e));
        });
    return () => {
      alive = false;
    };
  }, [current, revision, safe]);
  function update(list: List) {
    save(lists.map((l) => (l.id === list.id ? list : l)));
  }
  return (
    <>
      <section className="page lists">
        <header className="heading">
          <h2>Mis listas</h2>
          <Name
            submit={(name) => {
              const id = crypto.randomUUID();
              save([...lists, { id, name, items: [] }]);
              select(id);
            }}
          />
        </header>
        {error && <p role="alert">{error}</p>}
        <div className="actions list-tabs" role="group" aria-label="Listas">
          <button
            aria-pressed={!current}
            onClick={() => {
              select('');
            }}
          >
            Favoritos
          </button>
          {lists.map((l) => (
            <button
              aria-pressed={l === current}
              key={l.id}
              onClick={() => {
                select(l.id);
              }}
            >
              {l.name} · {l.items.length}
            </button>
          ))}
        </div>
        {current ? (
          <section key={current.id}>
            <h3>{current.name}</h3>
            <Name
              initial={current.name}
              submit={(name) => {
                update({ ...current, name });
              }}
            />
            <div className="actions">
              <button
                disabled={current === lists[0]}
                onClick={() => {
                  save(move(lists, lists.indexOf(current), lists.indexOf(current) - 1));
                }}
              >
                Mover lista antes
              </button>
              <DeleteList
                name={current.name}
                remove={() => {
                  save(lists.filter((l) => l !== current));
                }}
              />
            </div>
            {problem && <p role="alert">{problem}</p>}
            {!current.items.length && (
              <p>Añade películas y series desde «Guardar en listas» en cada ficha.</p>
            )}
            {current.items.map((ref, i) => {
              const item = titles.find((t) => t.id === ref.id && t.kind === ref.kind);
              return (
                <div key={ref.kind + ref.id} className="list-row">
                  <button
                    disabled={!item}
                    onClick={() => {
                      if (item) open(item);
                    }}
                  >
                    {item?.logo && (
                      <img src={item.logo} alt="" loading="lazy" referrerPolicy="no-referrer" />
                    )}
                    <span>
                      {item?.title ?? 'Título no disponible'}
                      {item && (
                        <small>
                          {item.kind === 'movie' ? 'Película' : 'Serie'} {item.year}
                        </small>
                      )}
                    </span>
                  </button>
                  <button
                    disabled={!i}
                    aria-label="Subir"
                    onClick={() => {
                      update({ ...current, items: move(current.items, i, i - 1) });
                    }}
                  >
                    ↑
                  </button>
                  <button
                    disabled={i === current.items.length - 1}
                    aria-label="Bajar"
                    onClick={() => {
                      update({ ...current, items: move(current.items, i, i + 1) });
                    }}
                  >
                    ↓
                  </button>
                  <button
                    onClick={() => {
                      update({ ...current, items: current.items.filter((x) => x !== ref) });
                    }}
                  >
                    Quitar
                  </button>
                </div>
              );
            })}
          </section>
        ) : null}
      </section>
      {!current && children}
    </>
  );
}
