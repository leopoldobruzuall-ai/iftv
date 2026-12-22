// Standby: what the display shows when nobody has touched it for a while. Swipe between screens, as on
// an iPhone in StandBy; a tap goes Home. The clock's digits are cast in the same glass as the rest.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { useDay } from './calendar.ts';
import { Greeting } from './Home.tsx';
import { Icon } from './icons.tsx';
import { agendaLabel, formatTime, moveItem, shouldEnterStandby } from './logic.ts';
import { SCENES, sceneCss } from './scenes.ts';
import { Scroller } from './scroll.ts';
import { glassScrolled, kickGlass, useGlass, useNow } from './Stage.tsx';
import { ACCENTS, CLOCK_STYLES, EXAMPLE_MESSAGES, LAYOUTS, TEXT_TONES, TEXT_TONE_NAMES, TIMEOUTS, type StandbyLayout, type StandbySettings, type Widget } from './state.ts';
import { update, useEngine } from './store.ts';
import { Group, Row, Segmented, Slider, Swatches, Switch } from './ui.tsx';
import { DayList, KIND_INFO, WidgetCard } from './widgets.tsx';

export const LAYOUT_NAMES: Record<StandbyLayout, string> = { clock: 'Clock', clockWidgets: 'Clock & Widgets', agenda: 'Today', photos: 'Photos', message: 'Message', wallpaper: 'Wallpaper' };
const CLOCK_NAMES = { glass: 'Glass', thin: 'Thin', bold: 'Bold', serif: 'Serif', mono: 'Mono' } as const;

export const setStandby = (patch: Partial<StandbySettings>) => update((s) => ({ ...s, standby: { ...s.standby, ...patch } }));

/** The big time. Live glass digits are painted by the glass engine; previews use a plain translucent white. */
function Digits({ now, sb, live, small = false }: { now: Date; sb: StandbySettings; live: boolean; small?: boolean }) {
  const hour24 = useEngine((s) => s.hour24);
  const time = formatTime(now, hour24);
  const glass = sb.clockStyle === 'glass';
  const tone = TEXT_TONES[sb.textTone];
  useLayoutEffect(() => { if (live) kickGlass(); }, [time, live, sb.clockStyle, sb.clockSize, sb.textTone]);
  const ink = [1, 3, 5].map((i) => parseInt(tone.slice(i, i + 2), 16)).join(' ');
  return <p className={`digits digits--${sb.clockStyle} digits--${small ? 'w' : sb.clockSize} ${glass && live ? 'lgt' : ''}`} data-ink={ink}>{time}</p>;
}

function Caps({ now }: { now: Date }) {
  return <p className="caps">{now.toLocaleDateString(undefined, { weekday: 'long' })} {now.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</p>;
}

function Next({ now }: { now: Date }) {
  const next = useDay(now).find((e) => !e.allDay && !e.past);
  return next ? <p className="sb__next"><i style={{ background: next.color }} /><b>{next.title}</b> {next.now ? 'now' : next.time}</p> : null;
}

/** What's on now, or what comes next, as large as an app's name on Home. */
function Headline({ now }: { now: Date }) {
  const day = useDay(now).filter((e) => !e.allDay && !e.past);
  const item = day.find((e) => e.now) ?? day[0];
  const hour24 = useEngine((s) => s.hour24);
  if (!item) return <div className="sb__now"><h1>Nothing else today</h1></div>;
  return <div className="sb__now"><h1>{item.title}</h1><p>{item.now ? `Now, until ${agendaLabel(formatTime(new Date(item.end), true), hour24)}` : `Next, at ${item.time}`}{item.detail && ` · ${item.detail}`}</p></div>;
}

export function StandbyFace({ layout, sb, widgets, live }: { layout: StandbyLayout; sb: StandbySettings; widgets: Widget[]; live: boolean }) {
  const now = useNow(1000);
  const rich = sb.density !== 'minimal';
  const minute = now.getHours() * 60 + now.getMinutes();
  // The picture creeps by a few pixels each minute, so still digits never burn into the panel.
  const drift = live ? { transform: `translate(${Math.round(6 * Math.sin(minute / 3))}px, ${Math.round(5 * Math.cos(minute / 4.3))}px)` } : {};
  const style: CSSProperties & Record<'--ink' | '--accent', string> = { '--ink': TEXT_TONES[sb.textTone], '--accent': ACCENTS[sb.accent], ...drift };
  const cls = `sb sb--${layout}`;
  switch (layout) {
    case 'clock':
      return <div className={cls} style={style}>{rich && <Caps now={now} />}<Digits now={now} sb={sb} live={live} />{rich && <Next now={now} />}</div>;
    case 'clockWidgets': {
      const chosen = sb.widgetIds.map((id) => widgets.find((w) => w.id === id)).filter((w): w is Widget => !!w);
      return (
        <div className={cls} style={style}>
          <div>{rich && <Caps now={now} />}<Digits now={now} sb={sb} live={live} small /></div>
          <div className="sb__widgets">{chosen.length ? chosen.map((w) => <WidgetCard key={w.id} widget={{ ...w, size: 'm' }} glass={live ? 'standby' : undefined} />) : <p className="muted">Choose widgets in Settings, under Standby.</p>}</div>
        </div>
      );
    }
    case 'agenda':
      return (
        <div className={cls} style={style}>
          <Greeting now={now} />
          <Headline now={now} />
          <section className={`sb__today ${live ? 'lg' : ''}`} data-mat="card"><h2>Today</h2><DayList max={6} /></section>
        </div>
      );
    case 'photos':
      return <div className={cls} style={style}><Digits now={now} sb={sb} live={live} small />{rich && <Caps now={now} />}</div>; // the picture itself is the wallpaper
    case 'message':
      return <div className={cls} style={style}><Greeting now={now} /><div><h2>{sb.headline || 'Welcome to class'}</h2>{rich && sb.message && <p>{sb.message}</p>}</div></div>;
    case 'wallpaper':
      return <div className={cls} style={style}><Greeting now={now} /></div>;
  }
}

/** Calls onIdle after the timeout with no touch, key, wheel or pointer activity, but only while the page is on screen. */
export function useInactivity(enabled: boolean, timeoutMin: number, onIdle: () => void) {
  const idle = useRef(onIdle);
  idle.current = onIdle;
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const mark = () => { last = Date.now(); };
    const events = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'native-resume'] as const;
    events.forEach((e) => window.addEventListener(e, mark, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', mark);
    const timer = window.setInterval(() => {
      if (document.hidden) last = Date.now();
      else if (shouldEnterStandby(last, Date.now(), timeoutMin, true)) {
        last = Date.now();
        idle.current();
      }
    }, 5000);
    return () => {
      window.clearInterval(timer);
      events.forEach((e) => window.removeEventListener(e, mark, { capture: true }));
      document.removeEventListener('visibilitychange', mark);
    };
  }, [enabled, timeoutMin]);
}

export function Standby({ onExit }: { onExit: () => void }) {
  const sb = useEngine((s) => s.standby);
  const widgets = useEngine((s) => s.widgets);
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const scroller = useRef<Scroller | null>(null);
  const [page, setPage] = useState(() => Math.max(0, LAYOUTS.indexOf(sb.layout)));
  const [chrome, setChrome] = useState(true);
  const [customizing, setCustomizing] = useState(false);
  const pageRef = useRef(page);
  pageRef.current = page;
  useGlass();

  useLayoutEffect(() => {
    const width = () => root.current?.clientWidth || 1;
    const s = new Scroller(root.current!, track.current!, {
      axis: 'x',
      onMove: (pos) => {
        glassScrolled();
        const at = Math.min(LAYOUTS.length - 1, Math.max(0, Math.round(pos / width())));
        if (at !== pageRef.current) { setPage(at); setStandby({ layout: LAYOUTS[at] }); }
      },
      settle: (landing, from) => { // one screen per swipe
        const start = Math.round(from / width());
        return Math.min(start + 1, Math.max(start - 1, Math.round(landing / width()))) * width();
      },
    });
    s.to(pageRef.current * width(), false);
    scroller.current = s;
    return () => s.destroy();
  }, []);
  const goTo = (index: number) => scroller.current?.to(Math.min(LAYOUTS.length - 1, Math.max(0, index)) * (root.current?.clientWidth ?? 0));

  // The controls show with any movement and fade after a few quiet seconds.
  useEffect(() => {
    let timer = 0;
    const show = () => {
      setChrome(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setChrome(false), 4500);
    };
    show();
    const events = ['pointermove', 'pointerdown', 'keydown'] as const;
    events.forEach((e) => window.addEventListener(e, show, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, show));
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); if (customizing) setCustomizing(false); else onExit(); return; }
      if (customizing) return;
      if (e.key === 'ArrowRight') goTo(pageRef.current + 1);
      else if (e.key === 'ArrowLeft') goTo(pageRef.current - 1);
      else if (e.key === 'Enter' && document.activeElement === document.body) onExit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [customizing, onExit]);

  return (
    <div className={`standby ${chrome || customizing ? 'show-chrome' : ''} ${customizing ? 'is-customizing' : ''}`} role="dialog" aria-modal="true" aria-label="Standby">
      <div className="standby__pages" ref={root} onClick={() => (customizing ? setCustomizing(false) : onExit())}>
        <div className="standby__track" ref={track} style={{ width: `${LAYOUTS.length * 100}%` }}>
          {LAYOUTS.map((layout, i) => (
            <section key={layout} className="standby__page" aria-label={LAYOUT_NAMES[layout]} aria-hidden={i !== page}>
              {Math.abs(i - page) <= (customizing ? 0 : 1) && <StandbyFace layout={layout} sb={sb} widgets={widgets} live />}
            </section>
          ))}
        </div>
      </div>
      {(chrome || customizing) && !customizing && (
        <div className="standby__pills">
          <button type="button" className="pill lg" onClick={() => setCustomizing(true)}><Icon name="sliders" /><span>Customize</span></button>
          <button type="button" className="pill lg" onClick={onExit}><Icon name="home" /><span>Home</span></button>
        </div>
      )}
      <div className="standby__dots" role="tablist" aria-label="Standby screens">
        {LAYOUTS.map((layout, i) => <button key={layout} type="button" role="tab" aria-selected={i === page} aria-label={LAYOUT_NAMES[layout]} onClick={() => goTo(i)} />)}
      </div>
      {customizing && (
        <aside className="standby__panel lg" data-mat="panel" aria-label="Customize Standby">
          <header className="sheet__head"><span /><h2>{LAYOUT_NAMES[LAYOUTS[page]]}</h2><button type="button" className="btn btn--primary" onClick={() => setCustomizing(false)}>Done</button></header>
          <div className="sheet__body"><StandbyOptions layout={LAYOUTS[page]} /></div>
        </aside>
      )}
    </div>
  );
}

/** Settings for Standby; with a layout, only the ones that screen uses. */
export function StandbyOptions({ layout }: { layout?: StandbyLayout }) {
  const sb = useEngine((s) => s.standby);
  const widgets = useEngine((s) => s.widgets);
  const chosen = sb.widgetIds.map((id) => widgets.find((w) => w.id === id)).filter((w): w is Widget => !!w);
  const others = widgets.filter((w) => sb.widgetIds.indexOf(w.id) < 0);
  const has = (...l: StandbyLayout[]) => !layout || l.indexOf(layout) >= 0;
  return (
    <>
      {has('clock', 'clockWidgets', 'photos') && (
        <Group title="Clock">
          <div className="clock-pick" role="radiogroup" aria-label="Clock style">
            {CLOCK_STYLES.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={sb.clockStyle === c} className={sb.clockStyle === c ? 'is-on' : ''} onClick={() => setStandby({ clockStyle: c })}><span className={`digits--${c}`}>9:41</span><small>{CLOCK_NAMES[c]}</small></button>
            ))}
          </div>
          {has('clock') && <Row label="Size"><Segmented label="Clock size" value={sb.clockSize} options={[['s', 'Small'], ['m', 'Medium'], ['l', 'Large']]} onChange={(clockSize) => setStandby({ clockSize })} /></Row>}
          <Row label="Color">
            <span className="swatches" role="radiogroup" aria-label="Clock color">
              {TEXT_TONE_NAMES.map((t) => <button key={t} type="button" role="radio" aria-checked={sb.textTone === t} aria-label={t} className={`swatch ${sb.textTone === t ? 'is-on' : ''}`} style={{ background: TEXT_TONES[t] }} onClick={() => setStandby({ textTone: t })} />)}
            </span>
          </Row>
        </Group>
      )}
      {has('message') && (
        <Group title="Message">
          <div className="group__pad">
            <label className="field"><span>Headline</span><input value={sb.headline} maxLength={80} onChange={(e) => setStandby({ headline: e.target.value })} /></label>
            <label className="field"><span>Message</span><textarea rows={2} value={sb.message} maxLength={200} onChange={(e) => setStandby({ message: e.target.value })} /></label>
            <div className="chips">{EXAMPLE_MESSAGES.map((m) => <button key={m.headline} type="button" className="chip" onClick={() => setStandby(m)}>{m.headline}</button>)}</div>
          </div>
        </Group>
      )}
      {has('clockWidgets') && (
        <Group title="Widgets" footer="Up to three, shown beside the clock in this order.">
          {chosen.map((w, i) => (
            <Row key={w.id} label={w.title || KIND_INFO[w.kind].name}>
              <button type="button" className="icon-btn" aria-label={`Move ${w.title} up`} disabled={i === 0} onClick={() => setStandby({ widgetIds: moveItem(sb.widgetIds, i, i - 1) })}><Icon name="up" /></button>
              <button type="button" className="icon-btn" aria-label={`Remove ${w.title}`} onClick={() => setStandby({ widgetIds: sb.widgetIds.filter((x) => x !== w.id) })}><Icon name="minus" /></button>
            </Row>
          ))}
          {chosen.length < 3 && others.map((w) => <Row key={w.id} label={w.title || KIND_INFO[w.kind].name}><button type="button" className="icon-btn" aria-label={`Add ${w.title}`} onClick={() => setStandby({ widgetIds: sb.widgetIds.concat(w.id) })}><Icon name="plus" /></button></Row>)}
        </Group>
      )}
      <Group title="Background">
        <Row label="Wallpaper"><Segmented label="Standby wallpaper" value={sb.background} options={[['same', 'Same as Home'], ['own', 'Its own']]} onChange={(background) => setStandby({ background })} /></Row>
        {sb.background === 'own' && (
          <div className="thumbs thumbs--small">
            {SCENES.map((s) => <button key={s.id} type="button" aria-label={s.name} aria-pressed={sb.wallpaper === s.id} className={sb.wallpaper === s.id ? 'is-on' : ''} onClick={() => setStandby({ wallpaper: s.id })}><span style={{ background: sceneCss(s) }} /></button>)}
          </div>
        )}
        <Row label="Dimming"><Slider label="Dimming" value={sb.dim} max={0.8} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(dim) => setStandby({ dim })} /></Row>
        <Row label="Date and details"><Switch label="Date and details" on={sb.density !== 'minimal'} onChange={(on) => setStandby({ density: on ? 'comfortable' : 'minimal' })} /></Row>
        {has('clockWidgets', 'agenda') && <Row label="Accent"><Swatches value={sb.accent} onChange={(accent) => setStandby({ accent })} /></Row>}
      </Group>
      {!layout && (
        <Group title="Start" footer="Standby never starts while another app is open.">
          <Row label="Start automatically"><Switch label="Start automatically" on={sb.enabled} onChange={(enabled) => setStandby({ enabled })} /></Row>
          <Row label="After"><Segmented label="Minutes" value={sb.timeoutMin} options={TIMEOUTS.map((t) => [t, `${t} min`] as const)} onChange={(timeoutMin) => setStandby({ timeoutMin })} /></Row>
        </Group>
      )}
    </>
  );
}
