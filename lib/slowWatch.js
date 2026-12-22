'use strict';

const IN_A_ROW = 3;

/**
 * Tells when a followed node has answered slowly three times in a row. It is told
 * once. The node must then answer within the limit once before it can be told again.
 * A measurement without an answer is a different problem (a silent node) and
 * changes nothing here.
 *
 * @param {Record<string, {over: number, told: boolean}>} state per node id
 * @param {string} id
 * @param {number|null} ms The answer time, or null for no answer
 * @param {number} limit Milliseconds. 0 turns this off.
 * @param {boolean} blocked A pause or a start guard: count, but do not tell yet
 * @returns {{state: object, fire: boolean}}
 */
function watchSlow(state, id, ms, limit, blocked = false) {
  if (!limit || typeof ms !== 'number') return { state, fire: false };
  const own = state[id] || { over: 0, told: false };
  if (ms <= limit) return { state: { ...state, [id]: { over: 0, told: false } }, fire: false };
  const over = Math.min(own.over + 1, IN_A_ROW);
  const fire = over >= IN_A_ROW && !own.told && !blocked;
  return { state: { ...state, [id]: { over, told: own.told || fire } }, fire };
}

module.exports = { watchSlow, IN_A_ROW };
