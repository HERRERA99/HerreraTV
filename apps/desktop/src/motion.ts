// SPDX-License-Identifier: GPL-3.0-or-later

/** Whether the system asks for less movement. Nothing moves when it cannot answer. */
export const still = () =>
  typeof matchMedia === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Uncover the first screen. It already works under the mark of `index.html`, which lets
 * clicks and keys through, so nobody waits for the fade.
 */
export function uncover() {
  const mark = document.getElementById('startup');
  if (!mark || mark.classList.contains('done')) return;
  if (still()) {
    mark.remove();
    return;
  }
  const hold = Math.max(0, 2250 - performance.now());
  mark.style.setProperty('--hold', String(hold) + 'ms');
  mark.classList.add('done');
  setTimeout(() => {
    mark.remove();
  }, hold + 350);
}
