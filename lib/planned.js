'use strict';

const { isQuiet } = require('./quietHours');

/**
 * The times when a node is meant to be silent. There are two separate choices,
 * so a holiday does not overwrite a nightly window:
 * - a window of hours, every day or on chosen weekdays (1 = Monday). The same
 *   start and end with weekdays is the whole day. A window past midnight belongs
 *   to the day it started.
 * - a period of local dates, both included.
 */

const HOUR = 60 * 60 * 1000;
// The longest time that is walked through hour by hour.
const MAX_STEPS = 24 * 400;

const dayBefore = (weekday) => (weekday === 1 ? 7 : weekday - 1);

/** @param {{hour: number, weekday?: number}} local */
function inWindow({ from, to, days }, local) {
  if (!days) return isQuiet(local.hour, from, to);
  if (from === to) return days.includes(local.weekday);
  if (from < to) return local.hour >= from && local.hour < to && days.includes(local.weekday);
  if (local.hour >= from) return days.includes(local.weekday);
  return local.hour < to && days.includes(dayBefore(local.weekday));
}

/** @param {{date?: string}} local date as 2026-12-31 */
function inPeriod({ start, end }, { date }) {
  return Boolean(date) && date >= start && date <= end;
}

/**
 * The hours from lastSeen to now that were not planned silence. It stops as soon
 * as they are more than the limit, so a node that is really dead is found even
 * with a window that comes back often.
 *
 * @param {(at: number) => boolean} planned
 */
function unplannedHours(lastSeen, now, limit, planned) {
  let hours = 0;
  for (let step = 0, at = now - HOUR; at >= lastSeen && step < MAX_STEPS && hours <= limit; step += 1, at -= HOUR) {
    if (!planned(at)) hours += 1;
  }
  return hours;
}

/** Was any hour between lastSeen and now planned silence? */
function plannedBetween(lastSeen, now, planned) {
  for (let step = 0, at = now - HOUR; at >= lastSeen && step < MAX_STEPS; step += 1, at -= HOUR) {
    if (planned(at)) return true;
  }
  return false;
}

module.exports = {
  inWindow, inPeriod, unplannedHours, plannedBetween,
};
