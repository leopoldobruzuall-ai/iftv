// The wallpaper library: live auroras painted by the glass engine, ribbons and horizons rendered for
// this app, and pictures sent from an iPhone. Nothing needs the network.
import { hexRgb, type Look } from './glass.ts';
import { auroraColors } from './logic.ts';
import type { Photo } from './native.ts';

export const COLLECTIONS = [
  { id: 'aurora', title: 'Aurora', blurb: 'Soft light behind everything. “Aurora” takes the color of the app you’re on.' },
  { id: 'ribbon', title: 'Ribbons', blurb: 'Folded color, rendered for this display' },
  { id: 'horizon', title: 'Horizons', blurb: 'Mist, mountains and low sun' },
] as const;
export type CollectionId = (typeof COLLECTIONS)[number]['id'];

export type Scene = {
  id: string;
  name: string;
  collection?: CollectionId; // none for your own photos
  url?: string;
  thumb?: string;
  colors?: [string, string, string, string]; // aurora: sky, then three glows
};

const file = (map: Record<string, unknown>, name: string) => map[`./assets/wallpapers/${name}.webp`] as string;
const WALLPAPERS = import.meta.glob('./assets/wallpapers/*.webp', { eager: true, import: 'default' });
const picture = (id: string, name: string, collection: CollectionId): Scene => ({ id, name, collection, url: file(WALLPAPERS, id), thumb: file(WALLPAPERS, `${id}-s`) });

export const SCENES: Scene[] = [
  { id: 'aurora', name: 'Aurora', collection: 'aurora', colors: ['#050a18', '#0f8f98', '#1c55c8', '#7a3fd0'] },
  { id: 'aurora-north', name: 'Northern Lights', collection: 'aurora', colors: ['#03110f', '#0fa07a', '#1a7fa8', '#4a55d0'] },
  { id: 'aurora-violet', name: 'Violet Hour', collection: 'aurora', colors: ['#0d0618', '#c0407f', '#6a35c8', '#3352d8'] },
  { id: 'aurora-ember', name: 'Ember', collection: 'aurora', colors: ['#140504', '#c22a48', '#b8341c', '#d07a22'] },
  { id: 'aurora-slate', name: 'Slate', collection: 'aurora', colors: ['#07090d', '#3c4a60', '#2c3646', '#54607a'] },
  picture('dusk', 'Dusk', 'ribbon'),
  picture('tide', 'Tide', 'ribbon'),
  picture('fern', 'Fern', 'ribbon'),
  picture('ember', 'Flame', 'ribbon'),
  picture('graphite', 'Graphite', 'ribbon'),
  picture('mist', 'Mist', 'ribbon'),
  picture('dawn', 'First Light', 'horizon'),
  picture('glacier', 'Glacier', 'horizon'),
  picture('canyon', 'Canyon', 'horizon'),
  picture('moon', 'Moonrise', 'horizon'),
];
const BY_ID = new Map(SCENES.map((s) => [s.id, s] as const));

/** Photos sent from an iPhone are wallpapers too, as "mine:<photo id>". */
export function sceneById(id: string, photos: Photo[] = []): Scene {
  const mine = id.indexOf('mine:') === 0 ? photos.find((p) => `mine:${p.id}` === id) : undefined;
  return mine ? { id, name: 'My photo', url: mine.url, thumb: mine.thumb } : BY_ID.get(id) ?? SCENES[0];
}

/** What the glass engine should paint. Only the plain Aurora follows the app in focus. */
export function lookFor(scene: Scene, appColor: string | null): Look {
  if (scene.url) return { url: scene.url };
  const c = scene.id === 'aurora' && appColor ? auroraColors(appColor) : scene.colors!;
  return { base: hexRgb(c[0]), glows: [hexRgb(c[1]), hexRgb(c[2]), hexRgb(c[3])] };
}

/** The same scene as a CSS background, for thumbnails and for displays without WebGL. */
export function sceneCss(scene: Scene, full = false): string {
  if (scene.url) return `center / cover no-repeat url("${full ? scene.url : scene.thumb ?? scene.url}")`;
  const [sky, a, b, c] = scene.colors!;
  return `radial-gradient(60% 46% at 18% 14%, ${a}, transparent), radial-gradient(70% 50% at 52% 30%, ${b}, transparent), radial-gradient(56% 50% at 88% 20%, ${c}, transparent), linear-gradient(${sky}, ${sky})`;
}
