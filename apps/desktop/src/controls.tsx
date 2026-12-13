// SPDX-License-Identifier: GPL-3.0-or-later
// Buttons shared by the player and its panels.
import type { MouseEvent, ReactNode } from 'react';
import { Check } from 'lucide-react';

/** Buttons keep focus for keyboard users only, so Space always pauses after a click. */
const keepFocus = (e: MouseEvent) => {
  e.preventDefault();
};

export function Tool({
  title,
  children,
  onClick,
  disabled = false,
  active = false,
  className = '',
}: {
  title: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      className={'tool ' + className + (active ? ' active' : '')}
      aria-label={title}
      data-tip={title}
      onMouseDown={keepFocus}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function Option({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button className="option" aria-pressed={selected} onMouseDown={keepFocus} onClick={onClick}>
      <Check size={17} aria-hidden />
      {children}
    </button>
  );
}
