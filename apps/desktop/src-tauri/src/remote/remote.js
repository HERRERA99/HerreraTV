// SPDX-License-Identifier: GPL-3.0-or-later
// Page served to the paired phone. It only knows what the desktop tells it, and closing it
// changes nothing there.
'use strict';

const $ = (id) => document.getElementById(id);
const KEY = 'key';
const PERIOD = 1000;

let key = read();
let playing = null;
let timer = 0;
let turn = 0;
// Controls under the finger keep their value until the desktop confirms it.
const held = { seek: 0, volume: 0 };

function read() {
  try {
    return localStorage.getItem(KEY) ?? '';
  } catch {
    return '';
  }
}
function remember(value) {
  key = value;
  try {
    if (value) localStorage.setItem(KEY, value);
    else localStorage.removeItem(KEY);
  } catch {
    // Private windows may refuse storage. The key lasts while the page is open.
  }
}

function show(name) {
  $('catalog').hidden = name === 'pairing';
  if (name === 'pairing') {
    $('results').replaceChildren();
    $('feedback').textContent = '';
  }
  for (const id of ['pairing', 'idle', 'controls']) $(id).hidden = id !== name;
}
function clock(seconds) {
  const n = Math.max(0, Math.floor(seconds));
  const part = (x) => String(x).padStart(2, '0');
  const hours = Math.floor(n / 3600);
  return (hours ? hours + ':' : '') + part(Math.floor(n / 60) % 60) + ':' + part(n % 60);
}

function ask(path, body) {
  return fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + key },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(path === '/browse' ? 15000 : 5000),
  });
}

function forget(text) {
  remember('');
  playing = null;
  clearTimeout(timer);
  $('link').textContent = '';
  $('problem').textContent = text;
  show('pairing');
}

async function refresh() {
  clearTimeout(timer);
  if (!key || document.hidden) return;
  const current = ++turn;
  try {
    const response = await ask('/state');
    if (current !== turn) return;
    if (response.status === 401) {
      forget('Este móvil ya no tiene acceso. Vincúlalo otra vez.');
      return;
    }
    if (!response.ok) throw new Error();
    playing = await response.json();
    if (current !== turn) return;
    $('link').textContent = '';
    draw();
  } catch {
    if (current !== turn) return;
    $('link').textContent = 'Sin conexión. Reintentando…';
  }
  timer = setTimeout(refresh, PERIOD);
}

const states = {
  loading: 'Cargando…',
  reconnecting: 'Reconectando…',
  ended: 'Ha terminado',
  error: 'No se puede reproducir',
};

function draw() {
  if (!playing) {
    show('idle');
    return;
  }
  const { live, state, duration, volume, muted, canSeek, canNext, canBack } = playing;
  const ready = state === 'playing' || state === 'paused';
  const paused = state === 'paused';
  $('title').textContent = playing.title;
  $('caption').textContent = playing.caption;
  $('state').textContent = states[state] ?? (paused ? 'En pausa' : live ? 'En directo' : '');
  $('timeline').hidden = live;
  $('back').hidden = $('forward').hidden = live;
  $('back').disabled = $('forward').disabled = $('seek').disabled = !canSeek;
  $('toggle').disabled = !ready;
  $('toggle').classList.toggle('paused', paused);
  $('toggle').setAttribute('aria-label', paused ? 'Reproducir' : 'Pausar');
  $('previous').textContent = live ? 'Canal anterior' : 'Anterior';
  $('next').textContent = live ? 'Canal siguiente' : 'Siguiente';
  $('previous').disabled = !canBack;
  $('next').disabled = !canNext;
  $('previous').parentElement.hidden = !live && !canBack && !canNext;
  $('mute').classList.toggle('off', muted);
  $('mute').setAttribute('aria-label', muted ? 'Activar sonido' : 'Silenciar');
  if (Date.now() > held.seek) {
    $('seek').max = Math.max(1, Math.floor(duration));
    $('seek').value = playing.position;
    place(playing.position);
  }
  if (Date.now() > held.volume) {
    $('volume').value = volume;
    $('level').textContent = Math.round(volume);
  }
  show('controls');
}
function place(position) {
  $('position').textContent = clock(position);
  $('duration').textContent = playing.duration ? clock(playing.duration) : '--:--';
  $('seek').setAttribute('aria-valuetext', clock(position));
}

async function send(action, value) {
  try {
    const response = await ask('/command', value === undefined ? { action } : { action, value });
    if (response.status === 401) {
      forget('Este móvil ya no tiene acceso. Vincúlalo otra vez.');
      return;
    }
  } catch {
    $('link').textContent = 'Sin conexión. Reintentando…';
  }
  // Leave the desktop a moment to act.
  clearTimeout(timer);
  timer = setTimeout(refresh, 250);
}

async function pair(code) {
  $('problem').textContent = '';
  try {
    const response = await ask('/pair', { code });
    if (response.ok) {
      remember((await response.json()).key);
      $('code').value = '';
      await refresh();
      return;
    }
    const reason = response.status === 403 ? await response.json().catch(() => '') : '';
    $('problem').textContent =
      reason === 'wrong'
        ? 'El código no coincide.'
        : 'El código ha caducado. Pide otro en HerreraTV.';
  } catch {
    $('problem').textContent = 'No se puede contactar con HerreraTV.';
  }
  show('pairing');
}

$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  void pair($('code').value.trim());
});
$('toggle').addEventListener('click', () => {
  if (playing) void send(playing.state === 'paused' ? 'play' : 'pause');
});
$('mute').addEventListener('click', () => {
  if (playing) void send('mute', playing.muted ? 0 : 1);
});
for (const button of document.querySelectorAll('[data-jump]'))
  button.addEventListener('click', () => void send('jump', Number(button.dataset.jump)));
for (const button of document.querySelectorAll('[data-action]'))
  button.addEventListener('click', () => void send(button.dataset.action));

$('seek').addEventListener('input', () => {
  held.seek = Date.now() + 5000;
  place(Number($('seek').value));
});
$('seek').addEventListener('change', () => {
  held.seek = Date.now() + 1500;
  void send('seek', Number($('seek').value));
});
// A drag produces many values. Send a few, and always the last.
let wait = 0;
$('volume').addEventListener('input', () => {
  held.volume = Date.now() + 1500;
  $('level').textContent = $('volume').value;
  if (wait) return;
  wait = setTimeout(() => {
    wait = 0;
    void send('volume', Number($('volume').value));
  }, 120);
});

document.addEventListener('visibilitychange', () => void refresh());

// The scanned address carries the code. Do not leave it in the address bar.
function scanned() {
  const code = /^#(\d{6})$/.exec(location.hash)?.[1];
  if (!code) return false;
  history.replaceState(null, '', '/');
  void pair(code);
  return true;
}
// Scanning again with the page open only changes the fragment.
window.addEventListener('hashchange', scanned);
if (!scanned()) {
  if (key) void refresh();
  else show('pairing');
}

let searchTurn = 0;
function resultButton(label, action) {
  const button = document.createElement('button');
  button.textContent = label;
  button.onclick = action;
  $('results').append(button);
}
async function lookup(kind, query = '', token = '', offset = 0) {
  const current = ++searchTurn;
  $('feedback').textContent = 'Consultando…';
  try {
    const response = await ask('/browse', { kind, query, token, offset });
    if (!response.ok) throw new Error();
    const rows = await response.json();
    if (current !== searchTurn || !key) return;
    $('results').replaceChildren();
    $('feedback').textContent =
      kind === 'open'
        ? rows.length
          ? 'Elige una versión'
          : 'Abriendo en HerreraTV. Para addons, elige la fuente en la pantalla.'
        : rows.length
          ? ''
          : 'Sin resultados';
    if (kind === 'open' && !rows.length) return;
    if (kind === 'episodes') resultButton('← Series', () => lookup('series', $('query').value));
    if (offset) resultButton('Página anterior', () => lookup(kind, query, token, offset - 30));
    for (const row of rows)
      resultButton(row.label + (row.series ? ' ›' : ''), () =>
        lookup(row.series ? 'episodes' : 'open', '', row.token),
      );
    if (kind !== 'open' && rows.length === 30)
      resultButton('Página siguiente', () => lookup(kind, query, token, offset + 30));
    $('results').scrollTop = 0;
  } catch {
    if (current === searchTurn)
      $('feedback').textContent = 'Vuelve a buscar el título en la biblioteca.';
  }
}
$('lookup').onsubmit = (event) => {
  event.preventDefault();
  void lookup($('kind').value, $('query').value);
};
$('kind').onchange = () => {
  void lookup($('kind').value, $('query').value);
};
