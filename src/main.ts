import './style.css';
import { App } from './ui/app';

// Safari zoomaa nipistyksestä user-scalable=no:sta huolimatta.
for (const ev of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu'])
  document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });

const app = new App(document.getElementById('app')!);

// ?debug: testit ohjaavat peliä tämän kautta.
if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { app });
