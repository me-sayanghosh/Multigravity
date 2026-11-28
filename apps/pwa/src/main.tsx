import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/pwa.css';
import { App } from './App';

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('./sw.js').catch(() => {
      // ignore SW registration failure in non-HTTPS local preview
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
