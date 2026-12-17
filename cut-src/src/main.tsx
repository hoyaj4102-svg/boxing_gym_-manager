import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { StoreProvider } from './store';
import { cutOpen } from './gate';
import './styles.css';

// The switch lives in /js/cut-config.js (default OFF). While it is off the
// static 「기능이 닫혀 있습니다」 panel in index.html stays, React never mounts,
// and nothing is read from or written to localStorage.
// This page registers no service worker and links no manifest, so it cannot
// replace RM's /sw.js or /manifest.json. Sentry and Analytics are not loaded here.
if (cutOpen()) {
  const closed = document.getElementById('cutDisabled');
  if (closed) closed.hidden = true;
  const rootEl = document.getElementById('root')!;
  rootEl.hidden = false;
  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <BrowserRouter basename="/cut">
        <StoreProvider>
          <App />
        </StoreProvider>
      </BrowserRouter>
    </React.StrictMode>
  );
}
