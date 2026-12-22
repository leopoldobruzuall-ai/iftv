// Everything Home can show as a tile: installed apps, the apps bundled inside Classroom Home,
// YouTube, web shortcuts, Android settings and the display's original home screen.
import { shade } from './logic.ts';
import { launch, openUrl, openWebApp, type NativeApp, type Snapshot } from './native.ts';
import type { Shortcut, TileEdit } from './state.ts';

export type Item = {
  key: string; // what the dock stores
  label: string;
  about: string; // the line under the title when it's in focus
  art: NativeApp['art'] | 'letter';
  icon?: string;
  color: string;
  color2: string;
  glow?: string; // lights the wallpaper, when that isn't color
  pkg?: string;
  web?: string; // its address, when it's a website
  pinnable: boolean;
  open: (from?: Element | null) => void;
};

const YOUTUBE_PKG = 'com.google.android.youtube';
export const YOUTUBE_URL = 'https://www.youtube.com';

const svgUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;
const ENGINE_ICON = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><g fill='none' stroke='#fff' stroke-linecap='round' stroke-width='2.600'><path d='M9 15c4-4 7-4 11 0s7 4 11 0'/><path d='M9 21c4-4 7-4 11 0s7 4 11 0' stroke-opacity='.75'/><path d='M9 27c4-4 7-4 11 0s7 4 11 0' stroke-opacity='.45'/></g></svg>");
const GRADIENT_ICON = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'><path d='M11 13h18l-9 15z' fill='none' stroke='#fff' stroke-width='3' stroke-linejoin='round'/></svg>");
const YOUTUBE_ICON = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 72 72'><rect x='13' y='20' width='46' height='32' rx='9' fill='#fff'/><path d='M31 28.500l12.500 7.500L31 43.500z' fill='#f03'/></svg>");

const MONOGRAM_COLORS = ['#2f6df0', '#6a4ce8', '#0a9582', '#d9762a', '#cc3f66', '#2489c4', '#4f8f30', '#a24cb8'];
function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
export const firstLetter = (name: string) => (name.trim() ? Array.from(name.trim())[0].toUpperCase() : '?');
const ABOUT = ['Whiteboard', 'Classroom tools', 'Web browser', 'Files', 'Screen sharing', 'Input']; // by NativeApp.tool

export const keyOf = (a: NativeApp) => (a.pkg === YOUTUBE_PKG ? 'youtube' : a.key);

export const appItem = (a: NativeApp, extra: Partial<Item> = {}): Item => ({
  key: keyOf(a), label: a.label, about: ABOUT[a.tool] ?? (a.store ? 'App store' : ''), art: a.art, icon: a.icon, color: a.color, color2: a.color2, glow: a.glow, pkg: a.pkg, pinnable: true,
  open: (from) => launch(a.key, a.label, from), ...extra,
});

const engineItem: Item = { key: 'engine', label: 'Infly Engine', about: 'Wallpapers', art: 'glyph', icon: ENGINE_ICON, color: '#5b4cf0', color2: '#1f9fc4', pinnable: true, open: () => openWebApp('engine') };
const gradientItem: Item = { key: 'gradient', label: 'Gradient', about: '', art: 'glyph', icon: GRADIENT_ICON, color: '#7a4cf0', color2: '#2f7fd8', pinnable: true, open: () => openWebApp('gradient') };
const youtubeSite: Item = { key: 'youtube', label: 'YouTube', about: 'Website', art: 'glyph', icon: YOUTUBE_ICON, color: '#ff1f45', color2: '#9c0020', web: YOUTUBE_URL, pinnable: true, open: () => openUrl(YOUTUBE_URL, 'YouTube') };

export function shortcutItem(sc: Shortcut): Item {
  const key = `web:${sc.url}`;
  if (sc.url === YOUTUBE_URL) return { ...youtubeSite, key, label: sc.name }; // for displays where the app won't run without Google's services
  const color = MONOGRAM_COLORS[hash(sc.name) % MONOGRAM_COLORS.length];
  return {
    key, label: sc.name, about: sc.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], art: 'letter', color, color2: shade(color, -0.3),
    web: sc.url, pinnable: true, open: () => openUrl(sc.url, sc.name),
  };
}

/** Android settings and the display's original home screen: kept off Home, found by search and in Settings. */
export function systemItems(s: Snapshot): Item[] {
  const list: Item[] = [];
  if (s.settings) list.push(appItem(s.settings, { key: 'settings', label: 'Display Settings', about: 'Android settings', pinnable: false, open: (from) => launch('settings', s.settings!.label, from) }));
  for (const h of s.homes) list.push(appItem(h, { key: `home:${h.key}`, about: 'The original home screen', pinnable: false, open: (from) => launch(`home:${h.key}`, h.label, from) }));
  return list;
}

/** The dock on first run: whiteboard, classroom tools and browser, YouTube, and wallpapers. */
export function defaultPinned(s: Snapshot): string[] {
  const tools = s.apps.filter((a) => a.tool >= 0).sort((a, b) => a.tool - b.tool).map(keyOf);
  return tools.slice(0, 3).concat('youtube', 'engine');
}

/** Every tile that can be found by key, in Home's order: classroom tools, other apps by name, websites, then the system. */
export function allItems(s: Snapshot, shortcuts: Shortcut[], edits: Record<string, TileEdit>): Item[] {
  const rank = (a: NativeApp) => (a.tool >= 0 ? a.tool : 99);
  const apps = s.apps.slice().sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label)).map((a) => appItem(a));
  const hasYouTube = s.apps.some((a) => a.pkg === YOUTUBE_PKG);
  return apps.concat(!hasYouTube && s.hasBrowser ? [youtubeSite] : [], [engineItem, gradientItem], s.hasBrowser ? shortcuts.map(shortcutItem) : [], systemItems(s)).map((item) => {
    const edit = edits[item.key];
    return edit ? { ...item, label: edit.name ?? item.label, color: edit.color ?? item.color, color2: edit.color ? shade(edit.color, -0.3) : item.color2, glow: edit.color ?? item.glow } : item;
  });
}
