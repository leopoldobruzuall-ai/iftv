// The one canvas behind everything: the wallpaper and all the glass on top of it.
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Stage } from './glass.ts';
import { usePhotos } from './native.ts';
import { lookFor, sceneById, sceneCss, type Scene } from './scenes.ts';
import { useEngine } from './store.ts';

let stage: Stage | null = null;
/** Something moved, appeared or left: look at the glass again for a moment. */
export const kickGlass = (ms = 700) => stage?.kick(ms);
/** Every step of a scroll. */
export const glassScrolled = () => stage?.scrolled();
/** Scrolling pushes the wallpaper out of focus, in the same frame. */
export const recedeNow = (amount: number) => stage?.setRecedeNow(amount);
/** For components that add or remove glass: redraws after each of their renders. */
export function useGlass(): void {
  useLayoutEffect(() => { kickGlass(); });
  useLayoutEffect(() => () => kickGlass(), []);
}

const REDUCE = '(prefers-reduced-motion: reduce)';
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => window.matchMedia(REDUCE).matches);
  useEffect(() => {
    const query = window.matchMedia(REDUCE);
    const change = () => setReduced(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return reduced;
}

/** The current time, updated on the boundary of each interval (so a minute clock flips on the minute). */
export function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const schedule = () => {
      timer = window.setTimeout(() => {
        setNow(new Date());
        schedule();
      }, intervalMs - (Date.now() % intervalMs) + 5);
    };
    schedule();
    return () => window.clearTimeout(timer);
  }, [intervalMs]);
  return now;
}

type Props = {
  sceneId: string;
  photo?: string; // shown instead of the scene, by Standby's Photos screen
  color?: string | null; // the app in focus, for the Aurora wallpaper
  recede: number;
  modal?: boolean;
  standby?: boolean;
  dim: number;
};

export const StageCanvas = memo(function StageCanvas({ sceneId, photo, color = null, recede, modal = false, standby = false, dim }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ok, setOk] = useState(true);
  const photos = usePhotos();
  const style = useEngine((s) => s.glass);
  const contrast = useEngine((s) => s.contrast);
  const motionMode = useEngine((s) => s.motion);
  const reduced = useReducedMotion();
  const motion = !reduced && (motionMode === 'always' || (motionMode === 'standby' && standby));
  const scene: Scene = photo ? { id: photo, name: '', url: photo } : sceneById(sceneId, photos);

  useLayoutEffect(() => {
    // Glass and wallpaper are soft, so 1.5 pixels per CSS pixel is plenty even on a 4K panel; at 2, scrolling suffers.
    const made = new Stage(ref.current!, 1.5);
    stage = made.ok ? made : null;
    setOk(made.ok);
    document.documentElement.classList.toggle('no-gl', !made.ok);
    return () => {
      made.destroy();
      if (stage === made) stage = null;
    };
  }, []);
  useLayoutEffect(() => stage?.setLook(lookFor(scene, color)), [scene.id, scene.url, color]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => stage?.set({ dim, recede, modal, motion, tall: standby, style, contrast }), [dim, recede, modal, motion, standby, style, contrast]);

  return (
    <>
      <canvas ref={ref} className="stage" aria-hidden="true" />
      {!ok && <div className="stage" aria-hidden="true" style={{ background: `linear-gradient(rgba(0,0,0,${0.25 + dim * 0.6}), rgba(0,0,0,${0.35 + dim * 0.6})), ${sceneCss(scene, true)}` }} />}
    </>
  );
});
