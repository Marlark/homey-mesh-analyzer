'use strict';

const DAY = 24 * 60 * 60 * 1000;

const formatters = new Map();

/** One formatter for each time zone: making one is slow and this runs many times in a scan. */
function formatterFor(timeZone) {
  if (!formatters.has(timeZone)) {
    formatters.set(timeZone, new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23',
    }));
  }
  return formatters.get(timeZone);
}

/** Weekday (1 = Monday), hour and ISO week in the given time zone. */
function localTime(now, timeZone) {
  const parts = Object.fromEntries(formatterFor(timeZone).formatToParts(now).map((p) => [p.type, Number(p.value)]));
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const weekday = date.getUTCDay() || 7;
  // The ISO week belongs to the year of its Thursday.
  const thursday = new Date(date.getTime() + (4 - weekday) * DAY);
  const year = thursday.getUTCFullYear();
  const week = Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY)) + 1;
  return {
    weekday, hour: parts.hour, date: date.toISOString().slice(0, 10), week: `${year}-W${String(week).padStart(2, '0')}`,
  };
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

/** The average health of the last week. Null with less than a day of scans. */
function weekAverage(points, now) {
  const scored = points.filter((p) => p.score !== null);
  if (scored.length === 0 || now - scored[0].timestamp < DAY) return null;
  return Math.round(scored.reduce((sum, p) => sum + p.score, 0) / scored.length);
}

/**
 * How the health compares with last week. The stored average is from the report
 * of this week or of the week before. An older one says nothing.
 *
 * @param {{week: string, average: number}|null|undefined} stored
 * @returns {{trend: 'better'|'worse'|'same', now: number, before: number}|null}
 */
function weekTrend(stored, average, now, timeZone) {
  if (!stored || average === null) return null;
  const weeks = [now, now - 7 * DAY].map((at) => localTime(at, timeZone).week);
  if (!weeks.includes(stored.week)) return null;
  const change = average - stored.average;
  // One point up or down is noise.
  let trend = 'same';
  if (Math.abs(change) >= 2) trend = change > 0 ? 'better' : 'worse';
  return { trend, now: average, before: stored.average };
}

module.exports = {
  localTime, isReportDue, healthSummary, weekAverage, weekTrend,
};
