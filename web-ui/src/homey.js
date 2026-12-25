import en from '../../locales/en.json';
import sv from '../../locales/sv.json';
import nl from '../../locales/nl.json';
import de from '../../locales/de.json';
import no from '../../locales/no.json';
import da from '../../locales/da.json';
import fr from '../../locales/fr.json';
import es from '../../locales/es.json';
import it from '../../locales/it.json';
import { createMockApi } from './mockData.js';
import { readDemo } from './demo.js';

// Inside Homey the texts come from Homey.__, so the build keeps only English for a
// page opened without Homey. The dev server has all languages.
const dictionaries = import.meta.env.DEV ? {
  en, sv, nl, de, no, da, fr, es, it,
} : { en };

/** Browsers report Norwegian as nb or nn, Homey as no. */
function pickDictionary(language) {
  const code = language.slice(0, 2).toLowerCase();
  return dictionaries[code === 'nb' || code === 'nn' ? 'no' : code] ?? en;
}

/** Translation used outside Homey. Same keys and __token__ syntax as Homey.__ */
function localTranslate(key, tokens = {}) {
  const dictionary = pickDictionary(navigator.language);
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
  const homeyApi = (method, path, body = null) => new Promise((resolve, reject) => {
    Homey.api(method, path, body, (err, result) => (err ? reject(err) : resolve(result)));
  });
  // Demo mode never calls Homey, so nothing in the real home can be read or changed.
  const demo = readDemo();
  return {
    isMock: false,
    isDemo: demo,
    api: demo ? createMockApi() : homeyApi,
    t: (key, tokens) => Homey.__(key, tokens),
    ready: () => Homey.ready(),
  };
}
