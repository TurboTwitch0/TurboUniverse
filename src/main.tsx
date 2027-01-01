import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/space-grotesk/latin-400.css';
import '@fontsource/space-grotesk/latin-500.css';
import '@fontsource/space-grotesk/latin-600.css';
import '@fontsource/space-grotesk/latin-700.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import App from './App';
import './styles.css';
import './themes.css';
import './features.css';
import './cinematic.css';
import './neptune.css';
import './popular-worlds.css';
import './refinements.css';
import './brand.css';
import './mobile-polish.css';
import './collection.css';
import './halloween.css';
import './winter.css';
import './christmas.css';
import './new-year.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Online browsing still works if this browser blocks offline installation.
    });
  });
}
