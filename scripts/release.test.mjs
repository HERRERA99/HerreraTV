// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  changes,
  checkSignature,
  compare,
  impact,
  increment,
  latest,
  manifest,
  nextVersion,
  notes,
  publicKey,
  raise,
  runtimes,
  section,
  setKey,
  setVersion,
  version,
} from './release.mjs';

const cargo =
  '[workspace]\nresolver = "3"\n\n[workspace.package]\nversion = "0.2.0"\nrust-version = "1.99"\n';
const lock = `version = 4

[[package]]
name = "herreratv"
version = "0.2.0"
dependencies = [
 "serde",
]

[[package]]
name = "ringbuf"
version = "0.4.8+htv"

[[package]]
name = "serde"
version = "0.2.0"
source = "registry+https://github.com/rust-lang/crates.io-index"
`;
const player = { mpvBuild: '20261201', mpvCommit: 'abc123', ffmpeg: '9.1' };

// Throwaway keys, with the file `test` signed by `tauri signer sign`. The private ones are gone.
const key =
  'dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDYwMDkxODU5OTZFM0ZCQ0UKUldUTysrT1dXUmdKWUhtK3E0VXNXSG1PY0pOVXdzcW5SUzlRMGlIaHBqWmRnSlpXVmxDQ21PZCsK';
const signed =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUTysrT1dXUmdKWUpjM3cvQ3RpZmNqQmlqM3gvMDdkUFRITk9YTHpBRU55MEx1RDQ3U2grNXFHY09QSFhZanNGODNaNUw3Wk01TzVMMk9SVDFnWGNDMEFDZzFJR3drVXdrPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk3Mjc4NjI3CWZpbGU6cGF5bG9hZAl2ZXJzaW9uOjIuMC4wCkcxb2lwdER0RmR1ZDUrS3dtSnBhbWFmZ0hrNU83djl5VUFTMXRZRzJNYzhnZGZ3aGg1ZnM0d1pZNDkwNjZiZWU5bE5pRnVZNzRjN3B1bXVRcDM0S0NnPT0K';
const otherKey =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUSEh0RHcvM1JQSm1nMTZSb2ZDVXYwd2k1SVZZS3RhZnJIdTgyOTMzOTdBdFYvTFBzNG5TUUtTbFFSaTVxbjhzYUN2K0pmT1dRaGJRb0FzNURCOGZwRFF0ZVdaQ0M2MFFNPQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk3Mjc4NjI3CWZpbGU6cGF5bG9hZAl2ZXJzaW9uOjIuMC4wClRRNExtanVGT09pajZDTDFIaXJhdnBNWmt2UUUyWlIvS0lIYld3U3k3aWRaK0x4aHhXYlVkb2RNWG4xS2FGODdSaW1jVytMa3JQVWcvWUdCK29ISUNnPT0K';
const unversioned =
  'dW50cnVzdGVkIGNvbW1lbnQ6IHNpZ25hdHVyZSBmcm9tIHRhdXJpIHNlY3JldCBrZXkKUlVUTysrT1dXUmdKWVBUMHBROFdkcjdONTlyQ2FOajlSTTM4NkU4Rjdyd2pVV1c5VGJCenBpZkFYdXRsN0R3UlhhMVI0YnYxbENKaUsrL3FYbTVRbDhiRDV4OWdjRHBRa2c4PQp0cnVzdGVkIGNvbW1lbnQ6IHRpbWVzdGFtcDoxNzk3Mjc4NjI3CWZpbGU6cGF5bG9hZAowUEFxemR1Lzd0cDZ6OUpadmtJMzFHR1J2WUEzYTVZMUVXYlg1U0FQOXU0Q0xaWUZNWU1ibHVFMnhRNGc2R00zNGxzMzJzc0gxZk5yRDdKQ2tISFNCQT09Cg==';

test('a version only gives its number to the crates of the workspace', () => {
  const next = setVersion({ cargo, lock }, '0.3.0');
  assert.equal(version(next.cargo), '0.3.0');
  assert.match(next.cargo, /rust-version = "1\.99"/);
  assert.match(next.lock, /name = "herreratv"\nversion = "0\.3\.0"\n/);
  assert.match(next.lock, /name = "serde"\nversion = "0\.2\.0"\n/);
  assert.match(next.lock, /name = "ringbuf"\nversion = "0\.4\.8\+htv"\n/);
  assert.equal(next.lock.replace('"0.3.0"', '"0.2.0"'), lock);
  assert.deepEqual(setVersion({ cargo, lock }, '0.2.0'), { cargo, lock });
  assert.throws(() => setVersion({ cargo, lock }, '0.1.9'), /older/);
});

test('versions only go up', () => {
  assert.equal(version(raise({ cargo, lock }, '1.0.0').cargo), '1.0.0');
  for (const next of ['0.2.0', '0.1.9'])
    assert.throws(() => raise({ cargo, lock }, next), /not newer/);
  for (const next of ['v0.3.0', '0.3', '0.3.0-rc.1', '0.03.0'])
    assert.throws(() => raise({ cargo, lock }, next), /MAJOR\.MINOR\.PATCH/);
  assert.ok(compare('0.10.0', '0.9.9') > 0);
  assert.ok(compare('1.0.0', '0.9.9') > 0);
});

test('the title of each merge says how far the version moves', () => {
  assert.equal(impact('feat: buscar como una sección (#31)'), 'minor');
  assert.equal(impact('feat(ui): keyboard navigation'), 'minor');
  for (const title of ['fix: solo la H (#36)', 'perf: WebP', 'refactor: x', 'build(deps): y'])
    assert.equal(impact(title), 'patch', title);
  for (const title of ['revert: feat: x', 'Merge branch main', 'feature: unknown type'])
    assert.equal(impact(title), 'patch', title);
  for (const title of ['docs: guide', 'test: fixture', 'ci(deps): bump', 'chore: tidy'])
    assert.equal(impact(title), null, title);
  assert.equal(impact('feat!: new library format'), 'major');
  assert.equal(impact('chore(deps)!: drop Windows 10'), 'major');

  assert.equal(increment('0.3.0', 'patch'), '0.3.1');
  assert.equal(increment('0.3.4', 'minor'), '0.4.0');
  assert.equal(increment('0.3.4', 'major'), '0.4.0');
  assert.equal(increment('1.2.3', 'minor'), '1.3.0');
  assert.equal(increment('1.2.3', 'major'), '2.0.0');
});

test('every merge that reaches the app publishes the next version', () => {
  const next = (published, subjects, floor = '0.3.0', force = false) =>
    nextVersion({ floor, published, subjects, force });
  assert.equal(next('', []), '0.3.0', 'the first version is the one of Cargo.toml');
  assert.equal(next('0.3.0', ['fix: a']), '0.3.1');
  assert.equal(next('0.3.1', ['fix: a', 'feat: b', 'docs: c']), '0.4.0');
  assert.equal(next('1.4.2', ['fix: a', 'feat!: b']), '2.0.0');
  assert.equal(next('0.3.0', ['docs: a', 'ci: b']), null);
  assert.equal(next('0.3.0', []), null);
  assert.equal(next('0.3.0', ['docs: a'], '0.3.0', true), '0.3.1');
  assert.equal(next('0.4.0', ['fix: a']), '0.4.1', 'an older Cargo.toml does not count');
  assert.equal(next('0.4.0', ['chore: release 1.0.0'], '1.0.0'), '1.0.0');
  assert.equal(next('0.4.0', ['feat: a'], '0.4.1'), '0.5.0');

  assert.equal(latest(['v0.9.0', 'v0.10.0', 'v0.3.0']), 'v0.10.0');
  assert.equal(latest(['v1', 'vtest', 'v2.0.0-rc.1', 'release-3.0.0', 'v0.3.0']), 'v0.3.0');
  assert.equal(latest([]), '');
});

test('the notes list what reaches the app, unless the changelog has them', () => {
  const merged = [
    'fix(player): keep the volume (#40)',
    'docs: explain the guide (#41)',
    'feat: buscar desde el móvil (#42)',
    'feat!: drop the old library (#43)',
    'chore: tidy (#44)',
  ];
  assert.equal(
    changes(merged),
    '### Added\n\n- Buscar desde el móvil (#42)\n- **Breaking:** Drop the old library (#43)' +
      '\n\n### Fixed\n\n- Keep the volume (#40)',
  );
  assert.equal(changes(['docs: a', 'ci: b']), 'Maintenance only. Nothing changes in the app.');

  const changelog = '# Changelog\n\n## 0.3.0 · 2026-12-15\n\n### Added\n\n- Guide.\n';
  const text = notes({ release: '0.4.0', previous: 'v0.3.0', changelog, subjects: merged, player });
  assert.ok(text.startsWith('### Added\n\n- Buscar desde el móvil (#42)'));
  assert.match(text, /compare\/v0\.3\.0\.\.\.v0\.4\.0/);
  assert.match(text, /FFmpeg 9\.1/);
  const first = notes({ release: '0.3.0', previous: '', changelog, subjects: [], player });
  assert.ok(first.startsWith('### Added\n\n- Guide.\n\n---'));
  assert.equal(section(changelog, '0.3.0'), '### Added\n\n- Guide.');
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
