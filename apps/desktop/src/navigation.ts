// SPDX-License-Identifier: GPL-3.0-or-later
/** Give the topmost dialog or native picker first refusal on Escape. */
export function shouldGoBack(event: KeyboardEvent) {
  if (
    event.defaultPrevented ||
    !(event.key === 'Escape' || (event.altKey && event.key === 'ArrowLeft'))
  )
    return false;
  if (document.querySelector('dialog[open]')) return false;
  return !(
    typeof CSS !== 'undefined' &&
    CSS.supports('selector(select:open)') &&
    document.querySelector('select:open')
  );
}
