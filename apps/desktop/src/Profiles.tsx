// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { message } from './api';
import { switchPreferences } from './preferences';

export interface Profile {
  id: number;
  name: string;
}
const primary = { id: 0, name: 'Principal' };
const guest = { id: -1, name: 'Invitado' };
function saved(): Profile[] {
  try {
    return JSON.parse(localStorage.getItem('profiles') ?? '[]') as Profile[];
  } catch {
    return [];
  }
}
export function Profiles({ current, select }: { current: Profile; select: (p: Profile) => void }) {
  const [name, setName] = useState('');
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const profiles = [primary, ...saved(), guest];
  async function change(p: Profile, create = false) {
    wait(true);
    try {
      if (create) localStorage.setItem('profiles', JSON.stringify([...saved(), p]));
      await invoke('select_profile', { profile: p.id });
      switchPreferences(p.id);
      select(p);
    } catch (e) {
      fail(message(e));
      wait(false);
    }
  }
  return (
    <section className="account profiles">
      <h3>Perfiles</h3>
      <div className="actions">
        {profiles.map((p) => (
          <button
            key={p.id}
            aria-pressed={p.id === current.id}
            disabled={busy || p.id === current.id}
            onClick={() => void change(p)}
          >
            {p.name}
          </button>
        ))}
      </div>
      <p>
        Las fuentes se comparten. El modo invitado borra su historial al cambiar de perfil o cerrar
        la aplicación.
      </p>
      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault();
          void change({ id: Math.max(...profiles.map((p) => p.id)) + 1, name: name.trim() }, true);
        }}
      >
        <input
          aria-label="Nombre del perfil"
          placeholder="Nombre del perfil"
          value={name}
          maxLength={32}
          onChange={(e) => {
            setName(e.target.value);
          }}
        />
        <button
          disabled={
            busy ||
            !name.trim() ||
            profiles.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())
          }
        >
          Crear perfil
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
