// What opens on top of a screen: search, menus, small sheets, the timer, and messages.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { Tile, TileArt } from './Home.tsx';
import { Icon, type IconName } from './icons.tsx';
import type { Item } from './items.ts';
import { formatDuration, normalizeUrl, search, shade } from './logic.ts';
import { launch, openStore, openUrl, useToast, webSearch, type CatalogEntry, type LinkState, type Snapshot } from './native.ts';
import { useGlass, useNow } from './Stage.tsx';
import { ACCENTS, DEFAULT_SHORTCUTS, type Shortcut } from './state.ts';
import { update } from './store.ts';
import { cancelTimer, toggleTimer, useTimer } from './timer.ts';
import { Sheet } from './ui.tsx';

// ---- Menu ---------------------------------------------------------------------------------------------

export type MenuAction = { label: string; icon: IconName; run: () => void; danger?: boolean };

/** The pressed tile stays lifted while everything else falls away, with its menu beside it. */
export function Menu({ rect, title, item, actions, onClose }: { rect: DOMRect; title: string; item: Item | null; actions: MenuAction[]; onClose: () => void }) {
  const first = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<CSSProperties>({ visibility: 'hidden' });
  useGlass();
  useEffect(() => first.current?.focus({ preventScroll: true }), [place]); // it can't take focus until it is placed and visible
  useLayoutEffect(() => {
    const h = panel.current!.offsetHeight;
    const w = panel.current!.offsetWidth;
    const gap = window.innerWidth * 0.016;
    const below = rect.bottom + gap + h < window.innerHeight - 12;
    const above = rect.top - gap - h > 12;
    const left = Math.min(window.innerWidth - w - 16, Math.max(16, rect.left));
    if (below) setPlace({ top: rect.bottom + gap, left, transformOrigin: '20% 0' });
    else if (above) setPlace({ top: rect.top - gap - h, left, transformOrigin: '20% 100%' });
    else { // no room above or below: beside it
      const right = rect.right + gap + w < window.innerWidth;
      setPlace({ top: Math.max(16, Math.min(window.innerHeight - h - 16, rect.top)), left: right ? rect.right + gap : rect.left - gap - w, transformOrigin: right ? '0 50%' : '100% 50%' });
    }
  }, [rect]);
  return (
    <div className="layer" role="presentation" onClick={onClose} onContextMenu={(e) => e.preventDefault() /* the long press that opened it also ends in one of these */}>
      {item && <div className="lifted" aria-hidden="true" style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }}><TileArt item={item} /></div>}
      <div ref={panel} className="menu lg" data-mat="panel" role="menu" aria-label={title} style={place} onClick={(e) => e.stopPropagation()}>
        {!item && <p className="menu__title">{title}</p>}
        {actions.map((a, i) => (
          <button key={a.label} ref={i === 0 ? first : undefined} type="button" role="menuitem" className={`menu__item ${a.danger ? 'is-danger' : ''}`} onClick={() => { onClose(); a.run(); }}>
            <span>{a.label}</span><Icon name={a.icon} />
          </button>
        ))}
      </div>
    </div>
  );
}

// ---- Search -------------------------------------------------------------------------------------------

const ROWS = { abc: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'], num: ['1234567890', '-/:;()$&@"', '.,?!\'#%+='] } as const;

/** An on-screen keyboard in the page, so Android's own never covers it. Real keyboards keep working. */
function Keyboard({ onKey, onErase, onGo }: { onKey: (k: string) => void; onErase: () => void; onGo: () => void }) {
  const [set, setSet] = useState<keyof typeof ROWS>('abc');
  const key = (label: ReactNode, run: () => void, cls = '', name?: string) => (
    <button key={typeof label === 'string' ? label : name} type="button" className={`key ${cls}`} aria-label={name} onClick={run}>{label}</button>
  );
  return (
    <div className="keys lg" data-mat="panel" role="group" aria-label="Keyboard" onPointerDown={(e) => e.preventDefault()}>
      {ROWS[set].map((row, i) => (
        <div key={row} className="keys__row">
          {row.split('').map((k) => key(k, () => onKey(k)))}
          {i === 2 && key(<Icon name="erase" />, onErase, 'key--dark key--wide', 'Delete')}
        </div>
      ))}
      <div className="keys__row">
        {key(set === 'abc' ? '123' : 'ABC', () => setSet(set === 'abc' ? 'num' : 'abc'), 'key--dark key--wide')}
        {key('space', () => onKey(' '), 'key--space')}
        {key('.', () => onKey('.'))}
        {key('Go', onGo, 'key--go key--wide')}
      </div>
    </div>
  );
}

export function SearchLayer({ initial, items, snap, onClose, onItemMenu }: { initial: string; items: Item[]; snap: Snapshot; onClose: () => void; onItemMenu: (item: Item, el: Element) => void }) {
  const [q, setQ] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  useGlass();
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);
  const text = q.trim();
  const results = text ? search(items, q, (i) => i.label).slice(0, 10) : items.filter((i) => i.pinnable).slice(0, 5);
  const address = text ? normalizeUrl(text) : null;
  const web = () => { if (address) openUrl(address, text); else webSearch(text); };
  const go = () => {
    if (!text) return;
    if (address) web();
    else if (results[0]) results[0].open(null);
    else if (snap.hasBrowser) web();
    onClose();
  };
  return (
    <div className="layer search" role="dialog" aria-modal="true" aria-label="Search" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <label className="search__box lg">
        <Icon name="search" />
        <input ref={input} type="search" inputMode="none" value={q} placeholder="Apps, websites and the web" aria-label="Search" autoComplete="off" spellCheck={false}
          onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} />
        {q && <button type="button" className="search__clear" aria-label="Clear" onClick={() => { setQ(''); input.current?.focus(); }}><Icon name="close" /></button>}
      </label>
      <button type="button" className="pill lg search__cancel" onClick={onClose}><span>Cancel</span></button>
      <div className="search__results">
        {!text && <p className="search__hint">Suggestions</p>}
        {text && results.length === 0 && <p className="search__hint">No app or website is called “{text}”.</p>}
        <div className="search__grid">{results.map((item) => <Tile key={item.key} item={item} onMenu={onItemMenu} />)}</div>
        {text && snap.hasBrowser && (
          <button type="button" className="search__web" onClick={() => { web(); onClose(); }}>
            <Icon name="globe" /><span>{address ? <>Go to <b>{text}</b></> : <>Search the web for <b>{text}</b></>}</span>
          </button>
        )}
      </div>
      <Keyboard onKey={(k) => setQ((v) => v + k)} onErase={() => setQ((v) => Array.from(v).slice(0, -1).join(''))} onGo={go} />
    </div>
  );
}

// ---- Name & color, websites, catalog --------------------------------------------------------------------

export function TileSheet({ item, onClose }: { item: Item; onClose: () => void }) {
  const [name, setName] = useState(item.label);
  const [color, setColor] = useState(item.color);
  const preview: Item = { ...item, label: name || item.label, color, color2: color === item.color ? item.color2 : shade(color, -0.3) };
  const save = (reset = false) => {
    update((s) => {
      const tiles = { ...s.tiles };
      const edit = { ...tiles[item.key] };
      if (name.trim() && name.trim() !== item.label) edit.name = name.trim().slice(0, 40);
      if (color !== item.color) edit.color = color;
      if (reset || (!edit.name && !edit.color)) delete tiles[item.key];
      else tiles[item.key] = edit;
      return { ...s, tiles };
    });
    onClose();
  };
  return (
    <Sheet title="Name & Color" onClose={onClose} onDone={() => save()} cancel="Cancel">
      <div className="tile-edit">
        <div className="tile-edit__art"><TileArt item={preview} /></div>
        <label className="field"><span>Name</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      </div>
      <div className="field"><span>Color</span>
        <div className="swatches" role="radiogroup" aria-label="Tile color">
          {[item.color].concat(Object.values(ACCENTS).filter((c) => c !== item.color)).map((c) => (
            <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={c} className={`swatch ${c === color ? 'is-on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />
          ))}
        </div>
      </div>
      <button type="button" className="btn btn--wide" onClick={() => save(true)}>Use the app’s own name and color</button>
    </Sheet>
  );
}

/** Add or edit a website. Its place in the dock follows an address change. */
export function ShortcutSheet({ existing, onClose }: { existing: Shortcut | null; onClose: () => void }) {
  const [name, setName] = useState(existing?.name ?? '');
  const [address, setAddress] = useState(existing?.url ?? '');
  const [error, setError] = useState('');
  const save = () => {
    const url = normalizeUrl(address);
    if (!url) return setError('Enter a web address, like www.khanacademy.org.');
    const label = name.trim() || url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0];
    update((s) => {
      const others = s.shortcuts.filter((x) => x.url !== existing?.url && x.url !== url);
      const index = existing ? s.shortcuts.findIndex((x) => x.url === existing.url) : others.length;
      const list = others.slice();
      list.splice(Math.max(0, Math.min(index, list.length)), 0, { name: label.slice(0, 60), url });
      const pinned = s.pinned && existing ? s.pinned.map((k) => (k === `web:${existing.url}` ? `web:${url}` : k)) : s.pinned;
      return { ...s, shortcuts: list.slice(0, 24), pinned };
    });
    onClose();
  };
  const remove = () => {
    if (!existing) return;
    update((s) => ({ ...s, shortcuts: s.shortcuts.filter((x) => x.url !== existing.url), pinned: s.pinned && s.pinned.filter((k) => k !== `web:${existing.url}`) }));
    onClose();
  };
  return (
    <Sheet title={existing ? 'Edit Website' : 'Add Website'} onClose={onClose} onDone={save} done="Save" cancel="Cancel">
      <label className="field"><span>Name</span><input value={name} maxLength={60} placeholder="Khan Academy" onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>Address</span><input value={address} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="www.khanacademy.org" onChange={(e) => { setAddress(e.target.value); setError(''); }} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      {!existing && (
        <div className="chips" aria-label="Suggestions">
          {[{ name: 'YouTube', url: 'https://www.youtube.com' }].concat(DEFAULT_SHORTCUTS).map((sc) => <button key={sc.url} type="button" className="chip" onClick={() => { setName(sc.name); setAddress(sc.url); }}>{sc.name}</button>)}
        </div>
      )}
      {existing && <button type="button" className="btn btn--danger btn--wide" onClick={remove}>Delete Website</button>}
    </Sheet>
  );
}

export function CatalogSheet({ snap, onClose }: { snap: Snapshot; onClose: () => void }) {
  const byKey = new Map(snap.apps.map((a) => [a.key, a] as const));
  const LABELS = { open: 'Open', store: snap.storeName ? `View in ${snap.storeName}` : 'View in app store', download: 'Download page', web: 'Web version' } as const;
  const run = (e: CatalogEntry, action: CatalogEntry['actions'][number]) => {
    if (action === 'open' && e.installed) launch(e.installed, e.name);
    else if (action === 'store') openStore(e.pkg, e.name);
    else if (action === 'download') openUrl(e.downloadPage, e.name);
    else if (action === 'web') openUrl(e.web, e.name);
  };
  return (
    <Sheet title="App Catalog" wide tall onClose={onClose}>
      <p className="muted">Classroom apps and what this display can really do with each one. Nothing installs from here.</p>
      <ul className="catalog">
        {snap.catalog.map((e) => {
          const app = e.installed ? byKey.get(e.installed) : undefined;
          const installable = e.actions.some((a) => a !== 'web');
          const reason = installable ? e.note : e.downloadPage ? 'Downloading it needs a web browser, and none is installed.' : 'There’s no way to install it on this display.';
          return (
            <li key={e.pkg}>
              <span className="catalog__art"><TileArt item={app ? { ...app } : { label: e.name, art: 'letter', color: '#59606e', color2: '#2c313b' }} /></span>
              <span className="catalog__text"><strong>{e.name}</strong><small>{e.about}</small>{reason && <small>{reason}</small>}</span>
              <span className="catalog__actions">{e.actions.map((a) => <button key={a} type="button" className={`btn ${a === 'open' ? 'btn--primary' : ''}`} onClick={() => run(e, a)}>{LABELS[a]}</button>)}</span>
            </li>
          );
        })}
      </ul>
    </Sheet>
  );
}

// ---- Timer, notes and messages ----------------------------------------------------------------------------

/** The running timer, floating at the top of the screen. */
export function TimerPill() {
  const timer = useTimer();
  const now = useNow(timer?.endsAt ? 250 : 60_000);
  if (!timer) return null;
  const left = timer.endsAt ? Math.max(0, timer.endsAt - now.getTime()) : timer.left;
  const over = left === 0;
  return (
    <div className={`timer-pill float ${over ? 'is-over' : ''}`} role="timer">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="9" strokeDasharray={`${(left / timer.total) * 56.5} 56.5`} transform="rotate(-90 12 12)" /></svg>
      <b>{over ? 'Time’s up' : formatDuration(left)}</b>
      {!over && <button type="button" aria-label={timer.endsAt ? 'Pause' : 'Resume'} onClick={toggleTimer}><Icon name={timer.endsAt ? 'pause' : 'play'} /></button>}
      <button type="button" aria-label="End timer" onClick={cancelTimer}><Icon name="close" /></button>
    </div>
  );
}

type Note = { title: string; text: string };
let note: Note | null = null;
const noteSubs = new Set<() => void>();
export const showNote = (next: Note | null) => { note = next; noteSubs.forEach((l) => l()); };
export const useNote = () => useSyncExternalStore((l) => { noteSubs.add(l); return () => { noteSubs.delete(l); }; }, () => note);

/** Toasts, messages sent from a phone, and a device asking to be linked. */
export function Messages({ pending, onAnswer }: { pending: LinkState['pending']; onAnswer: (yes: boolean) => void }) {
  const text = useToast();
  const message = useNote();
  return (
    <>
      {text && <div className="toast float" role="status" aria-live="polite">{text}</div>}
      {message && !pending && (
        <div className="note note--big float" role="alertdialog" aria-label="Message">
          <Icon name="message" />
          <div>{message.title && <strong>{message.title}</strong>}<p>{message.text}</p></div>
          <button type="button" className="btn" onClick={() => showNote(null)}>Dismiss</button>
        </div>
      )}
      {pending && (
        <div className="note float" role="alertdialog" aria-label="Link a device">
          <Icon name="phone" />
          <div><strong>Link {pending.name}?</strong><p>Check that it shows <b className="code">{pending.code}</b>. It will be able to control this home screen.</p></div>
          <button type="button" className="btn" onClick={() => onAnswer(false)}>Don’t Allow</button>
          <button type="button" className="btn btn--primary" onClick={() => onAnswer(true)}>Allow</button>
        </div>
      )}
    </>
  );
}
