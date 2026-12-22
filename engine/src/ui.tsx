// The controls every screen shares, drawn after iPadOS: sheets, grouped lists, segments, switches, sliders.
import type { ReactNode } from 'react';
import { Icon, type IconName } from './icons.tsx';
import { useGlass } from './Stage.tsx';
import { ACCENTS, ACCENT_NAMES, type Accent } from './state.ts';

export function Sheet({ title, wide = false, tall = false, onClose, onDone, done = 'Done', cancel, children }: {
  title: ReactNode; wide?: boolean; tall?: boolean; onClose: () => void; onDone?: () => void; done?: string; cancel?: string; children: ReactNode;
}) {
  useGlass();
  return (
    <div className="layer layer--center" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form className={`sheet lg ${wide ? 'sheet--wide' : ''} ${tall ? 'sheet--tall' : ''}`} data-mat="panel" role="dialog" aria-modal="true" onSubmit={(e) => { e.preventDefault(); (onDone ?? onClose)(); }}>
        <header className="sheet__head">
          {cancel ? <button type="button" className="btn" onClick={onClose}>{cancel}</button> : <span />}
          <h2>{title}</h2>
          <button type="submit" className="btn btn--primary">{done}</button>
        </header>
        <div className="sheet__body">{children}</div>
      </form>
    </div>
  );
}

export type AlertText = { title: string; text: string; action: string; run: () => void };
/** An iOS alert for anything that can't be undone with a tap. */
export function Alert({ title, text, action, run, onClose }: AlertText & { onClose: () => void }) {
  useGlass();
  return (
    <div className="layer layer--center" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="alert lg" data-mat="panel" role="alertdialog" aria-modal="true" aria-label={title}>
        <h2>{title}</h2><p>{text}</p>
        <div><button type="button" className="btn" autoFocus onClick={onClose}>Cancel</button><button type="button" className="btn btn--danger" onClick={() => { onClose(); run(); }}>{action}</button></div>
      </div>
    </div>
  );
}

export function Group({ title, footer, children }: { title?: string; footer?: ReactNode; children: ReactNode }) {
  return (
    <section className="group">
      {title && <h3>{title}</h3>}
      <div className="group__body">{children}</div>
      {footer && <p className="group__footer">{footer}</p>}
    </section>
  );
}

/** One line of a grouped list. With `onClick` the whole line is a button. */
export function Row({ label, detail, icon, color, value, onClick, children, danger = false }: {
  label: ReactNode; detail?: ReactNode; icon?: IconName; color?: string; value?: ReactNode; onClick?: () => void; children?: ReactNode; danger?: boolean;
}) {
  const body = (
    <>
      {icon && <span className="row__icon" style={{ background: color ?? '#5b6270' }}><Icon name={icon} /></span>}
      <span className="row__label">{label}{detail && <small>{detail}</small>}</span>
      {value !== undefined && <span className="row__value">{value}</span>}
      {children && <span className="row__control">{children}</span>}
      {onClick && <Icon name="next" className="row__next" />}
    </>
  );
  return onClick ? <button type="button" className={`row ${danger ? 'is-danger' : ''}`} onClick={onClick}>{body}</button> : <div className="row">{body}</div>;
}

export function Segmented<T extends string | number | boolean>({ value, options, onChange, label }: { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label: string }) {
  return (
    <span className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={String(v)} type="button" aria-pressed={value === v} className={value === v ? 'is-on' : ''} onClick={() => onChange(v)}>{text}</button>)}
    </span>
  );
}

export function Switch({ on, onChange, label, disabled = false }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} className={`switch ${on ? 'is-on' : ''}`} onClick={() => onChange(!on)}><i /></button>;
}

export function Slider({ value, max, step, label, format, onChange }: { value: number; max: number; step: number; label: string; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <span className="slider">
      <input type="range" min={0} max={max} step={step} value={value} aria-label={label} style={{ backgroundSize: `${(value / max) * 100}% 100%` }} onChange={(e) => onChange(Number(e.target.value))} />
      <output>{format(value)}</output>
    </span>
  );
}

export function Swatches({ value, onChange, label = 'Color' }: { value: Accent; onChange: (a: Accent) => void; label?: string }) {
  return (
    <span className="swatches" role="radiogroup" aria-label={label}>
      {ACCENT_NAMES.map((a) => <button key={a} type="button" role="radio" aria-checked={value === a} aria-label={a} className={`swatch ${value === a ? 'is-on' : ''}`} style={{ background: ACCENTS[a] }} onClick={() => onChange(a)} />)}
    </span>
  );
}
