// Draws a widget designed in Infly (iPhone) from its design JSON: clock, text, countdown or photo,
// with the design's colors, font, weight, text size, position, padding, sheen, frame and shadow.
// The same rules as Classroom Home's native InflyWidgetView. Photos stay on the iPhone, so only
// Infly's bundled sample photos can be shown.
import type { CSSProperties } from 'react';
import bloom from './assets/photos/sample-bloom.jpg';
import dune from './assets/photos/sample-dune.jpg';
import ridge from './assets/photos/sample-ridge.jpg';
import tide from './assets/photos/sample-tide.jpg';
import { formatTime, zoneTime } from './logic.ts';
import { useNow } from './Stage.tsx';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

const SAMPLES: Record<string, string> = { 'sample-bloom': bloom, 'sample-dune': dune, 'sample-ridge': ridge, 'sample-tide': tide };
const APPLE_EPOCH_MS = 978_307_200_000; // Swift's JSONEncoder writes dates as seconds since 2001-01-01
const INK: Rgba = [28, 28, 30, 1];
type Rgba = [number, number, number, number];

function rgba(v: unknown): Rgba {
  const o = obj(v);
  const c = (k: string, f = 0) => Math.round(Math.min(1, Math.max(0, num(o[k], f))) * 255);
  return Object.keys(o).length ? [c('red'), c('green'), c('blue'), c('opacity', 1) / 255] : INK;
}
const css = (c: Rgba) => `rgba(${c[0]},${c[1]},${c[2]},${c[3]})`;

function backgroundColors(bg: Obj): Rgba[] {
  const list = Array.isArray(bg.colors) ? bg.colors : [];
  const color = (i: number) => (list.length ? rgba(list[Math.min(i, list.length - 1)]) : INK);
  switch (str(bg.fill, 'automatic')) {
    case 'solid': return [color(0)];
    case 'gradient': return [color(0), color(1)];
    case 'aurora': return [color(0), color(1), color(2)];
    case 'photo': return [[42, 42, 42, 1]];
    default: return [INK]; // "automatic" is near-black in dark mode, which the board always uses
  }
}

/** Infly's rule: white or ink, whichever has the better worst-case contrast over the background. */
function autoText(colors: Rgba[]): string {
  const lum = (c: Rgba) => {
    const lin = (v: number) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  };
  const worst = (t: Rgba) => Math.min(...colors.map((bg) => (Math.max(lum(t), lum(bg)) + 0.05) / (Math.min(lum(t), lum(bg)) + 0.05)));
  return worst([255, 255, 255, 1]) >= worst(INK) ? '#fff' : css(INK);
}

type Line = { text: string; size: number; bold?: boolean; alpha?: number; fit?: boolean };

function daysUntil(appleSeconds: number, now: Date): number {
  const target = new Date(appleSeconds * 1000 + APPLE_EPOCH_MS);
  const a = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const b = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((a - b) / 86_400_000);
}
const phrase = (d: number) => (d === 0 ? 'is today' : d === 1 ? 'is tomorrow' : d === -1 ? 'was yesterday' : d > 1 ? `in ${d} days` : `was ${-d} days ago`);
const caption = (d: number, title: string) => (d === 0 ? title : d > 0 ? `${d === 1 ? 'day' : 'days'} until ${title}` : `${d === -1 ? 'day' : 'days'} since ${title}`);

function lines(design: Obj, now: Date, hasPhoto: boolean): Line[] {
  switch (str(design.kind)) {
    case 'clock': {
      const c = obj(design.clock);
      const t = str(c.timeZoneID) ? zoneTime(now, str(c.timeZoneID)) : null;
      const h = t ? t.h : now.getHours();
      const m = t ? t.m : now.getMinutes();
      const time = formatTime(new Date(2000, 0, 1, h, m), false);
      const layout = str(c.layout);
      const out: Line[] = [];
      if (str(c.label)) out.push({ text: str(c.label).toUpperCase(), size: 0.075, alpha: 0.78 });
      if (layout === 'stacked') time.split(':').forEach((part) => out.push({ text: part, size: 0.3, bold: true, fit: true }));
      else out.push({ text: time, size: layout === 'minimal' ? 0.36 : 0.3, bold: true, fit: true });
      if (c.showsDate !== false && layout !== 'minimal') out.push({ text: now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' }), size: 0.085, alpha: 0.84 });
      if (layout === 'dayProgress') out.push({ text: `${Math.floor(((h * 60 + m) * 100) / 1440)}% of the day`, size: 0.075, alpha: 0.75 });
      return out;
    }
    case 'text': {
      const t = obj(design.text);
      const layout = str(t.layout);
      const out: Line[] = [];
      if (layout === 'note') out.push({ text: 'NOTE', size: 0.07, bold: true, alpha: 0.75 });
      out.push({ text: layout === 'quote' ? `“${str(t.text)}”` : str(t.text), size: layout === 'headline' ? 0.16 : 0.12, bold: layout === 'headline' });
      if (str(t.detail)) out.push({ text: layout === 'quote' ? `— ${str(t.detail)}` : str(t.detail), size: 0.075, alpha: 0.8 });
      return out;
    }
    case 'countdown': {
      const c = obj(design.countdown);
      const title = str(c.title, 'Big Day');
      const days = daysUntil(num(c.date, 0), now);
      if (str(c.layout) === 'sentence') return [{ text: title, size: 0.13, bold: true }, { text: phrase(days), size: 0.09, alpha: 0.86 }];
      return [{ text: String(Math.abs(days)), size: str(c.layout) === 'ring' ? 0.22 : 0.34, bold: true, fit: true }, { text: caption(days, title), size: 0.075, alpha: 0.86 }];
    }
    case 'photo': {
      const p = obj(design.photo);
      const out: Line[] = [];
      if (str(p.caption)) out.push({ text: str(p.caption), size: 0.09, bold: true });
      if (p.showsDate) out.push({ text: now.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }), size: 0.07, alpha: 0.84 });
      if (!hasPhoto) out.push({ text: 'The photo stays on the iPhone', size: 0.065, alpha: 0.67 });
      return out;
    }
    default:
      return [{ text: str(design.name, 'Infly'), size: 0.1, bold: true }];
  }
}

const WEIGHTS: Record<string, number> = { thin: 100, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800, black: 900 };
const FONTS: Record<string, string> = {
  serif: 'Georgia, "Noto Serif", serif',
  mono: 'ui-monospace, "SF Mono", Menlo, "Roboto Mono", monospace',
  narrow: '"Roboto Condensed", "Arial Narrow", sans-serif-condensed, sans-serif',
};

export function InflyDesign({ design }: { design: Obj }) {
  const now = useNow(20_000);
  const style = obj(design.style);
  const bg = obj(style.background);
  const kind = str(design.kind);
  const photoInfo = obj(design.photo);
  const photo = kind === 'photo' || str(bg.fill) === 'photo' ? SAMPLES[str(photoInfo.imageName).replace(/\.jpg$/, '')] : undefined;
  const colors = backgroundColors(bg);

  let background: string;
  if (photo) background = `url(${photo}) ${num(photoInfo.focusX, 0.5) * 100}% ${num(photoInfo.focusY, 0.5) * 100}% / cover no-repeat`;
  else if (colors.length === 1) background = css(colors[0]);
  else {
    const angle = num(bg.angle, 135);
    background = `linear-gradient(${angle}deg, ${css(colors[0])}, ${css(colors[1])})`;
    if (colors.length > 2) background = `radial-gradient(75% 75% at 85% 90%, ${css(colors[2])}, rgba(${colors[2].slice(0, 3).join(',')},0)), ${background}`;
  }
  const color = style.textColor ? css(rgba(style.textColor)) : photo ? '#fff' : autoText(colors);
  const scale = num(style.textScale, 1);
  const position = str(style.position, 'center');
  const vertical = position.indexOf('top') === 0 ? 'flex-start' : position.indexOf('bottom') === 0 ? 'flex-end' : 'center';
  const leading = /leading$/i.test(position);
  const trailing = /trailing$/i.test(position);
  const weight = WEIGHTS[str(style.weight)] ?? 600;
  const ring = kind === 'countdown' && str(obj(design.countdown).layout) === 'ring';
  let progress = 1;
  if (ring) {
    const c = obj(design.countdown);
    const start = num(c.start, 0);
    const end = num(c.date, 0);
    const t = (now.getTime() - APPLE_EPOCH_MS) / 1000;
    progress = end > start ? Math.min(1, Math.max(0, (t - start) / (end - start))) : 1;
  }
  const box: CSSProperties = {
    background, color,
    justifyContent: vertical,
    alignItems: leading ? 'flex-start' : trailing ? 'flex-end' : 'center',
    textAlign: leading ? 'left' : trailing ? 'right' : 'center',
    padding: `calc(var(--base) * ${num(style.padding, 16) / 158})`,
    fontFamily: FONTS[str(style.font)],
    letterSpacing: str(style.font) === 'wide' ? '0.08em' : undefined,
    textShadow: style.showsShadow ? '0 1px 3px rgba(0,0,0,0.4)' : undefined,
  };
  return (
    <div className={`infly ${style.showsFrame ? 'infly--frame' : ''}`} style={box}>
      {photo && str(photoInfo.filter) === 'mono' && <div className="infly__mono" style={{ backgroundImage: `url(${photo})` }} />}
      {photo && <div className="infly__shade" style={{ opacity: num(photoInfo.shade, 0.3) / 0.3 }} />}
      {style.showsSheen ? <div className="infly__sheen" /> : null}
      {ring && (
        <svg className="infly__ring" viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" strokeOpacity="0.24" strokeWidth="5.8" />
          <circle cx="50" cy="50" r="36" fill="none" stroke="currentColor" strokeWidth="5.8" strokeLinecap="round" strokeDasharray={`${226.2 * progress} 226.2`} transform="rotate(-90 50 50)" />
        </svg>
      )}
      {lines(design, now, !!photo).map((l, i) => (
        <p key={i} className={l.fit ? 'infly__fit' : 'infly__line'} style={{
          fontSize: `calc(var(--base) * ${l.size * scale})`,
          fontWeight: l.bold ? Math.max(weight, 500) : Math.min(weight, 500),
          opacity: l.alpha ?? 1,
          marginTop: i ? `calc(var(--base) * ${num(style.spacing, 4) / 158})` : 0,
        }}>{l.text}</p>
      ))}
    </div>
  );
}
