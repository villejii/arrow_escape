import './style.css';
import { App } from './ui/app';

// Safari zoomaa nipistyksestä user-scalable=no:sta huolimatta.
for (const ev of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu'])
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });

const app = new App(document.getElementById('app')!);

// ?debug: testit ohjaavat peliä tämän kautta.
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { app });

if (import.meta.env.PROD && 'serviceWorker' in navigator)
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { updateViaCache: 'none' }).catch(() => {});
