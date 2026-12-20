'use strict';

const DAY = 24 * 60 * 60 * 1000;

/** Weekday (1 = Monday), hour and ISO week in the given time zone. */
function localTime(now, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23',
  }).formatToParts(now).map((p) => [p.type, Number(p.value)]));
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const weekday = date.getUTCDay() || 7;
  // The ISO week belongs to the year of its Thursday.
  const thursday = new Date(date.getTime() + (4 - weekday) * DAY);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY)) + 1;
  return { weekday, hour: parts.hour, week: `${year}-W${String(week).padStart(2, '0')}` };
}

/**
 * A report is due once per week, from Monday 08:00. Without a remembered week
 * nothing is due: the caller remembers the current one.
 */
function isReportDue(now, lastWeek, timeZone) {
  const { weekday, hour, week } = localTime(now, timeZone);
  return Boolean(lastWeek) && week !== lastWeek && (weekday > 1 || hour >= 8);
}

/**
 * @param {{timestamp: number, score: number|null}[]} points Oldest first
 * @returns {{since: number, start: number|null, end: number|null, lowest: number|null}}
 */
function healthSummary(points) {
  const scores = points.map((p) => p.score).filter((s) => s !== null);
  return {
    since: points.length ? points[0].timestamp : null,
    start: scores.length ? scores[0] : null,
    end: scores.length ? scores[scores.length - 1] : null,
    lowest: scores.length ? Math.min(...scores) : null,
  };
}

module.exports = { localTime, isReportDue, healthSummary };
