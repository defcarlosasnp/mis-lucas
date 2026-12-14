import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { applyInitialTheme } from './hooks/useTheme';
import { Capacitor } from '@capacitor/core';

applyInitialTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Modo sin conexión: registra el service worker (la app se actualiza sola)
if (import.meta.env.PROD && !Capacitor.isNativePlatform()) {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));
}
