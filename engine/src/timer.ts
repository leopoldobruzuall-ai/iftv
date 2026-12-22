// The class timer: one for the whole display, shown on Home and in Standby, startable from an iPhone.
import { useSyncExternalStore } from 'react';

export type Timer = { label: string; total: number; endsAt: number; left: number }; // endsAt 0 = paused with `left` ms to go

let timer: Timer | null = null;
const subs = new Set<() => void>();
let alarm = 0;

function set(next: Timer | null) {
  timer = next;
  window.clearTimeout(alarm);
  if (next && next.endsAt) alarm = window.setTimeout(chime, Math.max(0, next.endsAt - Date.now()));
  subs.forEach((l) => l());
}

export const useTimer = () => useSyncExternalStore((l) => { subs.add(l); return () => { subs.delete(l); }; }, () => timer);
export const startTimer = (minutes: number, label = 'Timer') => {
  const total = Math.min(180, Math.max(0.1, minutes)) * 60_000;
  set({ label, total, endsAt: Date.now() + total, left: total });
};
export function toggleTimer(): void {
  if (!timer) return;
  if (timer.endsAt) set({ ...timer, left: Math.max(0, timer.endsAt - Date.now()), endsAt: 0 });
  else set({ ...timer, endsAt: Date.now() + timer.left });
}
export const cancelTimer = () => set(null);

/** Three soft bell strikes, made on the spot, so there is no sound file to load. */
function chime() {
  try {
    const audio = new AudioContext();
    [0, 0.55, 1.1].forEach((at) => {
      [880, 1320, 2217].forEach((hz, i) => {
        const tone = audio.createOscillator();
        const level = audio.createGain();
        const t = audio.currentTime + at;
        tone.frequency.value = hz;
        level.gain.setValueAtTime(0.0001, t);
        level.gain.exponentialRampToValueAtTime([0.32, 0.14, 0.05][i], t + 0.012);
        level.gain.exponentialRampToValueAtTime(0.0001, t + 1.5 - i * 0.35);
        tone.connect(level).connect(audio.destination);
        tone.start(t);
        tone.stop(t + 1.6);
      });
    });
    window.setTimeout(() => void audio.close(), 3200);
  } catch {
    // no audio here; the pill still says Done
  }
}
