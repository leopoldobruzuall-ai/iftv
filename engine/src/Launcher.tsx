// Classroom Home: an Apple TV–style home screen for a classroom display. This file holds the screen
// that is showing (Home, Settings or Standby), whatever is open on top of it, and the remote's keys.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ControlCenter, InputsSheet } from './ControlCenter.tsx';
import { Home, useSelected } from './Home.tsx';
import { allItems, defaultPinned, type Item } from './items.ts';
import { CatalogSheet, Menu, Messages, SearchLayer, ShortcutSheet, TileSheet, TimerPill, showNote, type MenuAction } from './Layers.tsx';
import { answerDevice, appInfo, isNative, legacy, nativeReady, openUrl, toast, useLink, useSnapshot } from './native.ts';
import { CalendarSheet, Settings, type Section } from './Settings.tsx';
import { ARROWS, moveFocus } from './spatial.ts';
import { StageCanvas, useGlass } from './Stage.tsx';
import { Standby, useInactivity } from './Standby.tsx';
import { ACCENTS, importLegacy, type Shortcut, type Widget } from './state.ts';
import { reloadFromStorage, update, useEngine } from './store.ts';
import { startTimer } from './timer.ts';
import { Alert, type AlertText } from './ui.tsx';
import { KIND_INFO, WidgetEditor, WidgetGallery, removeWidget, usePhotoOfNow } from './widgets.tsx';

type Layer =
  | { type: 'search'; initial: string }
  | { type: 'control' } | { type: 'inputs' } | { type: 'gallery' } | { type: 'catalog' }
  | { type: 'widget'; id: string }
  | { type: 'menu'; rect: DOMRect; title: string; item: Item | null; actions: MenuAction[] }
  | { type: 'website'; existing: Shortcut | null }
  | { type: 'tile'; item: Item }
  | { type: 'alert'; alert: AlertText } | { type: 'calendar' };

declare global {
  interface Window { __back?: () => boolean; __home?: () => void; __menu?: () => void; __remote?: (json: string) => void }
}

/** What a linked iPhone, iPad or Mac can ask for (sent by the Android side once the device is approved). */
type Remote =
  | { type: 'key'; key: string } | { type: 'text'; text: string } | { type: 'open'; url: string }
  | { type: 'timer'; minutes: number } | { type: 'message'; title: string; text: string } | { type: 'standby'; on: boolean }
  | { type: 'photo'; id: string };

export function Launcher() {
  const snap = useSnapshot();
  const link = useLink();
  const [screen, setScreen] = useState<'home' | 'settings' | 'standby'>(() => (window.location.hash === '#standby' ? 'standby' : window.location.hash === '#settings' ? 'settings' : 'home'));
  const [editing, setEditing] = useState(false);
  const [layer, setLayer] = useState<Layer | null>(null);
  const standby = useEngine((s) => s.standby);
  const savedPinned = useEngine((s) => s.pinned);
  const hidden = useEngine((s) => s.hidden);
  const tiles = useEngine((s) => s.tiles);
  const shortcuts = useEngine((s) => s.shortcuts);
  const legacyImported = useEngine((s) => s.legacyImported);
  const accent = useEngine((s) => s.accent);
  const largeText = useEngine((s) => s.largeText);
  const contrast = useEngine((s) => s.contrast);
  const tileSize = useEngine((s) => s.tileSize);
  const goTop = useRef<() => boolean>(() => false);
  const [section, setSection] = useState<Section>('home');
  useGlass();

  // The old native home screen's favorites, shortcuts and widgets come across once.
  useEffect(() => {
    if (!legacyImported) update((s) => importLegacy(s, legacy()));
  }, [legacyImported]);
  useEffect(() => {
    if (snap && savedPinned === null && legacyImported) update((s) => (s.pinned ? s : { ...s, pinned: defaultPinned(snap) }));
  }, [snap, savedPinned, legacyImported]);
  useEffect(() => nativeReady(), []);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.setProperty('--accent', ACCENTS[accent]);
    root.classList.toggle('large', largeText);
    root.classList.toggle('contrast', contrast);
    root.dataset.tiles = tileSize;
  }, [accent, largeText, contrast, tileSize]);
  // Infly Engine (another page) may have changed the wallpaper while we were in the background.
  useEffect(() => {
    const refresh = () => document.visibilityState === 'visible' && reloadFromStorage();
    window.addEventListener('native-resume', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('native-resume', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  useInactivity(standby.enabled && screen !== 'standby', standby.timeoutMin, () => { setLayer(null); setEditing(false); setScreen('standby'); });

  const items = useMemo(() => (snap ? allItems(snap, shortcuts, tiles) : []), [snap, shortcuts, tiles]);
  const known = useMemo(() => new Set(items.map((i) => i.key)), [items]);
  const pinned = useMemo(() => (savedPinned ?? []).filter((k) => known.has(k)), [savedPinned, known]);
  // Dock apps that are uninstalled for now stay saved, after the visible ones.
  const savePinned = (visible: string[]) => update((s) => ({ ...s, pinned: visible.concat((s.pinned ?? []).filter((k) => !known.has(k) && visible.indexOf(k) < 0)) }));

  const home = () => { setLayer(null); setEditing(false); setScreen('home'); };
  const back = (): boolean => {
    if (layer) setLayer(null);
    else if (screen === 'standby') setScreen('home');
    else if (screen === 'settings') setScreen('home');
    else if (editing) setEditing(false);
    else return goTop.current();
    return true;
  };

  const itemMenu = (item: Item, el: Element) => {
    const inDock = pinned.indexOf(item.key) >= 0;
    const off = hidden.indexOf(item.key) >= 0;
    const site = item.web ? shortcuts.find((x) => `web:${x.url}` === item.key) : undefined;
    const actions: MenuAction[] = [{ label: 'Open', icon: 'open', run: () => item.open(el) }];
    if (item.pinnable) {
      actions.push(inDock
        ? { label: 'Remove from Dock', icon: 'dock', run: () => savePinned(pinned.filter((k) => k !== item.key)) }
        : { label: 'Add to Dock', icon: 'dock', run: () => savePinned(pinned.concat(item.key)) });
    }
    actions.push({ label: 'Edit Home Screen', icon: 'grid', run: () => { setScreen('home'); setEditing(true); } });
    actions.push(site ? { label: 'Edit Website', icon: 'pencil', run: () => setLayer({ type: 'website', existing: site }) } : { label: 'Name & Color', icon: 'palette', run: () => setLayer({ type: 'tile', item }) });
    if (item.pkg && isNative) actions.push({ label: 'App Info', icon: 'info', run: () => appInfo(item.pkg!) });
    if (item.pinnable && !inDock) {
      actions.push(off
        ? { label: 'Show on Home', icon: 'show', run: () => update((s) => ({ ...s, hidden: s.hidden.filter((k) => k !== item.key) })) }
        : { label: 'Hide from Home', icon: 'hide', run: () => { update((s) => ({ ...s, hidden: s.hidden.concat(item.key) })); toast(`${item.label} is hidden. Search still finds it.`); } });
    }
    setLayer({ type: 'menu', rect: (el.querySelector('.art') ?? el).getBoundingClientRect(), title: item.label, item, actions });
  };
  const widgetMenu = (w: Widget, el: Element) => setLayer({
    type: 'menu', rect: el.getBoundingClientRect(), title: w.title || KIND_INFO[w.kind].name, item: null, actions: [
      { label: 'Edit Widget', icon: 'pencil', run: () => setLayer({ type: 'widget', id: w.id }) },
      { label: 'Edit Home Screen', icon: 'grid', run: () => setEditing(true) },
      { label: 'Remove Widget', icon: 'trash', danger: true, run: () => removeWidget(w.id) },
    ],
  });

  // The Android side calls these for Back, Home, the remote's Menu key and linked devices.
  const latest = useRef({ back, home, menu: () => {}, remote: (_: Remote) => {} });
  latest.current = {
    back,
    home: () => { const top = screen === 'home' && !layer && !editing; home(); if (top) goTop.current(); },
    menu: () => {
      const el = document.activeElement as HTMLElement | null;
      if (el && el.dataset.menu) el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
      else if (layer) setLayer(null);
      else if (screen === 'home') setEditing(!editing);
    },
    remote: (r) => {
      if (r.type === 'key') {
        if (r.key === 'back') latest.current.back();
        else if (r.key === 'home') latest.current.home();
        else if (r.key === 'menu') latest.current.menu();
        else {
          const target = document.activeElement ?? document.body;
          target.dispatchEvent(new KeyboardEvent('keydown', { key: r.key, bubbles: true, cancelable: true }));
          if (r.key === 'Enter' && target instanceof HTMLElement && target !== document.body) target.click(); // made-up keys don't press buttons by themselves
        }
      } else if (r.type === 'text') setLayer({ type: 'search', initial: r.text });
      else if (r.type === 'open') openUrl(r.url, r.url);
      else if (r.type === 'timer') startTimer(r.minutes);
      else if (r.type === 'message') showNote({ title: r.title, text: r.text });
      else if (r.type === 'standby') setScreen(r.on ? 'standby' : 'home');
      else if (r.type === 'photo') toast('Photo added. Find it in Settings, under Wallpaper.');
    },
  };
  useEffect(() => {
    window.__back = () => latest.current.back();
    window.__home = () => latest.current.home();
    window.__menu = () => latest.current.menu();
    window.__remote = (json) => latest.current.remote(JSON.parse(json) as Remote);
  }, []);

  // Focus shows only after a key is pressed (remote or keyboard), never after a tap. A class rather
  // than :focus-visible, which older Android WebViews (Chromium 83) don't support.
  useEffect(() => {
    const root = document.documentElement;
    const keys = () => root.classList.add('kbd');
    const pointer = () => root.classList.remove('kbd');
    window.addEventListener('keydown', keys, true);
    window.addEventListener('pointerdown', pointer, true);
    return () => {
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('pointerdown', pointer, true);
    };
  }, []);

  // With a remote something is always in focus: the first control of whatever opens, then the tile it was on before.
  const lastFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      if (!el.closest('.layer')) lastFocus.current = el;
    };
    document.addEventListener('focusin', onFocus);
    return () => document.removeEventListener('focusin', onFocus);
  }, []);
  useEffect(() => {
    if (screen === 'standby' || !document.documentElement.classList.contains('kbd')) return;
    if (!layer) lastFocus.current?.focus({ preventScroll: true });
    const top = document.querySelector('.layer') ?? document.querySelector('.screen');
    if (top && !top.contains(document.activeElement)) moveFocus('down', top);
  }, [layer, screen]);

  // Arrow keys move focus like a TV remote; Esc goes back; typing anywhere on Home starts a search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || (screen === 'standby' && !layer)) return;
      const target = e.target as HTMLElement;
      const typing = !!target.matches && target.matches('input, textarea, select');
      const dir = ARROWS[e.key];
      if (dir) {
        if (typing && (target.tagName !== 'INPUT' || dir === 'left' || dir === 'right')) return;
        const layers = document.querySelectorAll('.layer');
        if (moveFocus(dir, layers.length ? layers[layers.length - 1] : document.querySelector('.screen') ?? document)) e.preventDefault();
      } else if (e.key === 'Escape') {
        if (latest.current.back()) e.preventDefault();
      } else if (!typing && !layer && screen === 'home' && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        setLayer({ type: 'search', initial: e.key });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, layer]);

  const close = () => setLayer(null);
  const open = (what: 'search' | 'inputs' | 'control' | 'settings' | 'gallery' | 'website') => {
    if (what === 'settings') { setLayer(null); setScreen('settings'); }
    else if (what === 'search') setLayer({ type: 'search', initial: '' });
    else if (what === 'website') setLayer({ type: 'website', existing: null });
    else setLayer({ type: what });
  };

  return (
    <>
      <HomeStage standby={screen === 'standby'} recede={layer ? 0.62 : screen === 'settings' ? 0.9 : 0} modal={!!layer || screen === 'standby'} />
      {screen !== 'settings' && (
        <div className={`screen ${layer || screen !== 'home' ? 'is-away' : ''}`} aria-hidden={!!layer || screen !== 'home'}>
          {snap && (
            <Home items={items} pinned={pinned} savePinned={savePinned} hidden={hidden} editing={editing} setEditing={setEditing}
              onItemMenu={itemMenu} onWidgetMenu={widgetMenu} open={open} editWidget={(id) => setLayer({ type: 'widget', id })} goTop={goTop} />
          )}
        </div>
      )}
      {screen === 'settings' && snap && (
        <div className={`screen ${layer ? 'is-away' : ''}`}>
          <Settings snap={snap} items={items} onClose={() => setScreen('home')} section={section} setSection={setSection} onStandby={() => setScreen('standby')}
            ask={(alert) => setLayer({ type: 'alert', alert })} onAddCalendar={() => setLayer({ type: 'calendar' })}
            onEditHome={() => { setScreen('home'); setEditing(true); }} onEditWebsite={(existing) => setLayer({ type: 'website', existing })} onCatalog={() => setLayer({ type: 'catalog' })} />
        </div>
      )}
      {screen === 'standby' && <Standby onExit={() => setScreen('home')} />}

      {layer?.type === 'search' && snap && <SearchLayer initial={layer.initial} items={items} snap={snap} onClose={close} onItemMenu={itemMenu} />}
      {layer?.type === 'menu' && <Menu {...layer} onClose={close} />}
      {layer?.type === 'control' && <ControlCenter onClose={close} onInputs={() => setLayer({ type: 'inputs' })} onStandby={() => { close(); setScreen('standby'); }} onDevices={() => { setSection('devices'); open('settings'); }} />}
      {layer?.type === 'inputs' && <InputsSheet onClose={close} />}
      {layer?.type === 'gallery' && <WidgetGallery onClose={close} onAdded={(w) => setLayer(w.kind === 'infly' ? { type: 'widget', id: w.id } : null)} />}
      {layer?.type === 'widget' && <EditWidget id={layer.id} onClose={close} />}
      {layer?.type === 'catalog' && snap && <CatalogSheet snap={snap} onClose={close} />}
      {layer?.type === 'website' && <ShortcutSheet existing={layer.existing} onClose={close} />}
      {layer?.type === 'tile' && <TileSheet item={layer.item} onClose={close} />}
      {layer?.type === 'alert' && <Alert {...layer.alert} onClose={close} />}
      {layer?.type === 'calendar' && <CalendarSheet onClose={close} />}

      <div className="stack">
        {screen !== 'settings' && !layer && <TimerPill />}
        <Messages pending={link.pending} onAnswer={(yes) => link.pending && answerDevice(link.pending.id, yes)} />
      </div>
    </>
  );
}

/** The wallpaper takes the color of the app in focus, so it follows the selection on its own. */
function HomeStage({ standby, recede, modal }: { standby: boolean; recede: number; modal: boolean }) {
  const item = useSelected();
  const wallpaper = useEngine((s) => s.wallpaper);
  const dim = useEngine((s) => s.dim);
  const sb = useEngine((s) => s.standby);
  const photo = usePhotoOfNow('mine', 2);
  return <StageCanvas photo={standby && sb.layout === 'photos' ? photo : undefined} sceneId={standby && sb.background === 'own' ? sb.wallpaper : wallpaper} color={item ? item.glow ?? item.color : null} standby={standby} recede={recede} modal={modal} dim={standby ? sb.dim : dim} />;
}

function EditWidget({ id, onClose }: { id: string; onClose: () => void }) {
  const widget = useEngine((s) => s.widgets.find((w) => w.id === id));
  useEffect(() => { if (!widget) onClose(); }, [widget, onClose]);
  return widget ? <WidgetEditor widget={widget} onClose={onClose} /> : null;
}
