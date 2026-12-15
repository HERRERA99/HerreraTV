// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useRef, useState } from 'react';
import { QrCode, Smartphone } from 'lucide-react';
import { api, message } from './api';
import { clock } from './labels';
import { setRemote, useRemoteStatus, type RemoteStatus } from './remote';
import './remote.css';

/** Settings of the phone remote. Nothing listens until the viewer turns it on. */
export function PhoneRemote() {
  const status = useRemoteStatus();
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  const [expired, expire] = useState(0);
  const pairing = useRef<HTMLDivElement>(null);
  const code = status?.code && status.code.expires !== expired ? status.code : null;
  const expires = code?.expires;
  useEffect(() => {
    if (!expires) return;
    const timer = setTimeout(
      () => {
        expire(expires);
      },
      Math.max(0, expires * 1000 - Date.now()),
    );
    return () => {
      clearTimeout(timer);
    };
  }, [expires]);
  // Only the desktop application can open a port.
  if (!status) return null;
  const on = status.address !== null;
  /** `leave` when the control that asked goes away, so the focus has where to land. */
  async function run(job: () => Promise<RemoteStatus>, leave = false) {
    if (busy) return;
    wait(true);
    fail('');
    try {
      setRemote(await job());
      if (leave) pairing.current?.focus();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const host = status.address?.split(':')[0];
  return (
    <>
      <h2>Mando desde el móvil</h2>
      <section className="account remote">
        <label className="preference">
          <span>
            Usar un móvil como mando
            <small>
              Abre un puerto en tu red local mientras esté activo. Los móviles vinculados pueden
              buscar en el catálogo, elegir títulos y controlar la reproducción.
            </small>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-busy={busy}
            checked={on}
            onChange={() => void run(on ? api.remoteStop : () => api.remoteStart())}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        {on && (
          <>
            <div className="pairing" ref={pairing} tabIndex={-1}>
              {code ? (
                <>
                  <svg
                    className="qr"
                    role="img"
                    aria-label="Código QR para vincular el móvil"
                    viewBox={['-4 -4', code.size + 8, code.size + 8].join(' ')}
                    shapeRendering="crispEdges"
                  >
                    <path d={code.path} />
                  </svg>
                  <div>
                    <p>
                      Escanea el código con la cámara del móvil, conectado a la misma red. También
                      puedes abrir <b>http://{status.address}</b> y escribir:
                    </p>
                    <output aria-label="Código de vinculación">{code.digits}</output>
                    <small>Sirve para un móvil, hasta las {clock(code.expires)}.</small>
                  </div>
                </>
              ) : (
                <>
                  <p role="status">
                    {status.phones.length
                      ? 'Para vincular otro móvil, pide un código nuevo.'
                      : 'El código ha caducado.'}
                  </p>
                  <button aria-busy={busy} onClick={() => void run(() => api.remoteCode(), true)}>
                    <QrCode size={17} />
                    Nuevo código
                  </button>
                </>
              )}
            </div>
            {status.networks.length > 1 && (
              <label className="preference">
                <span>
                  Red
                  <small>
                    Cámbiala si el móvil no puede conectar. Habrá que vincularlo otra vez.
                  </small>
                </span>
                <select
                  value={host}
                  disabled={busy}
                  onChange={(e) => {
                    const { value } = e.target;
                    void run(() => api.remoteStart(value), true);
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
            {status.phones.map((phone) => (
              <div className="preference phone" key={phone.id}>
                <span>
                  <Smartphone size={18} aria-hidden />
                  {phone.name}
                  <small>Vinculado a las {clock(phone.paired)}</small>
                </span>
                <button
                  aria-label={'Quitar acceso a ' + phone.name}
                  aria-busy={busy}
                  onClick={() => void run(() => api.remoteRevoke(phone.id), true)}
                >
                  Quitar acceso
                </button>
              </div>
            ))}
            <p className="plan">
              ¿No conecta? Permite HerreraTV en el Firewall de Windows para redes privadas. La
              conexión no va cifrada, así que úsalo solo en una red de confianza.
            </p>
          </>
        )}
      </section>
    </>
  );
}
