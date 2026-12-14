// SPDX-License-Identifier: GPL-3.0-or-later
import './settings.css';

export function Toggle({
  label,
  detail,
  value,
  change,
}: {
  label: string;
  detail: string;
  value: boolean;
  change: (value: boolean) => void;
}) {
  return (
    <label className="preference">
      <span>
        {label}
        <small>{detail}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={value}
        onChange={(e) => {
          change(e.target.checked);
        }}
      />
    </label>
  );
}
