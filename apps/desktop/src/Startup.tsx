// SPDX-License-Identifier: GPL-3.0-or-later
import { useEffect, useState, type ReactNode } from 'react';
import { RotateCcw } from 'lucide-react';

/** Milliseconds before explaining the wait, and before explaining a long one. */
const steps = [1800, 10_000];
const texts = [
  '',
  'Abriendo tu biblioteca…',
  'Está tardando más de lo normal. Después de una actualización, adaptar una biblioteca grande puede llevar unos minutos.',
];

/** State of the launch, below the mark. Only slow or failed launches show it. */
export function Startup({
  error,
  retry,
  offer,
}: {
  error: string;
  retry: () => void;
  /** A downloaded version, which may fix the launch. */
  offer: ReactNode;
}) {
  const [step, advance] = useState(0);
  useEffect(() => {
    const timers = steps.map((delay, i) =>
      setTimeout(() => {
        advance(i + 1);
      }, delay),
    );
    return () => {
      timers.forEach(clearTimeout);
    };
  }, []);
  return (
    <main className="startup">
      {error ? (
        <>
          <div role="alert">{error}</div>
          <button className="primary" autoFocus onClick={retry}>
            <RotateCcw size={18} />
            Reintentar
          </button>
        </>
      ) : (
        <>
          <i className="line" aria-hidden />
          <p role="status">{texts[step]}</p>
        </>
      )}
      {offer}
    </main>
  );
}
