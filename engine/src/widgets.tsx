// Classroom Home's widgets, drawn after Apple's: Clock, Calendar, Up Next, Reminders, World Clock,
// Countdown and Timer, Photos, Digital Clock, Notes, Announcement and Infly designs. Plus the
// iOS-style widget gallery and the Edit Widget sheet.
import { useEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from 'react';
import './widgets.css';
import { useDay } from './calendar.ts';
import { Icon } from './icons.tsx';
import { InflyDesign } from './infly.tsx';
import { countdown, formatDuration, formatTime, monthGrid, zoneTime, type DayItem } from './logic.ts';
import { decodeInfly, usePhotos } from './native.ts';
import { sceneById } from './scenes.ts';
import { useNow } from './Stage.tsx';
import {
  ACCENTS, EXAMPLE_MESSAGES, LOOKS, PHOTOS, SAMPLE_AGENDA, WIDGET_KINDS, blankWidget,
  type Widget, type WidgetKind, type WidgetSize,
} from './state.ts';
import { update } from './store.ts';
import { Group, Row, Segmented, Sheet, Swatches, Switch } from './ui.tsx';

export const KIND_INFO: Record<WidgetKind, { name: string; blurb: string; sizes: WidgetSize[] }> = {
  analog: { name: 'Clock', blurb: 'An analog clock for the room, or for another city', sizes: ['s', 'l'] },
  calendar: { name: 'Calendar', blurb: 'Today’s date, the month, and what’s next', sizes: ['s', 'm', 'l'] },
  agenda: { name: 'Up Next', blurb: 'Your calendars and today’s plan, with what’s on now', sizes: ['m', 'l'] },
  reminders: { name: 'Reminders', blurb: 'A checklist you can tick off on the board', sizes: ['s', 'm', 'l'] },
  worldclock: { name: 'World Clock', blurb: 'The time in other cities', sizes: ['s', 'm', 'l'] },
  countdown: { name: 'Countdown & Timer', blurb: 'Days until an event, or a class timer', sizes: ['s', 'm'] },
  photos: { name: 'Photos', blurb: 'A featured photo that changes through the day', sizes: ['s', 'm', 'l'] },
  clock: { name: 'Digital Clock', blurb: 'The time and date in large type', sizes: ['s', 'm', 'l'] },
  note: { name: 'Notes', blurb: 'A short note for the class', sizes: ['s', 'm', 'l'] },
  announcement: { name: 'Announcement', blurb: 'A headline and a message for the room', sizes: ['m', 'l'] },
  infly: { name: 'Infly', blurb: 'A widget you designed in Infly on iPhone', sizes: ['s', 'm'] },
};
const SIZE_NAMES = { s: 'Small', m: 'Medium', l: 'Large' } as const;
const LOOK_NAMES = { glass: 'Glass', tinted: 'Tinted', solid: 'Solid' } as const;
const HORIZONS = ['dawn', 'glacier', 'canyon', 'moon'] as const;
const PHOTO_NAMES = { cycle: 'Changes through the day', mine: 'My photos', dawn: 'First Light', glacier: 'Glacier', canyon: 'Canyon', moon: 'Moonrise' } as const;

export const ZONES: [string, string][] = [
  ['Pacific/Honolulu', 'Honolulu'], ['America/Anchorage', 'Anchorage'], ['America/Los_Angeles', 'Los Angeles'],
  ['America/Denver', 'Denver'], ['America/Chicago', 'Chicago'], ['America/Mexico_City', 'Mexico City'],
  ['America/New_York', 'New York'], ['America/Bogota', 'Bogotá'], ['America/Caracas', 'Caracas'],
  ['America/Sao_Paulo', 'São Paulo'], ['Europe/London', 'London'], ['Europe/Madrid', 'Madrid'],
  ['Europe/Paris', 'Paris'], ['Africa/Lagos', 'Lagos'], ['Africa/Cairo', 'Cairo'], ['Asia/Dubai', 'Dubai'],
  ['Asia/Kolkata', 'Mumbai'], ['Asia/Shanghai', 'Beijing'], ['Asia/Seoul', 'Seoul'], ['Asia/Tokyo', 'Tokyo'],
  ['Australia/Sydney', 'Sydney'], ['Pacific/Auckland', 'Auckland'],
];
export const cityName = (zone: string) => ZONES.find((z) => z[0] === zone)?.[1] ?? zone.split('/').pop()!.replace(/_/g, ' ');

// ---- The widget ------------------------------------------------------------------------------

/** `glass` is for widgets on the wallpaper; inside a sheet they sit on a plain fill, since glass never stacks. */
export function WidgetCard({ widget, interactive = true, glass }: { widget: Widget; interactive?: boolean; glass?: 'page' | 'standby' }) {
  const info = KIND_INFO[widget.kind];
  const clear = widget.kind !== 'photos' && widget.kind !== 'infly' && widget.look !== 'solid';
  return (
    <article
      className={`widget ${glass && clear ? 'lg' : ''} size-${widget.size} look-${widget.look} kind-${widget.kind}`}
      data-mat="card"
      data-layer={glass}
      style={{ '--accent': ACCENTS[widget.accent] } as CSSProperties}
      aria-label={`${info.name}${widget.title && widget.title !== info.name ? `: ${widget.title}` : ''}`}
    >
      <Body widget={widget} interactive={interactive} />
    </article>
  );
}

function Body({ widget, interactive }: { widget: Widget; interactive: boolean }) {
  switch (widget.kind) {
    case 'analog': return <AnalogBody widget={widget} />;
    case 'calendar': return <CalendarBody widget={widget} />;
    case 'agenda': return <AgendaBody widget={widget} />;
    case 'reminders': return <RemindersBody widget={widget} interactive={interactive} />;
    case 'worldclock': return <WorldClockBody widget={widget} />;
    case 'countdown': return widget.mode === 'timer' ? <TimerBody widget={widget} interactive={interactive} /> : <CountdownBody widget={widget} />;
    case 'photos': return <PhotosBody widget={widget} />;
    case 'clock': return <ClockBody widget={widget} />;
    case 'note': return <NoteBody widget={widget} />;
    case 'announcement': return <AnnouncementBody widget={widget} />;
    case 'infly': return <InflyBody widget={widget} />;
  }
}

const NUMERALS = Array.from({ length: 12 }, (_, i) => {
  const a = ((i + 1) * Math.PI) / 6;
  return { n: i + 1, x: 50 + 37 * Math.sin(a), y: 50 - 37 * Math.cos(a) + 4.3 };
});

/** An Apple-style clock face: numerals, white hands, an orange second hand. */
export function Face({ h, m, s, label = '', light = false, seconds = true }: { h: number; m: number; s?: number; label?: string; light?: boolean; seconds?: boolean }) {
  return (
    <svg className={`face ${light ? 'face--light' : ''}`} viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="50" cy="50" r="49.5" className="face__dial" />
      {NUMERALS.map((p) => <text key={p.n} x={p.x} y={p.y} className="face__num">{p.n}</text>)}
      {label && <text x="50" y="33" className="face__label">{label}</text>}
      <line x1="50" y1="50" x2="50" y2="28" className="face__hour" transform={`rotate(${(h % 12) * 30 + m * 0.5} 50 50)`} />
      <line x1="50" y1="50" x2="50" y2="14" className="face__minute" transform={`rotate(${m * 6 + (s ?? 0) * 0.1} 50 50)`} />
      <circle cx="50" cy="50" r="2.8" className="face__hub" />
      {seconds && s !== undefined && (
        <g transform={`rotate(${s * 6} 50 50)`}>
          <line x1="50" y1="60" x2="50" y2="9" className="face__second" />
          <circle cx="50" cy="50" r="1.9" className="face__second" />
        </g>
      )}
    </svg>
  );
}

function AnalogBody({ widget }: { widget: Widget }) {
  const now = useNow(1000);
  const t = widget.zones[0] ? zoneTime(now, widget.zones[0]) : null;
  const label = (widget.zones[0] ? cityName(widget.zones[0]) : widget.title).slice(0, 11).toUpperCase();
  return (
    <div className="analog">
      <Face h={t ? t.h : now.getHours()} m={t ? t.m : now.getMinutes()} s={t ? t.s : now.getSeconds()} label={label} />
    </div>
  );
}

function MonthGrid({ now, title = false }: { now: Date; title?: boolean }) {
  const rows = monthGrid(now.getFullYear(), now.getMonth());
  return (
    <div className="month">
      {title && <p className="month__name">{now.toLocaleDateString(undefined, { month: 'long' })}</p>}
      <div className="month__grid">
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <span key={`d${i}`} className="month__dow">{d}</span>)}
        {rows.reduce<number[]>((all, r) => all.concat(r), []).map((d, i) => (
          <span key={i} className={d === now.getDate() ? 'is-today' : d === 0 ? 'is-blank' : ''}>{d || ''}</span>
        ))}
      </div>
    </div>
  );
}

function EventLine({ item }: { item: DayItem }) {
  return <p className="cal__event" style={{ borderColor: item.color }}><b>{item.title}</b><span>{item.now ? 'Now' : item.time}{item.detail && ` · ${item.detail}`}</span></p>;
}

function CalendarBody({ widget }: { widget: Widget }) {
  const now = useNow(60_000);
  const next = useDay(now).filter((e) => !e.past);
  const day = (
    <div className="cal__today">
      <p className="cal__weekday">{now.toLocaleDateString(undefined, { weekday: 'long' })}</p>
      <p className="cal__day">{now.getDate()}</p>
      <div className="cal__events">{next.length ? next.slice(0, widget.size === 's' ? 1 : 2).map((e) => <EventLine key={e.id} item={e} />) : <p className="cal__none">No more events today</p>}</div>
    </div>
  );
  if (widget.size === 's') return day;
  if (widget.size === 'm') return <div className="cal cal--m">{day}<MonthGrid now={now} title /></div>;
  return (
    <div className="cal cal--l">
      <MonthGrid now={now} title />
      <div className="cal__events">{next.length ? next.slice(0, 3).map((e) => <EventLine key={e.id} item={e} />) : <p className="cal__none">No more events today</p>}</div>
    </div>
  );
}

/** What's left of the day, then tomorrow when there's room. Also Standby's agenda. */
export function DayList({ max }: { max: number }) {
  const now = useNow(30_000);
  const today = useDay(now).filter((e) => !e.past);
  const tomorrow = useDay(now, 1);
  const line = (e: DayItem) => (
    <li key={e.id} className={e.now ? 'is-now' : ''} style={{ '--c': e.color } as CSSProperties}>
      <b>{e.title}</b><span>{e.now ? 'Now' : e.time}{e.detail && ` · ${e.detail}`}</span>
    </li>
  );
  const later = tomorrow.slice(0, Math.max(0, max - Math.max(1, today.length) - 1));
  return (
    <ol className="day">
      {today.slice(0, max).map(line)}
      {today.length === 0 && <li className="day__none">Nothing else today</li>}
      {later.length > 0 && <li className="day__head">Tomorrow</li>}
      {later.map(line)}
    </ol>
  );
}

function AgendaBody({ widget }: { widget: Widget }) {
  const now = useNow(60_000);
  return (
    <>
      <p className="w-head"><span>{widget.title || 'Up Next'}</span><small>{now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</small></p>
      <DayList max={widget.size === 'l' ? 7 : 2} />
    </>
  );
}

const setWidget = (id: string, change: (w: Widget) => Widget) =>
  update((s) => ({ ...s, widgets: s.widgets.map((w) => (w.id === id ? change(w) : w)) }));

function RemindersBody({ widget, interactive }: { widget: Widget; interactive: boolean }) {
  const open = widget.items.filter((it) => !it.done).length;
  const max = widget.size === 'l' ? 9 : widget.size === 'm' ? 3 : 2;
  const list = widget.items.map((it, i) => ({ it, i })).sort((a, b) => Number(a.it.done) - Number(b.it.done)).slice(0, max);
  const toggle = (i: number) => setWidget(widget.id, (w) => ({ ...w, items: w.items.map((it, j) => (j === i ? { ...it, done: !it.done } : it)) }));
  return (
    <>
      <div className="rem__head">
        <span className="rem__icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><circle cx="5" cy="7" r="1.8" /><circle cx="5" cy="12" r="1.8" /><circle cx="5" cy="17" r="1.8" /><path d="M9.5 7h10M9.5 12h10M9.5 17h10" /></svg>
        </span>
        {widget.size !== 's' && <span className="rem__title">{widget.title || 'Reminders'}</span>}
        <span className="rem__count" aria-label={`${open} to do`}>{open}</span>
      </div>
      {widget.size === 's' && <p className="rem__title">{widget.title || 'Reminders'}</p>}
      {widget.items.length === 0 && <p className="w-sub">Add items in Edit Widget.</p>}
      <ul className="rem__list">
        {list.map(({ it, i }) => (
          <li key={i} className={it.done ? 'is-done' : ''}>
            <button type="button" className="rem__check" aria-pressed={it.done} aria-label={`${it.done ? 'Mark not done' : 'Mark done'}: ${it.text}`} tabIndex={interactive ? 0 : -1} onClick={interactive ? () => toggle(i) : undefined} />
            <span>{it.text}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function zoneCaption(day: number, offset: number) {
  return `${day === 0 ? 'Today' : day > 0 ? 'Tomorrow' : 'Yesterday'}, ${offset >= 0 ? '+' : ''}${offset}HRS`;
}

function WorldClockBody({ widget }: { widget: Widget }) {
  const now = useNow(widget.size === 's' ? 1000 : 20_000);
  const zones = (widget.zones.length ? widget.zones : ['Europe/London']).map((z) => ({ z, t: zoneTime(now, z) })).filter((x) => x.t);
  if (widget.size === 's') {
    const { z, t } = zones[0];
    return (
      <div className="world world--s">
        <Face h={t!.h} m={t!.m} s={t!.s} light={t!.h >= 6 && t!.h < 18} label={cityName(z).slice(0, 11).toUpperCase()} />
      </div>
    );
  }
  if (widget.size === 'm') {
    return (
      <div className="world world--m">
        {zones.slice(0, 4).map(({ z, t }) => (
          <div key={z} className="world__city">
            <Face h={t!.h} m={t!.m} light={t!.h >= 6 && t!.h < 18} seconds={false} />
            <p>{cityName(z)}</p>
            <small>{zoneCaption(t!.day, t!.offset)}</small>
          </div>
        ))}
      </div>
    );
  }
  return (
    <>
      <p className="w-head"><span>{widget.title || 'World Clock'}</span></p>
      <ul className="world world--l">
        {zones.slice(0, 4).map(({ z, t }) => (
          <li key={z}>
            <Face h={t!.h} m={t!.m} light={t!.h >= 6 && t!.h < 18} seconds={false} />
            <span><strong>{cityName(z)}</strong><small>{zoneCaption(t!.day, t!.offset)}</small></span>
            <span className="world__time">{formatTime(new Date(2000, 0, 1, t!.h, t!.m), widget.hour24)}<small>{widget.hour24 ? '' : t!.h < 12 ? 'AM' : 'PM'}</small></span>
          </li>
        ))}
      </ul>
    </>
  );
}

function CountdownBody({ widget }: { widget: Widget }) {
  const target = new Date(widget.until).getTime();
  const close = target > Date.now() && target - Date.now() < 86_400_000;
  const now = useNow(close ? 1000 : 60_000);
  const left = countdown(target, now.getTime());
  return (
    <div className="count">
      <p className="w-eyebrow">{widget.title || 'Countdown'}</p>
      <p className="w-big">{left.value}</p>
      <p className="w-sub">{left.unit}</p>
      {widget.size === 'm' && <p className="count__date">{new Date(widget.until).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p>}
    </div>
  );
}

const RING = 2 * Math.PI * 42;

function TimerBody({ widget, interactive }: { widget: Widget; interactive: boolean }) {
  const total = widget.minutes * 60_000;
  const [endsAt, setEndsAt] = useState(0); // set while running
  const [left, setLeft] = useState(total);
  const now = useNow(endsAt ? 250 : 60_000);
  const remaining = endsAt ? Math.max(0, endsAt - now.getTime()) : left;
  const done = endsAt > 0 && remaining === 0;
  useEffect(() => setLeft(total), [total]);
  const toggle = () => {
    if (endsAt && !done) {
      setLeft(remaining);
      setEndsAt(0);
    } else setEndsAt(Date.now() + (left > 0 && !done ? left : total));
  };
  const reset = () => {
    setEndsAt(0);
    setLeft(total);
  };
  const running = endsAt > 0 && !done;
  return (
    <div className={`timer ${done ? 'is-done' : ''}`}>
      <div className="timer__ring">
        <svg viewBox="0 0 100 100" aria-hidden="true">
          <circle cx="50" cy="50" r="42" className="ring__track" />
          <circle cx="50" cy="50" r="42" className="ring__bar" strokeDasharray={`${RING} ${RING}`} strokeDashoffset={RING * (1 - remaining / total)} transform="rotate(-90 50 50)" />
        </svg>
        <p className="timer__time" role="timer" aria-live="off">{done ? 'Done' : formatDuration(remaining)}</p>
      </div>
      <div className="timer__side">
        <p className="w-eyebrow">{widget.title || 'Class timer'}</p>
        {interactive && (
          <div className="timer__buttons">
            <button type="button" className="round-btn round-btn--accent" aria-label={running ? 'Pause timer' : 'Start timer'} onClick={toggle}><Icon name={running ? 'pause' : 'play'} /></button>
            <button type="button" className="round-btn" aria-label="Reset timer" onClick={reset}><Icon name="reset" /></button>
          </div>
        )}
      </div>
    </div>
  );
}

/** Photos sent from a phone, or the horizons until there are any; a new one every few minutes. */
export function usePhotoOfNow(choice: Widget['photo'], everyMin: number): string {
  const now = useNow(60_000);
  const mine = usePhotos().map((p) => p.url);
  if (choice !== 'cycle' && choice !== 'mine') return sceneById(choice).url!;
  const list = mine.length ? mine : HORIZONS.map((id) => sceneById(id).url!);
  return list[Math.floor(now.getTime() / (everyMin * 60_000)) % list.length];
}

function PhotosBody({ widget }: { widget: Widget }) {
  const now = useNow(600_000);
  const src = usePhotoOfNow(widget.photo, 30);
  return (
    <>
      <img className="photo__img" src={src} alt="" draggable={false} />
      <div className="photo__caption">
        <p>{widget.title || 'Featured Photo'}</p>
        <small>{now.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</small>
      </div>
    </>
  );
}

function ClockBody({ widget }: { widget: Widget }) {
  const now = useNow(1000);
  return (
    <div className="digital">
      <p className="w-eyebrow">{now.toLocaleDateString(undefined, { weekday: 'long' })}</p>
      <p className="digital__time">{formatTime(now, widget.hour24)}</p>
      <p className="w-sub">{now.toLocaleDateString(undefined, { month: 'long', day: 'numeric' })}</p>
    </div>
  );
}

function NoteBody({ widget }: { widget: Widget }) {
  return (
    <>
      <p className="note__head">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="3" /><path d="M8 9h8M8 13h8M8 17h5" /></svg>
        Notes
      </p>
      {widget.title && <p className="note__title">{widget.title}</p>}
      {widget.text && <p className="note__text">{widget.text}</p>}
    </>
  );
}

function AnnouncementBody({ widget }: { widget: Widget }) {
  return (
    <div className="announce">
      <p className="w-eyebrow">Announcement</p>
      {widget.title && <p className="announce__headline">{widget.title}</p>}
      {widget.text && <p className="announce__text">{widget.text}</p>}
    </div>
  );
}

function InflyBody({ widget }: { widget: Widget }) {
  const [design, setDesign] = useState<Record<string, unknown> | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    setDesign(undefined);
    if (widget.code) void decodeInfly(widget.code).then((d) => { if (live) setDesign(d); });
    return () => { live = false; };
  }, [widget.code]);
  if (!widget.code) return <p className="w-sub infly-empty">Paste a widget code from Infly in Edit Widget.</p>;
  if (design === undefined) return null;
  if (!design) return <p className="w-sub infly-empty">That isn’t an Infly widget code. Copy it again from Infly’s Share menu.</p>;
  return <InflyDesign design={design} />;
}

// ---- Gallery icons (drawn like Apple's app icons) ------------------------------------------------

export function KindIcon({ kind }: { kind: WidgetKind }) {
  const body: Record<WidgetKind, ReactNode> = {
    analog: <><rect width="40" height="40" rx="9" fill="#111" /><circle cx="20" cy="20" r="14" fill="#fff" /><path d="M20 20V11M20 20l6 4" stroke="#111" strokeWidth="2.4" strokeLinecap="round" /><path d="M20 22V8" stroke="#ff9f0a" strokeWidth="1.2" /></>,
    calendar: <><rect width="40" height="40" rx="9" fill="#fff" /><text x="20" y="13" fontSize="7" fontWeight="700" fill="#ff3b30" textAnchor="middle">THU</text><text x="20" y="31" fontSize="17" fill="#111" textAnchor="middle">5</text></>,
    agenda: <><rect width="40" height="40" rx="9" fill="#0a84ff" /><path d="M10 13h4M10 20h4M10 27h4" stroke="#fff" strokeWidth="3" strokeLinecap="round" /><path d="M18 13h12M18 20h12M18 27h8" stroke="#fff" strokeOpacity=".8" strokeWidth="3" strokeLinecap="round" /></>,
    reminders: <><rect width="40" height="40" rx="9" fill="#fff" /><circle cx="11" cy="13" r="3" fill="#0a84ff" /><circle cx="11" cy="20" r="3" fill="#ff3b30" /><circle cx="11" cy="27" r="3" fill="#ff9f0a" /><path d="M17 13h14M17 20h14M17 27h14" stroke="#c7c7cc" strokeWidth="1.6" /></>,
    worldclock: <><rect width="40" height="40" rx="9" fill="#111" /><circle cx="20" cy="20" r="12" fill="none" stroke="#fff" strokeWidth="1.8" /><ellipse cx="20" cy="20" rx="5.5" ry="12" fill="none" stroke="#fff" strokeWidth="1.4" /><path d="M8 20h24M10 14h20M10 26h20" stroke="#fff" strokeWidth="1.2" /></>,
    countdown: <><rect width="40" height="40" rx="9" fill="#ff9f0a" /><circle cx="20" cy="21" r="11" fill="none" stroke="#fff" strokeOpacity=".35" strokeWidth="3.5" /><path d="M20 10a11 11 0 0 1 11 11" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" /><path d="M17 6h6" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" /></>,
    photos: <><rect width="40" height="40" rx="9" fill="#fff" />{['#ff9f0a', '#ffd60a', '#30d158', '#40c8e0', '#5e5ce6', '#ff375f'].map((c, i) => <ellipse key={c} cx="20" cy="13" rx="4.2" ry="7" fill={c} fillOpacity=".85" transform={`rotate(${i * 60} 20 20)`} />)}</>,
    clock: <><rect width="40" height="40" rx="9" fill="#2c2c2e" /><text x="20" y="25" fontSize="12" fontWeight="300" fill="#fff" textAnchor="middle">9:41</text></>,
    note: <><rect width="40" height="40" rx="9" fill="#fff" /><path d="M0 9a9 9 0 0 1 9-9h22a9 9 0 0 1 9 9v4H0z" fill="#ffd60a" /><path d="M9 20h22M9 26h22M9 32h14" stroke="#c7c7cc" strokeWidth="1.6" /></>,
    announcement: <><rect width="40" height="40" rx="9" fill="#bf5af2" /><text x="20" y="31" fontSize="26" fontWeight="700" fill="#fff" textAnchor="middle">“</text></>,
    infly: <><defs><linearGradient id="kind-infly" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#5B4CF0" /><stop offset="1" stopColor="#37C3D6" /></linearGradient></defs><rect width="40" height="40" rx="9" fill="url(#kind-infly)" /><circle cx="20" cy="12" r="3.4" fill="#fff" /><rect x="16.6" y="17.5" width="6.8" height="13.5" rx="3.4" fill="#fff" /></>,
  };
  return <svg className="kind-icon" viewBox="0 0 40 40" aria-hidden="true">{body[kind]}</svg>;
}

// ---- Gallery ------------------------------------------------------------------------------------

export function WidgetGallery({ onClose, onAdded }: { onClose: () => void; onAdded: (w: Widget) => void }) {
  const [kind, setKind] = useState<WidgetKind>('analog');
  const info = KIND_INFO[kind];
  const [size, setSize] = useState<WidgetSize>(info.sizes[0]);
  const sample = { ...blankWidget(kind), size };
  const pick = (k: WidgetKind) => {
    setKind(k);
    setSize(KIND_INFO[k].sizes.indexOf(size) >= 0 ? size : KIND_INFO[k].sizes[0]);
  };
  const add = () => {
    update((s) => ({ ...s, widgets: s.widgets.concat(sample).slice(0, 16) }));
    onAdded(sample);
  };
  return (
    <Sheet title="Widgets" wide tall cancel="Cancel" done="Add" onClose={onClose} onDone={add}>
      <div className="gallery">
        <ul className="gallery__kinds" role="listbox" aria-label="Widgets">
          {WIDGET_KINDS.map((k) => (
            <li key={k}>
              <button type="button" role="option" aria-selected={k === kind} className={k === kind ? 'is-on' : ''} onClick={() => pick(k)}><KindIcon kind={k} /><span>{KIND_INFO[k].name}</span></button>
            </li>
          ))}
        </ul>
        <div className="gallery__stage">
          <h3>{info.name}</h3>
          <p className="muted">{info.blurb}</p>
          <div className={`wframe size-${size}`} key={`${kind}${size}`}><WidgetCard widget={kind === 'agenda' ? { ...sample, agenda: SAMPLE_AGENDA } : sample} interactive={false} /></div>
          {info.sizes.length > 1 && <Segmented label="Size" value={size} options={info.sizes.map((x) => [x, SIZE_NAMES[x]] as const)} onChange={setSize} />}
        </div>
      </div>
    </Sheet>
  );
}

// ---- Edit Widget -------------------------------------------------------------------------------

export function WidgetEditor({ widget, onClose }: { widget: Widget; onClose: () => void }) {
  const [draft, setDraft] = useState<Widget>(() => ({ ...widget, agenda: widget.agenda.slice(), items: widget.items.slice(), zones: widget.zones.slice() }));
  const info = KIND_INFO[draft.kind];
  const save = () => {
    const clean = {
      ...draft,
      agenda: draft.agenda.filter((a) => a.label.trim() || a.time.trim()),
      items: draft.items.filter((it) => it.text.trim()),
      zones: draft.zones.filter(Boolean),
    };
    update((s) => ({ ...s, widgets: s.widgets.map((w) => (w.id === clean.id ? clean : w)) }));
    onClose();
  };
  const plain = draft.kind === 'photos' || draft.kind === 'infly';
  return (
    <Sheet title={<><KindIcon kind={draft.kind} /> {info.name}</>} wide tall cancel="Cancel" onClose={onClose} onDone={save}>
      <div className="editor">
        <div className="editor__preview"><div className={`wframe size-${draft.size}`}><WidgetCard widget={draft} interactive={false} /></div></div>
        <div className="editor__fields">
          <ContentFields draft={draft} setDraft={setDraft} />
          <Group>
            {info.sizes.length > 1 && <Row label="Size"><Segmented label="Size" value={draft.size} options={info.sizes.map((x) => [x, SIZE_NAMES[x]] as const)} onChange={(size) => setDraft((d) => ({ ...d, size }))} /></Row>}
            {!plain && <Row label="Surface"><Segmented label="Surface" value={draft.look} options={LOOKS.map((x) => [x, LOOK_NAMES[x]] as const)} onChange={(look) => setDraft((d) => ({ ...d, look }))} /></Row>}
            {!plain && <Row label="Color"><Swatches value={draft.accent} onChange={(accent) => setDraft((d) => ({ ...d, accent }))} /></Row>}
          </Group>
          <button type="button" className="btn btn--danger btn--wide" onClick={() => { removeWidget(draft.id); onClose(); }}>Remove Widget</button>
        </div>
      </div>
    </Sheet>
  );
}

export function removeWidget(id: string) {
  update((s) => ({
    ...s,
    widgets: s.widgets.filter((w) => w.id !== id),
    standby: { ...s.standby, widgetIds: s.standby.widgetIds.filter((x) => x !== id) },
  }));
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}

/** A city list that opens in place. Android's own drop-down looks foreign here, and on a 4K panel it lands off its field. */
function ZoneSelect({ value, onChange, label, none = 'None' }: { value: string; onChange: (z: string) => void; label: string; none?: string }) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLButtonElement>(null);
  const pick = (z: string) => { onChange(z); setOpen(false); field.current!.focus(); }; // the tapped line is about to go
  const chosen = value ? cityName(value) : none;
  return (
    <div className="field">
      <span>{label}</span>
      <div className="group__body">
        <button ref={field} type="button" className="row" aria-label={`${label}: ${chosen}`} aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="row__label">{chosen}</span><Icon name="next" className="row__next" />
        </button>
        {open && [['', none] as const, ...ZONES].map(([z, city]) => (
          <button key={z} type="button" className="row" aria-pressed={z === value} onClick={() => pick(z)}>
            <span className="row__label">{city}</span>{z === value && <Icon name="check" className="row__next" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function ContentFields({ draft, setDraft }: { draft: Widget; setDraft: Dispatch<SetStateAction<Widget>> }) {
  // Functional updates, so quick successive edits never overwrite each other.
  const set = (patch: Partial<Widget> | ((d: Widget) => Partial<Widget>)) => setDraft((d) => ({ ...d, ...(typeof patch === 'function' ? patch(d) : patch) }));
  const hour24 = <Group><Row label="24-hour time"><Switch label="24-hour time" on={draft.hour24} onChange={(on) => set({ hour24: on })} /></Row></Group>;
  switch (draft.kind) {
    case 'analog':
      return (
        <>
          <ZoneSelect label="Time zone" none="This display’s time" value={draft.zones[0] ?? ''} onChange={(z) => set({ zones: z ? [z] : [] })} />
          {!draft.zones[0] && <Field label="Label"><input value={draft.title} maxLength={10} onChange={(e) => set({ title: e.target.value })} /></Field>}
        </>
      );
    case 'calendar':
      return <p className="muted">Shows today, this month and what’s next from the calendars in Settings.</p>;
    case 'clock':
      return hour24;
    case 'worldclock':
      return (
        <>
          {[0, 1, 2, 3].map((i) => (
            <ZoneSelect key={i} label={`City ${i + 1}`} value={draft.zones[i] ?? ''} onChange={(z) => set((d) => { const zones = d.zones.slice(); zones[i] = z; return { zones: zones.filter(Boolean) }; })} />
          ))}
          {hour24}
        </>
      );
    case 'note':
    case 'announcement':
      return (
        <>
          <Field label={draft.kind === 'note' ? 'Title' : 'Headline'}><input value={draft.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></Field>
          <Field label={draft.kind === 'note' ? 'Note' : 'Message'}><textarea rows={3} value={draft.text} maxLength={400} onChange={(e) => set({ text: e.target.value })} /></Field>
          {draft.kind === 'announcement' && (
            <div className="chips" aria-label="Examples">
              {EXAMPLE_MESSAGES.map((m) => <button key={m.headline} type="button" className="chip" onClick={() => set({ title: m.headline, text: m.message })}>{m.headline}</button>)}
            </div>
          )}
        </>
      );
    case 'countdown':
      return (
        <>
          <Segmented label="Type" value={draft.mode} options={[['until', 'Until a date'], ['timer', 'Class timer']]} onChange={(mode) => set((d) => ({ mode, title: mode === 'timer' && d.title === 'Winter break' ? 'Class timer' : d.title }))} />
          <Field label="Label"><input value={draft.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></Field>
          {draft.mode === 'until'
            ? <Field label="Date and time"><input type="datetime-local" value={draft.until} onChange={(e) => e.target.value && set({ until: e.target.value })} /></Field>
            : (
              <Field label="Minutes">
                <div className="chips">
                  {[1, 3, 5, 10, 15, 20, 30].map((m) => <button key={m} type="button" className={`chip ${draft.minutes === m ? 'is-on' : ''}`} aria-pressed={draft.minutes === m} onClick={() => set({ minutes: m })}>{m}</button>)}
                  <input type="number" aria-label="Other number of minutes" className="chip-input" min={1} max={180} value={draft.minutes} onChange={(e) => set({ minutes: Math.max(1, Math.min(180, Number(e.target.value) || 1)) })} />
                </div>
              </Field>
            )}
        </>
      );
    case 'agenda':
      return (
        <>
          <Field label="Title"><input value={draft.title} maxLength={80} onChange={(e) => set({ title: e.target.value })} /></Field>
          <ol className="agenda-edit">
            {draft.agenda.map((item, i) => (
              <li key={i}>
                <input aria-label={`Time ${i + 1}`} className="agenda-edit__time" placeholder="9:00" value={item.time} maxLength={5}
                  onChange={(e) => { const time = e.target.value; set((d) => ({ agenda: d.agenda.map((a, j) => (j === i ? { ...a, time } : a)) })); }} />
                <input aria-label={`Activity ${i + 1}`} placeholder="Activity" value={item.label} maxLength={60}
                  onChange={(e) => { const label = e.target.value; set((d) => ({ agenda: d.agenda.map((a, j) => (j === i ? { ...a, label } : a)) })); }} />
                <button type="button" className="icon-btn" aria-label={`Remove activity ${i + 1}`} onClick={() => set((d) => ({ agenda: d.agenda.filter((_, j) => j !== i) }))}><Icon name="close" /></button>
              </li>
            ))}
          </ol>
          <button type="button" className="btn" disabled={draft.agenda.length >= 12} onClick={() => set((d) => ({ agenda: d.agenda.concat({ time: '', label: '' }) }))}>Add activity</button>
          <p className="muted">Times like 9:30 or 13:15, shown together with your calendars.</p>
        </>
      );
    case 'reminders':
      return (
        <>
          <Field label="List name"><input value={draft.title} maxLength={40} onChange={(e) => set({ title: e.target.value })} /></Field>
          <ul className="agenda-edit agenda-edit--todo">
            {draft.items.map((it, i) => (
              <li key={i}>
                <input type="checkbox" aria-label={`Done: item ${i + 1}`} checked={it.done} onChange={(e) => { const done = e.target.checked; set((d) => ({ items: d.items.map((x, j) => (j === i ? { ...x, done } : x)) })); }} />
                <input aria-label={`Item ${i + 1}`} placeholder="Reminder" value={it.text} maxLength={80}
                  onChange={(e) => { const text = e.target.value; set((d) => ({ items: d.items.map((x, j) => (j === i ? { ...x, text } : x)) })); }} />
                <button type="button" className="icon-btn" aria-label={`Remove item ${i + 1}`} onClick={() => set((d) => ({ items: d.items.filter((_, j) => j !== i) }))}><Icon name="close" /></button>
              </li>
            ))}
          </ul>
          <button type="button" className="btn" disabled={draft.items.length >= 12} onClick={() => set((d) => ({ items: d.items.concat({ text: '', done: false }) }))}>Add reminder</button>{' '}
          <button type="button" className="btn" onClick={() => set((d) => ({ items: d.items.filter((x) => !x.done) }))}>Clear completed</button>
        </>
      );
    case 'photos':
      return (
        <>
          <div className="photo-pick" role="radiogroup" aria-label="Photo">
            {PHOTOS.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={draft.photo === p} className={draft.photo === p ? 'is-on' : ''} onClick={() => set({ photo: p })}>
                <span className="photo-pick__thumb" style={{ backgroundImage: `url(${sceneById(p === 'cycle' || p === 'mine' ? 'dawn' : p).thumb})` }} />
                <span>{PHOTO_NAMES[p]}</span>
              </button>
            ))}
          </div>
          <Field label="Caption"><input value={draft.title} maxLength={40} onChange={(e) => set({ title: e.target.value })} /></Field>
          <p className="muted">“My photos” shows pictures sent from a linked iPhone, iPad or Mac.</p>
        </>
      );
    case 'infly':
      return (
        <>
          <Field label="Infly widget code"><textarea rows={4} value={draft.code} maxLength={8000} placeholder="INFLY1:…" onChange={(e) => set({ code: e.target.value.trim() })} /></Field>
          <p className="muted">In Infly on iPhone, open a widget, choose Share → Copy code, and paste it here (or type it with a keyboard).</p>
        </>
      );
  }
}
