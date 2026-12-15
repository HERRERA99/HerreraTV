// SPDX-License-Identifier: GPL-3.0-or-later
// The screen on the TV. HerreraTV announces itself as a media server and the TV opens it
// from its media app, which works on TVs that do not play what is pushed to them.
import { listen } from '@tauri-apps/api/event';
import { useEffect, useState } from 'react';
import { Tv } from 'lucide-react';
import { api, message } from './api';
import './remote.css';

export type CastQuality = 'high' | 'medium' | 'low';
export interface CastStatus {
  /** Where the TV finds the server, or null while it is off. */
  address: string | null;
  networks: { address: string; name: string }[];
  /** Name the TV shows. */
  name: string;
  quality: CastQuality;
  /** Where FFmpeg was found: installed with HerreraTV, in PATH, or nowhere. */
  ffmpeg: 'bundled' | 'path' | null;
  pipeline: 'gpu' | 'gpu-copy' | 'cpu' | null;
  probing: boolean;
  sound: string | null;
  watching: number;
  failed: boolean;
}

const qualities: Record<CastQuality, string> = {
  high: 'Alta · 1080p',
  medium: 'Media · 720p',
  low: 'Baja · 540p, para Wi-Fi lenta',
};
const pipelines = {
  gpu: 'Captura y codificación en la tarjeta gráfica (NVENC).',
  'gpu-copy': 'Captura en la tarjeta gráfica y codificación NVENC.',
  cpu: 'Captura y codificación con el procesador (x264).',
};

/** Settings of the TV server. Nothing is announced until the viewer turns it on. */
export function TvCast() {
  const [status, setStatus] = useState<CastStatus | null>(null);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  useEffect(() => {
    let alive = true;
    let stop: (() => void) | null = null;
    const refresh = () => {
      void api
        .castStatus()
        .then((found) => {
          // Null outside the desktop application.
          if (alive) setStatus(Array.isArray(found?.networks) ? found : null);
        })
        .catch(() => undefined);
    };
    void listen('cast', refresh)
      .then((off) => {
        if (alive) stop = off;
        else off();
      })
      .catch(() => undefined);
    refresh();
    return () => {
      alive = false;
      stop?.();
    };
  }, []);
  // Only the desktop application can announce itself.
  if (!status) return null;
  const on = status.address !== null;
  async function run(job: () => Promise<CastStatus>) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      setStatus(await job());
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const host = status.address?.split(':')[0];
  return (
    <>
      <h2>Enviar a la TV</h2>
      <section className="account remote cast">
        <label className="preference">
          <span>
            Ver esta pantalla en la TV
            <small>
              HerreraTV aparece en tu red como servidor multimedia (DLNA). La TV abre la imagen de
              este equipo desde su app Multimedia, también en las TV con VIDAA.
            </small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-busy={busy}
            checked={on}
            onChange={() => void run(on ? api.castStop : () => api.castStart())}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {!status.ffmpeg && (
          <p role="alert">
            No se encuentra FFmpeg, que convierte la pantalla en vídeo para la TV. Viene incluido
            con HerreraTV: reinstala la aplicación desde la página de versiones. Si la ejecutas
            desde el código, ejecuta <code>scripts/prepare-player.ps1</code> o instala FFmpeg y
            añádelo al PATH de Windows.
          </p>
        )}
        {on && (
          <>
            <div className="pairing">
              <Tv size={40} aria-hidden />
              <div>
                <p role="status">
                  {status.watching
                    ? 'La TV está viendo esta pantalla.'
                    : status.failed
                      ? 'La TV lo intentó, pero la captura no arrancó. Vuelve a abrirla en la TV.'
                      : 'Esperando a la TV…'}
                </p>
                <ol>
                  <li>
                    En la TV, abre la app <b>Multimedia</b>. En VIDAA, pulsa Inicio y elige
                    Multimedia, o cambia la fuente a «Media».
                  </li>
                  <li>
                    Elige <b>{status.name}</b> entre los dispositivos.
                  </li>
                  <li>
                    Abre <b>Pantalla de HerreraTV</b>. La TV verá lo mismo que este monitor: pon
                    aquí la película a pantalla completa.
                  </li>
                </ol>
                <small>
                  {status.probing
                    ? 'Comprobando la tarjeta gráfica…'
                    : status.pipeline
                      ? pipelines[status.pipeline]
                      : ''}{' '}
                  {status.ffmpeg === 'path' && 'Usa el FFmpeg instalado en Windows.'}{' '}
                  {status.sound
                    ? 'Sonido: ' + status.sound + '.'
                    : 'Sin sonido del PC: activa «Mezcla estéreo» en el Panel de sonido de Windows para oírlo en la TV.'}
                </small>
              </div>
            </div>
            <label className="preference">
              <span>
                Calidad
                <small>Se aplica la próxima vez que la TV abra la pantalla.</small>
              </span>
              <select
                value={status.quality}
                disabled={busy}
                onChange={(e) => {
                  const quality = e.target.value as CastQuality;
                  void run(() => api.castQuality(quality));
                }}
              >
                {Object.entries(qualities).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {status.networks.length > 1 && (
              <label className="preference">
                <span>
                  Red
                  <small>La de la TV. Cámbiala si la TV no encuentra HerreraTV.</small>
                </span>
                <select
                  value={host}
                  disabled={busy}
                  onChange={(e) => {
                    const { value } = e.target;
                    void run(() => api.castStart(value));
                  }}
                >
                  {status.networks.map((n) => (
                    <option key={n.address} value={n.address}>
                      {n.name} · {n.address}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <p className="plan">
              ¿La TV no ve HerreraTV? Permite la aplicación en el Firewall de Windows para redes
              privadas. Mientras esté activo, cualquier equipo de tu red puede ver esta pantalla.
            </p>
          </>
        )}
      </section>
    </>
  );
}
