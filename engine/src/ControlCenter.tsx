// Control Center: the network, screen sharing, volume, the class timer and Standby, plus the display's inputs.
import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { Icon, type IconName } from './icons.tsx';
import { openInput, openInputMenu, openNetwork, openScreenShare, refreshSystem, setVolume, useLink, useSystem } from './native.ts';
import { kickGlass, useGlass } from './Stage.tsx';
import { cancelTimer, startTimer, useTimer } from './timer.ts';
import { Sheet } from './ui.tsx';

function Module({ icon, title, detail, on = false, onClick, className = '' }: { icon: IconName; title: string; detail: string; on?: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`module lg ${on ? 'is-on' : ''} ${className}`} onClick={onClick}>
      <span className="module__icon"><Icon name={icon} /></span>
      <span className="module__text"><strong>{title}</strong><small>{detail}</small></span>
    </button>
  );
}

/** A tall glass slider, dragged anywhere along its height. */
function LevelSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const [level, setLevel] = useState(value);
  const held = useRef(false);
  useEffect(() => { if (!held.current) setLevel(value); }, [value]);
  const set = (v: number) => { const next = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100; setLevel(next); onChange(next); };
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    set((b.bottom - e.clientY) / b.height);
  };
  return (
    <div className="level lg" role="slider" aria-label="Volume" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(level * 100)} tabIndex={0} style={{ '--level': level } as CSSProperties}
      onPointerDown={(e) => { held.current = true; e.currentTarget.setPointerCapture(e.pointerId); drag(e); }}
      onPointerMove={(e) => held.current && drag(e)}
      onPointerUp={() => { held.current = false; }} onPointerCancel={() => { held.current = false; }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); set(level + (e.key === 'ArrowUp' ? 0.05 : -0.05)); }
      }}
    >
      <span className="level__fill" />
      <Icon name={level === 0 ? 'mute' : 'volume'} />
    </div>
  );
}

export function ControlCenter({ onClose, onInputs, onStandby, onDevices }: { onClose: () => void; onInputs: () => void; onStandby: () => void; onDevices: () => void }) {
  const system = useSystem();
  const link = useLink();
  const timer = useTimer();
  const first = useRef<HTMLDivElement>(null);
  useGlass();
  useEffect(() => { refreshSystem(); first.current?.querySelector('button')?.focus({ preventScroll: true }); kickGlass(900); }, []);
  const net = system.network === 'none' ? 'Offline' : system.network === 'ethernet' ? 'Ethernet' : 'Wi‑Fi';
  return (
    <div className="layer" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="control" ref={first} role="dialog" aria-modal="true" aria-label="Control Center">
        <Module className="module--wide" icon={system.network === 'none' ? 'offline' : system.network} title={net} detail={system.network === 'none' ? 'Tap to connect' : system.networkName || system.ip || 'Connected'} on={system.network !== 'none'} onClick={openNetwork} />
        {system.volume >= 0 && <LevelSlider value={system.volume} onChange={setVolume} />}
        <Module icon="input" title="Inputs" detail={`${system.inputs.filter((i) => i.live).length || 'None'} connected`} onClick={onInputs} />
        <Module icon="moon" title="Standby" detail="Start now" onClick={onStandby} />
        <Module className="module--wide" icon="share" title="Screen Sharing" detail={system.screenShare ? `AirPlay and casting with ${system.screenShare}` : 'No receiver is installed'} onClick={() => system.screenShare && openScreenShare(system.screenShare)} />
        <Module className="module--wide" icon="phone" title="Apple Devices" detail={link.on ? `On · ${link.devices.length} linked` : 'Off'} on={link.on} onClick={onDevices} />
        <div className="module module--timer lg">
          <span className="module__icon"><Icon name="timer" /></span>
          <span className="module__text"><strong>Timer</strong><small>{timer ? 'Running' : 'Minutes'}</small></span>
          <span className="module__row">
            {timer
              ? <button type="button" onClick={cancelTimer}>End</button>
              : [1, 3, 5, 10, 15].map((m) => <button key={m} type="button" onClick={() => { startTimer(m); onClose(); }}>{m}</button>)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function InputsSheet({ onClose }: { onClose: () => void }) {
  const system = useSystem();
  useEffect(() => refreshSystem(), []);
  return (
    <Sheet title="Inputs" onClose={onClose}>
      <ul className="inputs">
        {system.inputs.map((input) => (
          <li key={input.id}>
            <button type="button" className="input-card" onClick={() => { onClose(); openInput(input); }}>
              <Icon name="display" /><strong>{input.name}</strong><small>{input.live ? 'Connected' : 'Nothing plugged in'}</small>{input.live && <i />}
            </button>
          </li>
        ))}
      </ul>
      {system.inputs.length === 0 && <p className="muted">This display doesn’t list its inputs for apps.</p>}
      <button type="button" className="btn btn--wide" onClick={() => { onClose(); openInputMenu(); }}>Open the display’s own input menu</button>
    </Sheet>
  );
}
