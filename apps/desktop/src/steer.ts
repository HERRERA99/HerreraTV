// SPDX-License-Identifier: GPL-3.0-or-later
// Arrows, OK and back from the phone, the keyboard or a game controller, like the remote of a
// TV. Each press first reaches the focused control as a key, so lists, the guide and the player
// keep their own keyboard behaviour; what nobody handles moves the focus to the nearest control
// in that direction.

export type Direction = 'up' | 'down' | 'left' | 'right';
export type Press = Direction | 'ok' | 'back';
/** The order the phone sends them in. */
export const presses: readonly Press[] = ['up', 'down', 'left', 'right', 'ok', 'back'];

const keys: Record<Press, string> = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
  ok: 'Enter',
  back: 'Escape',
};
const FOCUSABLE =
  'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/** The part of the window the user can act on: the open dialog, or the whole page. */
function scope(): ParentNode {
  const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
  return dialogs[dialogs.length - 1] ?? document;
}

function usable(element: HTMLElement) {
  if (element.matches(':disabled') || element.closest('[inert], [aria-hidden="true"], [hidden]'))
    return false;
  if (element.tabIndex < 0 && !element.matches(FOCUSABLE)) return false;
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height) return false;
  const style = getComputedStyle(element);
  return style.visibility !== 'hidden' && style.display !== 'none';
}

export function targets() {
  return [...scope().querySelectorAll<HTMLElement>(FOCUSABLE)].filter(usable);
}

/** The control that a press in this direction reaches from `from`, nearest first. */
export function nearest(from: DOMRect, direction: Direction, options: HTMLElement[]) {
  const across = direction === 'left' || direction === 'right';
  const sign = direction === 'right' || direction === 'down' ? 1 : -1;
  // Positions along the direction of travel, so every direction reads as "forward".
  const span = (box: DOMRect): [number, number] =>
    across
      ? sign > 0
        ? [box.left, box.right]
        : [-box.right, -box.left]
      : sign > 0
        ? [box.top, box.bottom]
        : [-box.bottom, -box.top];
  const [start, end] = span(from);
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const option of options) {
    const box = option.getBoundingClientRect();
    const [near, far] = span(box);
    // It must lie ahead: its middle past ours and its far edge past ours.
    if ((near + far) / 2 <= (start + end) / 2 + 1 || far <= end) continue;
    const gap = Math.max(0, near - end);
    // Sideways distance, zero while the two overlap.
    const side = across
      ? Math.max(0, box.top - from.bottom, from.top - box.bottom)
      : Math.max(0, box.left - from.right, from.left - box.right);
    const value = gap + side * 3;
    if (value < score) {
      score = value;
      best = option;
    }
  }
  return best;
}

function show(element: HTMLElement) {
  element.focus({ preventScroll: true, focusVisible: true });
  element.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
}

/** Something to start from when nothing is focused: the first control in view. */
function first(options: HTMLElement[]) {
  const main = document.querySelector('main');
  const inView = options.filter((option) => {
    const box = option.getBoundingClientRect();
    return box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth;
  });
  return inView.find((option) => main?.contains(option)) ?? inView[0] ?? options[0] ?? null;
}

function key(target: EventTarget, name: string) {
  const event = new KeyboardEvent('keydown', {
    key: name,
    code: name === ' ' ? 'Space' : name,
    bubbles: true,
    cancelable: true,
    composed: true,
  });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

/** Act on a press from the phone. `player` says a player is open and takes the keys. */
export function press(name: Press, player: boolean) {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const focused = active === document.body ? null : active;
  const target = focused ?? document.body;
  if (name === 'back') {
    const dialogs = document.querySelectorAll<HTMLDialogElement>('dialog[open]');
    const dialog = dialogs[dialogs.length - 1];
    if (dialog && !key(dialog, 'Escape')) {
      dialog.close();
      return;
    }
    key(target, 'Escape');
    return;
  }
  if (name === 'ok') {
    if (key(target, 'Enter')) return;
    if (focused?.matches(FOCUSABLE)) {
      const typed = focused.matches(
        'input:not([type=checkbox], [type=radio], [type=button], [type=submit], [type=range]), textarea',
      );
      // A search box sends its form, as Enter does on a keyboard.
      if (typed) (focused as HTMLInputElement).form?.requestSubmit();
      else focused.click();
      return;
    }
    // In the player, OK with nothing chosen plays or pauses, like the space bar.
    if (player) {
      key(target, ' ');
      return;
    }
    const start = first(targets());
    if (start) show(start);
    return;
  }
  if (key(target, keys[name])) return;
  move(name);
}

/**
 * Move the focus to the nearest control in a direction, or to the first one in view when
 * nothing has it. Says whether the focus moved.
 */
export function move(direction: Direction) {
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const options = targets();
  const from = active && options.includes(active) ? active : null;
  const next = from
    ? nearest(
        from.getBoundingClientRect(),
        direction,
        options.filter((option) => option !== from && !option.contains(from)),
      )
    : first(options);
  if (next) show(next);
  return !!next;
}
