// Settings, laid out like iPadOS: sections on a glass sidebar, grouped lists beside it.
import { useEffect, useState, type ReactNode } from 'react';
import type { IconName } from './icons.tsx';
import { Icon } from './icons.tsx';
import { defaultPinned, type Item } from './items.ts';
import {
  addCalendar, chooseHome, editCalendar, forgetDevice, homeStatus, isNative, launch, openClassic, openNetwork, openScreenShare, refreshSystem, removeCalendar,
  changeOver, renameDisplay, setLink, setQuality, setVolume, signInICloud, stopUsingAsHome, syncCalendars, toast, useAsHome, useCalendars, useLink, usePhotos, useSystem,
  type CalendarSource, type HomeStatus, type Snapshot,
} from './native.ts';
import { qr, qrPath } from './qr.ts';
import { sceneById, sceneCss } from './scenes.ts';
import { StandbyOptions } from './Standby.tsx';
import { useGlass } from './Stage.tsx';
import { ACCENTS, type Quality, type Shortcut } from './state.ts';
import { resetAll, update, useEngine } from './store.ts';
import { Group, Row, Segmented, Sheet, Slider, Switch, type AlertText } from './ui.tsx';
import { GlassOptions, WallpaperPicker } from './Wallpapers.tsx';

const SECTIONS = [
  { id: 'home', label: 'Home Screen', icon: 'grid', color: '#3464e0' },
  { id: 'wallpaper', label: 'Wallpaper & Glass', icon: 'photo', color: '#1f9fc4' },
  { id: 'standby', label: 'Standby', icon: 'moon', color: '#5e5ce6' },
  { id: 'devices', label: 'Apple Devices', icon: 'phone', color: '#7c828f' },
  { id: 'calendars', label: 'Calendars', icon: 'calendar', color: '#e5403a' },
  { id: 'display', label: 'Display & Speed', icon: 'speed', color: '#25a04b' },
  { id: 'system', label: 'System', icon: 'gear', color: '#5d6472' },
  { id: 'about', label: 'About', icon: 'info', color: '#5d6472' },
] as const satisfies readonly { id: string; label: string; icon: IconName; color: string }[];
export type Section = (typeof SECTIONS)[number]['id'];
type Ask = (alert: AlertText) => void;

/** "just now", "12 min ago", "3 h ago", "5 days ago" */
function ago(ms: number): string {
  const min = Math.floor((Date.now() - ms) / 60_000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 48 * 60) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} days ago`;
}

export function Settings({ snap, items, section, setSection, ask, onClose, onStandby, onEditHome, onEditWebsite, onCatalog, onAddCalendar }: {
  snap: Snapshot; items: Item[]; section: Section; setSection: (s: Section) => void; ask: Ask; onClose: () => void; onStandby: () => void; onEditHome: () => void;
  onEditWebsite: (existing: Shortcut | null) => void; onCatalog: () => void; onAddCalendar: () => void;
}) {
  useGlass();
  const panes: Record<Section, () => ReactNode> = {
    home: () => <HomePane snap={snap} items={items} onEditHome={onEditHome} onEditWebsite={onEditWebsite} ask={ask} />,
    wallpaper: () => <WallpaperPane />,
    standby: () => <><Group><Row label="Preview Standby" onClick={onStandby} /></Group><StandbyOptions /></>,
    devices: () => <DevicesPane ask={ask} />,
    calendars: () => <CalendarsPane ask={ask} onAdd={onAddCalendar} />,
    display: () => <DisplayPane />,
    system: () => <SystemPane snap={snap} onCatalog={onCatalog} />,
    about: () => <AboutPane snap={snap} ask={ask} />,
  };
  return (
    <div className="settings">
      <nav className="settings__side lg" data-mat="panel" data-layer="page" aria-label="Settings">
        <header><button type="button" className="icon-btn" aria-label="Back to Home" onClick={onClose}><Icon name="back" /></button><h1>Settings</h1></header>
        {SECTIONS.map((s) => (
          <button key={s.id} type="button" aria-current={s.id === section ? 'page' : undefined} className={`side-row ${s.id === section ? 'is-on' : ''}`} onClick={() => setSection(s.id)}>
            <span className="row__icon" style={{ background: s.color }}><Icon name={s.icon} /></span>{s.label}
          </button>
        ))}
      </nav>
      <main className="settings__pane" key={section}>
        <h2>{SECTIONS.find((s) => s.id === section)!.label}</h2>
        {panes[section]()}
      </main>
    </div>
  );
}

function HomePane({ snap, items, onEditHome, onEditWebsite, ask }: { snap: Snapshot; items: Item[]; onEditHome: () => void; onEditWebsite: (existing: Shortcut | null) => void; ask: Ask }) {
  const tileSize = useEngine((s) => s.tileSize);
  const homeOrder = useEngine((s) => s.homeOrder);
  const hour24 = useEngine((s) => s.hour24);
  const shortcuts = useEngine((s) => s.shortcuts);
  const hidden = useEngine((s) => s.hidden);
  const off = items.filter((i) => hidden.indexOf(i.key) >= 0);
  return (
    <>
      <Group footer="Press and hold any app or widget on Home for more. While editing, drag the Dock and the widgets into order.">
        <Row label="Edit Home Screen" detail="Arrange the Dock and widgets" onClick={onEditHome} />
        <Row label="App size"><Segmented label="App size" value={tileSize} options={[['l', 'Large'], ['m', 'Medium'], ['s', 'Small']]} onChange={(v) => update((s) => ({ ...s, tileSize: v }))} /></Row>
        <Row label="Under the Dock"><Segmented label="Under the Dock" value={homeOrder} options={[['apps', 'Apps first'], ['widgets', 'Widgets first']]} onChange={(v) => update((s) => ({ ...s, homeOrder: v }))} /></Row>
        <Row label="24-hour time"><Switch label="24-hour time" on={hour24} onChange={(v) => update((s) => ({ ...s, hour24: v }))} /></Row>
      </Group>
      <Group title="Websites" footer={snap.hasBrowser ? 'Websites open in the display’s browser.' : 'No web browser is installed, so websites are left off Home.'}>
        {shortcuts.map((sc) => <Row key={sc.url} label={sc.name} detail={sc.url.replace(/^https?:\/\//, '')} onClick={() => onEditWebsite(sc)} />)}
        <Row label="Add Website" onClick={() => onEditWebsite(null)} />
      </Group>
      {off.length > 0 && (
        <Group title="Hidden from Home">
          {off.map((i) => <Row key={i.key} label={i.label}><button type="button" className="btn" onClick={() => update((s) => ({ ...s, hidden: s.hidden.filter((k) => k !== i.key) }))}>Show</button></Row>)}
        </Group>
      )}
      <Group>
        <Row label="Reset the Dock" danger onClick={() => ask({ title: 'Reset the Dock?', text: 'It goes back to the first classroom tools, YouTube and Infly Engine.', action: 'Reset', run: () => update((s) => ({ ...s, pinned: defaultPinned(snap) })) })} />
      </Group>
    </>
  );
}

function WallpaperPane() {
  const chosen = sceneById(useEngine((s) => s.wallpaper), usePhotos());
  return (
    <>
      <div className="wall-now" style={{ background: sceneCss(chosen, true) }} aria-hidden="true"><b>9:41</b><span><i /><i /><i /><i /><i /></span></div>
      <GlassOptions />
      <WallpaperPicker />
    </>
  );
}

function DevicesPane({ ask }: { ask: Ask }) {
  const link = useLink();
  const system = useSystem();
  const [name, setName] = useState(link.name);
  useEffect(() => setName(link.name), [link.name]);
  const code = link.on && link.url ? qr(link.url) : null;
  return (
    <>
      <Group footer="A linked device can move around Home, open websites, start the class timer, show a message and send photos. Each new device has to be allowed here first. Both need the same Wi‑Fi, and others on it could read what is sent, so keep private things out.">
        <Row label="Link iPhone, iPad and Mac"><Switch label="Link Apple devices" on={link.on} onChange={setLink} /></Row>
        <Row label="This display’s name"><input className="row__input" value={name} maxLength={30} aria-label="This display’s name" onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== link.name && renameDisplay(name.trim())} /></Row>
      </Group>
      {link.error && <p className="error" role="alert">{link.error}</p>}
      {code && (
        <section className="qr">
          <svg viewBox={`-3 -3 ${code.length + 6} ${code.length + 6}`} role="img" aria-label="Link code" shapeRendering="crispEdges"><rect x="-3" y="-3" width={code.length + 6} height={code.length + 6} rx="2.5" fill="#fff" /><path d={qrPath(code)} fill="#0b0d14" /></svg>
          <div>
            <h3>Scan with the Camera app</h3>
            <p>Open the link, check that both screens show the same four digits, then tap Allow here.</p>
            <p>On iPhone, tap Share, then Add to Home Screen, and it opens like an app.</p>
          </div>
        </section>
      )}
      {link.on && (
        <Group footer="Lets a linked device go Home or open a website while another app is open. Android calls it Display Over Other Apps and asks you on its own page.">
          <Row label="Work Over Other Apps"><Switch label="Work over other apps" on={link.over} onChange={changeOver} /></Row>
        </Group>
      )}
      {link.devices.length > 0 && (
        <Group title="Linked">
          {link.devices.map((d) => <Row key={d.id} icon="phone" label={d.name} detail={`Last used ${ago(d.lastSeen)}`}><button type="button" className="btn" onClick={() => ask({ title: `Forget ${d.name}?`, text: 'It has to be allowed again before it can control this display.', action: 'Forget', run: () => forgetDevice(d.id) })}>Forget</button></Row>)}
        </Group>
      )}
      <Group title="AirPlay" footer="AirDrop, Handoff and the shared clipboard only work between Apple’s own devices, so no Android display can join them.">
        {system.screenShare
          ? <Row label={`Mirror a screen with ${system.screenShare}`} detail="Turn on AirPlay there, then pick this display from Control Center on iPhone" onClick={() => openScreenShare(system.screenShare)} />
          : <Row label="No screen-sharing app is installed" />}
      </Group>
    </>
  );
}

function CalendarsPane({ ask, onAdd }: { ask: Ask; onAdd: () => void }) {
  const { sources, syncing } = useCalendars();
  const colors = Object.values(ACCENTS);
  const detail = (c: CalendarSource) => c.error || `${c.kind === 'icloud' ? `iCloud · ${c.account}` : 'Link'} · ${c.lastSync ? `updated ${ago(c.lastSync)}` : 'not updated yet'}`;
  return (
    <>
      <Group footer="Events show on Home, in the Calendar and Up Next widgets, and in Standby. They are kept on this display only.">
        {sources.map((c) => (
          <Row key={c.id} label={c.name} detail={detail(c)}>
            <button type="button" className="swatch" aria-label={`Change color of ${c.name}`} style={{ background: c.color }} onClick={() => editCalendar({ ...c, color: colors[(colors.indexOf(c.color as never) + 1) % colors.length] })} />
            <Switch label={`Show ${c.name}`} on={c.on} onChange={(on) => editCalendar({ ...c, on })} />
            <button type="button" className="icon-btn" aria-label={`Remove ${c.name}`} onClick={() => ask({ title: `Remove ${c.name}?`, text: 'Its events leave this display. The calendar itself isn’t changed.', action: 'Remove', run: () => removeCalendar(c.id) })}><Icon name="trash" /></button>
          </Row>
        ))}
        {sources.length === 0 && <Row label="No calendars yet" />}
        {sources.length > 0 && <Row label={syncing ? 'Updating…' : 'Update Now'} onClick={syncCalendars} />}
      </Group>
      <Group title="Add" footer="For a shared classroom display, a calendar link is safer than signing in: anyone in the room can see what the display can see. On iPhone, open Calendar, tap Calendars, then the ⓘ beside one, turn on Public Calendar and copy its link.">
        <Row icon="link" color="#0a84ff" label="Calendar Link" detail="A public iCloud, Google or Outlook calendar" onClick={onAdd} />
        <Row icon="lock" color="#7c828f" label="Sign In to iCloud" detail="For private calendars, with an app‑specific password from account.apple.com" onClick={signInICloud} />
      </Group>
    </>
  );
}

export function CalendarSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [color, setColor] = useState<string>(ACCENTS.blue);
  const [error, setError] = useState('');
  const save = () => {
    const wrong = /^(webcal|https?):\/\/\S+$/i.test(url.trim()) ? addCalendar(name.trim() || 'Calendar', url.trim(), color) : 'Paste the whole link. It starts with webcal:// or https://.';
    if (wrong) setError(wrong);
    else onClose();
  };
  return (
    <Sheet title="Calendar Link" cancel="Cancel" done="Add" onClose={onClose} onDone={save}>
      <label className="field"><span>Name</span><input value={name} maxLength={40} placeholder="School" onChange={(e) => setName(e.target.value)} /></label>
      <label className="field"><span>Link</span><input value={url} inputMode="url" autoCapitalize="off" autoCorrect="off" spellCheck={false} placeholder="webcal://p01-caldav.icloud.com/published/…" onChange={(e) => { setUrl(e.target.value); setError(''); }} /></label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="field"><span>Color</span>
        <span className="swatches" role="radiogroup" aria-label="Color">{Object.values(ACCENTS).map((c) => <button key={c} type="button" role="radio" aria-checked={c === color} aria-label={c} className={`swatch ${c === color ? 'is-on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} />)}</span>
      </div>
      <p className="muted">Easier: link an iPhone in Apple Devices and paste the calendar’s link there.</p>
    </Sheet>
  );
}

function DisplayPane() {
  const system = useSystem();
  const largeText = useEngine((s) => s.largeText);
  const quality = useEngine((s) => s.quality);
  useEffect(() => {
    refreshSystem();
    const timer = window.setInterval(refreshSystem, 5000);
    return () => window.clearInterval(timer);
  }, []);
  const pick = (q: Quality) => { update((s) => ({ ...s, quality: q })); setQuality(q); };
  const days = Math.floor(system.uptimeHours / 24);
  return (
    <>
      <Group footer={`${system.still ? `Home is drawn at ${system.still} when still and ${system.drawn} while it moves. ` : ''}Fast leaves the most power for other apps. Nothing is redrawn while nothing moves.`}>
        <Row label="Drawing"><Segmented label="Drawing" value={quality} options={[['auto', 'Automatic'], ['fast', 'Fast'], ['balanced', 'Balanced'], ['sharp', 'Sharp']]} onChange={pick} /></Row>
        <Row label="Larger text"><Switch label="Larger text" on={largeText} onChange={(v) => update((s) => ({ ...s, largeText: v }))} /></Row>
      </Group>
      <Group>
        <Row label="Network" value={system.network === 'none' ? 'Offline' : system.networkName || (system.network === 'wifi' ? 'Wi‑Fi' : 'Ethernet')} onClick={openNetwork} />
        {system.volume >= 0 && <Row label="Volume"><Slider label="Volume" value={system.volume} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={setVolume} /></Row>}
      </Group>
      <Group title="Health" footer={days >= 7 ? `This display has been on for ${days} days. Restarting it once a week clears memory that apps leave behind, which helps with slowdowns.` : undefined}>
        <Row label="Free memory" value={system.memoryTotal ? `${(system.memoryFree / 1024).toFixed(1)} of ${(system.memoryTotal / 1024).toFixed(1)} GB` : '—'} />
        <Row label="Running for" value={days >= 1 ? `${days} ${days === 1 ? 'day' : 'days'}` : `${system.uptimeHours} h`} />
      </Group>
    </>
  );
}

function useHomeStatus(): HomeStatus {
  const [status, setStatus] = useState(homeStatus);
  useEffect(() => {
    const refresh = () => setStatus(homeStatus());
    window.addEventListener('native-resume', refresh);
    const timer = window.setInterval(refresh, 2000); // the system dialog doesn't always pause us
    return () => {
      window.removeEventListener('native-resume', refresh);
      window.clearInterval(timer);
    };
  }, []);
  return status;
}

function SystemPane({ snap, onCatalog }: { snap: Snapshot; onCatalog: () => void }) {
  const home = useHomeStatus();
  return (
    <>
      <Group title="Home button" footer={home.isDefault ? '“Stop Using as Home” gives the Home button back to the display’s original home screen.' : 'Android asks you to confirm. You can change back at any time.'}>
        <Row label="Classroom Home is the Home screen" value={home.isDefault ? 'Yes' : home.alias ? 'Not chosen yet' : 'No'} />
        {home.alias ? <Row label="Choose the Home App" onClick={chooseHome} /> : <Row label="Use as Home" onClick={useAsHome} />}
        {home.alias && <Row label="Stop Using as Home" danger onClick={() => { stopUsingAsHome(); toast('The Home button opens the original home screen again.'); }} />}
      </Group>
      <Group title="Android">
        {snap.settings && <Row label="Android Settings" detail="Wi‑Fi, apps, storage and updates" onClick={() => launch('settings', snap.settings!.label)} />}
        {snap.homes.map((h) => <Row key={h.key} label={h.label} detail="The display’s original home screen" onClick={() => launch(`home:${h.key}`, h.label)} />)}
        <Row label="Classic Home" detail="Classroom Home’s simple backup screen" onClick={openClassic} />
      </Group>
      <Group><Row label="App Catalog" detail="Classroom apps that can work on this display" onClick={onCatalog} /></Group>
    </>
  );
}

function AboutPane({ snap, ask }: { snap: Snapshot; ask: Ask }) {
  return (
    <>
      <Group footer="No accounts, ads or tracking. Classroom Home only uses the internet for the calendars you add, and only answers devices on your own network while Apple Devices is on.">
        <Row label="Classroom Home" value={snap.version} />
        <Row label="This display" value={snap.device} />
        <Row label="App stores" value={snap.apps.filter((a) => a.store).map((a) => a.label).join(', ') || 'None'} />
        <Row label="Google Play services" value={snap.hasPlayServices ? 'Yes' : 'No'} />
        {!isNative && <Row label="Preview" value="Sample apps and events" />}
      </Group>
      <Group title="Open source" footer="Not made by or connected with Apple. The icons, wallpapers and glass were made for this app.">
        <Row label="Classroom Home" value="MIT License" />
        <Row label="Inter typeface" value="SIL Open Font License" />
        <Row label="React" value="MIT License" />
      </Group>
      <Group>
        <Row label="Reset Everything" danger onClick={() => ask({ title: 'Reset Classroom Home?', text: 'The Dock, widgets, websites, wallpaper and Standby go back to how they started. Calendars and linked devices stay.', action: 'Reset', run: resetAll })} />
      </Group>
    </>
  );
}
