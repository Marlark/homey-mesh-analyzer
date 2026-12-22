'use strict';

// Matter is left out: "not available" there also means that no Matter device is left.
const WATCHED = ['zigbee', 'zwave'];

/**
 * Finds radios that could be read before and cannot be read now. A radio is
 * reported once, when it is still down confirmMs after it was first seen down,
 * so that a restart of Homey does not raise an alarm. Nothing is reported
 * before notBefore. A radio that is still down then is reported once.
 *
 * @param {object|null} previous The state from the last call
 * @param {{zigbee?: boolean, zwave?: boolean}} radios From the new scan
 * @returns {{state: object, lost: string[]}}
 */
function watchRadios(previous, radios, now, confirmMs = 0, notBefore = 0) {
  const state = {};
  const lost = [];
  for (const name of WATCHED) {
    const old = previous?.[name] || { seen: false, downSince: null, told: false };
    if (radios?.[name]) {
      state[name] = { seen: true, downSince: null, told: false };
      continue;
    }
    // A radio that was never read is not missing, for example a Homey without it.
    if (!old.seen) {
      state[name] = old;
      continue;
    }
    const downSince = old.downSince ?? now;
    const report = !old.told && now - downSince >= confirmMs && now >= notBefore;
    if (report) lost.push(name);
    state[name] = { seen: true, downSince, told: old.told || report };
  }
  return { state, lost };
}

module.exports = { watchRadios };
