/// <reference types="vite/client" />
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import { App } from './App';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let isReloading = false;
    let lastUpdateCheckAt = Date.now();

    const triggerReload = () => {
      if (!hadController || isReloading) return;
      isReloading = true;
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener('controllerchange', triggerReload);
    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data && event.data.type === 'SW_UPDATED') {
        triggerReload();
      }
    });

    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        if (reg.waiting) {
          void reg.update().catch(() => undefined);
        } else {
          void reg.update().catch(() => undefined);
        }

        const checkForUpdate = () => {
          const now = Date.now();
          if (now - lastUpdateCheckAt < 60_000) return;
          lastUpdateCheckAt = now;
          void reg.update().catch(() => undefined);
        };

        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            checkForUpdate();
          }
        });
        window.addEventListener('online', checkForUpdate);
      })
      .catch(() => {
        // Service worker registration is best-effort
      });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
