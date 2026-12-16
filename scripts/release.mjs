// SPDX-License-Identifier: GPL-3.0-or-later
// Versions and releases. The steps are in CONTRIBUTING.md and the reasons in ADR-0009.
//   node scripts/release.mjs next [--force]         chooses the version that this commit publishes
//   node scripts/release.mjs check                  tells whether the updater public key is set
//   node scripts/release.mjs apply <version>        gives this checkout that version, only in CI
//   node scripts/release.mjs notes [tag]            prints the notes of the changes since that tag
//   node scripts/release.mjs manifest <installer>   checks <installer>.sig, writes latest.json
//   node scripts/release.mjs key <file.pub>         sets the updater public key, once
//   node scripts/release.mjs <version>              raises the next version, for example to 1.0.0
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import process from 'node:process';

const repository = 'https://github.com/HERRERA99/HerreraTV';
const root = join(import.meta.dirname, '..');
const path = {
  cargo: join(root, 'Cargo.toml'),
  changelog: join(root, 'CHANGELOG.md'),
  lock: join(root, 'Cargo.lock'),
  player: join(root, 'scripts/prepare-player.ps1'),
  tauri: join(root, 'apps/desktop/src-tauri/tauri.conf.json'),
};
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const lines = (text) => text.split('\n').filter(Boolean);

const versionLine = /(\[workspace\.package\]\nversion = ")([^"]+)(")/;
export function version(cargo) {
  const found = versionLine.exec(cargo)?.[2];
  if (!found) throw new Error('Cargo.toml has no workspace version');
  return found;
}

const plain = /^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/;
function numbers(value) {
  if (!plain.test(value)) throw new Error(`"${value}" is not a MAJOR.MINOR.PATCH version`);
  return value.split('.').map(Number);
}

/** Positive when `a` is newer. Only plain versions are published, without pre-releases. */
export function compare(a, b) {
  const [x, y] = [a, b].map(numbers);
  const i = x.findIndex((n, at) => n !== y[at]);
  return i < 0 ? 0 : x[i] - y[i];
}

/** Text under the heading of a version. */
export function section(changelog, name) {
  const parts = changelog.split(/^## /m).slice(1);
  const found = parts.find((part) => part.split('\n', 1)[0].split(' · ')[0] === name);
  return found?.slice(found.indexOf('\n')).trim() ?? '';
}

/**
 * Gives the crates of the workspace another version in Cargo.toml and Cargo.lock. In the lock
 * they are the packages without a source that still have the old version.
 */
export function setVersion({ cargo, lock }, next) {
  const current = version(cargo);
  if (compare(next, current) < 0) throw new Error(`${next} is older than ${current}`);
  const old = new RegExp(`^version = "${current.replaceAll('.', '\\.')}"$`, 'm');
  return {
    cargo: cargo.replace(versionLine, `$1${next}$3`),
    lock: lock
      .split(/^(?=\[\[package\]\]$)/m)
      .map((entry) =>
        /^source = /m.test(entry) ? entry : entry.replace(old, `version = "${next}"`),
      )
      .join(''),
  };
}

/** Raises the version that the next merge publishes, for example to start 1.0.0. */
export function raise(files, next) {
  const current = version(files.cargo);
  if (compare(next, current) <= 0) throw new Error(`${next} is not newer than ${current}`);
  return setVersion(files, next);
}

// Pull requests are squash-merged with a Conventional Commits title, so every commit on main
// says what it changes. Other titles are published as fixes rather than left out.
const conventional = /^(\w+)(?:\([^)]*\))?(!)?: (.+)$/;
/** Types that never change the installed app. */
const silent = ['docs', 'test', 'ci', 'chore'];
const levels = ['patch', 'minor', 'major'];

/** What a commit title asks of the next version: major, minor, patch or null for nothing. */
export function impact(subject) {
  const [, type, breaking] = conventional.exec(subject) ?? [];
  if (breaking) return 'major';
  if (type === 'feat') return 'minor';
  return silent.includes(type) ? null : 'patch';
}

export function increment(current, level) {
  const [major, minor, patch] = numbers(current);
  if (level === 'patch') return `${major}.${minor}.${patch + 1}`;
  // Before 1.0.0 a breaking change moves the minor number, as Cargo reads those versions.
  if (level === 'major' && major > 0) return `${major + 1}.0.0`;
  return `${major}.${minor + 1}.0`;
}

/** The tag of the highest published version, such as v1.2.3, or ''. */
export function latest(tags) {
  const versions = tags.filter((tag) => tag.startsWith('v') && plain.test(tag.slice(1)));
  return versions.sort((a, b) => compare(a.slice(1), b.slice(1))).at(-1) ?? '';
}

/**
 * The version that a commit publishes, or null when nothing merged since the last published
 * version reaches the app. The first one is the version of Cargo.toml, which afterwards only
 * counts when it is higher: that is how a maintainer starts 1.0.0. `force` publishes at least
 * a patch.
 */
export function nextVersion({ floor, published, subjects, force = false }) {
  if (!published) return floor;
  const level =
    subjects.map(impact).reduce((a, b) => (levels.indexOf(b) > levels.indexOf(a) ? b : a), null) ??
    (force ? 'patch' : null);
  const candidates = [
    level && increment(published, level),
    compare(floor, published) > 0 && floor,
  ].filter(Boolean);
  return candidates.sort(compare).at(-1) ?? null;
}

/** The merged pull requests that reach the app, grouped as in the changelog. */
export function changes(subjects) {
  const groups = { Added: [], Changed: [], Fixed: [] };
  for (const subject of subjects) {
    const [, type, breaking, text = subject] = conventional.exec(subject) ?? [];
    if (!breaking && silent.includes(type)) continue;
    const group = type === 'feat' ? 'Added' : type === 'fix' ? 'Fixed' : 'Changed';
    const line = text.charAt(0).toUpperCase() + text.slice(1);
    groups[group].push(`- ${breaking ? '**Breaking:** ' : ''}${line}`);
  }
  const found = Object.entries(groups).filter(([, items]) => items.length > 0);
  if (found.length === 0) return 'Maintenance only. Nothing changes in the app.';
  return found.map(([heading, items]) => `### ${heading}\n\n${items.join('\n')}`).join('\n\n');
}

/**
 * The notes of a release: its section of CHANGELOG.md when a maintainer wrote one, otherwise the
 * titles of the pull requests merged since the previous version.
 */
export function notes({ release, previous, changelog, subjects, player }) {
  const written = section(changelog, release);
  const changed = written || (previous ? changes(subjects) : 'The first published version.');
  const all = previous
    ? `\n\n**All changes:** ${repository}/compare/${previous}...v${release}`
    : '';
  const { mpvBuild, mpvCommit, ffmpeg } = player;
  return `${changed}${all}

---

For Windows 11 x64. The installer has no Windows certificate, so SmartScreen may warn the first
time. Installed copies update themselves.

HerreraTV is free software under GPL-3.0-or-later. The installer includes libmpv from mpv commit
[${mpvCommit}](https://github.com/mpv-player/mpv/tree/${mpvCommit}), built by
[mpv-winbuild-cmake ${mpvBuild}](https://github.com/shinchiro/mpv-winbuild-cmake/tree/${mpvBuild}),
and [FFmpeg ${ffmpeg}](https://ffmpeg.org/releases/) (GPL), essentials build by
[gyan.dev](https://www.gyan.dev/ffmpeg/builds/).
`;
}

/**
 * The same checks the app makes before installing: a minisign signature of the file by the
 * public key of the app, bound to this version. Throws when the app would reject it.
 */
export function checkSignature(data, signature, publicKey, expected) {
  const decoded = (text) => Buffer.from(text, 'base64').toString('utf8').split('\n');
  const key = Buffer.from(decoded(publicKey)[1] ?? '', 'base64');
  const [, encoded = '', comment = '', global = ''] = decoded(signature);
  const packet = Buffer.from(encoded, 'base64');
  if (key.length !== 42 || packet.length !== 74 || packet.toString('latin1', 0, 2) !== 'ED')
    throw new Error('Unexpected key or signature format');
  if (!key.subarray(2, 10).equals(packet.subarray(2, 10)))
    throw new Error('The installer was signed with another key than the one in tauri.conf.json');
  const x = key.subarray(10).toString('base64url');
  const ed25519 = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x }, format: 'jwk' });
  const sealed = packet.subarray(10);
  const trusted = comment.replace(/^trusted comment: /, '');
  const valid =
    verify(null, createHash('blake2b512').update(data).digest(), ed25519, sealed) &&
    verify(
      null,
      Buffer.concat([sealed, Buffer.from(trusted)]),
      ed25519,
      Buffer.from(global, 'base64'),
    );
  if (!valid) throw new Error('The signature does not match the installer');
  if (!trusted.split('\t').includes('version:' + expected))
    throw new Error(`The installer was not signed for version ${expected}`);
}

/**
 * The public key as `tauri.conf.json` keeps it: the `.pub` file of `tauri signer generate`, which
 * is already base64. Throws for anything else, such as the private key.
 */
export function publicKey(text) {
  const value = text.trim();
  const [comment = '', encoded = ''] = Buffer.from(value, 'base64').toString('utf8').split('\n');
  const key = Buffer.from(encoded, 'base64');
  if (
    !/^untrusted comment: minisign public key/.test(comment) ||
    key.length !== 42 ||
    key.toString('latin1', 0, 2) !== 'Ed'
  )
    throw new Error('This is not the .pub file written by "tauri signer generate"');
  return value;
}

/** Puts the public key in `tauri.conf.json`, which must not have another one. */
export function setKey(config, key) {
  const current = JSON.parse(config).plugins.updater.pubkey;
  if (current && current !== key)
    throw new Error(
      'tauri.conf.json already has another key. Installed copies only trust that one',
    );
  return config.replace(/("pubkey": )"[^"]*"/, (_, name) => name + JSON.stringify(key));
}

export function manifest(name, signature, release, date) {
  return {
    version: release,
    notes: `${repository}/releases/tag/v${release}`,
    pub_date: date,
    platforms: {
      'windows-x86_64': {
        signature,
        url: `${repository}/releases/download/v${release}/${encodeURIComponent(name)}`,
      },
    },
  };
}

/** The libmpv and FFmpeg builds that `prepare-player.ps1` puts in the installer. */
export function runtimes(script) {
  const mpv = /https:\S+\/download\/(\d+)\/mpv-dev-\S+-git-([0-9a-f]+)\.7z/.exec(script);
  if (!mpv) throw new Error('prepare-player.ps1 does not name an mpv build');
  const ffmpeg = /^\$ffmpegVersion = '([0-9.]+)'$/m.exec(script);
  const hash = /^\$ffmpegHash = '([0-9a-f]{64})'$/m.exec(script);
  if (!ffmpeg || !hash) throw new Error('prepare-player.ps1 does not pin an FFmpeg build');
  return { mpvBuild: mpv[1], mpvCommit: mpv[2], ffmpeg: ffmpeg[1] };
}

function main([command, argument]) {
  const release = version(read(path.cargo));
  const { pubkey } = JSON.parse(read(path.tauri)).plugins.updater;
  const since = (tag) => (tag ? lines(git('log', '--reverse', '--format=%s', `${tag}..HEAD`)) : []);
  const crates = () => ({ cargo: read(path.cargo), lock: read(path.lock) });
  const save = (files) => {
    writeFileSync(path.cargo, files.cargo);
    writeFileSync(path.lock, files.lock);
  };
  switch (command) {
    case 'next': {
      const previous = latest(lines(git('tag', '--merged', 'HEAD', '--list', 'v*')));
      const chosen = nextVersion({
        floor: release,
        published: previous.slice(1),
        subjects: since(previous),
        force: argument === '--force',
      });
      console.log(`version=${chosen ?? ''}\nprevious=${previous}`);
      console.error(
        chosen
          ? `This commit publishes ${chosen}.`
          : `Nothing merged since ${previous} reaches the app, so nothing is published.`,
      );
      break;
    }
    case 'check':
      if (!pubkey)
        throw new Error(
          'tauri.conf.json has no updater public key. See Releases in CONTRIBUTING.md',
        );
      console.log('The updater public key is set.');
      break;
    case 'apply':
      if (!argument) throw new Error('Usage: node scripts/release.mjs apply <version>');
      save(setVersion(crates(), argument));
      console.log(`This checkout builds ${argument}. Never commit this change.`);
      break;
    case 'notes':
      process.stdout.write(
        notes({
          release,
          previous: argument ?? '',
          changelog: read(path.changelog),
          subjects: since(argument),
          player: runtimes(read(path.player)),
        }),
      );
      break;
    case 'manifest': {
      if (!argument) throw new Error('Missing installer');
      const signature = read(argument + '.sig').trim();
      checkSignature(readFileSync(argument), signature, pubkey, release);
      const content = manifest(basename(argument), signature, release, new Date().toISOString());
      writeFileSync(
        join(dirname(argument), 'latest.json'),
        JSON.stringify(content, null, 2) + '\n',
      );
      break;
    }
    case 'key': {
      if (!argument) throw new Error('Usage: pnpm release key <file.pub>');
      const key = publicKey(read(argument));
      writeFileSync(path.tauri, setKey(read(path.tauri), key));
      console.log('Updater public key set. Merge tauri.conf.json through a pull request.');
      break;
    }
    default:
      if (!command) throw new Error('Usage: pnpm release <version>');
      save(raise(crates(), command));
      console.log(`${release} → ${command}. Merging this through a pull request publishes it.`);
  }
}

if (import.meta.main)
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
