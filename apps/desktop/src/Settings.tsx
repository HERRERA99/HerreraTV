// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, CalendarClock, Check, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { api, message, sources, type Account, type Subscription } from './api';
import { Eraser } from './Eraser';
import { updateGuide } from './guide';
import { common, placeName } from './languages';
import { prefer, usePreferences } from './preferences';
import './settings.css';

interface Props {
  accounts: Account[];
  current: Account;
  busy: boolean;
  onSelect: (id: number) => void;
  onForm: (value: Account | 'new') => void;
  manage: (a: Account, remove?: boolean) => Promise<void>;
  /** The history or the guide changed. */
  changed: () => void;
}

const date = (seconds: number) =>
  new Date(seconds * 1000).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });

function Plan({ account }: { account: Account }) {
  const [plan, show] = useState<Subscription | null>(null);
  const [opened] = useState(() => Date.now() / 1000);
  useEffect(() => {
    let alive = true;
    void api
      .subscription(account.id)
      .then((found) => {
        if (alive) show(found);
      })
      // Optional information. Some providers do not answer.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [account.id, account.updated]);
  if (!plan) return null;
  const days = plan.expires ? Math.ceil((plan.expires - opened) / 86_400) : null;
  const parts = [
    plan.trial && 'Cuenta de prueba',
    plan.expires &&
      (days !== null && days <= 0 ? 'Caducada el ' : 'Válida hasta el ') +
        new Date(plan.expires * 1000).toLocaleDateString('es-ES', { dateStyle: 'long' }),
    plan.connections &&
      (plan.active === null ? '' : String(plan.active) + ' de ') +
        String(plan.connections) +
        (plan.connections === 1 ? ' conexión' : ' conexiones') +
        (plan.active === null ? '' : ' en uso'),
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <p className={'plan' + (days !== null && days <= 7 ? ' soon' : '')}>
      {parts.join(' · ')}
      {days !== null &&
        days > 0 &&
        days <= 7 &&
        (days === 1 ? ' · Queda 1 día' : ' · Quedan ' + String(days) + ' días')}
    </p>
  );
}

function Toggle({
  label,
  detail,
  value,
  change,
}: {
  label: string;
  detail: string;
  value: boolean;
  change: (value: boolean) => void;
}) {
  return (
    <label className="preference">
      <span>
        {label}
        <small>{detail}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={value}
        onChange={(e) => {
          change(e.target.checked);
        }}
      />
    </label>
  );
}

function Pick({
  label,
  detail,
  value,
  change,
  children,
}: {
  label: string;
  detail: string;
  value: string;
  change: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="preference">
      <span>
        {label}
        <small>{detail}</small>
      </span>
      <select
        value={value}
        onChange={(e) => {
          change(e.target.value);
        }}
      >
        {children}
      </select>
    </label>
  );
}

function Preferences({ account, changed }: { account: Account; changed: () => void }) {
  const choice = usePreferences();
  const languages = common.map((code) => (
    <option key={code} value={code}>
      {placeName(code)}
    </option>
  ));
  return (
    <>
      <h2>Preferencias</h2>
      <section className="account">
        <Pick
          label="Idioma preferido"
          detail="Se usa en las recomendaciones y al elegir la pista de audio."
          value={choice.language}
          change={(language) => {
            prefer({ language });
          }}
        >
          <option value="">Según lo que veo</option>
          {languages}
        </Pick>
        <Pick
          label="Subtítulos"
          detail="Al empezar un título. Siempre puedes cambiarlos en el reproductor."
          value={choice.subtitles}
          change={(subtitles) => {
            prefer({ subtitles });
          }}
        >
          <option value="">Los que indique el archivo</option>
          <option value="no">Desactivados</option>
          {languages}
        </Pick>
        <Toggle
          label="Cambiar de fuente automáticamente"
          detail="Si un canal se corta o está a punto de pararse, sigue con otra de sus fuentes."
          value={choice.auto}
          change={(auto) => {
            prefer({ auto });
          }}
        />
        <Toggle
          label="Agrupar las fuentes de cada canal"
          detail="Muestra una sola entrada por canal, aunque la lista lo repita en varias calidades."
          value={choice.grouped}
          change={(grouped) => {
            prefer({ grouped });
          }}
        />
        <Toggle
          label="Ocultar contenido para adultos"
          detail="Lo quita de las listas y de la búsqueda. Nunca aparece en Inicio."
          value={choice.safe}
          change={(safe) => {
            prefer({ safe });
          }}
        />
      </section>
      <h2>Historial</h2>
      <section className="account">
        <p>Se guarda solo en este equipo y se usa para continuar títulos y recomendarte otros.</p>
        <div className="actions">
          <Eraser
            account={account.id}
            name="todo el historial"
            label="Borrar historial"
            scope={{ type: 'all' }}
            done={changed}
          />
        </div>
      </section>
    </>
  );
}

export function Settings({ accounts, current, busy, onSelect, onForm, manage, changed }: Props) {
  const [deleting, confirm] = useState<number | null>(null);
  const [guide, report] = useState<{ busy: boolean; text: string }>({ busy: false, text: '' });
  async function refreshGuide() {
    report({ busy: true, text: '' });
    try {
      const count = await updateGuide(current, true);
      report({
        busy: false,
        text: count
          ? count.toLocaleString('es-ES') + ' programas cargados.'
          : 'La guía no tiene programas para estos canales.',
      });
      changed();
    } catch (e) {
      report({ busy: false, text: message(e) });
    }
  }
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
            {sources[a.kind]} · Actualizada el {date(a.updated)}
          </small>
          <p>
            {a.live.toLocaleString('es-ES')} canales · {a.movie.toLocaleString('es-ES')} películas ·{' '}
            {a.series.toLocaleString('es-ES')} series
          </p>
          {a.id === current.id && a.kind === 'xtream' && <Plan account={a} />}
          {a.id === current.id && a.live > 0 && (
            <p className="plan" role="status">
              <CalendarClock size={16} aria-hidden />
              {guide.busy
                ? 'Descargando la guía de TV…'
                : guide.text ||
                  (a.guided
                    ? 'Guía de TV del ' + date(a.guided)
                    : 'Sin guía de TV. Se busca al abrir la aplicación.')}
            </p>
          )}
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
              {a.id === current.id && a.live > 0 && (
                <button disabled={busy || guide.busy} onClick={() => void refreshGuide()}>
                  <CalendarClock size={17} />
                  Actualizar guía
                </button>
              )}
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
      <Preferences account={current} changed={changed} />
    </>
  );
}
