'use strict';

const CONFIRM_SCANS = 2;
const valid = (channel) => Number.isInteger(channel) && channel >= 11 && channel <= 26;

/**
 * Finds a change of the Zigbee channel. A new channel is reported when it has
 * been read in two scans in a row, so one wrong reading is not told. Nothing is
 * reported before notBefore (a pause or the guard after a start). A change that
 * is still there then is reported once. A scan that could not read the channel
 * changes nothing.
 *
 * @param {{channel: number|null, pending: {to: number, seen: number}|null}|undefined} previous
 * @param {number|null|undefined} channel From the new scan
 * @param {number} notBefore
 * @returns {{state: {channel: number|null, pending: object|null}, change: {from: number, to: number}|null}}
 */
function watchChannel(previous, channel, now, notBefore = 0) {
  const state = {
    channel: valid(previous?.channel) ? previous.channel : null,
    pending: previous?.pending && valid(previous.pending.to) ? { to: previous.pending.to, seen: previous.pending.seen } : null,
  };
  if (!valid(channel)) return { state, change: null };
  if (state.channel === null) return { state: { channel, pending: null }, change: null };
  if (channel === state.channel) return { state: { channel, pending: null }, change: null };
  const seen = state.pending && state.pending.to === channel ? Math.min(state.pending.seen + 1, CONFIRM_SCANS) : 1;
  if (seen >= CONFIRM_SCANS && now >= notBefore) {
    return { state: { channel, pending: null }, change: { from: state.channel, to: channel } };
  }
  return { state: { channel: state.channel, pending: { to: channel, seen } }, change: null };
}

module.exports = { watchChannel };
