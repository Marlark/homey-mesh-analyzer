import en from '../../locales/en.json';
import sv from '../../locales/sv.json';
import { createMockApi } from './mockData.js';

/** Translation used outside Homey. Same keys and __token__ syntax as Homey.__ */
function localTranslate(key, tokens = {}) {
  const dictionary = navigator.language.startsWith('sv') ? sv : en;
  const text = key.split('.').reduce((node, part) => node?.[part], dictionary) ?? key;
  return Object.entries(tokens).reduce((out, [name, value]) => out.replace(`__${name}__`, value), text);
}

/**
 * Waits for Homey. In production Homey calls onHomeyReady. Without Homey
 * (homey.js missing, or the Vite dev server) the client uses mock data.
 */
export async function connect() {
  // The dev server may answer /homey.js with HTML, so no error event fires.
  if (import.meta.env.DEV) setTimeout(() => window.onHomeyMissing(), 500);
  const Homey = await window.homeyReady;

  if (!Homey) {
    return {
      isMock: true, api: createMockApi(), t: localTranslate, ready: () => {},
    };
  }

  window.Homey = Homey;
  return {
    isMock: false,
    api: (method, path, body = null) => new Promise((resolve, reject) => {
      Homey.api(method, path, body, (err, result) => (err ? reject(err) : resolve(result)));
    }),
    t: (key, tokens) => Homey.__(key, tokens),
    ready: () => Homey.ready(),
  };
}
