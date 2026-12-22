import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 4300 keeps clear of Margin (4100) and Gradient (4210); PORT overrides it (the browser pane's autoPort sets it).
const port = Number(process.env.PORT) || 4300;

export default defineConfig({
  base: './', // relative paths, so the build also runs from Classroom Home's bundled assets
  plugins: [react()],
  // The CE65SG display's Android WebView is Chromium 89; the Android 11 test emulator is 83.
  // Two pages, one origin (they share saved settings): Classroom Home's launcher and Infly Engine.
  build: { target: 'chrome83', rollupOptions: { input: { index: 'index.html', wallpapers: 'wallpapers.html' } } },
  server: { host: '127.0.0.1', port, strictPort: true },
  preview: { host: '127.0.0.1', port, strictPort: true },
});
