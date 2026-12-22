// Infly Engine: the wallpaper app, opened from its own icon. Whatever is chosen here is what
// Classroom Home shows; the page's own background is the preview.
import { useEffect, useLayoutEffect } from 'react';
import { StageCanvas, useGlass } from './Stage.tsx';
import { ACCENTS } from './state.ts';
import { useEngine } from './store.ts';
import { GlassOptions, WallpaperPicker } from './Wallpapers.tsx';

/** Classroom Home's WebAppActivity adds this; Done returns to the home screen. */
const host = (window as unknown as { InflyHost?: { done(): void } }).InflyHost;
const done = () => (host ? host.done() : window.location.assign('./index.html'));

export function App() {
  const wallpaper = useEngine((s) => s.wallpaper);
  const dim = useEngine((s) => s.dim);
  const accent = useEngine((s) => s.accent);
  const largeText = useEngine((s) => s.largeText);
  useGlass();
  useLayoutEffect(() => {
    document.documentElement.style.setProperty('--accent', ACCENTS[accent]);
    document.documentElement.classList.toggle('large', largeText);
  }, [accent, largeText]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') done(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <>
      <StageCanvas sceneId={wallpaper} recede={0} dim={dim} />
      <div className="engine">
        <header>
          <h1>Infly Engine</h1>
          <button type="button" className="pill pill--primary lg" onClick={done}><span>Done</span></button>
        </header>
        <aside className="engine__panel lg" data-mat="panel"><div className="sheet__body"><WallpaperPicker /><GlassOptions /></div></aside>
      </div>
    </>
  );
}
