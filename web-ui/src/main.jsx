import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { connect } from './homey.js';
import './index.css';

connect().then((client) => {
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App client={client} />
    </StrictMode>,
  );
  client.ready();
});
