// SPDX-License-Identifier: GPL-3.0-or-later
// The keyboard arrows and game controllers move around the screens like the phone remote: the
// focus goes to the nearest control in each direction. Controls and the player that handle the
// arrows themselves keep them.
import { useEffect } from 'react';
import { playerOpen } from './remote';
import { move, press, type Direction, type Press } from './steer';

const arrows: Partial<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};
/** Where the arrows belong to the control: moving the caret, a value or a choice. */
const OWN =
  'input:not([type=checkbox], [type=button], [type=submit], [type=reset]), textarea, select, [contenteditable="true"], [role=slider], [role=listbox]';

/** Move with an arrow key nobody else used. */
export function onArrow(event: KeyboardEvent) {
  const direction = arrows[event.key];
  if (!direction || event.defaultPrevented || playerOpen()) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.target instanceof Element && event.target.closest(OWN)) return;
  if (move(direction)) event.preventDefault();
}

// Standard mapping: A, B, then the cross.
const buttons: [number, Press][] = [
  [0, 'ok'],
  [1, 'back'],
  [12, 'up'],
  [13, 'down'],
  [14, 'left'],
  [15, 'right'],
];
const DEAD = 0.5;
/** A held direction repeats after this long, then this often. */
const DELAY = 400;
const REPEAT = 130;

/** What a controller holds right now, at most one press. */
export function held(pad: Gamepad): Press | null {
  for (const [index, name] of buttons) if (pad.buttons[index]?.pressed) return name;
  const [x = 0, y = 0] = pad.axes;
  if (Math.max(Math.abs(x), Math.abs(y)) < DEAD) return null;
  if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
  return y > 0 ? 'down' : 'up';
}

/** Follow the keyboard arrows and every connected game controller. */
export function useSteering() {
  useEffect(() => {
    window.addEventListener('keydown', onArrow);
    // One state per controller: what it holds and when it repeats.
    const state = new Map<number, { name: Press | null; next: number }>();
    let frame = 0;
    const poll = (now: number) => {
      frame = 0;
      const pads = navigator.getGamepads().filter((pad) => pad?.connected);
      for (const pad of pads) {
        if (!pad) continue;
        const name = held(pad);
        const last = state.get(pad.index) ?? { name: null, next: 0 };
        if (name !== last.name) {
          state.set(pad.index, { name, next: now + DELAY });
          if (name && document.hasFocus()) press(name, playerOpen());
        } else if (name && name !== 'ok' && name !== 'back' && now >= last.next) {
          last.next = now + REPEAT;
          if (document.hasFocus()) press(name, playerOpen());
        }
      }
      if (pads.length) frame = requestAnimationFrame(poll);
    };
    const start = () => {
      if (!frame) frame = requestAnimationFrame(poll);
    };
    window.addEventListener('gamepadconnected', start);
    if (typeof navigator.getGamepads === 'function' && navigator.getGamepads().some(Boolean))
      start();
    return () => {
      window.removeEventListener('keydown', onArrow);
      window.removeEventListener('gamepadconnected', start);
      cancelAnimationFrame(frame);
    };
  }, []);
}
