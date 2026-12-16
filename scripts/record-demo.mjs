// SPDX-License-Identifier: GPL-3.0-or-later
// Records the README animation from the desktop UI running in a browser with an invented
// catalog (apps/desktop/demo). Needs Playwright with Chromium and FFmpeg, and gifsicle to
// keep the files small. Stop `pnpm dev` first: Vite allows one dev server per project.
//
//   node scripts/record-demo.mjs            # assets/demo.en.gif and assets/demo.es.gif
//   node scripts/record-demo.mjs es         # one language
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
/** @type {import('playwright')} */
const { chromium } = require('playwright');

const root = fileURLToPath(new URL('..', import.meta.url));
const port = 1430;
const origin = `http://localhost:${port}/demo/`;
const size = { width: 1280, height: 720 };

const captions = {
  en: {
    home: 'Live TV, movies and series from your own sources',
    live: 'Channels with what is on now and next',
    player: 'Stream health and automatic change of source',
    guide: 'Programme guide for every channel',
    title: 'Title pages with cast, languages and similar titles',
    search: 'One search across channels, movies and series',
    remote: 'Use your phone as a remote, no app needed',
    end: ['Open source player for Windows 11', 'No account · No ads · No telemetry'],
  },
  es: {
    home: 'TV en directo, películas y series de tus propias fuentes',
    live: 'Canales con lo que se emite ahora y después',
    player: 'Estado de la emisión y cambio automático de fuente',
    guide: 'Guía de programación de todos los canales',
    title: 'Fichas con reparto, idiomas y títulos parecidos',
    search: 'Una sola búsqueda para canales, películas y series',
    remote: 'El móvil como mando, sin instalar nada',
    end: [
      'Reproductor de código abierto para Windows 11',
      'Sin cuenta · Sin anuncios · Sin telemetría',
    ],
  },
};

/** Caption bar and a visible pointer, since recordings do not show the real one. */
function overlay() {
  const style = document.createElement('style');
  style.textContent = `
    #demo-caption { position: fixed; left: 50%; bottom: 92px; z-index: 2147483647;
      transform: translate(-50%, 12px); opacity: 0; transition: opacity .35s, transform .35s;
      padding: 12px 22px 12px 18px; border-left: 4px solid #e50914; border-radius: 10px;
      background: #0b0b0ce6; color: #fff; font: 600 21px 'Segoe UI', sans-serif;
      box-shadow: 0 10px 40px #000a; white-space: nowrap; pointer-events: none; }
    #demo-caption.on { opacity: 1; transform: translate(-50%, 0); }
    #demo-pointer { position: fixed; z-index: 2147483647; width: 22px; height: 22px;
      margin: -11px 0 0 -11px; border-radius: 50%; background: #ffffffd9;
      border: 2px solid #e50914; box-shadow: 0 2px 10px #0008; pointer-events: none;
      transition: transform .12s; left: -40px; top: -40px; }
    #demo-pointer.down { transform: scale(.7); }
    #demo-end { position: fixed; inset: 0; z-index: 2147483646; display: grid;
      place-content: center; justify-items: center; gap: 18px; background: #090909;
      color: #fff; font: 600 30px 'Segoe UI', sans-serif; opacity: 0; transition: opacity .6s; }
    #demo-end.on { opacity: 1; }
    #demo-end img { width: 120px; }
    #demo-end small { color: #c4c4c4; font-size: 21px; font-weight: 400; }`;
  document.head.append(style);
  const caption = document.createElement('div');
  caption.id = 'demo-caption';
  const pointer = document.createElement('div');
  pointer.id = 'demo-pointer';
  document.body.append(caption, pointer);
  addEventListener('mousemove', (e) => {
    pointer.style.left = e.clientX + 'px';
    pointer.style.top = e.clientY + 'px';
  });
  addEventListener('mousedown', () => pointer.classList.add('down'));
  addEventListener('mouseup', () => pointer.classList.remove('down'));
}

async function record(lang, folder) {
  const text = captions[lang];
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: size,
    recordVideo: { dir: folder, size },
    locale: 'es-ES',
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => {
    console.error('Page error:', e.message);
  });
  const wait = (ms) => page.waitForTimeout(ms);
  const say = (value) =>
    page.evaluate((value) => {
      const caption = document.getElementById('demo-caption');
      if (!caption) return;
      caption.classList.toggle('on', Boolean(value));
      if (value) caption.textContent = value;
    }, value);
  const click = async (locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('Nothing to click');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 18 });
    await wait(150);
    await locator.click();
  };
  const section = (name) => click(page.getByRole('button', { name, exact: true }).first());

  await page.goto(origin);
  await page.evaluate(overlay);
  await page.mouse.move(700, 420);
  await wait(2200);
  await say(text.home);
  await wait(3200);

  await say('');
  await section('En directo');
  await say(text.live);
  await wait(1200);
  const list = page.getByRole('listbox', { name: 'Canales' });
  await list.focus();
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('ArrowDown');
    await wait(450);
  }
  await click(page.getByText('Canal Norte').first());
  await say(text.player);
  await wait(1600);
  await page.keyboard.press('i');
  await wait(1400);
  await page.keyboard.press('s');
  await wait(2600);
  await page.keyboard.press('Escape');
  await wait(300);
  await page.keyboard.press('Escape');
  await wait(300);
  await page.keyboard.press('Escape');
  await wait(900);

  await say('');
  await section('Guía');
  await say(text.guide);
  await wait(900);
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowRight']) {
    await page.keyboard.press(key);
    await wait(420);
  }
  await wait(900);

  await say('');
  await section('Películas');
  await wait(900);
  await click(page.getByRole('button', { name: 'Más información' }).first());
  await say(text.title);
  await wait(2000);
  await page.mouse.wheel(0, 420);
  await wait(1800);

  await say('');
  await section('Buscar');
  await say(text.search);
  await page.keyboard.type('norte', { delay: 160 });
  await wait(2400);

  await say('');
  await section('Ajustes');
  await wait(500);
  const heading = page.getByRole('heading', { name: 'Mando desde el móvil' });
  await heading.evaluate((e) => {
    e.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  await say(text.remote);
  await wait(1000);
  await click(page.getByRole('switch', { name: /Usar un móvil como mando/ }));
  await wait(3000);

  await say('');
  const logo = '/@fs/' + root.replaceAll('\\', '/').replace(/^\/*/, '') + 'assets/logo.svg';
  await page.evaluate(
    ([logo, ...lines]) => {
      const end = document.createElement('div');
      end.id = 'demo-end';
      const image = document.createElement('img');
      image.src = logo;
      const title = document.createElement('div');
      title.textContent = lines[0] ?? '';
      const small = document.createElement('small');
      small.textContent = lines[1] ?? '';
      end.append(image, title, small);
      document.body.append(end);
      document.getElementById('demo-pointer')?.remove();
      requestAnimationFrame(() => end.classList.add('on'));
    },
    [logo, ...text.end],
  );
  await wait(3200);

  const video = page.video();
  await context.close();
  await browser.close();
  return video?.path();
}

function toGif(input, output) {
  // Skip the frames before the startup animation. Two passes give a palette made for the clip.
  const start = '1.0';
  const filters = 'fps=10,scale=880:-1:flags=lanczos';
  const palette = join(tmpdir(), 'herreratv-palette.png');
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-ss',
    start,
    '-i',
    input,
    '-vf',
    `${filters},palettegen=max_colors=128:stats_mode=diff`,
    palette,
  ]);
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-ss',
    start,
    '-i',
    input,
    '-i',
    palette,
    '-lavfi',
    `${filters}[x];[x][1:v]paletteuse=dither=none:diff_mode=rectangle`,
    '-loop',
    '0',
    output,
  ]);
  // Optional: gifsicle roughly halves the file with no visible loss on this kind of footage.
  try {
    execFileSync('gifsicle', ['-O3', '--lossy=60', '--batch', output]);
  } catch {
    console.warn('gifsicle not found: the GIF is larger than it needs to be.');
  }
}

const desktop = join(root, 'apps', 'desktop');
const vite = join(desktop, 'node_modules', 'vite', 'bin', 'vite.js');
const server = spawn(process.execPath, [vite, '--port', String(port), '--strictPort'], {
  cwd: desktop,
  stdio: 'ignore',
});
try {
  for (let i = 0; ; i++) {
    const ready = await fetch(origin).then(
      (r) => r.ok,
      () => false,
    );
    if (ready) break;
    if (i > 60) throw new Error('The UI server did not start');
    await new Promise((r) => setTimeout(r, 500));
  }
  const langs = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(captions);
  for (const lang of langs) {
    if (!(lang in captions)) throw new Error('Unknown language: ' + lang);
    const folder = mkdtempSync(join(tmpdir(), 'herreratv-demo-'));
    const video = await record(lang, folder);
    if (!video) throw new Error('No video was recorded');
    const output = join(root, 'assets', `demo.${lang}.gif`);
    toGif(video, output);
    console.log('Wrote', output);
    if (process.env.KEEP_VIDEO) console.log('Video kept in', video);
    else rmSync(folder, { recursive: true, force: true });
  }
} finally {
  server.kill();
}
