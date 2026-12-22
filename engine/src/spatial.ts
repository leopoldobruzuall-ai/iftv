// Arrow-key focus movement for the display's remote and keyboards: the nearest focusable control
// in the pressed direction, favoring ones in line with the current one (like tvOS focus).

const FOCUSABLE = 'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export type Direction = 'up' | 'down' | 'left' | 'right';
export const ARROWS: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };

export function moveFocus(dir: Direction, root: ParentNode): boolean {
  const all = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
  const current = document.activeElement as HTMLElement | null;
  if (!current || all.indexOf(current) < 0) {
    const first = all.find((el) => el.closest('.dock')) ?? all[0]; // Home starts in the Dock
    first?.focus({ preventScroll: true });
    return !!first;
  }
  const r = current.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let best: HTMLElement | null = null;
  let bestScore = Infinity;
  for (const el of all) {
    if (el === current || current.contains(el)) continue;
    const b = el.getBoundingClientRect();
    const bx = b.left + b.width / 2;
    const by = b.top + b.height / 2;
    let gap: number;
    let offAxis: number;
    if (dir === 'right' || dir === 'left') {
      if (dir === 'right' ? bx <= cx + 1 : bx >= cx - 1) continue;
      gap = dir === 'right' ? b.left - r.right : r.left - b.right;
      offAxis = Math.max(0, Math.abs(by - cy) - (r.height + b.height) / 4);
    } else {
      if (dir === 'down' ? by <= cy + 1 : by >= cy - 1) continue;
      gap = dir === 'down' ? b.top - r.bottom : r.top - b.bottom;
      offAxis = Math.abs(bx - cx);
    }
    const score = Math.max(0, gap) + offAxis * 3;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (!best) return false;
  best.focus({ preventScroll: true });
  if (!best.closest('.home')) best.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // Home scrolls itself
  return true;
}
