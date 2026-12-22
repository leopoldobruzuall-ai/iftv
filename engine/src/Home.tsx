// The Home screen: greeting and glass pills over the wallpaper, the title of the app in focus, a glass
// dock, then every other app and the widgets, scrolling like an iPhone.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useDay } from './calendar.ts';
import { Icon, type IconName } from './icons.tsx';
import { firstLetter, type Item } from './items.ts';
import { formatTime, greeting, moveItem } from './logic.ts';
import { useSystem } from './native.ts';
import { Scroller } from './scroll.ts';
import { glassScrolled, kickGlass, recedeNow, useNow } from './Stage.tsx';
import type { Widget } from './state.ts';
import { update, useEngine } from './store.ts';
import { KIND_INFO, WidgetCard, removeWidget } from './widgets.tsx';

// ---- The app in focus -----------------------------------------------------------------------------
// Kept outside React state: moving focus only repaints the title and the wallpaper, not every tile.

let selected: Item | null = null;
let selectedEl: HTMLElement | null = null;
const watchers = new Set<() => void>();
export const useSelected = () => useSyncExternalStore((l) => { watchers.add(l); return () => { watchers.delete(l); }; }, () => selected);
export function select(item: Item, el: HTMLElement | null): void {
  if (el !== selectedEl) {
    selectedEl?.removeAttribute('data-on');
    el?.setAttribute('data-on', '');
    selectedEl = el;
    kickGlass();
  }
  if (selected?.key === item.key && selected.label === item.label && selected.color === item.color) return;
  selected = item;
  watchers.forEach((l) => l());
}

// ---- Tiles ------------------------------------------------------------------------------------------

/** Press-and-hold (or right-click, or the remote's Menu key) opens a tile's menu; the click that ends a hold is ignored. */
function useLongPress(onLong: (el: HTMLElement) => void, enabled: boolean) {
  const timer = useRef(0);
  const held = useRef(false);
  const fired = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const cancel = () => window.clearTimeout(timer.current);
  const open = (el: HTMLElement) => {
    if (fired.current) return; // a finger's hold is reported twice, by the timer and by Android
    fired.current = held.current; // from a key there is no click to ignore
    onLong(el);
  };
  const end = () => {
    cancel();
    held.current = false;
    window.setTimeout(() => { fired.current = false; }, 50);
  };
  return {
    fired,
    handlers: {
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        fired.current = false;
        if (!enabled || e.button > 0) return;
        const el = e.currentTarget;
        held.current = true;
        start.current = { x: e.clientX, y: e.clientY };
        cancel();
        timer.current = window.setTimeout(() => open(el), 480);
      },
      onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
        if (Math.abs(e.clientX - start.current.x) + Math.abs(e.clientY - start.current.y) > 12) cancel();
      },
      onPointerUp: end,
      onPointerCancel: end,
      onPointerLeave: end,
      onContextMenu: (e: ReactMouseEvent<HTMLElement>) => {
        e.preventDefault();
        cancel();
        if (enabled) open(e.currentTarget);
      },
    },
  };
}

/** Drag to reorder while editing: the item follows the finger and the others make room. */
function useReorder(keys: string[], onReorder: (keys: string[]) => void) {
  const drag = useRef<{ key: string; el: HTMLElement; x: number; y: number; left: number; top: number; moved: boolean; id: number } | null>(null);
  const justDragged = useRef(false);
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const follow = (e: { clientX: number; clientY: number }) => {
    const d = drag.current;
    if (!d) return;
    d.el.style.transform = `translate(${e.clientX - d.x + d.left - d.el.offsetLeft}px, ${e.clientY - d.y + d.top - d.el.offsetTop}px) scale(1.06)`;
    kickGlass(200);
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    d.el.classList.remove('is-dragging');
    d.el.style.transform = '';
    justDragged.current = d.moved;
    window.setTimeout(() => { justDragged.current = false; }, 50);
  };
  return {
    justDragged,
    props: (key: string) => ({
      'data-key': key,
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.button > 0 || (e.target as HTMLElement).closest('.badge-btn')) return;
        const el = e.currentTarget;
        el.setPointerCapture(e.pointerId);
        drag.current = { key, el, x: e.clientX, y: e.clientY, left: el.offsetLeft, top: el.offsetTop, moved: false, id: e.pointerId };
      },
      onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
        const d = drag.current;
        if (!d || e.pointerId !== d.id) return;
        if (!d.moved && Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) < 10) return;
        if (!d.moved) {
          d.moved = true;
          d.el.classList.add('is-dragging');
        }
        follow(e);
        const over = document.elementsFromPoint(e.clientX, e.clientY)
          .map((n) => (n as HTMLElement).closest?.('[data-key]') as HTMLElement | null)
          .find((n) => n && n !== d.el && n.parentElement === d.el.parentElement);
        const from = keysRef.current.indexOf(d.key);
        const to = over ? keysRef.current.indexOf(over.dataset.key ?? '') : -1;
        if (from >= 0 && to >= 0 && from !== to) {
          onReorder(moveItem(keysRef.current, from, to));
          window.requestAnimationFrame(() => follow(e)); // stay under the finger after the layout moves
        }
      },
      onPointerUp: end,
      onPointerCancel: end,
    }),
  };
}

/** The picture on a tile: TV artwork, or the app's symbol on its own colors. */
export function TileArt({ item }: { item: Pick<Item, 'art' | 'icon' | 'color' | 'color2' | 'label'> }) {
  return (
    <span className={`art art--${item.art}`} style={{ background: `linear-gradient(165deg, ${item.color}, ${item.color2})` }}>
      {item.icon ? <img src={item.icon} alt="" draggable={false} loading="lazy" /> : <span className="art__letter" aria-hidden="true">{firstLetter(item.label)}</span>}
    </span>
  );
}

export function Tile({ item, editing = false, onMenu, reorder, badge, named = true }: {
  item: Item; editing?: boolean; onMenu?: (item: Item, el: Element) => void; reorder?: ReturnType<typeof useReorder>;
  badge?: { icon: IconName; label: string; run: () => void }; named?: boolean;
}) {
  const press = useLongPress((el) => onMenu?.(item, el), !editing && !!onMenu);
  return (
    <div className="tile-wrap" {...(editing && reorder ? reorder.props(item.key) : {})}>
      <button
        type="button"
        className="tile"
        data-menu={onMenu ? '1' : undefined}
        aria-label={`${item.label}${item.web ? ' (website)' : ''}`}
        {...press.handlers}
        onPointerEnter={(e) => { if (e.pointerType === 'mouse') select(item, e.currentTarget); }}
        onFocus={(e) => select(item, e.currentTarget)}
        onClick={(e) => {
          if (press.fired.current || editing || reorder?.justDragged.current) return;
          item.open(e.currentTarget);
        }}
      >
        <TileArt item={item} />
        {named && <span className="tile__name">{item.label}</span>}
      </button>
      {editing && badge && <button type="button" className="badge-btn" aria-label={badge.label} onClick={badge.run}><Icon name={badge.icon} /></button>}
    </div>
  );
}

// ---- The top of Home --------------------------------------------------------------------------------

/** "GOOD EVENING / 5:35 PM | MONDAY 19 OCTOBER", on Home and in Standby. */
export function Greeting({ now, children }: { now: Date; children?: ReactNode }) {
  const hour24 = useEngine((s) => s.hour24);
  return (
    <div className="greet">
      <p className="greet__hello">{greeting(now.getHours())}</p>
      <p className="greet__line">
        <span className="greet__time">{formatTime(now, hour24)}</span>
        {!hour24 && <span className="greet__half">{now.getHours() < 12 ? 'AM' : 'PM'}</span>}
        <i />
        <span className="greet__date">{now.toLocaleDateString(undefined, { weekday: 'long' })} {now.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}</span>
      </p>
      {children}
    </div>
  );
}

function NextUp({ now }: { now: Date }) {
  const day = useDay(now).filter((e) => !e.allDay && !e.past);
  const next = day.find((e) => !e.now) ?? day[0];
  if (!next) return null;
  return <p className="greet__next"><i style={{ background: next.color }} /><b>{next.title}</b> {next.now ? 'now' : next.time}</p>;
}

function HeroTitle() {
  const item = useSelected();
  if (!item) return <div className="hero__title" />;
  return (
    <div className="hero__title" key={item.key}>
      <h1>{item.label}</h1>
      {item.about && <p>{item.about}</p>}
    </div>
  );
}

export function Pill({ icon, label, onClick, hideLabel = false, primary = false }: { icon?: IconName; label: string; onClick: () => void; hideLabel?: boolean; primary?: boolean }) {
  return (
    <button type="button" className={`pill lg ${hideLabel ? 'pill--round' : ''} ${primary ? 'pill--primary' : ''}`} data-layer="page" aria-label={hideLabel ? label : undefined} onClick={onClick}>
      {icon && <Icon name={icon} />}{!hideLabel && <span>{label}</span>}
    </button>
  );
}

export type HomeProps = {
  items: Item[];
  pinned: string[];
  savePinned: (keys: string[]) => void;
  hidden: string[];
  editing: boolean;
  setEditing: (on: boolean) => void;
  onItemMenu: (item: Item, el: Element) => void;
  onWidgetMenu: (w: Widget, el: Element) => void;
  open: (what: 'search' | 'inputs' | 'control' | 'settings' | 'gallery' | 'website') => void;
  editWidget: (id: string) => void;
  goTop: { current: () => boolean }; // scrolls to the top; false when it's already there
};

export function Home({ items, pinned, savePinned, hidden, editing, setEditing, onItemMenu, onWidgetMenu, open, editWidget, goTop }: HomeProps) {
  const root = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const dockEl = useRef<HTMLElement>(null);
  const scroller = useRef<Scroller | null>(null);
  const now = useNow(60_000);
  const system = useSystem();
  const widgetsFirst = useEngine((s) => s.homeOrder === 'widgets' && s.widgets.length > 0);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const byKey = useMemo(() => new Map(items.map((i) => [i.key, i] as const)), [items]);
  const dock = pinned.map((k) => byKey.get(k)).filter((i): i is Item => !!i);
  const rest = items.filter((i) => i.pinnable && pinned.indexOf(i.key) < 0 && (editing || hidden.indexOf(i.key) < 0));

  useLayoutEffect(() => {
    // It rests at the top, with the Dock at the top of the screen, or past the Dock; never with a row cut in half.
    const depth = () => (hero.current?.offsetHeight ?? 1) * 0.94;
    const past = () => { const d = dockEl.current; return d ? d.offsetTop + d.offsetHeight + window.innerWidth * 0.004 : depth(); };
    const rest = (pos: number) => (pos < depth() * 0.42 ? 0 : pos < (depth() + past()) / 2 ? depth() : pos < past() ? past() : null);
    const s = new Scroller(root.current!, track.current!, {
      axis: 'y',
      onMove: (pos) => { recedeNow(Math.min(1, Math.max(0, pos) / depth()) * 0.8); glassScrolled(); },
      settle: rest,
      accepts: (target) => !(editingRef.current && target.closest('[data-key]')),
    });
    scroller.current = s;
    goTop.current = () => {
      if (s.pos < 4) return false;
      s.to(0);
      return true;
    };
    // Keyboard and remote focus brings its row into view.
    const onFocus = (e: FocusEvent) => {
      if (!document.documentElement.classList.contains('kbd')) return;
      const el = e.target as HTMLElement;
      const b = el.getBoundingClientRect();
      const h = window.innerHeight;
      if (el.closest('.hero, .dock')) s.to(0);
      else if (b.top < h * 0.12 || b.bottom > h * (s.pos < 4 ? 1 : 0.86)) { // at the top, whatever shows in full can stay
        const pos = Math.max(depth(), s.pos + b.top - h * 0.34);
        s.to(rest(pos) ?? pos);
      }
    };
    const el = root.current!;
    el.addEventListener('focusin', onFocus);
    return () => {
      el.removeEventListener('focusin', onFocus);
      s.destroy();
      goTop.current = () => false;
      recedeNow(0);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Something is always in focus, so the title and the wallpaper have an app to take after.
  useEffect(() => {
    if (selected && byKey.has(selected.key) && selectedEl?.isConnected) return;
    const el = track.current?.querySelector<HTMLElement>('.dock .tile') ?? null;
    if (dock[0]) select(dock[0], el);
  });

  const reorder = useReorder(pinned, savePinned);
  const network = system.network === 'none' ? 'Offline' : system.networkName || (system.network === 'ethernet' ? 'Ethernet' : 'Wi‑Fi');
  const apps = (
    <section className="grid" aria-label="Apps" key="apps">
      {rest.map((item) => {
        const off = hidden.indexOf(item.key) >= 0;
        return (
          <div key={item.key} className={off ? 'is-hidden' : ''}>
            <Tile item={item} editing={editing} onMenu={onItemMenu} badge={{ icon: 'plus', label: `Add ${item.label} to the Dock`, run: () => savePinned(pinned.concat(item.key)) }} />
          </div>
        );
      })}
      <div className="tile-wrap">
        <button type="button" className="tile tile--add" onClick={() => open('website')}><span className="art"><Icon name="plus" /></span><span className="tile__name">Add Website</span></button>
      </div>
    </section>
  );
  const widgets = <WidgetBoard key="widgets" head={!widgetsFirst} editing={editing} onMenu={onWidgetMenu} onEdit={editWidget} onAdd={() => open('gallery')} startEditing={() => setEditing(true)} />;

  return (
    <div className={`home ${editing ? 'is-editing' : ''} ${widgetsFirst ? 'home--widgets' : ''}`} ref={root}>
      <div className="home__track" ref={track}>
        <header className="hero" ref={hero}>
          <Greeting now={now}><NextUp now={now} /></Greeting>
          <nav className="pills" aria-label="Controls">
            {editing ? (
              <>
                <Pill icon="plus" label="Widget" onClick={() => open('gallery')} />
                <Pill label="Done" primary onClick={() => setEditing(false)} />
              </>
            ) : (
              <>
                <Pill icon="search" label="Search" hideLabel onClick={() => open('search')} />
                <Pill icon="input" label="Inputs" onClick={() => open('inputs')} />
                <Pill icon={system.network === 'none' ? 'offline' : system.network} label={network} onClick={() => open('control')} />
                <Pill icon="gear" label="Settings" onClick={() => open('settings')} />
              </>
            )}
          </nav>
          <HeroTitle />
        </header>
        <section className="dock lg" data-layer="page" aria-label="Dock" ref={dockEl}>
          <div className="dock__scroll">
          <div className="dock__row">
            {dock.map((item) => (
              <Tile key={item.key} item={item} named={false} editing={editing} onMenu={onItemMenu} reorder={reorder}
                badge={{ icon: 'minus', label: `Remove ${item.label} from the Dock`, run: () => savePinned(pinned.filter((k) => k !== item.key)) }} />
            ))}
            {dock.length === 0 && <p className="dock__empty">Press and hold an app below and choose Add to Dock.</p>}
          </div>
          </div>
        </section>
        {widgetsFirst ? [widgets, apps] : [apps, widgets]}
        {widgetsFirst && !editing && <button type="button" className="text-btn home__edit" onClick={() => setEditing(true)}>Edit Home Screen</button>}
      </div>
    </div>
  );
}

// ---- Widgets ------------------------------------------------------------------------------------------

function WidgetBoard({ head, editing, onMenu, onEdit, onAdd, startEditing }: { head: boolean; editing: boolean; onMenu: (w: Widget, el: Element) => void; onEdit: (id: string) => void; onAdd: () => void; startEditing: () => void }) {
  const widgets = useEngine((s) => s.widgets);
  const reorder = useReorder(widgets.map((w) => w.id), (ids) => update((s) => ({ ...s, widgets: ids.map((id) => s.widgets.find((w) => w.id === id)!).filter(Boolean) })));
  return (
    <section className="board" aria-label="Widgets">
      {head && (
        <div className="board__head">
          <h2>Widgets</h2>
          <button type="button" className="text-btn" onClick={editing || widgets.length === 0 ? onAdd : startEditing}>{editing || widgets.length === 0 ? 'Add' : 'Edit'}</button>
        </div>
      )}
      {widgets.length === 0 && <p className="muted">Add a clock, calendar, timer, checklist and more.</p>}
      <div className="board__grid">
        {widgets.map((w) => <WidgetSlot key={w.id} widget={w} editing={editing} onMenu={onMenu} onEdit={onEdit} reorder={reorder} />)}
      </div>
    </section>
  );
}

function WidgetSlot({ widget, editing, onMenu, onEdit, reorder }: { widget: Widget; editing: boolean; onMenu: (w: Widget, el: Element) => void; onEdit: (id: string) => void; reorder: ReturnType<typeof useReorder> }) {
  const press = useLongPress((el) => onMenu(widget, el), !editing);
  const [on, setOn] = useState(false);
  return (
    <div className={`slot size-${widget.size} ${on ? 'is-on' : ''}`} data-menu="1" {...press.handlers} {...(editing ? reorder.props(widget.id) : {})}
      onFocus={() => setOn(true)} onBlur={() => setOn(false)}
      onClickCapture={(e) => {
        if (press.fired.current || reorder.justDragged.current) { e.stopPropagation(); e.preventDefault(); return; }
        if (editing && !(e.target as HTMLElement).closest('.badge-btn')) { e.stopPropagation(); onEdit(widget.id); }
      }}
      tabIndex={0}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onEdit(widget.id); } }}
    >
      <WidgetCard widget={widget} interactive={!editing} glass="page" />
      {editing && <button type="button" className="badge-btn" aria-label={`Remove ${widget.title || KIND_INFO[widget.kind].name} widget`} onClick={() => removeWidget(widget.id)}><Icon name="minus" /></button>}
    </div>
  );
}
