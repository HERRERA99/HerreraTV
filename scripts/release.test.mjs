// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  bump,
  checkSignature,
  compare,
  manifest,
  publicKey,
  runtimes,
  section,
  setKey,
  version,
} from './release.mjs';

const cargo =
  '[workspace]\nresolver = "3"\n\n[workspace.package]\nversion = "0.2.0"\nrust-version = "1.99"\n';
const changelog =
  '# Changelog\n\n## Unreleased\n\n### Added\n\n- Guide.\n\n## 0.2.0 · Local test build\n\n- Old.\n';

// Throwaway keys, with the file `test` signed by `tauri signer sign`. The private ones are gone.
const key =
  'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDYwMDkxODU5OTZFM0ZCQ0UKUldUTysrT1dXUmdKWUhtK3E0VXNXSG1PY0pOVXdzcW5SUzlRMGlIaHBqWmRnSlpXVmxDQ21PZCsK';
const signed =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUTysrT1dXUmdKWUpjM3cvQ3RpZmNqQmlqM3gvMDdkUFRITk9YTHpBRU55MEx1RDQ3U2grNXFHY09QSFhZanNGODNaNUw3Wk01TzVMMk9SVDFnWGNDMEFDZzFJR3drVXdrPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk3Mjc4NjI3CWZpbGU6cGF5bG9hZAl2ZXJzaW9uOjIuMC4wCkcxb2lwdER0RmR1ZDUrS3dtSnBhbWFmZ0hrNU83djl5VUFTMXRZRzJNYzhnZGZ3aGg1ZnM0d1pZNDkwNjZiZWU5bE5pRnVZNzRjN3B1bXVRcDM0S0NnPT0K';
const otherKey =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUSEh0RHcvM1JQSm1nMTZSb2ZDVXYwd2k1SVZZS3RhZnJIdTgyOTMzOTdBdFYvTFBzNG5TUUtTbFFSaTVxbjhzYUN2K0pmT1dRaGJRb0FzNURCOGZwRFF0ZVdaQ0M2MFFNPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk3Mjc4NjI3CWZpbGU6cGF5bG9hZAl2ZXJzaW9uOjIuMC4wClRRNExtanVGT09pajZDTDFIaXJhdnBNWmt2UUUyWlIvS0lIYld3U3k3aWRaK0x4aHhXYlVkb2RNWG4xS2FGODdSaW1jVytMa3JQVWcvWUdCK29ISUNnPT0K';
const unversioned =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUTysrT1dXUmdKWVBUMHBROFdkcjdONTlyQ2FOajlSTTM4NkU4Rjdyd2pVV1c5VGJCenBpZkFYdXRsN0R3UlhhMVI0YnYxbENKaUsrL3FYbTVRbDhiRDV4OWdjRHBRa2c4PQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk3Mjc4NjI3CWZpbGU6cGF5bG9hZAowUEFxemR1Lzd0cDZ6OUpadmtJMzFHR1J2WUEzYTVZMUVXYlg1U0FQOXU0Q0xaWUZNWU1ibHVFMnhRNGc2R00zNGxzMzJzc0gxZk5yRDdKQ2tISFNCQT09Cg==';

test('a new version closes the unreleased changes', () => {
  const next = bump({ cargo, changelog }, '0.3.0', '2026-12-14');
  assert.equal(version(next.cargo), '0.3.0');
  assert.match(next.cargo, /rust-version = "1\.99"/);
  assert.equal(section(next.changelog, '0.3.0'), '### Added\n\n- Guide.');
  assert.equal(section(next.changelog, 'Unreleased'), '');
  assert.equal(section(next.changelog, '0.2.0'), '- Old.');
  assert.throws(() => bump(next, '0.4.0', '2026-12-15'), /no unreleased changes/);
});

test('versions only go up', () => {
  for (const next of ['0.2.0', '0.1.9'])
    assert.throws(() => bump({ cargo, changelog }, next), /not newer/);
  for (const next of ['v0.3.0', '0.3', '0.3.0-rc.1', '0.03.0'])
    assert.throws(() => bump({ cargo, changelog }, next), /MAJOR\.MINOR\.PATCH/);
  assert.ok(compare('0.10.0', '0.9.9') > 0);
  assert.ok(compare('1.0.0', '0.9.9') > 0);
});

test('only what the app would install is accepted', () => {
  const data = Buffer.from('test');
  checkSignature(data, signed, key, '2.0.0');
  assert.throws(
    () => checkSignature(Buffer.from('tampered'), signed, key, '2.0.0'),
    /does not match/,
  );
  assert.throws(() => checkSignature(data, signed, key, '3.0.0'), /not signed for version 3/);
  assert.throws(() => checkSignature(data, unversioned, key, '2.0.0'), /not signed for version/);
  assert.throws(() => checkSignature(data, otherKey, key, '2.0.0'), /another key/);
  assert.throws(() => checkSignature(data, signed, '', '2.0.0'), /format/);
  const edited = Buffer.from(signed, 'base64').toString().replace('version:2.0.0', 'version:9.0.0');
  const forged = Buffer.from(edited).toString('base64');
  assert.throws(() => checkSignature(data, forged, key, '9.0.0'), /does not match/);
});

test('the manifest points to the files of its own release', () => {
  const { version: announced, platforms } = manifest(
    'HerreraTV_0.3.0_x64-setup.exe',
    'abc',
    '0.3.0',
    '',
  );
  assert.equal(announced, '0.3.0');
  assert.deepEqual(platforms['windows-x86_64'], {
    signature: 'abc',
    url: 'https://github.com/HERRERA99/HerreraTV/releases/download/v0.3.0/HerreraTV_0.3.0_x64-setup.exe',
  });
});

test('the installer runtimes are pinned', () => {
  const script = readFileSync(new URL('prepare-player.ps1', import.meta.url), 'utf8');
  const found = runtimes(script.replaceAll('\r\n', '\n'));
  assert.match(found.mpvCommit, /^[0-9a-f]+$/);
  assert.match(found.ffmpeg, /^\d+\.\d+/);
  assert.throws(() => runtimes(script.replace(/\$ffmpegHash = .*/, '')), /FFmpeg/);
});

test('the updater key is set once, from the public file', () => {
  assert.equal(publicKey(key + '\n'), key);
  assert.throws(() => publicKey(signed), /not the \.pub file/);
  assert.throws(() => publicKey('hello'), /not the \.pub file/);
  const config =
    '{\n  "plugins": {\n    "updater": {\n      "pubkey": "",\n      "x": 1\n    }\n  }\n}\n';
  const next = setKey(config, key);
  assert.equal(JSON.parse(next).plugins.updater.pubkey, key);
  assert.equal(next.replace(key, ''), config);
  assert.equal(setKey(next, key), next);
  assert.throws(() => setKey(next, 'other'), /another key/);
});

test('Cargo.toml holds the only version', () => {
  const root = new URL('../', import.meta.url);
  const current = version(
    readFileSync(new URL('Cargo.toml', root), 'utf8').replaceAll('\r\n', '\n'),
  );
  for (const file of [
    'package.json',
    'apps/desktop/package.json',
    'apps/desktop/src-tauri/tauri.conf.json',
  ])
    assert.equal(JSON.parse(readFileSync(new URL(file, root), 'utf8')).version, undefined, file);
  const lock = readFileSync(new URL('Cargo.lock', root), 'utf8');
  for (const name of ['herreratv', 'htv-api', 'htv-core', 'htv-player'])
    assert.match(
      lock,
      new RegExp(`name = "${name}"\\r?\\nversion = "${current.replaceAll('.', '\\.')}"`),
      name,
    );
});
