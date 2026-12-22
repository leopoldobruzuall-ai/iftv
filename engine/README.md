# Classroom Home's page

Everything Classroom Home shows, in two pages that share one saved state:

- **`index.html`: Home**, with search, Control Center, Settings and Standby. On the display it runs inside `TvHomeActivity`, which lists and opens the real apps through a small bridge (`window.ClassroomHome`).
- **`wallpapers.html`: Infly Engine**, the wallpaper app behind its own icon.

Both also run in a desktop browser, where `src/native.ts` stands in with sample apps and events.

## Run, check, bundle

```bash
npm install
npm run dev      # http://127.0.0.1:4300
npm run check    # types, tests and a production build
npm run bundle   # builds both pages into ../app/src/main/assets/engine for the APK
```

React is the only dependency. The page makes no network calls.

## What's where

| File | What it does |
|---|---|
| `src/glass.ts`, `src/Stage.tsx` | Liquid Glass and the wallpaper, on one WebGL canvas behind the page |
| `src/Launcher.tsx` | Which screen is showing, what's open on top of it, and the remote's keys |
| `src/Home.tsx` | Greeting, Dock, apps, widgets, press and hold, and editing |
| `src/Layers.tsx`, `src/ControlCenter.tsx` | Search and its keyboard, menus, sheets, messages, Control Center and inputs |
| `src/Settings.tsx`, `src/Wallpapers.tsx` | Settings and the wallpaper picker |
| `src/Standby.tsx` | Standby's screens, how to customize them, and the idle timer |
| `src/widgets.tsx`, `src/widgets.css`, `src/infly.tsx` | The widgets, their gallery and editor, and Infly designs |
| `src/scroll.ts`, `src/spatial.ts` | iPhone-style scrolling, and arrow-key focus |
| `src/items.ts`, `src/native.ts`, `src/calendar.ts` | Tiles, the Android bridge, and one day's events |
| `src/scenes.ts` | The wallpaper library |
| `src/state.ts`, `src/store.ts` | What's saved, how it's checked on load, and the store |
| `src/logic.ts`, `src/qr.ts` | Pure helpers and the link code, covered by `tests/` |
| `src/app.css`, `src/ui.tsx`, `src/icons.tsx` | The look, shared controls and icons |

## Make it yours

- **Add a wallpaper:** put `name.webp` and a small `name-s.webp` in `src/assets/wallpapers`, then add one `picture('name', 'Name', 'ribbon')` line to `src/scenes.ts`. An aurora is just four colors.
- **Put glass on something:** give an element the class `lg`. `data-mat` picks the material, and class `lgt` casts text in glass.
- **Add a setting:** add the field to `defaultState()` and `sanitize()` in `src/state.ts`, then a `Row` in `src/Settings.tsx`.

## Worth knowing

- **The glass sits behind the page.** It is only redrawn after `kickGlass(ms)`, so anything that moves a glass element has to call it. That's what keeps an idle display at zero. Scrolling calls `glassScrolled()` after each step instead: it draws in the same picture, with less detail.
- **It has to run on Chromium 83.** No flex `gap`, `aspect-ratio`, `inset`, `color-mix()`, `:has()` or `:focus-visible`; a key press adds the class `kbd` instead.
- **Everything saved is validated** by `sanitize()`, so an old or damaged state can't stop Home from opening.
