// The page a linked iPhone, iPad or Mac uses. Link.kt explains how it proves who it is.
import { code, hex, hmac, sha256 } from './sign.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(key) { try { return localStorage.getItem(key) || ''; } catch { return ''; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* private browsing: the address still holds the key */ } },
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- Who this device is. It lives in the address too, because iOS gives a page added to the Home
// Screen fresh storage but keeps the address it was added with.
const hash = new URLSearchParams(location.hash.slice(1));
const secret = hash.get('k');
let [id, key] = (hash.get('d') || (secret ? '' : store.get('device'))).split('.');
let session = '';
let seq = 0;

/** Sends one signed request. Gives back the display's answer, or { status } when it said no. */
async function ask(path, body, again = true) {
  const bytes = typeof body === 'string' ? new TextEncoder().encode(body) : body;
  const number = (seq += 1);
  const run = session || '-';
  const mac = hmac(key, `${path}\n${run}\n${number}\n${hex(sha256(bytes))}`);
  const answer = await fetch(path, { method: 'POST', body: bytes, headers: { 'X-Auth': `${id}.${run}.${number}.${mac}` } });
  if (answer.status === 409 && again) { // the display restarted, or another tab moved the count on
    const now = await answer.json();
    session = now.session;
    seq = Math.max(seq, now.seq);
    return ask(path, body, false);
  }
  return answer.status === 200 ? { status: 200, ...(await answer.json()) } : { status: answer.status };
}

// One at a time and in order; a swipe can't pile up more than a few moves.
let line = Promise.resolve();
let queued = 0;
function send(path, body) {
  queued++;
  const mine = line.then(() => ask(path, body)).then(heard, () => ({ error: lost() })).finally(() => { queued--; });
  line = mine.then(() => {});
  return mine;
}
const act = (fields) => send('/do', new URLSearchParams(fields).toString());

function heard(answer) {
  if (answer.status === 401) { join('This device isn’t linked any more', 'On the display, open Settings, then Apple Devices, and scan the code again.'); return { error: 'Not linked' }; }
  if (answer.status !== 200) return { error: answer.status === 413 ? 'That’s too large to send.' : 'The display couldn’t do that.' };
  $('display').textContent = answer.name;
  document.title = answer.name;
  $('state').textContent = answer.home ? 'Connected' : 'Another app is open. Tap Home to go back.';
  $('state').className = answer.home ? '' : 'warn';
  return answer;
}
function lost() {
  $('state').textContent = 'Can’t reach the display. Check that both use the same Wi‑Fi.';
  $('state').className = 'warn';
  return 'Can’t reach the display.';
}

let toastTimer = 0;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('is-on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('is-on'), 2600);
}

// ---- Linking ---------------------------------------------------------------------------------

function join(title, text, form = false) {
  $('app').hidden = true;
  $('join').hidden = false;
  $('join-title').textContent = title;
  $('join-text').textContent = text;
  $('join-name').hidden = $('join-go').hidden = !form;
  $('digits').hidden = true;
}

async function link() {
  const name = $('name').value.trim().slice(0, 30) || deviceName();
  store.set('name', name);
  id = hex(crypto.getRandomValues(new Uint8Array(16)));
  key = hmac(secret, `key|${id}`);
  const body = new URLSearchParams({ id, name, mac: hmac(secret, `pair|${id}|${name}`) }).toString();
  const answer = await fetch('/pair', { method: 'POST', body }).catch(() => ({ status: 0 }));
  if (answer.status === 409) return toastJoin('Someone else is linking right now. Try again in a moment.');
  if (answer.status !== 202) return join(answer.status ? 'This code was already used' : 'Can’t reach the display', answer.status ? 'Scan the new code on the display.' : 'Check that both use the same Wi‑Fi, then scan the code again.');
  join('Check the display', 'If it shows these four digits, tap Allow there.');
  $('digits').textContent = code(secret, id);
  $('digits').hidden = false;
  for (let tries = 0; tries < 80; tries++) {
    await wait(1500);
    const state = await ask('/do', 'type=state').catch(() => ({ status: 202 })); // a dropped request isn't a no
    if (state.status === 200) {
      store.set('device', `${id}.${key}`);
      history.replaceState(null, '', `#d=${id}.${key}`);
      heard(state);
      return start();
    }
    if (state.status === 401) return join('Not linked', 'The display didn’t allow this. Scan its new code to try again.');
  }
  return join('Nobody answered', 'Scan the code on the display to try again.');
}
function toastJoin(text) { $('join-text').textContent = text; }

const deviceName = () => (/iPhone/.test(navigator.userAgent) ? 'iPhone' : /iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) ? 'iPad' : /Mac/.test(navigator.userAgent) ? 'Mac' : 'Phone');

// ---- Remote -------------------------------------------------------------------------------------

const press = (name) => {
  if (queued < 4) act({ type: 'key', key: name }).then((a) => a.error && toast(a.error));
  if (name === 'home') setTimeout(() => act({ type: 'state' }), 1200); // Home may take a moment to come back
};

const pad = $('pad');
let from = null;
let hold = 0;
pad.addEventListener('pointerdown', (e) => {
  pad.setPointerCapture(e.pointerId);
  pad.classList.add('is-down');
  from = { x: e.clientX, y: e.clientY, moved: false };
  hold = setTimeout(() => { if (from && !from.moved) { from.moved = true; press('menu'); } }, 550);
});
pad.addEventListener('pointermove', (e) => {
  if (!from) return;
  const x = e.clientX - from.x;
  const y = e.clientY - from.y;
  pad.style.setProperty('--x', `${Math.max(-40, Math.min(40, x))}px`);
  pad.style.setProperty('--y', `${Math.max(-40, Math.min(40, y))}px`);
  if (Math.max(Math.abs(x), Math.abs(y)) < (from.moved ? 62 : 34)) return; // the first step is easy, further ones need more
  press(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'ArrowRight' : 'ArrowLeft') : y > 0 ? 'ArrowDown' : 'ArrowUp');
  from = { x: e.clientX, y: e.clientY, moved: true };
});
const lift = (tapped) => {
  if (!from) return;
  clearTimeout(hold);
  if (tapped && !from.moved) press('Enter');
  from = null;
  pad.classList.remove('is-down');
};
pad.addEventListener('pointerup', () => lift(true));
pad.addEventListener('pointercancel', () => lift(false));
document.querySelectorAll('[data-key]').forEach((b) => b.addEventListener('click', () => press(b.dataset.key)));
window.addEventListener('keydown', (e) => { // a Mac's keyboard works too
  if ($('app').hidden || $('remote').hidden || e.target.matches('input, textarea, button')) return;
  const name = /^Arrow/.test(e.key) || e.key === 'Enter' ? e.key : e.key === 'Escape' ? 'back' : '';
  if (name) { e.preventDefault(); press(name); }
});
$('find').addEventListener('click', () => {
  $('search').hidden = !$('search').hidden;
  if (!$('search').hidden) $('search').elements.text.focus();
});
$('search').addEventListener('submit', (e) => {
  e.preventDefault();
  const text = e.target.elements.text.value.trim();
  if (text) act({ type: 'text', text }).then((a) => toast(a.error || 'Searching on the display'));
});

// ---- Send and Class -------------------------------------------------------------------------------

const DONE = { open: 'Opened on the display', message: 'Showing on the display', calendar: 'Added. Events appear in a moment.' };
document.querySelectorAll('form[data-type]').forEach((form) => form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  const answer = await act({ type: form.dataset.type, ...Object.fromEntries(new FormData(form)) });
  button.disabled = false;
  toast(answer.error || DONE[form.dataset.type]);
  if (!answer.error) form.reset();
}));

$('photo').querySelector('input').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  $('photo').classList.add('is-busy');
  try {
    const jpeg = await shrink(file); // drawing it again also leaves out where it was taken
    const answer = await send('/photo', new Uint8Array(await jpeg.arrayBuffer()));
    toast(answer.error || 'Sent. Pick it in Settings, under Wallpaper.');
  } catch {
    toast('That photo couldn’t be read.');
  }
  $('photo').classList.remove('is-busy');
});
async function shrink(file) {
  const picture = new Image();
  picture.src = URL.createObjectURL(file);
  try {
    await picture.decode();
    const scale = Math.min(1, 2560 / Math.max(picture.naturalWidth, picture.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(picture.naturalWidth * scale);
    canvas.height = Math.round(picture.naturalHeight * scale);
    canvas.getContext('2d').drawImage(picture, 0, 0, canvas.width, canvas.height);
    return await new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('empty'))), 'image/jpeg', 0.88));
  } finally {
    URL.revokeObjectURL(picture.src);
  }
}

[1, 2, 5, 10, 15, 30].forEach((minutes) => {
  const b = document.createElement('button');
  b.innerHTML = `${minutes}<small>min</small>`;
  b.setAttribute('aria-label', `Start ${minutes} minute timer`);
  b.addEventListener('click', () => act({ type: 'timer', minutes }).then((a) => toast(a.error || `${minutes} minute timer started`)));
  $('minutes').append(b);
});
document.querySelectorAll('[data-standby]').forEach((b) => b.addEventListener('click', () => act({ type: 'standby', on: b.dataset.standby }).then((a) => a.error && toast(a.error))));

const tabs = [...document.querySelectorAll('[data-tab]')];
const show = (name) => tabs.forEach((t) => {
  t.setAttribute('aria-selected', String(t.dataset.tab === name));
  $(t.dataset.tab).hidden = t.dataset.tab !== name;
});
tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));

// ---- Start ----------------------------------------------------------------------------------------

function start() {
  $('join').hidden = true;
  $('app').hidden = false;
  show('remote');
}
setInterval(() => { if (!$('app').hidden && !document.hidden && queued === 0) act({ type: 'state' }); }, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('app').hidden) act({ type: 'state' }); });

$('name').value = store.get('name') || deviceName();
$('join-go').addEventListener('click', link);
if (key) { start(); act({ type: 'state' }); }
else if (secret) join('Link this device', 'Then allow it on the display.', true);
else join('Scan the display’s code', 'On the display, open Settings, then Apple Devices. Point this device’s camera at the code.');
