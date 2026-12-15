// SPDX-License-Identifier: GPL-3.0-or-later
// Versions and releases. The steps are in CONTRIBUTING.md and the reasons in ADR-0009.
//   node scripts/release.mjs <version>             sets the version and closes the changelog
//   node scripts/release.mjs check [tag]           tells whether this commit can be released
//   node scripts/release.mjs notes                 prints the release notes
//   node scripts/release.mjs manifest <installer>  checks <installer>.sig, writes latest.json
//   node scripts/release.mjs key <file.pub>        sets the updater public key, once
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
  player: join(root, 'scripts/prepare-player.ps1'),
  tauri: join(root, 'apps/desktop/src-tauri/tauri.conf.json'),
};
const read = (file) => readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

const versionLine = /(\[workspace\.package\]\nversion = ")([^"]+)(")/;
export function version(cargo) {
  const found = versionLine.exec(cargo)?.[2];
  if (!found) throw new Error('Cargo.toml has no workspace version');
  return found;
}

/** Positive when `a` is newer. Only plain versions are published, without pre-releases. */
export function compare(a, b) {
  const [x, y] = [a, b].map((value) => {
    if (!/^(0|[1-9]\d*)(\.(0|[1-9]\d*)){2}$/.test(value))
      throw new Error(`"${value}" is not a MAJOR.MINOR.PATCH version`);
    return value.split('.').map(Number);
  });
  const i = x.findIndex((n, at) => n !== y[at]);
  return i < 0 ? 0 : x[i] - y[i];
}

/** Text under the heading of a version, or of `Unreleased`. */
export function section(changelog, name) {
  const parts = changelog.split(/^## /m).slice(1);
  const found = parts.find((part) => part.split('\n', 1)[0].split(' · ')[0] === name);
  return found?.slice(found.indexOf('\n')).trim() ?? '';
}

export function bump({ cargo, changelog }, next, date) {
  const current = version(cargo);
  if (compare(next, current) <= 0) throw new Error(`${next} is not newer than ${current}`);
  if (!section(changelog, 'Unreleased')) throw new Error('The changelog has no unreleased changes');
  return {
    cargo: cargo.replace(versionLine, `$1${next}$3`),
    changelog: changelog.replace(/^## Unreleased$/m, `## Unreleased\n\n## ${next} · ${date}`),
  };
}

/**
 * The same checks the app makes before installing: a minisign signature of the file by the
 * public key of the app, bound to this version. Throws when the app would reject it.
 */
export function checkSignature(data, signature, publicKey, expected) {
  const lines = (text) => Buffer.from(text, 'base64').toString('utf8').split('\n');
  const key = Buffer.from(lines(publicKey)[1] ?? '', 'base64');
  const [, encoded = '', comment = '', global = ''] = lines(signature);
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

function notes(release) {
  const { mpvBuild, mpvCommit, ffmpeg } = runtimes(read(path.player));
  return `${section(read(path.changelog), release)}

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

function main([command, argument]) {
  const release = version(read(path.cargo));
  const { pubkey } = JSON.parse(read(path.tauri)).plugins.updater;
  switch (command) {
    case 'check':
      if (argument && argument !== 'v' + release)
        throw new Error(`The tag ${argument} does not match version ${release} of Cargo.toml`);
      compare(release, release);
      if (!section(read(path.changelog), release))
        throw new Error(`CHANGELOG.md has no notes for ${release}`);
      if (!pubkey)
        throw new Error('tauri.conf.json has no updater public key. See CONTRIBUTING.md');
      console.log(release);
      break;
    case 'notes':
      process.stdout.write(notes(release));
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
    default: {
      if (!command) throw new Error('Usage: pnpm release <version>');
      const today = new Date().toLocaleDateString('sv-SE');
      const files = { cargo: read(path.cargo), changelog: read(path.changelog) };
      const next = bump(files, command, today);
      writeFileSync(path.cargo, next.cargo);
      writeFileSync(path.changelog, next.changelog);
      // Only the entries of this workspace.
      execFileSync('cargo', ['update', '--workspace', '--offline'], {
        cwd: root,
        stdio: 'inherit',
      });
      console.log(`${release} → ${command}. Review CHANGELOG.md and open a pull request.`);
    }
  }
}

if (import.meta.main)
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
