// SPDX-License-Identifier: GPL-3.0-or-later
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { still } from './motion';

/** Milliseconds a panel stays on screen after closing. Keep in step with `motion.css`. */
const LEAVING = 160;

/**
 * Lets a panel leave with an animation. From the moment it closes the panel takes no focus,
 * keys or clicks, and the focus goes back to where it came from without waiting.
 */
export function Presence({ children }: { children: ReactNode }) {
  const [shown, keep] = useState(children);
  const [leaving, leave] = useState(false);
  // A panel opened again while it leaves starts from scratch.
  const [turn, restart] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const open = !!children;
  if (open && leaving) {
    leave(false);
    restart(turn + 1);
  }
  if (open && shown !== children) keep(children);
  if (!open && shown && !leaving) {
    if (still()) keep(null);
    else leave(true);
  }
  useLayoutEffect(() => {
    const inside = (node: Element | null) => !!box.current?.contains(node);
    const focused = () =>
      document.activeElement instanceof HTMLElement && document.activeElement !== document.body
        ? document.activeElement
        : null;
    if (open) {
      const active = focused();
      if (active && !inside(active)) origin.current = active;
      return;
    }
    // A modal dialog blocks the rest of the page until it closes.
    box.current?.querySelector('dialog')?.close();
    const active = focused();
    if (!active || inside(active)) origin.current?.focus({ preventScroll: true });
    origin.current = null;
  }, [open]);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => {
      keep(null);
      leave(false);
    }, LEAVING);
    return () => {
      clearTimeout(timer);
    };
  }, [leaving]);
  return (
    <div
      ref={box}
      className="presence"
      inert={leaving}
      onFocus={(e) => {
        const from = e.relatedTarget;
        if (from instanceof HTMLElement && !e.currentTarget.contains(from)) origin.current = from;
      }}
    >
      <Fragment key={turn}>{shown}</Fragment>
    </div>
  );
}

/** An icon that answers a change of state, but stays quiet when the page opens. */
export function Reaction({ on, children }: { on: boolean; children: ReactNode }) {
  const [last, keep] = useState(on);
  const [changes, count] = useState(0);
  if (on !== last) {
    keep(on);
    count(changes + 1);
  }
  return (
    <span key={changes} className={'reaction' + (changes ? (on ? ' on' : ' off') : '')}>
      {children}
    </span>
  );
}
