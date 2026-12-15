// SPDX-License-Identifier: GPL-3.0-or-later
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nearest, press } from './steer';

// jsdom does no layout, so each control says where it is drawn.
const scrolled = vi.fn();
function place<T extends HTMLElement>(
  element: T,
  left: number,
  top: number,
  width = 100,
  height = 60,
) {
  const box = new DOMRect(left, top, width, height);
  vi.spyOn(element as HTMLElement, 'getBoundingClientRect').mockReturnValue(box);
  element.scrollIntoView = scrolled;
  return element;
}
function button(label: string, left: number, top: number) {
  const element = document.createElement('button');
  element.textContent = label;
  document.body.append(element);
  return place(element, left, top);
}

beforeEach(() => {
  document.body.innerHTML = '';
  scrolled.mockClear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('nearest', () => {
  it('prefers what lies straight ahead over what is closer but off to the side', () => {
    const from = new DOMRect(0, 0, 100, 60);
    const ahead = place(document.createElement('button'), 300, 0);
    const aside = place(document.createElement('button'), 140, 200);
    expect(nearest(from, 'right', [aside, ahead])).toBe(ahead);
  });
  it('ignores what lies behind or level with the start', () => {
    const from = new DOMRect(200, 200, 100, 60);
    const behind = place(document.createElement('button'), 0, 200);
    const level = place(document.createElement('button'), 200, 200);
    expect(nearest(from, 'right', [behind, level])).toBeNull();
    expect(nearest(from, 'left', [behind, level])).toBe(behind);
    expect(nearest(from, 'up', [behind, level])).toBeNull();
  });
});

describe('press', () => {
  it('moves the focus like a TV remote and clicks on OK', () => {
    const home = button('Inicio', 0, 0);
    const films = button('Películas', 0, 100);
    const card = button('Eclipse', 200, 100);
    const opened = vi.fn();
    card.addEventListener('click', opened);

    press('down', false);
    expect(document.activeElement).toBe(home);
    press('down', false);
    expect(document.activeElement).toBe(films);
    press('right', false);
    expect(document.activeElement).toBe(card);
    expect(scrolled).toHaveBeenCalled();
    press('ok', false);
    expect(opened).toHaveBeenCalledOnce();
    press('up', false);
    expect(document.activeElement).toBe(home);
  });

  it('lets the focused control handle the key first', () => {
    const rail = button('Primera', 0, 0);
    button('Segunda', 200, 0);
    rail.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight') event.preventDefault();
    });
    rail.focus();
    press('right', false);
    expect(document.activeElement).toBe(rail);
  });

  it('skips what cannot be used', () => {
    const start = button('Inicio', 0, 0);
    const off = button('Apagado', 0, 100);
    off.disabled = true;
    const hidden = button('Oculto', 0, 200);
    hidden.setAttribute('aria-hidden', 'true');
    const target = button('Ajustes', 0, 300);
    start.focus();
    press('down', false);
    expect(document.activeElement).toBe(target);
  });

  it('sends back as Escape and closes an open dialog first', () => {
    const keys: string[] = [];
    window.addEventListener('keydown', (event) => keys.push(event.key), { once: true });
    press('back', false);
    expect(keys).toEqual(['Escape']);

    const dialog = document.createElement('dialog');
    const close = vi.fn();
    dialog.close = close;
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    press('back', false);
    expect(close).toHaveBeenCalledOnce();
  });

  it('keeps arrows inside an open dialog', () => {
    button('Detrás', 0, 200);
    const dialog = document.createElement('dialog');
    dialog.setAttribute('open', '');
    document.body.append(dialog);
    const inside = place(document.createElement('button'), 0, 0);
    dialog.append(inside);
    press('down', false);
    expect(document.activeElement).toBe(inside);
  });

  it('plays or pauses with OK in the player when nothing is chosen', () => {
    const keys: string[] = [];
    window.addEventListener('keydown', (event) => keys.push(event.key));
    press('ok', true);
    press('left', true);
    expect(keys).toEqual(['Enter', ' ', 'ArrowLeft']);
  });

  it('sends a search box form on OK', () => {
    const form = document.createElement('form');
    const field = place(document.createElement('input'), 0, 0);
    form.append(field);
    document.body.append(form);
    const sent = vi.fn((event: Event) => {
      event.preventDefault();
    });
    form.addEventListener('submit', sent);
    field.focus();
    press('ok', false);
    expect(sent).toHaveBeenCalledOnce();
  });
});
