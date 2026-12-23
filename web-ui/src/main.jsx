import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { connect } from './homey.js';
import './index.css';

// The watchdog in index.html shows a message if this line never runs.
if (window.__mesh) window.__mesh.moduleLoaded = true;

const root = document.getElementById('root');

/** A failure before the page is drawn is shown as text, not as a blank page. */
function showFailure(error) {
  const pre = document.createElement('pre');
  pre.style.cssText = 'white-space:pre-wrap;padding:16px;font-size:12px';
  pre.textContent = `Mesh Analyzer could not start.\n${error?.stack || error}`;
  root.replaceChildren(pre);
}

connect().then((client) => {
  if (window.__mesh) window.__mesh.started = true;
  createRoot(root).render(
    <StrictMode>
      <ErrorBoundary>
        <App client={client} />
      </ErrorBoundary>
    </StrictMode>,
  );
  client.ready();
}).catch((error) => {
  showFailure(error);
  // The Homey spinner stays until ready() is called, so call it here too.
  try { window.Homey?.ready(); } catch { /* nothing more to do */ }
});
