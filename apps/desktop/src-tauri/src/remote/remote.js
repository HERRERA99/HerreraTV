// SPDX-License-Identifier: GPL-3.0-or-later
// Page served to the paired phone. It only knows what the desktop tells it, and closing it
// changes nothing there.
'use strict';

const $ = (id) => document.getElementById(id);
const KEY = 'key';
const PERIOD = 1000;

let key = read();
let playing = null;
// What the desktop shows outside the player, such as the main actions of a title page.
let desktop = { actions: [] };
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

// What the desktop allows (pairing, idle or controls) and the tab the user chose.
let screen = 'pairing';
let view = remembered('view', 'pad');
function remembered(name, fallback) {
  try {
    return localStorage.getItem(name) ?? fallback;
  } catch {
    return fallback;
  }
}
function show(name) {
  screen = name;
  const paired = name !== 'pairing';
  if (!paired) {
    $('results').replaceChildren();
    $('feedback').textContent = '';
  }
  $('tabs').hidden = !paired;
  for (const tab of document.querySelectorAll('[data-view]'))
    tab.setAttribute('aria-pressed', String(tab.dataset.view === view));
  $('pairing').hidden = paired;
  $('pad').hidden = !paired || view !== 'pad';
  $('catalog').hidden = !paired || view !== 'search';
  $('idle').hidden = !paired || view !== 'play' || name !== 'idle';
  $('controls').hidden = !paired || view !== 'play' || name !== 'controls';
}
function choose(next) {
  view = next;
  try {
    localStorage.setItem('view', next);
  } catch {
    // The tab lasts while the page is open.
  }
  show(screen);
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
    const state = await response.json();
    if (current !== turn) return;
    playing = state.playing ?? null;
    desktop = state.screen ?? { actions: [] };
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

// The text field focused on the desktop, written from the phone keyboard as it changes.
function typing() {
  const field = desktop.field;
  $('typing').hidden = !field;
  if (!field) return;
  $('typedLabel').textContent = field.label;
  // Keep what the finger types until the desktop has it.
  if (document.activeElement !== $('typed') && $('typed').value !== field.value)
    $('typed').value = field.value;
}

// Send only the latest text, one request at a time, so the desktop never goes back.
let typed = null;
let writing = null;
function write(text) {
  typed = text;
  writing ??= (async () => {
    while (typed !== null) {
      const next = typed;
      typed = null;
      try {
        const response = await ask('/command', { action: 'text', text: next });
        if (response.status === 401) {
          forget('Este móvil ya no tiene acceso. Vincúlalo otra vez.');
          typed = null;
        }
      } catch {
        $('link').textContent = 'Sin conexión. Reintentando…';
      }
    }
  })().finally(() => {
    writing = null;
  });
  return writing;
}

$('typed').addEventListener('input', () => {
  void write($('typed').value);
});
// The keyboard's Search key works as OK on the desktop, then the keyboard goes away.
$('typing').addEventListener('submit', (event) => {
  event.preventDefault();
  $('typed').blur();
  void write($('typed').value).then(() => send('navigate', 4));
});

// The main actions of the desktop screen, as buttons under the arrows.
function actions() {
  const list = $('actions');
  const labels = desktop.actions ?? [];
  const now = [...list.children].map((button) => button.textContent);
  if (now.length !== labels.length || now.some((label, i) => label !== labels[i])) {
    list.replaceChildren(
      ...labels.map((label, i) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        if (i === 0) button.className = 'main';
        button.addEventListener('click', () => {
          void send('act', i);
        });
        return button;
      }),
    );
  }
  list.hidden = !labels.length;
}

function draw() {
  actions();
  typing();
  const stopped = playing?.state === 'paused';
  $('padToggle').disabled = !['playing', 'paused'].includes(playing?.state);
  $('padToggle').classList.toggle('paused', stopped);
  $('padToggle').setAttribute('aria-label', stopped ? 'Reproducir' : 'Pausar');
  $('padToggle').lastElementChild.textContent = stopped ? 'Reproducir' : 'Pausa';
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
  $('fullscreen').setAttribute('aria-pressed', String(!!playing.fullscreen));
  $('fullscreen').lastElementChild.textContent = playing.fullscreen
    ? 'Salir de pantalla completa'
    : 'Pantalla completa';
  const sources = (playing.sources ?? []).map((label, id) => ({
    id,
    label,
    selected: id === playing.source,
  }));
  offer('source', sources, sources.length > 1);
  offer('audio', playing.audio ?? [], (playing.audio ?? []).length > 1);
  const subtitles = playing.subtitles ?? [];
  offer(
    'subtitles',
    [{ id: -1, label: 'Desactivados', selected: !subtitles.some((t) => t.selected) }, ...subtitles],
    subtitles.length > 0,
  );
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
// A picker keeps its options while they stay the same, so an open one is not reset.
const offered = {};
function offer(name, choices, shown) {
  $(name + 'Pick').hidden = !shown;
  const select = $(name);
  const key = JSON.stringify(choices.map((c) => [c.id, c.label]));
  if (offered[name] !== key) {
    offered[name] = key;
    select.replaceChildren(
      ...choices.map((choice) => {
        const option = document.createElement('option');
        option.value = String(choice.id);
        option.textContent = choice.label;
        return option;
      }),
    );
  }
  const current = choices.find((c) => c.selected);
  if (current && Date.now() > (held[name] ?? 0)) select.value = String(current.id);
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
function toggle() {
  if (playing) void send(playing.state === 'paused' ? 'play' : 'pause');
}
$('toggle').addEventListener('click', toggle);
$('padToggle').addEventListener('click', toggle);
for (const tab of document.querySelectorAll('[data-view]'))
  tab.addEventListener('click', () => choose(tab.dataset.view));

// The pad works like the remote of a TV. A press goes out at once; holding an arrow repeats
// it, and a swipe across the pad moves in that direction.
function steer(code) {
  navigator.vibrate?.(8);
  void send('navigate', code);
}
let repeat = 0;
let swipe = null;
function release() {
  clearTimeout(repeat);
  repeat = 0;
}
for (const button of document.querySelectorAll('[data-press]')) {
  const code = Number(button.dataset.press);
  const arrow = code < 4;
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    swipe = { x: event.clientX, y: event.clientY, code, moved: false };
    if (!arrow) return;
    steer(code);
    swipe.sent = true;
    const again = (delay) => {
      repeat = setTimeout(() => {
        if (swipe?.moved) return;
        steer(code);
        again(140);
      }, delay);
    };
    again(450);
  });
  // A keyboard or a screen reader clicks without pointer events.
  button.addEventListener('click', (event) => {
    if (event.detail === 0) steer(code);
  });
}
$('dpad').addEventListener('pointermove', (event) => {
  if (!swipe || swipe.moved) return;
  const x = event.clientX - swipe.x;
  const y = event.clientY - swipe.y;
  if (Math.hypot(x, y) < 36) return;
  swipe.moved = true;
  release();
  // Undo nothing: a swipe that started on an arrow already moved once in that direction,
  // so only a swipe elsewhere or the other way sends its own press.
  const code = Math.abs(x) > Math.abs(y) ? (x > 0 ? 3 : 2) : y > 0 ? 1 : 0;
  if (!swipe.sent || code !== swipe.code) steer(code);
});
function end() {
  release();
  const done = swipe;
  swipe = null;
  // OK and back go out when the finger lifts without sliding, like a tap.
  if (done && !done.moved && done.code >= 4) steer(done.code);
}
document.addEventListener('pointerup', end);
document.addEventListener('pointercancel', () => {
  release();
  swipe = null;
});
$('fullscreen').addEventListener('click', () => void send('fullscreen'));
for (const select of document.querySelectorAll('[data-choose]'))
  select.addEventListener('change', () => {
    held[select.id] = Date.now() + 2000;
    void send(select.dataset.choose, Number(select.value));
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
