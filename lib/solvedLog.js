'use strict';

// The problems that have been solved (nr 164), kept for 90 days.
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 300;

/**
 * @param {object[]} list Oldest first
 * @param {{type: string, node: {id: string, name: string}, since: number|null}[]} solved
 * @returns {object[]} A new list, oldest first
 */
function addSolved(list, solved, now) {
  const added = solved.map(({ type, node, since }) => ({
    at: now, type, nodeId: node.id, name: node.name, since,
  }));
  return [...list, ...added].filter((e) => e.at > now - KEEP_MS).slice(-MAX_ENTRIES);
}

module.exports = { addSolved };
