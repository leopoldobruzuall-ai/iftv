// The saved shape of Classroom Home's launcher and Infly Engine (they share one store), its
// defaults, and validation of whatever comes back from storage.
import { sortAgenda, type AgendaItem } from './logic.ts';

// Apple's dark-mode system colors, plus the softer tones Infly Engine started with (saved widgets use them).
export const ACCENTS = {
  red: '#ff453a', orange: '#ff9f0a', yellow: '#ffd60a', green: '#30d158', blue: '#0a84ff', purple: '#bf5af2',
  sky: '#8cc8ff', mint: '#7ee6c6', gold: '#f6cd77', coral: '#ff9b82', rose: '#ff8fb8', lilac: '#c1adff',
} as const;
export type Accent = keyof typeof ACCENTS;
export const ACCENT_NAMES = Object.keys(ACCENTS) as Accent[];

export const TEXT_TONES = { white: '#ffffff', warm: '#fff1dc', ice: '#e2f0ff', gold: '#ffdf9e' } as const;
export type TextTone = keyof typeof TEXT_TONES;
export const TEXT_TONE_NAMES = Object.keys(TEXT_TONES) as TextTone[];

/** In the order the widget gallery shows them. */
export const WIDGET_KINDS = ['analog', 'calendar', 'agenda', 'reminders', 'worldclock', 'countdown', 'photos', 'clock', 'note', 'announcement', 'infly'] as const;
export type WidgetKind = (typeof WIDGET_KINDS)[number];
export const SIZES = ['s', 'm', 'l'] as const;
export type WidgetSize = (typeof SIZES)[number];
export const LOOKS = ['glass', 'tinted', 'solid'] as const;
export type WidgetLook = (typeof LOOKS)[number];
export const LAYOUTS = ['clock', 'clockWidgets', 'agenda', 'photos', 'message', 'wallpaper'] as const;
export type StandbyLayout = (typeof LAYOUTS)[number];
export const CLOCK_STYLES = ['glass', 'thin', 'bold', 'serif', 'mono'] as const;
export type ClockStyle = (typeof CLOCK_STYLES)[number];
export const TIMEOUTS = [1, 3, 5, 10, 15, 30] as const;
/** How finely the display draws: Fast is 1080p, Balanced 1440p, Sharp the panel's own resolution. */
export const QUALITIES = ['auto', 'fast', 'balanced', 'sharp'] as const;
export type Quality = (typeof QUALITIES)[number];
export const TILE_SIZES = ['l', 'm', 's'] as const; // 4, 5 or 6 across
export type TileSize = (typeof TILE_SIZES)[number];
export const GLASS_STYLES = ['clear', 'regular', 'tinted'] as const;
export type GlassStyle = (typeof GLASS_STYLES)[number];
export const MOTIONS = ['off', 'standby', 'always'] as const;
export type MotionMode = (typeof MOTIONS)[number];
export const PHOTOS = ['cycle', 'mine', 'dawn', 'glacier', 'canyon', 'moon'] as const;

export const EXAMPLE_MESSAGES = [
  { headline: 'Welcome to class', message: 'Find your seat and start the warm-up.' },
  { headline: 'Quiet work time', message: 'Voices off. Raise a hand if you need help.' },
  { headline: 'Our next activity starts soon', message: 'Finish your current step and tidy your space.' },
];

export type TodoItem = { text: string; done: boolean };
export type Shortcut = { name: string; url: string };
/** What someone changed about one app's tile. */
export type TileEdit = { name?: string; color?: string };

export type Widget = {
  id: string;
  kind: WidgetKind;
  size: WidgetSize;
  look: WidgetLook;
  accent: Accent;
  title: string;
  text: string;
  mode: 'until' | 'timer';
  until: string; // local date and time, "2026-12-19T15:00"
  minutes: number;
  agenda: AgendaItem[];
  hour24: boolean;
  zones: string[]; // world clock, IANA time zones
  items: TodoItem[]; // reminders
  code: string; // Infly design code ("INFLY1:…")
  photo: (typeof PHOTOS)[number];
};

export type StandbySettings = {
  enabled: boolean;
  timeoutMin: number;
  layout: StandbyLayout;
  background: 'same' | 'own';
  wallpaper: string;
  clockStyle: ClockStyle;
  clockSize: WidgetSize;
  textTone: TextTone;
  accent: Accent;
  headline: string;
  message: string;
  widgetIds: string[];
  dim: number;
  density: 'minimal' | 'comfortable';
};

export type EngineState = {
  version: 4;
  wallpaper: string;
  favorites: string[]; // favorite wallpapers
  pinned: string[] | null; // the dock (app keys); null until first set up
  hidden: string[]; // apps kept out of the Home grid; search and Settings still find them
  tiles: Record<string, TileEdit>;
  shortcuts: Shortcut[];
  legacyImported: boolean; // the old native launcher's favorites and widgets have been brought over
  tileSize: TileSize;
  homeOrder: 'apps' | 'widgets'; // which comes first under the dock
  glass: GlassStyle;
  accent: Accent;
  dim: number;
  motion: MotionMode;
  quality: Quality;
  largeText: boolean;
  contrast: boolean; // nearly solid glass
  hour24: boolean;
  widgets: Widget[];
  standby: StandbySettings;
};

export const DEFAULT_WALLPAPER = 'aurora';
export const DEFAULT_SHORTCUTS: Shortcut[] = [
  { name: 'Khan Academy', url: 'https://www.khanacademy.org' },
  { name: 'PhET Simulations', url: 'https://phet.colorado.edu' },
  { name: 'Desmos Calculator', url: 'https://www.desmos.com/calculator' },
  { name: 'GeoGebra', url: 'https://www.geogebra.org/calculator' },
  { name: 'Wikipedia', url: 'https://www.wikipedia.org' },
  { name: 'Kahoot! (join a game)', url: 'https://kahoot.it' },
];
export const SAMPLE_AGENDA: AgendaItem[] = [
  { time: '8:30', label: 'Warm-up' },
  { time: '8:45', label: 'Mini-lesson' },
  { time: '9:15', label: 'Group practice' },
  { time: '9:50', label: 'Exit ticket' },
];
const SAMPLE_TODOS: TodoItem[] = [
  { text: 'Collect permission slips', done: false },
  { text: 'Post tonight’s homework', done: false },
  { text: 'Water the class plant', done: true },
];

let counter = 0;
export function newId(): string {
  counter += 1;
  return `w${Date.now().toString(36)}${counter.toString(36)}`;
}

function winterBreak(now: Date): string {
  const year = now.getMonth() === 11 && now.getDate() > 19 ? now.getFullYear() + 1 : now.getFullYear();
  return `${year}-12-19T15:00`;
}

/** A new widget of a kind, with friendly starter content. */
export function blankWidget(kind: WidgetKind, now = new Date()): Widget {
  const base: Widget = {
    id: newId(), kind, size: 's', look: 'glass', accent: 'sky', title: '', text: '',
    mode: 'until', until: winterBreak(now), minutes: 10, agenda: [], hour24: false,
    zones: [], items: [], code: '', photo: 'cycle',
  };
  switch (kind) {
    case 'analog':
      return { ...base, title: 'Classroom', accent: 'orange' };
    case 'calendar':
      return { ...base, title: 'Calendar', accent: 'red' };
    case 'agenda':
      return { ...base, size: 'm', title: 'Up Next', accent: 'blue' };
    case 'reminders':
      return { ...base, size: 'm', title: 'Class tasks', accent: 'blue', items: SAMPLE_TODOS };
    case 'worldclock':
      return { ...base, size: 'm', title: 'World Clock', zones: ['America/Los_Angeles', 'America/New_York', 'Europe/London', 'Asia/Tokyo'] };
    case 'countdown':
      return { ...base, accent: 'orange', title: 'Winter break' };
    case 'photos':
      return { ...base, title: 'Featured Photo' };
    case 'clock':
      return { ...base, size: 'm', title: 'Clock' };
    case 'note':
      return { ...base, accent: 'yellow', title: 'Reminder', text: 'Library books are due Friday.' };
    case 'announcement':
      return { ...base, size: 'm', title: EXAMPLE_MESSAGES[0].headline, text: EXAMPLE_MESSAGES[0].message };
    case 'infly':
      return { ...base, title: 'Infly' };
  }
}

function defaultWidgets(now: Date): Widget[] {
  return [blankWidget('analog', now), blankWidget('calendar', now), blankWidget('agenda', now), blankWidget('reminders', now), blankWidget('countdown', now), blankWidget('photos', now)];
}

export function defaultState(now = new Date()): EngineState {
  const widgets = defaultWidgets(now);
  return {
    version: 4,
    wallpaper: DEFAULT_WALLPAPER,
    favorites: [],
    pinned: null,
    hidden: [],
    tiles: {},
    shortcuts: DEFAULT_SHORTCUTS,
    legacyImported: false,
    tileSize: 'm',
    homeOrder: 'widgets',
    glass: 'regular',
    accent: 'blue',
    dim: 0,
    motion: 'off',
    quality: 'auto',
    largeText: false,
    contrast: false,
    hour24: false,
    widgets,
    standby: {
      enabled: true, timeoutMin: 3, layout: 'clock', background: 'same', wallpaper: 'tide',
      clockStyle: 'glass', clockSize: 'l', textTone: 'white', accent: 'sky',
      headline: EXAMPLE_MESSAGES[0].headline, message: EXAMPLE_MESSAGES[0].message,
      widgetIds: [widgets[2].id, widgets[4].id], dim: 0.15, density: 'comfortable',
    },
  };
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, fallback: string, max = 280) => (typeof v === 'string' ? v.slice(0, max) : fallback);
const num = (v: unknown, fallback: number, min: number, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback);
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
function pick<T extends string>(v: unknown, options: readonly T[], fallback: T): T {
  return typeof v === 'string' && (options as readonly string[]).indexOf(v) >= 0 ? (v as T) : fallback;
}
const strings = (v: unknown, max: number, len: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, len)).slice(0, max) : null);

/** Earlier versions started with a made-up plan; next to real calendars it would look real. */
const isSamplePlan = (plan: AgendaItem[]) => plan.length === SAMPLE_AGENDA.length && plan.every((it, i) => it.label === SAMPLE_AGENDA[i].label && it.time === SAMPLE_AGENDA[i].time);

function sanitizeWidget(v: unknown, now: Date): Widget | null {
  if (!isObj(v)) return null;
  const kind = pick(v.kind, WIDGET_KINDS, 'note');
  if (v.kind !== kind) return null; // unknown kinds are dropped rather than guessed
  const d = blankWidget(kind, now);
  const agenda = Array.isArray(v.agenda)
    ? v.agenda.filter(isObj).slice(0, 12).map((it) => ({ time: str(it.time, '', 8), label: str(it.label, '', 60) }))
    : d.agenda;
  const items = Array.isArray(v.items)
    ? v.items.filter(isObj).slice(0, 12).map((it) => ({ text: str(it.text, '', 80), done: bool(it.done, false) }))
    : d.items;
  return {
    id: str(v.id, d.id, 40) || d.id,
    kind,
    size: pick(v.size, SIZES, d.size),
    look: pick(v.look, LOOKS, d.look),
    accent: pick(v.accent, ACCENT_NAMES, d.accent),
    title: str(v.title, d.title, 80),
    text: str(v.text, d.text, 400),
    mode: pick(v.mode, ['until', 'timer'] as const, d.mode),
    until: typeof v.until === 'string' && !Number.isNaN(Date.parse(v.until)) ? v.until.slice(0, 16) : d.until,
    minutes: Math.round(num(v.minutes, d.minutes, 1, 180)),
    agenda: isSamplePlan(agenda) ? [] : sortAgenda(agenda),
    hour24: bool(v.hour24, d.hour24),
    zones: strings(v.zones, 4, 40) ?? d.zones,
    items,
    code: str(v.code, d.code, 8000),
    photo: pick(v.photo, PHOTOS, 'cycle'),
  };
}

/** Infly Engine 1.2's untouched starter widgets; those are swapped for the new set, anything edited is kept. */
function isOldStarterSet(widgets: unknown): boolean {
  if (!Array.isArray(widgets) || widgets.length !== 5) return false;
  const want = [['clock', 'Clock'], ['announcement', 'Welcome to class'], ['countdown', 'Winter break'], ['note', 'Reminder'], ['agenda', 'Today']];
  return widgets.every((w, i) => isObj(w) && w.kind === want[i][0] && w.title === want[i][1]);
}

/** Whatever storage holds (possibly old, edited or corrupt), turned into a complete, valid state. */
export function sanitize(raw: unknown, now = new Date()): EngineState {
  const d = defaultState(now);
  if (!isObj(raw)) return d;
  const version = num(raw.version, 1, 1, 99);
  const fresh = version < 2 && isOldStarterSet(raw.widgets);
  const older = version < 3; // 1.x looked different, so its look settings start over; content is kept
  const widgets = fresh || !Array.isArray(raw.widgets)
    ? d.widgets
    : raw.widgets.map((w) => sanitizeWidget(w, now)).filter((w): w is Widget => w !== null).slice(0, 16);
  const ids = widgets.map((w) => w.id);
  const s = isObj(raw.standby) ? raw.standby : {};
  const shortcuts = Array.isArray(raw.shortcuts)
    ? raw.shortcuts.filter(isObj).map((x) => ({ name: str(x.name, '', 60), url: str(x.url, '', 400) })).filter((x) => /^https?:\/\//i.test(x.url)).slice(0, 24)
    : d.shortcuts;
  const tiles: Record<string, TileEdit> = {};
  if (isObj(raw.tiles)) {
    Object.keys(raw.tiles).slice(0, 200).forEach((key) => {
      const t = (raw.tiles as Obj)[key];
      if (!isObj(t)) return;
      const edit: TileEdit = {};
      if (str(t.name, '', 40).trim()) edit.name = str(t.name, '', 40);
      if (typeof t.color === 'string' && /^#[0-9a-f]{6}$/i.test(t.color)) edit.color = t.color;
      if (edit.name || edit.color) tiles[key.slice(0, 300)] = edit;
    });
  }
  return {
    version: 4,
    wallpaper: older ? d.wallpaper : str(raw.wallpaper, d.wallpaper, 80) || d.wallpaper,
    favorites: older ? [] : strings(raw.favorites, 40, 80) ?? d.favorites,
    pinned: strings(raw.pinned, 24, 300),
    hidden: strings(raw.hidden, 200, 300) ?? [],
    tiles,
    shortcuts,
    legacyImported: bool(raw.legacyImported, false),
    tileSize: pick(raw.tileSize, TILE_SIZES, d.tileSize),
    homeOrder: version < 4 ? d.homeOrder : pick(raw.homeOrder, ['apps', 'widgets'] as const, d.homeOrder), // up to 2.0 the widgets were out of sight below every app
    glass: pick(raw.glass, GLASS_STYLES, d.glass),
    accent: pick(raw.accent, ACCENT_NAMES, d.accent),
    dim: num(raw.dim, d.dim, 0, 0.8),
    motion: pick(raw.motion, MOTIONS, d.motion),
    quality: pick(raw.quality, QUALITIES, d.quality),
    largeText: bool(raw.largeText, d.largeText),
    contrast: bool(raw.contrast, bool(raw.strongSurfaces, d.contrast)),
    hour24: bool(raw.hour24, d.hour24),
    widgets,
    standby: {
      enabled: bool(s.enabled, d.standby.enabled),
      timeoutMin: TIMEOUTS.indexOf(s.timeoutMin as never) >= 0 ? (s.timeoutMin as number) : d.standby.timeoutMin,
      layout: older ? d.standby.layout : pick(s.layout, LAYOUTS, d.standby.layout),
      background: older ? d.standby.background : pick(s.background, ['same', 'own'] as const, d.standby.background),
      wallpaper: older ? d.standby.wallpaper : str(s.wallpaper, d.standby.wallpaper, 80) || d.standby.wallpaper,
      clockStyle: older ? d.standby.clockStyle : pick(s.clockStyle, CLOCK_STYLES, d.standby.clockStyle),
      clockSize: pick(s.clockSize, SIZES, d.standby.clockSize),
      textTone: pick(s.textTone, TEXT_TONE_NAMES, d.standby.textTone),
      accent: pick(s.accent, ACCENT_NAMES, d.standby.accent),
      headline: str(s.headline, d.standby.headline, 80),
      message: str(s.message, d.standby.message, 200),
      widgetIds: fresh ? d.standby.widgetIds : (strings(s.widgetIds, 3, 40) ?? []).filter((id) => ids.indexOf(id) >= 0),
      dim: num(s.dim, d.standby.dim, 0, 0.8),
      density: pick(s.density, ['minimal', 'comfortable'] as const, d.standby.density),
    },
  };
}

/**
 * Brings the old native launcher's choices over once: its Favorites, web shortcuts, note text and
 * Infly widget codes. `legacy` is what the Android side reports; anything malformed is skipped.
 */
export function importLegacy(state: EngineState, legacy: unknown, now = new Date()): EngineState {
  if (state.legacyImported) return state;
  const done = { ...state, legacyImported: true };
  if (!isObj(legacy)) return done;
  const favorites = strings(legacy.favorites, 24, 300);
  const shortcuts = Array.isArray(legacy.shortcuts)
    ? legacy.shortcuts.filter(isObj).map((x) => ({ name: str(x.name, '', 60), url: str(x.url, '', 400) })).filter((x) => /^https?:\/\//i.test(x.url))
    : null;
  const extra: Widget[] = [];
  const legacyWidgets = strings(legacy.widgets, 16, 8000) ?? [];
  for (const key of legacyWidgets) { // in the order the old home screen showed them
    if (key === 'timer') extra.push({ ...blankWidget('countdown', now), mode: 'timer', minutes: 5, title: 'Class timer' });
    if (key.indexOf('infly:') === 0) extra.push({ ...blankWidget('infly', now), code: key.slice(6) });
    if (key === 'note' && typeof legacy.note === 'string' && !state.widgets.some((w) => w.kind === 'note' && w.text === legacy.note)) {
      extra.push({ ...blankWidget('note', now), title: 'Note', text: legacy.note.slice(0, 400) });
    }
  }
  return {
    ...done,
    pinned: state.pinned ?? favorites,
    shortcuts: shortcuts && shortcuts.length ? shortcuts : state.shortcuts,
    widgets: extra.concat(state.widgets).slice(0, 16),
  };
}
