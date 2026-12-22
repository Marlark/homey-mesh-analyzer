'use strict';

/**
 * With the daily summary on, these smaller problems are not told one by one. They
 * are collected and told in one notice per day. The rest, such as a silent node
 * or a router that is too busy, is told at once as before.
 */
const MINOR_TYPES = ['low_battery', 'route_flapping', 'tx_failure'];
const SUMMARY_HOUR = 8; // not before this local hour, so it never comes in the night

const isMinor = (type) => MINOR_TYPES.includes(type);

/** The date in the time zone of the Homey, as 2026-12-22. */
function localDay(now, timeZone) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(now);
}

/**
 * Is the summary of today due? It is due once per day, from 08:00.
 * @param {string|undefined} lastDay The day of the latest summary
 * @returns {{due: boolean, day: string}}
 */
function summaryDue(now, timeZone, hour, lastDay) {
  const day = localDay(now, timeZone);
  return { due: hour >= SUMMARY_HOUR && day !== lastDay, day };
}

module.exports = {
  MINOR_TYPES, SUMMARY_HOUR, isMinor, localDay, summaryDue,
};
