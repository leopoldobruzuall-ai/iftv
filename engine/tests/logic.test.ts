import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countdown, formatDuration, formatTime, moveItem, shouldEnterStandby, sortAgenda, toMinutes } from '../src/logic.ts';
import { defaultState, sanitize } from '../src/state.ts';

test('standby starts only after the full timeout and only when enabled', () => {
  const start = 1_000_000;
  assert.equal(shouldEnterStandby(start, start + 179_999, 3, true), false);
  assert.equal(shouldEnterStandby(start, start + 180_000, 3, true), true);
  assert.equal(shouldEnterStandby(start, start + 999_999, 3, false), false);
  assert.equal(shouldEnterStandby(start, start + 999_999, 0, true), false);
});

test('durations and countdowns read naturally', () => {
  assert.equal(formatDuration(300_000), '5:00');
  assert.equal(formatDuration(3_723_000), '1:02:03');
  assert.equal(formatDuration(1_001), '0:02'); // rounds up, so a timer never shows 0:00 early
  const now = Date.parse('2026-11-05T09:00:00');
  assert.deepEqual(countdown(Date.parse('2026-12-19T15:00:00'), now), { value: '44', unit: 'days to go' });
  assert.deepEqual(countdown(now + 90_000, now), { value: '1:30', unit: 'to go' });
  assert.equal(countdown(now - 1, now).value, 'Today');
  assert.deepEqual(countdown(Date.parse('2026-11-03T23:59:00'), now), { value: '2', unit: 'days ago' }); // whole days, whatever the hour
});

test('a typed plan is put in order', () => {
  const items = sortAgenda([{ time: '9:15', label: 'Practice' }, { time: '8:30', label: 'Warm-up' }, { time: 'later', label: '?' }, { time: '8:45', label: 'Lesson' }]);
  assert.deepEqual(items.map((i) => i.label), ['Warm-up', 'Lesson', 'Practice', '?']);
  assert.equal(toMinutes('24:00'), null);
});

test('moving, clock text', () => {
  assert.deepEqual(moveItem(['a', 'b', 'c'], 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(moveItem(['a', 'b', 'c'], 0, 9), ['b', 'c', 'a']);
  assert.equal(formatTime(new Date(2026, 0, 1, 0, 5), false), '12:05');
  assert.equal(formatTime(new Date(2026, 0, 1, 15, 5), true), '15:05');
});

test('saved state survives corruption and stays within bounds', () => {
  const now = new Date(2026, 10, 5);
  assert.deepEqual(Object.keys(sanitize('garbage', now)), Object.keys(defaultState(now)));
  const s = sanitize({
    version: 3,
    wallpaper: 'dusk',
    quality: 'turbo',
    dim: 5,
    tiles: { app: { name: 'Board', color: 'red' }, other: { color: '#12ab9F' }, bad: 4 },
    widgets: [{ id: 'a', kind: 'note', title: 'Hi', size: 'huge' }, { id: 'b', kind: 'weather' }, null],
    standby: { timeoutMin: 7, layout: 'message', headline: 'Quiet work time', widgetIds: ['a', 'gone'] },
  }, now);
  assert.equal(s.wallpaper, 'dusk');
  assert.equal(s.quality, 'auto'); // unknown values fall back to Automatic
  assert.equal(s.dim, 0.8);
  assert.deepEqual(s.tiles, { app: { name: 'Board' }, other: { color: '#12ab9F' } });
  assert.deepEqual(s.widgets.map((w) => [w.id, w.kind, w.size]), [['a', 'note', 's']]);
  assert.equal(s.standby.timeoutMin, 3); // only offered timeouts are kept
  assert.equal(s.standby.layout, 'message');
  assert.equal(s.standby.headline, 'Quiet work time');
  assert.deepEqual(s.standby.widgetIds, ['a']);
});

// ---- Launcher ---------------------------------------------------------------------------------

import { fold, monthGrid, normalizeUrl, search, shade, zoneTime } from '../src/logic.ts';
import { importLegacy, SAMPLE_AGENDA } from '../src/state.ts';

test('search finds accents-insensitive name, word and substring matches in that order', () => {
  const apps = ['Música', 'Calculator', 'Mimio Studio', 'EasiNote', 'Notes'];
  assert.equal(fold('  Música '), 'musica');
  assert.deepEqual(search(apps, 'mu', (a) => a), ['Música']);
  assert.deepEqual(search(apps, 'no', (a) => a), ['Notes', 'EasiNote']);
  assert.deepEqual(search(apps, 'studio', (a) => a), ['Mimio Studio']);
  assert.deepEqual(search(apps, '   ', (a) => a), []);
});

test('web addresses are normalized; plain words stay searches', () => {
  assert.equal(normalizeUrl('khanacademy.org'), 'https://khanacademy.org');
  assert.equal(normalizeUrl('HTTP://Example.com/a'), 'http://Example.com/a');
  assert.equal(normalizeUrl('hello'), null);
  assert.equal(normalizeUrl('two words.com'), null);
  assert.equal(normalizeUrl('javascript://alert(1)'), null);
  assert.equal(normalizeUrl('http://localhost:8080'), 'http://localhost:8080'); // explicit schemes may skip the dot
});

test('colors, months and time zones', () => {
  assert.equal(shade('#000000', 0.5), '#808080');
  assert.equal(shade('#ffffff', -0.5), '#808080');
  assert.equal(shade('nonsense', 0), '#3a3f4a');
  const nov = monthGrid(2026, 10); // November 2026 starts on a Sunday
  assert.deepEqual(nov[0], [1, 2, 3, 4, 5, 6, 7]);
  assert.equal(nov.length, 5);
  assert.deepEqual(monthGrid(2026, 1)[0], [1, 2, 3, 4, 5, 6, 7]); // so does February
  const t = zoneTime(new Date(Date.UTC(2026, 10, 5, 23, 30, 15)), 'UTC');
  assert.ok(t && t.h === 23 && t.m === 30 && t.s === 15);
  assert.equal(zoneTime(new Date(), 'Not/AZone'), null);
});

test('the old native launcher is imported once, keeping only what makes sense', () => {
  const now = new Date(2026, 10, 5);
  const start = defaultState(now);
  const legacy = {
    favorites: ['youtube', 'engine', 'com.seewo.easinote/.Main'],
    shortcuts: [{ name: 'PhET', url: 'https://phet.colorado.edu' }, { name: 'Bad', url: 'javascript:alert(1)' }],
    widgets: ['timer', 'note', 'infly:INFLY1:abc'],
    note: 'Quiz on Friday',
  };
  const s = importLegacy(start, legacy, now);
  assert.deepEqual(s.pinned, legacy.favorites);
  assert.deepEqual(s.shortcuts, [{ name: 'PhET', url: 'https://phet.colorado.edu' }]);
  assert.deepEqual(s.widgets.slice(0, 3).map((w) => [w.kind, w.mode === 'timer' ? 'timer' : w.text || w.code]), [['countdown', 'timer'], ['note', 'Quiz on Friday'], ['infly', 'INFLY1:abc']]);
  assert.equal(s.legacyImported, true);
  assert.equal(importLegacy(s, { favorites: ['other'] }, now), s); // never twice
  const nothing = importLegacy(start, null, now);
  assert.equal(nothing.pinned, null); // defaults are picked once the app list is known
  assert.equal(nothing.legacyImported, true);
});

test('Infly Engine 1.2 starter widgets are replaced; edited ones and new fields survive', () => {
  const now = new Date(2026, 10, 5);
  const old = [['clock', 'Clock'], ['announcement', 'Welcome to class'], ['countdown', 'Winter break'], ['note', 'Reminder'], ['agenda', 'Today']].map(([kind, title], i) => ({ id: `o${i}`, kind, title }));
  assert.deepEqual(sanitize({ widgets: old }, now).widgets.map((w) => w.kind), defaultState(now).widgets.map((w) => w.kind));
  const edited = old.map((w, i) => (i === 3 ? { ...w, title: 'Bring a pencil' } : w));
  assert.equal(sanitize({ widgets: edited }, now).widgets[3].title, 'Bring a pencil');
  const s = sanitize({ version: 2, pinned: ['a', 7, 'b'], widgets: [{ id: 'p', kind: 'photos', photo: 'selfie' }, { id: 'r', kind: 'reminders', items: [{ text: 'Hi', done: 'yes' }, 3] }] }, now);
  assert.deepEqual(s.pinned, ['a', 'b']);
  assert.equal(s.widgets[0].photo, 'cycle'); // also what 1.3's sample photos become
  assert.deepEqual(s.widgets[1].items, [{ text: 'Hi', done: false }]);
});

test('updating from 1.3 keeps content but starts the new look fresh, without the made-up plan', () => {
  const now = new Date(2026, 10, 5);
  const s = sanitize({
    version: 2, wallpaper: 'warm-lights', pinned: ['a'], favorites: ['warm-lights'],
    widgets: [{ id: 'x', kind: 'agenda', agenda: SAMPLE_AGENDA }, { id: 'y', kind: 'agenda', agenda: [{ time: '10:00', label: 'Assembly' }] }],
    standby: { layout: 'bigClock', timeoutMin: 10, headline: 'Quiet, please' },
  }, now);
  assert.deepEqual([s.version, s.wallpaper, s.pinned, s.favorites], [4, 'aurora', ['a'], []]);
  assert.deepEqual(s.widgets.map((w) => w.agenda), [[], [{ time: '10:00', label: 'Assembly' }]]);
  assert.deepEqual([s.standby.layout, s.standby.timeoutMin, s.standby.headline], ['clock', 10, 'Quiet, please']);
  assert.deepEqual(sanitize(s, now), s); // stable once converted
});

test('updating from 2.0 brings the widgets up under the dock once, and a later choice sticks', () => {
  assert.equal(sanitize({ version: 3, homeOrder: 'apps', wallpaper: 'dusk' }).homeOrder, 'widgets');
  assert.equal(sanitize({ version: 3, homeOrder: 'apps', wallpaper: 'dusk' }).wallpaper, 'dusk');
  assert.equal(sanitize({ version: 4, homeOrder: 'apps' }).homeOrder, 'apps');
});

// ---- Calendar, Aurora, scrolling, QR ------------------------------------------------------------

import { auroraColors, dayItems, planEvents } from '../src/logic.ts';
import { qr } from '../src/qr.ts';
import { rubber } from '../src/scroll.ts';

test('a day mixes typed plans and calendar events in order', () => {
  const now = new Date(2026, 10, 5, 9, 20);
  const plan = planEvents([{ time: '9:15', label: 'Practice' }, { time: '9:00', label: 'Warm-up' }, { time: 'soon', label: '?' }], now, '#fff');
  assert.deepEqual(plan.map((e) => [e.title, (e.end - e.start) / 60_000]), [['Warm-up', 15], ['Practice', 60]]); // until the next one, or an hour
  const event = (title: string, start: Date, end: Date, allDay = false) => ({ id: title, title, start: start.getTime(), end: end.getTime(), allDay, location: '', color: '#fff', calendar: 'c' });
  const events = plan.concat(
    event('Trip', new Date(2026, 10, 4, 8), new Date(2026, 10, 5, 12)),
    event('Holiday', new Date(2026, 10, 5), new Date(2026, 10, 6), true),
    event('Yesterday', new Date(2026, 10, 4), new Date(2026, 10, 5), true), // ends at midnight, so not today
    event('Tomorrow', new Date(2026, 10, 6, 10), new Date(2026, 10, 6, 11)),
  );
  assert.deepEqual(dayItems(events, now, false).map((e) => [e.title, e.time, e.now, e.past]), [
    ['Holiday', 'All day', false, false], ['Trip', 'Until 12:00 PM', true, false], ['Warm-up', '9:00 AM', false, true], ['Practice', '9:15 AM', true, false],
  ]);
  assert.deepEqual(dayItems(events, now, true, 1).map((e) => [e.title, e.time]), [['Tomorrow', '10:00']]);
});

test('Aurora colors follow the app; grays get a blue sky', () => {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [r, g, b] = channels(auroraColors('#e50914')[2]);
  assert.ok(r > 120 && r > g * 3 && r > b * 3, 'a red app gives a red glow');
  const gray = channels(auroraColors('#808080')[2]);
  assert.ok(gray[2] > gray[0]);
  assert.ok(auroraColors('oops').every((c) => /^#[0-9a-f]{6}$/.test(c)));
});

test('pulling past an end gives less and less', () => {
  assert.equal(rubber(0, 700), 0);
  assert.ok(rubber(100, 700) < 55 && rubber(200, 700) - rubber(100, 700) < rubber(100, 700));
  assert.ok(rubber(1e6, 700) < 700);
});

test('QR codes have the right size and finder patterns', () => {
  const code = qr('http://192.168.0.21:8737/#k=PREVIEWPREVIEWPREVIEW')!;
  assert.equal(code.length, 33); // version 4
  assert.deepEqual(code[0].slice(0, 8), [true, true, true, true, true, true, true, false]);
  assert.equal(qr('x'.repeat(400)), null);
});
