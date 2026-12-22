import { useState } from 'react';

function stored(key) {
  try {
    return localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

/** A choice for this browser: '1' is on. Storage can be blocked, then the choice lasts for this visit. */
function usePreference(key) {
  const [on, setOn] = useState(() => stored(key));
  const change = (value) => {
    setOn(value);
    try {
      localStorage.setItem(key, value ? '1' : '0');
    } catch { /* the choice lasts for this visit */ }
  };
  return [on, change];
}

/** The colour-blind mode of the graph. */
export const usePatterns = () => usePreference('patterns');

/** A box around the nodes of each zone in the graph. */
export const useZoneBoxes = () => usePreference('zoneBoxes');

/** The ring in the graph that shows how long a node has been quiet. */
export const useRings = () => usePreference('silenceRings');
