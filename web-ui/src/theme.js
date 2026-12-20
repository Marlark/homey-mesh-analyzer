import { useEffect, useState } from 'react';

const KEY = 'theme'; // 'auto' | 'light' | 'dark', one choice per browser
const query = () => window.matchMedia('(prefers-color-scheme: dark)');

/** Storage can be blocked in a web view. The choice then lasts for this visit. */
function stored() {
  try {
    return localStorage.getItem(KEY) || 'auto';
  } catch {
    return 'auto';
  }
}

export function useTheme() {
  const [choice, setChoice] = useState(stored);
  const [systemDark, setSystemDark] = useState(() => query().matches);
  const dark = choice === 'dark' || (choice === 'auto' && systemDark);

  useEffect(() => {
    const media = query();
    const follow = (event) => setSystemDark(event.matches);
    media.addEventListener('change', follow);
    return () => media.removeEventListener('change', follow);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  }, [dark]);

  const choose = (next) => {
    setChoice(next);
    try {
      localStorage.setItem(KEY, next);
    } catch { /* see stored() */ }
  };

  return { choice, dark, choose };
}
