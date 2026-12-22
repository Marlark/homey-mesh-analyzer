import { useState } from 'react';

const KEY = 'patterns'; // '1' = shapes and borders on, one choice per browser

function stored() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

/** The colour-blind mode of the graph. Storage can be blocked, then the choice lasts for this visit. */
export function usePatterns() {
  const [on, setOn] = useState(stored);
  const change = (value) => {
    setOn(value);
    try {
      localStorage.setItem(KEY, value ? '1' : '0');
    } catch { /* the choice lasts for this visit */ }
  };
  return [on, change];
}
