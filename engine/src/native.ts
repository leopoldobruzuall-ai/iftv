// The bridge to Classroom Home's Android side (window.ClassroomHome, added by TvHomeActivity), plus a
// stand-in with sample apps so the launcher also runs in a desktop browser while it's being built.
import { useSyncExternalStore } from 'react';
import { shade, type CalEvent } from './logic.ts';

export type NativeApp = {
  key: string; // component, "pkg/.Class"
  label: string;
  pkg: string;
  icon: string; // URL of a PNG served by the Android side
  art: 'icon' | 'glyph' | 'banner'; // a finished icon, just its symbol (drawn on the app's colors), or TV artwork that fills the tile
  color: string; // "#rrggbb", the app's main color
  color2: string; // the other end of its gradient
  glow: string; // the color it lights the wallpaper with
  tool: number; // classroom tool order, -1 when it isn't one
  browser: boolean;
  store: boolean;
};
export type CatalogAction = 'open' | 'store' | 'download' | 'web';
export type CatalogEntry = { name: string; pkg: string; about: string; note: string; actions: CatalogAction[]; installed: string | null; downloadPage: string; web: string };
export type Snapshot = {
  apps: NativeApp[];
  homes: NativeApp[]; // other Home apps, such as the display's original launcher
  settings: NativeApp | null; // Android settings
  hasBrowser: boolean;
  storeName: string; // the one app store's name, or "" when there are none or several
  hasMarket: boolean;
  hasPlayServices: boolean;
  catalog: CatalogEntry[];
  version: string;
  device: string; // maker, model, Android version, screen
};
export type HomeStatus = { alias: boolean; isDefault: boolean };
export type InputSource = { id: string; name: string; live: boolean };
export type SystemInfo = {
  network: 'wifi' | 'ethernet' | 'none';
  networkName: string;
  ip: string;
  volume: number; // 0..1, or -1 when the display doesn't let apps change it
  inputs: InputSource[]; // HDMI and the like
  screenShare: string; // the app that receives AirPlay and casting, or ""
  quality: string; // auto | fast | balanced | sharp
  still: string; // what the page is drawn at when nothing moves, such as "3840 × 2160"
  drawn: string; // and while something does
  memoryFree: number; // MB
  memoryTotal: number;
  uptimeHours: number;
};
export type CalendarSource = { id: string; name: string; kind: 'link' | 'icloud'; color: string; on: boolean; account: string; lastSync: number; error: string };
export type CalendarState = { sources: CalendarSource[]; events: CalEvent[]; syncing: boolean };
export type LinkDevice = { id: string; name: string; lastSeen: number };
export type LinkState = {
  on: boolean;
  name: string; // what this display calls itself
  over: boolean; // may come to the front while another app is open
  url: string; // the page's address, with the pairing secret after the #
  error: string;
  pending: { id: string; name: string; code: string } | null; // waiting for someone here to say yes
  devices: LinkDevice[];
};
export type Photo = { id: string; url: string; thumb: string; added: number };

type Bridge = {
  snapshot(): string;
  launch(key: string, x: number, y: number, w: number, h: number): boolean;
  openUrl(url: string): string; // ok | offline | none
  webSearch(q: string): string;
  openStore(pkg: string): boolean;
  appInfo(pkg: string): void;
  openWebApp(app: string): void;
  homeStatus(): string;
  useAsHome(): void;
  chooseHome(): void;
  stopUsingAsHome(): void;
  openClassic(): void;
  inflyDecode(code: string): string;
  legacy(): string;
  ready(): void;
  system(): string;
  openNetwork(): void;
  setVolume(level: number): void;
  openInput(id: string): boolean;
  openInputMenu(): boolean;
  openScreenShare(): boolean;
  setQuality(quality: string): void;
  calendar(): string;
  addCalendar(name: string, url: string, color: string): string; // "" or what's wrong
  editCalendar(id: string, name: string, color: string, on: boolean): void;
  removeCalendar(id: string): void;
  signInICloud(): void;
  syncCalendars(): void;
  link(): string;
  setLink(on: boolean): void;
  changeOver(): boolean;
  renameDisplay(name: string): void;
  answerDevice(id: string, yes: boolean): void;
  forgetDevice(id: string): void;
  photos(): string;
  deletePhoto(id: string): void;
};

const host = (window as unknown as { ClassroomHome?: Bridge }).ClassroomHome;
export const isNative = !!host;

// Sample data for the browser preview; the display never uses it.
const at = (h: number, m: number, day = 0) => new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() + day, h, m).getTime();
const mock = {
  system: {
    network: 'wifi', networkName: '', ip: '192.168.0.21', volume: 0.45, screenShare: 'EShare', quality: 'auto', still: '3840 × 2160', drawn: '1920 × 1080', memoryFree: 1900, memoryTotal: 3900, uptimeHours: 30,
    inputs: [{ id: 'hdmi1', name: 'HDMI 1', live: true }, { id: 'hdmi2', name: 'HDMI 2', live: false }, { id: 'hdmi3', name: 'HDMI 3', live: true }],
  } as SystemInfo,
  calendar: {
    syncing: false,
    sources: [{ id: 'c1', name: 'School', kind: 'link', color: '#0a84ff', on: true, account: '', lastSync: Date.now(), error: '' }],
    events: [
      { id: 'e1', title: 'Spirit Week', start: at(0, 0), end: at(0, 0, 1), allDay: true, location: '', color: '#30d158', calendar: 'School' },
      { id: 'e2', title: 'Period 3 · Biology', start: at(10, 5), end: at(10, 55), allDay: false, location: 'Room 204', color: '#0a84ff', calendar: 'School' },
      { id: 'e3', title: 'Faculty meeting', start: at(15, 30), end: at(16, 30), allDay: false, location: 'Library', color: '#ff9f0a', calendar: 'School' },
      { id: 'e4', title: 'Robotics club', start: at(17, 0), end: at(23, 30), allDay: false, location: 'Lab', color: '#bf5af2', calendar: 'School' },
      { id: 'e5', title: 'Field trip', start: at(9, 0, 1), end: at(14, 0, 1), allDay: false, location: 'Science Museum', color: '#0a84ff', calendar: 'School' },
    ],
  } as CalendarState,
  link: { on: false, name: 'Room 204', over: false, url: '', error: '', pending: null, devices: [{ id: 'd1', name: 'iPhone', lastSeen: Date.now() }] } as LinkState,
  photos: [] as Photo[],
};

// ---- Messages (a glass toast at the bottom) ---------------------------------------------------

let message = '';
let messageTimer = 0;
const messageListeners = new Set<() => void>();
export function toast(text: string): void {
  message = text;
  window.clearTimeout(messageTimer);
  messageTimer = window.setTimeout(() => {
    message = '';
    messageListeners.forEach((l) => l());
  }, 4200);
  messageListeners.forEach((l) => l());
}
export const useToast = () => useSyncExternalStore((l) => { messageListeners.add(l); return () => { messageListeners.delete(l); }; }, () => message);

// ---- What the Android side knows ------------------------------------------------------------------
// Each reads JSON now and again whenever Android sends its event. The last good value is kept.

function feed<T>(event: string, read: () => string, first: T) {
  let value = first;
  const subs = new Set<() => void>();
  const load = () => {
    try {
      const raw = read();
      if (!raw) return; // not ready yet; Android signals when it is
      value = JSON.parse(raw) as T;
      subs.forEach((l) => l());
    } catch {
      // keep the last good value
    }
  };
  window.addEventListener(event, load);
  load();
  const subscribe = (l: () => void) => { subs.add(l); return () => { subs.delete(l); }; };
  return { load, get: () => value, use: () => useSyncExternalStore(subscribe, () => value) };
}

const snapshots = feed<Snapshot | null>('native-snapshot', () => (host ? host.snapshot() : JSON.stringify(mockSnapshot())), null);
export const useSnapshot = snapshots.use;
const systems = feed<SystemInfo>('native-system', () => (host ? host.system() : JSON.stringify(mock.system)), {
  network: 'none', networkName: '', ip: '', volume: -1, inputs: [], screenShare: '', quality: 'auto', still: '', drawn: '', memoryFree: 0, memoryTotal: 0, uptimeHours: 0,
});
export const useSystem = systems.use;
export const refreshSystem = systems.load;
const calendars = feed<CalendarState>('native-calendar', () => (host ? host.calendar() : JSON.stringify(mock.calendar)), { sources: [], events: [], syncing: false });
export const useCalendars = calendars.use;
const links = feed<LinkState>('native-link', () => (host ? host.link() : JSON.stringify(mock.link)), { on: false, name: '', over: false, url: '', error: '', pending: null, devices: [] });
export const useLink = links.use;
const pictures = feed<Photo[]>('native-photos', () => (host ? host.photos() : JSON.stringify(mock.photos)), []);
export const usePhotos = pictures.use;

// ---- Actions ---------------------------------------------------------------------------------

export function launch(key: string, label: string, from?: Element | null): void {
  const r = from?.getBoundingClientRect();
  const ok = host ? host.launch(key, Math.round(r?.left ?? 0), Math.round(r?.top ?? 0), Math.round(r?.width ?? 0), Math.round(r?.height ?? 0)) : mockOpen(label);
  if (!ok) toast(`Couldn’t open ${label}.`);
}

function reportOpen(result: string, what: string) {
  if (result === 'offline') toast(`This display is offline. Connect to the internet to open ${what}.`);
  else if (result === 'none') toast('No web browser is installed on this display.');
}
export const openUrl = (url: string, label: string) => reportOpen(host ? host.openUrl(url) : (mockOpen(url), 'ok'), label);
export const webSearch = (q: string) => reportOpen(host ? host.webSearch(q) : (mockOpen(`Search: ${q}`), 'ok'), `a search for “${q}”`);
export function openStore(pkg: string, name: string): void {
  if (!(host ? host.openStore(pkg) : mockOpen(`Store page for ${name}`))) toast(`Couldn’t open the app store for ${name}.`);
}
export const appInfo = (pkg: string) => (host ? host.appInfo(pkg) : mockOpen(`App info for ${pkg}`));
export const openWebApp = (app: 'engine' | 'gradient') => (host ? host.openWebApp(app) : window.open(app === 'engine' ? './wallpapers.html' : 'about:blank', '_self'));
export const openClassic = () => (host ? host.openClassic() : mockOpen('Classic home screen'));
export const nativeReady = () => host?.ready();

export function homeStatus(): HomeStatus {
  if (!host) return { alias: false, isDefault: false };
  try {
    return JSON.parse(host.homeStatus()) as HomeStatus;
  } catch {
    return { alias: false, isDefault: false };
  }
}
export const useAsHome = () => (host ? host.useAsHome() : mockOpen('Use as Home'));
export const chooseHome = () => (host ? host.chooseHome() : mockOpen('Choose Home app'));
export const stopUsingAsHome = () => (host ? host.stopUsingAsHome() : mockOpen('Stop using as Home'));

export const openNetwork = () => (host ? host.openNetwork() : mockOpen('Wi‑Fi settings'));
export function setVolume(level: number): void {
  if (host) host.setVolume(level);
  else mock.system.volume = level;
  systems.load();
}
export function openInput(input: InputSource): void {
  if (!(host ? host.openInput(input.id) : mockOpen(input.name))) toast(`This display didn’t switch to ${input.name}.`);
}
export function openInputMenu(): void {
  if (!(host ? host.openInputMenu() : mockOpen('the display’s own input menu'))) toast('This display has no input menu that apps can open.');
}
export function openScreenShare(name: string): void {
  if (!(host ? host.openScreenShare() : mockOpen(name))) toast(`Couldn’t open ${name}.`);
}
export function setQuality(quality: string): void {
  if (host) host.setQuality(quality);
  else mock.system.quality = quality;
  systems.load();
}

export function addCalendar(name: string, url: string, color: string): string {
  if (host) return host.addCalendar(name, url, color);
  mock.calendar.sources.push({ id: `c${Date.now()}`, name, kind: 'link', color, on: true, account: '', lastSync: Date.now(), error: '' });
  calendars.load();
  return '';
}
export function editCalendar(c: CalendarSource): void {
  if (host) return host.editCalendar(c.id, c.name, c.color, c.on);
  mock.calendar.sources = mock.calendar.sources.map((x) => (x.id === c.id ? c : x));
  calendars.load();
}
export function removeCalendar(id: string): void {
  if (host) return host.removeCalendar(id);
  mock.calendar.sources = mock.calendar.sources.filter((x) => x.id !== id);
  calendars.load();
}
export const signInICloud = () => (host ? host.signInICloud() : mockOpen('the iCloud sign-in window'));
export const syncCalendars = () => host?.syncCalendars();

export function setLink(on: boolean): void {
  if (host) return host.setLink(on);
  mock.link = { ...mock.link, on, url: on ? 'http://192.168.0.21:8737/#k=PREVIEWPREVIEWPREVIEW' : '' };
  links.load();
}
export function changeOver(): void {
  if (!(host ? host.changeOver() : mockOpen('Android’s “Display over other apps” page'))) toast('This display has no page for that.');
}
export function renameDisplay(name: string): void {
  if (host) return host.renameDisplay(name);
  mock.link = { ...mock.link, name };
  links.load();
}
export const answerDevice = (id: string, yes: boolean) => host?.answerDevice(id, yes);
export function forgetDevice(id: string): void {
  if (host) return host.forgetDevice(id);
  mock.link = { ...mock.link, devices: mock.link.devices.filter((d) => d.id !== id) };
  links.load();
}
export const deletePhoto = (id: string) => host?.deletePhoto(id);

/** The old native launcher's Favorites, shortcuts and widgets, for the one-time import. */
export function legacy(): unknown {
  if (!host) return null;
  try {
    return JSON.parse(host.legacy());
  } catch {
    return null;
  }
}

/** Unpacks an Infly design code ("INFLY1:" + base64 of raw DEFLATE JSON); null when it isn't one. */
export async function decodeInfly(code: string): Promise<Record<string, unknown> | null> {
  try {
    if (host) {
      const json = host.inflyDecode(code);
      return json ? (JSON.parse(json) as Record<string, unknown>) : null;
    }
    const text = code.trim();
    if (text.indexOf('INFLY1:') !== 0 || typeof DecompressionStream === 'undefined') return null;
    const bytes = Uint8Array.from(atob(text.slice(7).replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return JSON.parse(await new Response(stream).text()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

// ---- The browser stand-in ------------------------------------------------------------------------

function mockOpen(what: string): boolean {
  toast(`Opens ${what} on the display`);
  return true;
}

/** Just the symbol: tiles draw it on the app's own colors. */
function mockIcon(glyph: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 96 96'><text x='48' y='70' font-family='Helvetica, Arial' font-size='64' font-weight='700' text-anchor='middle' fill='#fff'>${glyph}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function mockSnapshot(): Snapshot {
  const app = (label: string, pkg: string, color: string, glyph: string, tool = -1, extra: Partial<NativeApp> = {}): NativeApp => ({
    key: `${pkg}/.Main`, label, pkg, icon: mockIcon(glyph), art: 'glyph', color, color2: shade(color, -0.25), glow: color, tool, browser: false, store: false, ...extra,
  });
  const apps = [
    app('Calculator', 'com.android.calculator2', '#ff9f0a', '='),
    app('Camera', 'com.android.camera2', '#4a4a52', '◉'),
    app('Brave', 'com.brave.browser', '#fb542b', 'B', 2, { browser: true }),
    app('CapCut', 'com.lemon.lvoverseas', '#1b1b1f', '✂'),
    app('Chrome', 'com.android.chrome', '#2f7cf6', 'C', 2, { browser: true }),
    app('CleverShare', 'com.seewo.clevershare.server', '#14a3c7', '⇪', 4),
    app('CleverStore', 'com.sahara.cleverlivestore', '#1f9d55', 'S', -1, { store: true }),
    app('Clock', 'com.android.deskclock', '#30343c', '◷'),
    app('EasiNote', 'com.seewo.easinote', '#ef6b2b', '✎', 0),
    app('Files', 'com.android.documentsui', '#3b82f6', 'F', 3),
    app('Gallery', 'com.android.gallery3d', '#e2447a', '✿'),
    app('Mimio Studio', 'com.boxlight.mimiostudio', '#6d4fd8', 'M', 1),
    app('Music', 'com.android.music', '#fa2d55', '♪'),
    app('Opera', 'com.opera.browser', '#e3202a', 'O', 2, { browser: true }),
    app('TikTok', 'com.zhiliaoapp.musically', '#101014', '♪', -1, { color2: '#2b0d1d' }),
    app('VLC', 'org.videolan.vlc', '#f28a1b', '▶'),
    app('YouTube', 'com.google.android.youtube', '#ff0033', '▶', -1, { color2: '#a3001f' }),
  ];
  const actions = (pkg: string, page: string, web: string): CatalogAction[] =>
    apps.some((a) => a.pkg === pkg) ? ['open'] : (['store'] as CatalogAction[]).concat(page ? ['download'] : [], web ? ['web'] : []);
  const entry = (name: string, pkg: string, about: string, page = '', web = '', note = ''): CatalogEntry => ({
    name, pkg, about, note, actions: actions(pkg, page, web), installed: apps.find((a) => a.pkg === pkg)?.key ?? null, downloadPage: page, web,
  });
  return {
    apps,
    homes: [app('MyClass Launcher', 'com.seewo.launcher', '#2b2f3a', '⌂')],
    settings: app('Settings', 'com.android.settings', '#6b7280', '⚙'),
    hasBrowser: true,
    storeName: 'CleverStore',
    hasMarket: true,
    hasPlayServices: false,
    catalog: [
      entry('VLC', 'org.videolan.vlc', 'Plays video and music files from USB drives and network shares.', 'https://www.videolan.org/vlc/download-android.html'),
      entry('F-Droid', 'org.fdroid.fdroid', 'App store for free and open-source apps.', 'https://f-droid.org/', '', 'Android asks you to allow F-Droid to install apps the first time you use it.'),
      entry('Zoom Workplace', 'us.zoom.videomeetings', 'Video meetings and webinars.', '', 'https://app.zoom.us/wc'),
      entry('Kahoot!', 'no.mobitroll.kahoot.android', 'Game-based quizzes.', '', 'https://kahoot.it'),
      entry('ScratchJr', 'org.scratchjr.android', 'Beginner coding with picture blocks.'),
    ],
    version: 'browser preview',
    device: 'Desktop browser (sample apps)',
  };
}
