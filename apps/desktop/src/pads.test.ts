// SPDX-License-Identifier: GPL-3.0-or-later
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { held, onArrow, useSteering } from './pads';

// jsdom does no layout, so each control says where it is drawn.
function button(label: string, left: number, top: number) {
  const element = document.createElement('button');
  element.textContent = label;
  document.body.append(element);
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(left, top, 100, 60));
  element.scrollIntoView = vi.fn();
  return element;
}
const arrow = (key: string, target: EventTarget = document.activeElement ?? document.body) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
};
function pad(pressed: number[] = [], axes = [0, 0]) {
  return {
    index: 0,
    connected: true,
    axes,
    buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: pressed.includes(i) })),
  } as unknown as Gamepad;
}

beforeEach(() => {
  document.body.innerHTML = '';
  window.addEventListener('keydown', onArrow);
});
afterEach(() => {
  window.removeEventListener('keydown', onArrow);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('keyboard arrows', () => {
  it('move the focus to the nearest control and keep the page from scrolling', () => {
    const one = button('Uno', 0, 0);
    const two = button('Dos', 200, 0);
    const below = button('Abajo', 0, 200);
    expect(arrow('ArrowRight').defaultPrevented).toBe(true);
    expect(one).toHaveFocus();
    arrow('ArrowRight');
    expect(two).toHaveFocus();
    arrow('ArrowLeft');
    arrow('ArrowDown');
    expect(below).toHaveFocus();
  });

  it('leave the arrows to text fields and to controls that already used them', () => {
    const box = document.createElement('input');
    document.body.append(box);
    button('Uno', 0, 200);
    box.focus();
    expect(arrow('ArrowDown').defaultPrevented).toBe(false);
    expect(box).toHaveFocus();
    const own = button('Propio', 0, 0);
    own.addEventListener('keydown', (event) => {
      event.preventDefault();
    });
    own.focus();
    arrow('ArrowDown');
    expect(own).toHaveFocus();
  });
});

describe('game controllers', () => {
  it('read the cross, the left stick, A and B', () => {
    expect(held(pad())).toBeNull();
    expect(held(pad([12]))).toBe('up');
    expect(held(pad([15]))).toBe('right');
    expect(held(pad([0]))).toBe('ok');
    expect(held(pad([1]))).toBe('back');
    expect(held(pad([], [0.9, 0.2]))).toBe('right');
    expect(held(pad([], [-0.1, -0.8]))).toBe('up');
    expect(held(pad([], [0.3, 0.3]))).toBeNull();
  });

  it('move around and press, repeating only a held direction', () => {
    const one = button('Uno', 0, 0);
    const two = button('Dos', 0, 200);
    const click = vi.fn();
    two.addEventListener('click', click);
    let current = pad();
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [current],
    });
    vi.spyOn(document, 'hasFocus').mockReturnValue(true);
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const tick = (now: number) => {
      frames.shift()?.(now);
    };
    const { unmount } = renderHook(() => {
      useSteering();
    });
    current = pad([13]);
    tick(0);
    expect(one).toHaveFocus();
    tick(100);
    expect(one).toHaveFocus();
    tick(500);
    expect(two).toHaveFocus();
    current = pad([0]);
    tick(600);
    tick(1500);
    expect(click).toHaveBeenCalledTimes(1);
    unmount();
  });
});
