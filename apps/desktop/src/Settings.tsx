// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState, type ReactNode } from 'react';
import { CalendarClock, ChevronDown, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { addonCapabilities, api, message, sources, type Account, type Subscription } from './api';
import { Eraser } from './Eraser';
import { updateGuide } from './guide';
import { common, placeName } from './languages';
import { PhoneRemote } from './PhoneRemote';
import { prefer, usePreferences } from './preferences';
import { Toggle } from './Toggle';
import { TvCast } from './TvCast';
import type { Updates } from './updates';
import { UpdateSettings } from './UpdatePanel';
import './settings.css';

interface Props {
  accounts: Account[];
  current: Account;
  busy: boolean;
  onSelect: (account: Account) => void;
  onForm: (value: Account | 'new') => void;
  manage: (a: Account, remove?: boolean) => Promise<void>;
  /** The history or the guide changed. */
  changed: () => void;
  updates: Updates;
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
          label="Ocultar spoilers"
          detail="Oculta imágenes, títulos y resúmenes de episodios pendientes y resultados deportivos."
          value={choice.spoilers}
          change={(spoilers) => {
            prefer({ spoilers });
          }}
        />
        <Toggle
          label="Cambiar de fuente automáticamente"
          detail="Si un canal se corta o está a punto de pararse, sigue con otra de sus fuentes."
          value={choice.auto}
          change={(auto) => {
            prefer({ auto });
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
      <PhoneRemote />
      <TvCast />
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

export function Settings({
  accounts,
  current,
  busy,
  onSelect,
  onForm,
  manage,
  changed,
  updates,
}: Props) {
  const [query, search] = useState('');
  const filtered = accounts.filter((a) =>
    (a.name + ' ' + sources[a.kind]).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const [expanded, setExpanded] = useState<number[]>([]);
  const [deleting, confirm] = useState<number | null>(null);
  // Focus follows the question and its answer.
  const [kept, keep] = useState<number | null>(null);
  const [guide, report] = useState<{ id?: number; busy: boolean; text: string }>({
    busy: false,
    text: '',
  });
  async function refreshGuide(a: Account) {
    report({ id: a.id, busy: true, text: '' });
    try {
      const count = await updateGuide(a, true);
      report({
        id: a.id,
        busy: false,
        text: count
          ? count.toLocaleString('es-ES') + ' programas cargados.'
          : 'La guía no tiene programas para estos canales.',
      });
      changed();
    } catch (e) {
      report({ id: a.id, busy: false, text: message(e) });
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
      <p>
        Activa las fuentes que quieras combinar. Cada una se actualiza al abrir la aplicación si han
        pasado 24 horas.
      </p>
      <div className="source-search">
        <input
          type="search"
          aria-label="Filtrar fuentes"
          placeholder="Filtrar por nombre o tipo"
          value={query}
          onChange={(e) => {
            search(e.target.value);
          }}
        />
        <small>
          {accounts.filter((a) => a.active).length} de {accounts.length} activas
        </small>
      </div>
      {!filtered.length && <p>Sin coincidencias.</p>}
      {filtered.map((a) => (
        <section className="account source-row" key={a.id}>
          <div>
            <h3>{a.name}</h3>
            <small>
              {sources[a.kind]} ·{' '}
              {a.live + a.movie + a.series
                ? (a.live + a.movie + a.series).toLocaleString('es-ES') + ' títulos y canales'
                : addonCapabilities(a.resources ?? [])}
            </small>
          </div>
          <label className="preference source-toggle">
            <input
              type="checkbox"
              role="switch"
              aria-label={'Activar ' + a.name}
              checked={a.active}
              disabled={busy}
              onChange={() => {
                onSelect(a);
              }}
            />{' '}
            {a.active ? 'Activa' : 'Inactiva'}
          </label>
          <button
            className="manage-source"
            aria-expanded={expanded.includes(a.id)}
            aria-controls={'source-' + String(a.id)}
            aria-label={'Gestionar ' + a.name}
            onClick={() => {
              setExpanded((ids) =>
                ids.includes(a.id) ? ids.filter((id) => id !== a.id) : [...ids, a.id],
              );
              if (deleting === a.id) confirm(null);
            }}
          >
            Gestionar <ChevronDown size={16} aria-hidden />
          </button>
          <div
            id={'source-' + String(a.id)}
            hidden={!expanded.includes(a.id)}
            className="source-info"
          >
            <small>
              {sources[a.kind]} · Actualizada el {date(a.updated)}
            </small>
            {a.kind === 'stremio' && <p>{addonCapabilities(a.resources ?? [])}</p>}
            {(a.kind !== 'stremio' || a.movie > 0 || a.series > 0) && (
              <p>
                {a.live.toLocaleString('es-ES')} canales · {a.movie.toLocaleString('es-ES')}{' '}
                películas · {a.series.toLocaleString('es-ES')} series
              </p>
            )}
            {a.active && a.kind === 'xtream' && <Plan account={a} />}
            {a.active && a.live > 0 && (
              <p className="plan" role="status">
                <CalendarClock size={16} aria-hidden />
                {guide.id === a.id && guide.busy
                  ? 'Descargando la guía de TV…'
                  : (guide.id === a.id && guide.text) ||
                    (a.guided
                      ? 'Guía de TV del ' + date(a.guided)
                      : 'Sin guía de TV. Se busca al abrir la aplicación.')}
              </p>
            )}
            {deleting === a.id ? (
              <>
                <p>
                  Se eliminarán la cuenta y su catálogo. El progreso y los favoritos compartidos se
                  conservarán.
                </p>
                <div className="actions">
                  <button
                    autoFocus
                    disabled={busy}
                    onClick={() => {
                      confirm(null);
                      keep(a.id);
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
                {a.active && a.live > 0 && (
                  <button disabled={busy || guide.busy} onClick={() => void refreshGuide(a)}>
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
                  autoFocus={kept === a.id}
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
          </div>
        </section>
      ))}
      <Preferences account={current} changed={changed} />
      <UpdateSettings updates={updates} />
    </>
  );
}
