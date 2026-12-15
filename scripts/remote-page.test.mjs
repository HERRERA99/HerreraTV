// SPDX-License-Identifier: GPL-3.0-or-later
// The phone page is plain JavaScript served as is, so nothing else would catch a mistake that
// stops it from loading on the phone.
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { Script } from 'node:vm';

test('the phone remote script parses', () => {
  const source = readFileSync(
    new URL('../apps/desktop/src-tauri/src/remote/remote.js', import.meta.url),
    'utf8',
  );
  new Script(source, { filename: 'remote.js' });
});
