// Choosing a wallpaper and how the glass over it behaves. Used by Settings and by Infly Engine.
import { useReducedMotion } from './Stage.tsx';
import { deletePhoto, usePhotos } from './native.ts';
import { COLLECTIONS, SCENES, sceneById, sceneCss, type Scene } from './scenes.ts';
import { DEFAULT_WALLPAPER } from './state.ts';
import { update, useEngine } from './store.ts';
import { Group, Row, Segmented, Slider, Swatches, Switch } from './ui.tsx';

const setWallpaper = (wallpaper: string) => update((s) => ({ ...s, wallpaper }));

export function WallpaperPicker() {
  const chosen = useEngine((s) => s.wallpaper);
  const photos = usePhotos();
  const thumb = (scene: Scene) => (
    <button key={scene.id} type="button" aria-pressed={scene.id === chosen} className={scene.id === chosen ? 'is-on' : ''} onClick={() => setWallpaper(scene.id)}>
      <span style={{ background: sceneCss(scene) }} />{scene.name}
    </button>
  );
  return (
    <>
      {photos.length > 0 && (
        <section className="shelf">
          <h3>My Photos</h3>
          <p className="muted">Sent from a linked iPhone, iPad or Mac</p>
          <div className="thumbs">
            {photos.map((p) => thumb({ ...sceneById(`mine:${p.id}`, photos), name: new Date(p.added).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) }))}
          </div>
          {chosen.indexOf('mine:') === 0 && <button type="button" className="btn btn--danger" onClick={() => { deletePhoto(chosen.slice(5)); setWallpaper(DEFAULT_WALLPAPER); }}>Delete This Photo</button>}
        </section>
      )}
      {COLLECTIONS.map((c) => (
        <section key={c.id} className="shelf">
          <h3>{c.title}</h3>
          <p className="muted">{c.blurb}</p>
          <div className="thumbs">{SCENES.filter((s) => s.collection === c.id).map(thumb)}</div>
        </section>
      ))}
    </>
  );
}

export function GlassOptions() {
  const dim = useEngine((s) => s.dim);
  const glass = useEngine((s) => s.glass);
  const accent = useEngine((s) => s.accent);
  const motion = useEngine((s) => s.motion);
  const contrast = useEngine((s) => s.contrast);
  const reduced = useReducedMotion();
  return (
    <Group title="Look" footer={reduced ? 'This display asks for reduced motion, so the Aurora stays still.' : 'A moving Aurora keeps the display drawing all the time. Leave it still if the display feels slow.'}>
      <Row label="Glass"><Segmented label="Glass" value={glass} options={[['clear', 'Clear'], ['regular', 'Frosted'], ['tinted', 'Tinted']]} onChange={(v) => update((s) => ({ ...s, glass: v }))} /></Row>
      <Row label="Increase contrast" detail="Nearly solid glass behind text"><Switch label="Increase contrast" on={contrast} onChange={(v) => update((s) => ({ ...s, contrast: v }))} /></Row>
      <Row label="Dimming"><Slider label="Dimming" value={dim} max={0.8} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update((s) => ({ ...s, dim: v }))} /></Row>
      <Row label="Moving Aurora"><Segmented label="Moving Aurora" value={motion} options={[['off', 'Off'], ['standby', 'In Standby'], ['always', 'Always']]} onChange={(v) => update((s) => ({ ...s, motion: v }))} /></Row>
      <Row label="Accent"><Swatches value={accent} onChange={(v) => update((s) => ({ ...s, accent: v }))} /></Row>
    </Group>
  );
}
