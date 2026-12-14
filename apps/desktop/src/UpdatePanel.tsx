// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState } from 'react';
import { ExternalLink, RefreshCw, RotateCw } from 'lucide-react';
import { api, message, type Update } from './api';
import { prefer, usePreferences } from './preferences';
import { Toggle } from './Toggle';
import type { Updates } from './updates';
import './updates.css';

/** Offers a downloaded version. The library hides it during playback. */
export function UpdateNotice({ updates }: { updates: Updates }) {
  const { update, error, install } = updates;
  const { updates: automatic } = usePreferences();
  const [dismissed, dismiss] = useState('');
  if (update.state !== 'ready' || dismissed === update.version) return null;
  return (
    <section className="update-notice" aria-label="Actualización">
      <p role="status">
        <b>HerreraTV {update.version} está lista.</b>{' '}
        {error || (automatic && 'Si lo dejas para luego, se instalará al cerrar la aplicación.')}
      </p>
      <div className="actions">
        <button
          onClick={() => {
            dismiss(update.version);
          }}
        >
          Más tarde
        </button>
        <button className="primary" onClick={install}>
          Reiniciar y actualizar
        </button>
      </div>
    </section>
  );
}

function describe(update: Update, automatic: boolean) {
  switch (update.state) {
    case 'idle':
      return automatic ? '' : 'Las actualizaciones automáticas están desactivadas.';
    case 'unsupported':
      return 'Esta copia no se actualiza sola porque no procede del instalador publicado.';
    case 'checking':
      return 'Buscando actualizaciones…';
    case 'current':
      return 'Tienes la última versión.';
    case 'waiting':
      return `La versión ${update.version} se descargará al terminar la reproducción.`;
    case 'downloading':
      return `Descargando la versión ${update.version}…`;
    case 'ready':
      return (
        `La versión ${update.version} está lista. ` +
        (automatic
          ? 'Se instalará al reiniciar o cerrar la aplicación.'
          : 'Reinicia para instalarla.')
      );
    case 'failed':
      return message(update.error);
  }
}

export function UpdateSettings({ updates }: { updates: Updates }) {
  const { update, error, check, install } = updates;
  const { updates: automatic } = usePreferences();
  const [version, show] = useState('');
  const [problem, report] = useState('');
  useEffect(() => {
    let alive = true;
    void api
      .info()
      .then((info) => {
        if (alive) show(info.version);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  const working = ['checking', 'waiting', 'downloading'].includes(update.state);
  return (
    <>
      <h2>Actualizaciones</h2>
      <section className="account updates">
        <p>
          <b>HerreraTV {version}</b>
        </p>
        <p role="status">{error || problem || describe(update, automatic)}</p>
        {update.state === 'downloading' && (
          <progress
            aria-label="Descarga de la actualización"
            {...(update.total ? { value: update.received, max: update.total } : {})}
          />
        )}
        <div className="actions">
          {update.state === 'ready' ? (
            <button className="primary" onClick={install}>
              <RotateCw size={17} />
              Reiniciar y actualizar
            </button>
          ) : (
            <button disabled={working || update.state === 'unsupported'} onClick={check}>
              <RefreshCw size={17} />
              Buscar actualizaciones
            </button>
          )}
          <button
            onClick={() => {
              report('');
              void api.openReleases().catch((e: unknown) => {
                report(message(e));
              });
            }}
          >
            <ExternalLink size={17} />
            Ver novedades
          </button>
        </div>
        <Toggle
          label="Actualizar automáticamente"
          detail="Busca y descarga las versiones nuevas sin interrumpir la reproducción. Se instalan al reiniciar o cerrar la aplicación."
          value={automatic}
          change={(value) => {
            prefer({ updates: value });
          }}
        />
      </section>
    </>
  );
}
