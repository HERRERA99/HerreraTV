// SPDX-License-Identifier: GPL-3.0-or-later
// Tells why a phone or a TV may not reach HerreraTV: a network marked as public or a rule of
// the Windows Firewall. Nothing changes until the viewer presses a button, and Windows asks
// for permission again before the fix runs.
import { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { api, message } from './api';
import { check, publish, useNetworkHealth, type NetworkFix, type NetworkHealth } from './network';

const fixLabels: Record<NetworkFix, (h: NetworkHealth) => string> = {
  private: (h) => 'Marcar como privada: ' + h.public.join(', '),
  unblock: (h) => 'Quitar las reglas del Firewall que bloquean HerreraTV: ' + h.blocked.join(', '),
  allow: () => 'Permitir que HerreraTV reciba conexiones en redes privadas (TCP y UDP)',
};

/** `who` names what will not connect, such as «el móvil». */
export function NetworkCheck({ who }: { who: string }) {
  const found = useNetworkHealth();
  const [help, setHelp] = useState(false);
  const [confirming, confirm] = useState(false);
  const [busy, wait] = useState(false);
  const [error, fail] = useState('');
  useEffect(() => {
    void check();
  }, []);
  if (!found?.checked || !found.fixes.length) return null;
  const problems = [
    found.public.length > 0 &&
      (found.public.length === 1 ? 'La red ' : 'Las redes ') +
        found.public.map((n) => '«' + n + '»').join(', ') +
        (found.public.length === 1
          ? ' está marcada como pública'
          : ' están marcadas como públicas') +
        ', y Windows no deja que otros dispositivos de ella se conecten a este equipo.',
    found.blocked.length > 0 && 'Hay reglas del Firewall de Windows que bloquean HerreraTV.',
    !found.allowed &&
      'El Firewall de Windows todavía no permite que HerreraTV reciba conexiones en redes privadas.',
  ].filter(Boolean);
  async function run(job: () => Promise<unknown>) {
    wait(true);
    fail('');
    try {
      await job();
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="network-check" role="region" aria-label="Aviso de red">
      <ShieldAlert size={22} aria-hidden />
      <div>
        <p>
          <b>Puede que {who} no conecte.</b> {problems.join(' ')}
        </p>
        <div className="actions">
          <button
            aria-expanded={help}
            onClick={() => {
              setHelp(!help);
            }}
          >
            ¿Qué hago?
          </button>
          <button
            disabled={busy}
            onClick={() => {
              void run(api.openNetworkSettings);
            }}
          >
            Abrir configuración de red
          </button>
          <button
            disabled={busy}
            aria-expanded={confirming}
            onClick={() => {
              confirm(!confirming);
            }}
          >
            Corregir…
          </button>
          <button
            disabled={busy}
            onClick={() => {
              void run(() => check(true) ?? Promise.resolve());
            }}
          >
            Comprobar de nuevo
          </button>
        </div>
        {help && (
          <ol>
            <li>
              En Configuración de Windows › Red e Internet, abre las propiedades de tu Wi-Fi o
              Ethernet y elige <b>Red privada</b>. Hazlo solo en tu casa o en una red de confianza.
            </li>
            <li>
              En Firewall de Windows Defender › Permitir una aplicación a través del Firewall, busca
              HerreraTV y marca <b>Privada</b>. Si aparece bloqueada, quita esa regla.
            </li>
            <li>
              O pulsa <b>Corregir…</b> para que HerreraTV lo haga por ti después de que confirmes el
              permiso de administrador.
            </li>
          </ol>
        )}
        {confirming && (
          <div className="confirm">
            <p>Se hará esto en Windows:</p>
            <ul>
              {found.fixes.map((fix) => (
                <li key={fix}>{fixLabels[fix](found)}</li>
              ))}
            </ul>
            <p>Windows te pedirá permiso de administrador. Si no lo das, no cambia nada.</p>
            <button
              className="primary"
              aria-busy={busy}
              disabled={busy}
              onClick={() => {
                void run(async () => {
                  publish(await api.networkFix(found.fixes));
                  confirm(false);
                });
              }}
            >
              Corregir ahora
            </button>
            <button
              disabled={busy}
              onClick={() => {
                confirm(false);
              }}
            >
              Cancelar
            </button>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}
