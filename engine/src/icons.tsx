// Line icons drawn for this app, on one 24-unit grid with one stroke, so they sit together like a set.
import type { ReactNode } from 'react';

const gear = (() => {
  // Eight soft teeth around the ring.
  const pts: string[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ([[-0.30, 7.3], [-0.17, 9.4], [0.17, 9.4], [0.30, 7.3]] as const).forEach(([t, r]) => pts.push(`${(12 + r * Math.sin(a + t)).toFixed(2)} ${(12 - r * Math.cos(a + t)).toFixed(2)}`));
  }
  return `M${pts.join('L')}Z`;
})();

const ICONS = {
  search: <><circle cx="10.5" cy="10.5" r="6.3" /><path d="M15.2 15.2L20.5 20.5" /></>,
  gear: <><path d={gear} /><circle cx="12" cy="12" r="3.1" /></>,
  wifi: <><path d="M2.8 9.4a13.2 13.2 0 0 1 18.4 0M6 12.9a8.6 8.6 0 0 1 12 0M9.1 16.2a4.2 4.2 0 0 1 5.8 0" /><circle cx="12" cy="19.2" r="1.1" fill="currentColor" stroke="none" /></>,
  offline: <><path d="M2.8 9.4a13.2 13.2 0 0 1 5-3.1M12 5.6a13.2 13.2 0 0 1 9.2 3.8M6 12.9a8.6 8.6 0 0 1 4.6-2.3M15 11.1a8.6 8.6 0 0 1 3 1.8M4 3.5l16 17" /><circle cx="12" cy="19.2" r="1.1" fill="currentColor" stroke="none" /></>,
  ethernet: <><rect x="9" y="3" width="6" height="5" rx="1.4" /><rect x="3" y="16" width="6" height="5" rx="1.4" /><rect x="15" y="16" width="6" height="5" rx="1.4" /><path d="M12 8v4M6 16v-2.4A1.6 1.6 0 0 1 7.600 12h8.800A1.600 1.600 0 0 1 18 13.600V16" /></>,
  input: <><path d="M9 5H5.500A2.500 2.500 0 0 0 3 7.500v9A2.500 2.500 0 0 0 5.500 19h13a2.500 2.500 0 0 0 2.500-2.500v-9A2.500 2.500 0 0 0 18.500 5H15M12 2.500v10M8.500 9.300l3.500 3.500 3.500-3.500" /></>,
  display: <><rect x="3" y="4.500" width="18" height="12" rx="2.400" /><path d="M9 20h6" /></>,
  share: <><path d="M8 16.500H5.500A2.500 2.500 0 0 1 3 14V7a2.500 2.500 0 0 1 2.500-2.500h13A2.500 2.500 0 0 1 21 7v7a2.500 2.500 0 0 1-2.500 2.500H16" /><path d="M12 13.500l4.600 6H7.400z" fill="currentColor" /></>,
  phone: <><rect x="6.500" y="2.500" width="11" height="19" rx="2.800" /><path d="M10.500 5.300h3" /></>,
  volume: <><path d="M4 9.700v4.600h3.200l4.300 3.700V6L7.200 9.700z" fill="currentColor" /><path d="M14.800 9.200a4 4 0 0 1 0 5.600M17.600 6.600a7.700 7.700 0 0 1 0 10.800" /></>,
  mute: <><path d="M4 9.700v4.600h3.200l4.300 3.700V6L7.200 9.700z" fill="currentColor" /><path d="M15.500 9.500l5 5M20.500 9.500l-5 5" /></>,
  timer: <><circle cx="12" cy="13.300" r="7.700" /><path d="M12 13.300V9M9.500 2.500h5" /></>,
  moon: <path d="M20 14.300A8.300 8.300 0 0 1 9.700 4a8.300 8.300 0 1 0 10.300 10.300z" />,
  clock: <><circle cx="12" cy="12" r="8.700" /><path d="M12 7v5.300l3.300 2" /></>,
  calendar: <><rect x="3.500" y="5" width="17" height="15.500" rx="3" /><path d="M3.500 10h17M8 2.800v4M16 2.800v4" /></>,
  photo: <><rect x="3" y="4.500" width="18" height="15" rx="3" /><circle cx="8.300" cy="9.500" r="1.500" /><path d="M3.500 17l5-4.600 3.600 3.300 3.600-4 5 4.800" /></>,
  link: <><path d="M10 14a4 4 0 0 0 5.700 0l3-3A4 4 0 0 0 13 5.300l-1.300 1.300" /><path d="M14 10a4 4 0 0 0-5.700 0l-3 3A4 4 0 0 0 11 18.700l1.300-1.300" /></>,
  globe: <><circle cx="12" cy="12" r="8.700" /><path d="M3.300 12h17.400M12 3.300c2.500 2.500 3.700 5.400 3.700 8.700s-1.200 6.200-3.700 8.700c-2.500-2.500-3.700-5.400-3.700-8.700S9.500 5.800 12 3.300z" /></>,
  message: <path d="M12 4c5 0 9 3.200 9 7.200s-4 7.200-9 7.200c-.9 0-1.700-.1-2.500-.3L5 20.500l.9-3.700C4.100 15.500 3 13.500 3 11.200 3 7.200 7 4 12 4z" />,
  grid: <><rect x="4" y="4" width="6.600" height="6.600" rx="1.900" /><rect x="13.400" y="4" width="6.600" height="6.600" rx="1.900" /><rect x="4" y="13.400" width="6.600" height="6.600" rx="1.900" /><rect x="13.400" y="13.400" width="6.600" height="6.600" rx="1.900" /></>,
  dock: <><rect x="3" y="4.500" width="18" height="15" rx="3" /><path d="M7 15.800h10" /></>,
  palette: <><path d="M12 3.300a8.700 8.700 0 0 0 0 17.400c1.300 0 2-.9 2-1.900 0-1.300-1-1.600-1-2.700 0-.9.700-1.600 1.700-1.600h2.200c2.200 0 3.800-1.600 3.800-3.900 0-4-3.900-7.300-8.700-7.300z" /><circle cx="8" cy="10" r="1.100" fill="currentColor" stroke="none" /><circle cx="12" cy="7.600" r="1.100" fill="currentColor" stroke="none" /><circle cx="16.200" cy="9.800" r="1.100" fill="currentColor" stroke="none" /></>,
  sliders: <><path d="M4 7h9M18 7h2M4 17h2M11 17h9" /><circle cx="15.500" cy="7" r="2.300" /><circle cx="8.500" cy="17" r="2.300" /></>,
  pencil: <path d="M4.500 19.500l1-4.300L16 4.700a1.900 1.900 0 0 1 2.700 0l.6.6a1.900 1.900 0 0 1 0 2.700L8.800 18.500z" />,
  hide: <><path d="M4 4l16 16M9.700 6.300A9.700 9.700 0 0 1 12 6c4.500 0 7.700 3 9 6a13 13 0 0 1-2.700 3.700M14 17.700a9 9 0 0 1-2 .3c-4.500 0-7.700-3-9-6a12.700 12.700 0 0 1 3.500-4.400" /></>,
  show: <><path d="M3 12c1.300-3 4.500-6 9-6s7.700 3 9 6c-1.300 3-4.500 6-9 6s-7.700-3-9-6z" /><circle cx="12" cy="12" r="2.600" /></>,
  trash: <><path d="M4.500 6.500h15M9.500 6V4.300A1.300 1.300 0 0 1 10.800 3h2.400a1.300 1.300 0 0 1 1.300 1.300V6M6.300 6.500l.9 12a2.200 2.200 0 0 0 2.200 2h5.200a2.200 2.200 0 0 0 2.200-2l.9-12M10 10.500v6M14 10.500v6" /></>,
  info: <><circle cx="12" cy="12" r="8.700" /><path d="M12 11v5.300" /><circle cx="12" cy="7.900" r="1.100" fill="currentColor" stroke="none" /></>,
  open: <><path d="M13.500 4H20v6.500M20 4l-8.500 8.500" /><path d="M17.500 13.500V17a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V9.500a3 3 0 0 1 3-3h3.500" /></>,
  home: <><path d="M4 11l8-7 8 7" /><path d="M6 9.700V18a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V9.700" /></>,
  lock: <><rect x="5" y="10.500" width="14" height="10" rx="2.600" /><path d="M8 10.500V7.700a4 4 0 0 1 8 0v2.800" /></>,
  speed: <><path d="M4.800 18a9.300 9.300 0 1 1 14.400 0" /><path d="M12 14l4-5" /><circle cx="12" cy="14" r="1.300" fill="currentColor" stroke="none" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5.500 12h13" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.700l4.700 4.700L19.300 7" />,
  back: <path d="M14.800 5l-7 7 7 7" />,
  next: <path d="M9.200 5l7 7-7 7" />,
  up: <path d="M5 15l7-7 7 7" />,
  play: <path d="M8 5.300v13.400L19 12z" fill="currentColor" />,
  pause: <path d="M8.500 5.500v13M15.500 5.500v13" strokeWidth="3" />,
  reset: <><path d="M5 12a7.300 7.300 0 1 0 2.300-5.300" /><path d="M7.700 2.800v4.300H12" /></>,
  shift: <path d="M12 4l7.500 8H15.500v7h-7v-7H4.500z" />,
  erase: <><path d="M8.500 5.500H19a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H8.500L2.800 12z" /><path d="M11.500 9.500l5 5M16.500 9.500l-5 5" /></>,
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof ICONS;

export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  return <svg className={`icon ${className}`} viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>;
}
