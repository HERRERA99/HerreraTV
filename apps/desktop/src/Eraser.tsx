// SPDX-License-Identifier: GPL-3.0-or-later
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api, message, type HistoryScope } from './api';

interface Props {
  account: number;
  /** What the button removes, such as "todo el historial". */
  name: string;
  label: string;
  scope: HistoryScope;
  done: () => void;
}

/** Erases viewing history after a confirmation in place. */
export function Eraser({ account, name, label, scope, done }: Props) {
  const [asking, ask] = useState(false);
  const [answered, answer] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  async function erase() {
    wait(true);
    fail('');
    try {
      await api.clearHistory(account, scope);
      ask(false);
      done();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  if (!asking)
    return (
      <button
        autoFocus={answered}
        onClick={() => {
          ask(true);
          answer(true);
        }}
      >
        <Trash2 size={17} />
        {label}
      </button>
    );
  return (
    <div className="confirm" role="alertdialog" aria-label={'Borrar ' + name}>
      <span>
        ¿Borrar {name}? También se olvida por dónde ibas. Favoritos no cambia.
        {error && <b role="alert"> {error}</b>}
      </span>
      <button
        autoFocus
        disabled={busy}
        onClick={() => {
          ask(false);
        }}
      >
        Cancelar
      </button>
      <button className="primary" disabled={busy} onClick={() => void erase()}>
        Borrar
      </button>
    </div>
  );
}
