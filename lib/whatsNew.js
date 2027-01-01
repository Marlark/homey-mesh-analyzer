'use strict';

// A copy of .homeychangelog.json, which is not part of the packed app. A test keeps them equal.
const changelog = require('./changelog.json');

const MAX_ENTRIES = 3;

/** Compares versions part by part, as numbers: 0.3.10 is after 0.3.9. */
function compare(a, b) {
  const left = a.split('.').map(Number);
  const right = b.split('.').map(Number);
  for (let i = 0; i < 3; i += 1) {
    if ((left[i] || 0) !== (right[i] || 0)) return (left[i] || 0) - (right[i] || 0);
  }
  return 0;
}

/**
 * The store texts that the user has not seen, the newest first. Without a seen
 * version, only that of the current version.
 */
function unseen(current, seen, texts = changelog) {
  if (!current) return [];
  return Object.keys(texts)
    .filter((v) => compare(v, current) <= 0 && (seen ? compare(v, seen) > 0 : v === current))
    .sort((a, b) => compare(b, a))
    .slice(0, MAX_ENTRIES)
    .map((version) => ({ version, ...texts[version] }));
}

module.exports = { unseen, compare };
