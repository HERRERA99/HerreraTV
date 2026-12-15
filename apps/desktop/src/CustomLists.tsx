// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react';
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
  const [error, fail] = useState('');
  function save(data: List[]) {
    try {
      personalStorage().setItem(key(), JSON.stringify(data));
      set(data);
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
export function SaveList({ item }: { item: Entry }) {
  const { lists, save, error } = useLists();
  const ref = { id: item.id, kind: item.kind };
  return (
    <details className="list-save">
      <summary>Guardar en listas</summary>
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
    </details>
  );
}
export function CustomLists({ open, revision }: { open: (e: Entry) => void; revision: number }) {
  const { lists, save, error } = useLists();
  const [chosen, select] = useState('');
  const current = lists.find((l) => l.id === chosen) ?? lists[0];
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
    <section className="page lists">
      <h2>Listas personalizadas</h2>
      <Name
        submit={(name) => {
          const id = crypto.randomUUID();
          save([...lists, { id, name, items: [] }]);
          select(id);
        }}
      />
      {error && <p role="alert">{error}</p>}
      <div className="actions">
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
            <details>
              <summary>Eliminar lista</summary>
              <button
                onClick={() => {
                  save(lists.filter((l) => l !== current));
                }}
              >
                Confirmar eliminación
              </button>
            </details>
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
                  {item?.title ?? 'Título no disponible'}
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
      ) : (
        <p>Crea una lista para organizar tus películas y series.</p>
      )}
    </section>
  );
}
