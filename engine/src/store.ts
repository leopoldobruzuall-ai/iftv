// One app-wide store saved to localStorage. Components subscribe to just the slice they read,
// so a change re-renders only what uses it.
import { useSyncExternalStore } from 'react';
import { sanitize, type EngineState } from './state.ts';

const KEY = 'inflyEngine.v1';

const defaults = () => sanitize(null);

function read(): EngineState {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) return sanitize(JSON.parse(raw));
  } catch {
    // unreadable or blocked storage: start fresh
  }
  return defaults();
}

let state = read();
const listeners = new Set<() => void>();
let pending = 0;

function persist() {
  pending = 0;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage full or blocked: keep working in memory
  }
}

function flush() {
  if (!pending) return;
  window.clearTimeout(pending);
  persist();
}

// Saves are batched, then flushed before a refresh or when the page is hidden, so nothing is lost.
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flush();
});

export function update(change: (s: EngineState) => EngineState): void {
  state = change(state);
  listeners.forEach((l) => l());
  if (pending) window.clearTimeout(pending);
  pending = window.setTimeout(persist, 200);
}

export function resetAll(): void {
  state = defaults();
  listeners.forEach((l) => l());
  persist();
}

/** Picks up changes another page made (Infly Engine sets the wallpaper the launcher shows). */
export function reloadFromStorage(): void {
  if (pending) return; // our own unsaved change is newer
  const next = read();
  if (JSON.stringify(next) === JSON.stringify(state)) return;
  state = next;
  listeners.forEach((l) => l());
}
window.addEventListener('storage', (e) => {
  if (e.key === KEY) reloadFromStorage();
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Reads a slice of the state; the selector must return a stored value, not build a new object. */
export function useEngine<T>(select: (s: EngineState) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}
