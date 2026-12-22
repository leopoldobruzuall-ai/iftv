import './app.css'; // first, so the widgets' own styles can build on it
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Launcher } from './Launcher.tsx';

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <Launcher />
  </StrictMode>,
);
