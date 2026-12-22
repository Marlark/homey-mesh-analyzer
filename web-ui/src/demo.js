const KEY = 'demo'; // '1' when demo mode is on, one choice per browser

/** Storage can be blocked in a web view. Demo mode is then off. */
export function readDemo(storage = globalThis.localStorage) {
  try {
    return storage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** Returns true when the choice was saved, so the page can say when it was not. */
export function writeDemo(on, storage = globalThis.localStorage) {
  try {
    if (on) storage.setItem(KEY, '1');
    else storage.removeItem(KEY);
    return readDemo(storage) === on;
  } catch {
    return false;
  }
}
