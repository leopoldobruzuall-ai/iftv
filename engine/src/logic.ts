// Pure helpers with no DOM or React, so node:test covers them (tests/logic.test.ts).

export const MINUTE = 60_000;

/** Standby starts once nothing has happened for the configured number of minutes. */
export function shouldEnterStandby(lastActivity: number, now: number, timeoutMin: number, enabled: boolean): boolean {
  return enabled && timeoutMin > 0 && now - lastActivity >= timeoutMin * MINUTE;
}

/** "5:00", "12:34" or "1:02:03" for a number of milliseconds (rounded up to the second). */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const two = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}

/** Days left while a day or more remains, then a running h:mm:ss; done once the moment passes. */
export function countdown(target: number, now: number): { value: string; unit: string } {
  const left = target - now;
  if (!(left > 0)) {
    const ago = Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(target).setHours(0, 0, 0, 0)) / 86_400_000) || 0;
    return ago ? { value: String(ago), unit: ago === 1 ? 'day ago' : 'days ago' } : { value: 'Today', unit: 'It’s here' };
  }
  const days = Math.floor(left / 86_400_000);
  if (days >= 1) return { value: String(days), unit: days === 1 ? 'day to go' : 'days to go' };
  return { value: formatDuration(left), unit: 'to go' };
}

export type AgendaItem = { time: string; label: string };

/** Minutes after midnight for "9:05" or "14:30"; null for anything else. */
export function toMinutes(time: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  return h < 24 && m < 60 ? h * 60 + m : null;
}

export function sortAgenda(items: AgendaItem[]): AgendaItem[] {
  return items.slice().sort((a, b) => (toMinutes(a.time) ?? 1e4) - (toMinutes(b.time) ?? 1e4));
}

export type CalEvent = {
  id: string;
  title: string;
  start: number; // ms since 1970
  end: number;
  allDay: boolean;
  location: string;
  color: string;
  calendar: string;
};
export type DayItem = { id: string; title: string; start: number; end: number; allDay: boolean; detail: string; color: string; time: string; now: boolean; past: boolean };

/** Timed plan entries with no end run until the next one starts, or for an hour. */
export function planEvents(items: AgendaItem[], day: Date, color: string): CalEvent[] {
  const midnight = new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const timed = items.map((it) => ({ label: it.label, at: toMinutes(it.time) })).filter((it): it is { label: string; at: number } => it.at !== null).sort((a, b) => a.at - b.at);
  return timed.map((it, i) => ({
    id: `plan${i}`, title: it.label, start: midnight + it.at * MINUTE, allDay: false, location: '', color, calendar: 'Plan',
    end: midnight + Math.min(timed[i + 1]?.at ?? Infinity, it.at + 60) * MINUTE,
  }));
}

/** One day's events in order (all-day first), each with a label for its time. */
export function dayItems(events: CalEvent[], now: Date, hour24: boolean, offset = 0): DayItem[] {
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime();
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset + 1).getTime();
  const t = now.getTime();
  const label = (ms: number) => { const d = new Date(ms); return agendaLabel(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`, hour24); };
  return events
    .filter((e) => e.start < to && (e.end > from || (e.end === e.start && e.start >= from)))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || a.end - b.end)
    .map((e) => ({
      id: e.id, title: e.title, start: e.start, end: e.end, allDay: e.allDay, color: e.color, detail: e.location,
      time: e.allDay ? 'All day' : e.start < from ? `Until ${label(e.end)}` : label(e.start),
      now: !e.allDay && e.start <= t && t < e.end, past: !e.allDay && e.end <= t,
    }));
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || from >= list.length) return list;
  const copy = list.slice();
  const [item] = copy.splice(from, 1);
  copy.splice(Math.max(0, Math.min(copy.length, to)), 0, item);
  return copy;
}

/** "9:41" (12-hour, no AM/PM, like a wall clock) or "09:41" (24-hour). */
export function formatTime(date: Date, hour24: boolean): string {
  const h = date.getHours();
  const m = String(date.getMinutes()).padStart(2, '0');
  return hour24 ? `${String(h).padStart(2, '0')}:${m}` : `${h % 12 === 0 ? 12 : h % 12}:${m}`;
}

/** "9:30 AM" style label for an agenda time, or the raw text when it isn't a time. */
export function agendaLabel(time: string, hour24: boolean): string {
  const minutes = toMinutes(time);
  if (minutes === null) return time;
  const h = Math.floor(minutes / 60);
  const m = String(minutes % 60).padStart(2, '0');
  return hour24 ? `${String(h).padStart(2, '0')}:${m}` : `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

// ---- Launcher helpers ------------------------------------------------------------------------

/** Lowercases and strips accents, so "musica" finds "Música" (the same rule as the Android side). */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{Mn}+/gu, '').toLowerCase().trim();
}

/** Matching items: name prefix first, then word prefix, then anywhere. Ties keep the input order. */
export function search<T>(items: T[], query: string, label: (item: T) => string): T[] {
  const q = fold(query);
  if (!q) return [];
  const ranked: { item: T; rank: number; i: number }[] = [];
  items.forEach((item, i) => {
    const l = fold(label(item));
    const rank = l.indexOf(q) === 0 ? 0 : l.split(/[^\p{L}\p{N}]+/u).some((w) => w.indexOf(q) === 0) ? 1 : l.indexOf(q) >= 0 ? 2 : -1;
    if (rank >= 0) ranked.push({ item, rank, i });
  });
  return ranked.sort((a, b) => a.rank - b.rank || a.i - b.i).map((r) => r.item);
}

/** Turns what someone typed into an http(s) URL, or null when it can't be one ("hello" is a search). */
export function normalizeUrl(input: string): string | null {
  const text = input.trim();
  if (!text || /\s/.test(text)) return null;
  const explicit = text.indexOf('://') >= 0;
  const url = explicit ? text : `https://${text}`;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  if (!parsed.hostname || (!explicit && parsed.hostname.indexOf('.') < 0)) return null;
  return url.replace(/^[a-z]+/i, (scheme) => scheme.toLowerCase()); // Android matches the scheme case-sensitively
}

/** "#rrggbb" mixed toward white (amount > 0) or black (amount < 0). */
export function shade(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  const n = m ? parseInt(m[1], 16) : 0x3a3f4a;
  const mix = (c: number) => Math.round(amount >= 0 ? c + (255 - c) * amount : c * (1 + amount));
  const r = mix((n >> 16) & 255);
  const g = mix((n >> 8) & 255);
  const b = mix(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

const hslHex = (h: number, s: number, l: number): string => {
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
};

/** Sky and three glows for the Aurora wallpaper, from one app's color and its neighbors. Grays get a quiet blue. */
export function auroraColors(hex: string): [string, string, string, string] {
  const n = parseInt(/^#?([0-9a-f]{6})$/i.exec(hex)?.[1] ?? '2b6cd8', 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(...c);
  const min = Math.min(...c);
  const d = max - min;
  let s = d === 0 ? 0 : d / (1 - Math.abs(max + min - 1));
  let h = d === 0 ? 0 : max === c[0] ? ((c[1] - c[2]) / d) % 6 : max === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
  h = (h * 60 + 360) % 360;
  if (s < 0.16 || max < 0.12) { h = 216; s = 0.45; }
  const warm = h < 55 || h > 320; // reds and oranges turn muddy when spread as wide as blues
  const [back, on] = warm ? [16, 14] : [30, 40];
  const sat = (k: number) => Math.min(0.88, Math.max(0.5, s * k));
  return [hslHex((h + 8) % 360, 0.55, 0.045), hslHex((h - back + 360) % 360, sat(1), 0.4), hslHex(h, sat(1.05), 0.36), hslHex((h + on) % 360, sat(0.95), 0.42)];
}

/** Hours, minutes and seconds in a time zone, and its offset from local time in whole hours. */
export function zoneTime(now: Date, timeZone: string): { h: number; m: number; s: number; offset: number; day: number } | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(now);
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
    const there = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
    const here = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds());
    const dayDiff = Math.round((Date.UTC(get('year'), get('month') - 1, get('day')) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86_400_000);
    return { h: get('hour') % 24, m: get('minute'), s: get('second'), offset: Math.round((there - here) / 3_600_000), day: dayDiff };
  } catch {
    return null; // unknown zone
  }
}

/** The weeks of a month as rows of seven day numbers (0 = blank), weeks starting on Sunday. */
export function monthGrid(year: number, month: number): number[][] {
  const first = new Date(year, month, 1).getDay();
  const days = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: first }, () => 0).concat(Array.from({ length: days }, (_, i) => i + 1));
  while (cells.length % 7) cells.push(0);
  const rows: number[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}

/** "Good morning" until noon, "Good afternoon" until 5 PM, then "Good evening". */
export function greeting(hour: number): string {
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}
