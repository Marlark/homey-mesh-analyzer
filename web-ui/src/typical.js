const MIN_DAYS = 3;
const DEVIATION = 10;
const DAY = 24 * 60 * 60 * 1000;

const localTime = (at) => {
  const date = new Date(at);
  return { day: `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`, hour: date.getHours() };
};

/**
 * Compares the health now with how it was at the same time of day on the other
 * days that are stored. The stored scans cover only a week, so this is a
 * typical day and not a typical weekday. At the same time of day means within
 * one hour. Each day counts once, by its average.
 *
 * @param {{timestamp: number, score: number|null}[]} points Oldest first
 * @param {(at: number) => {day: string, hour: number}} [local] The time zone of the viewer
 * @returns {{verdict: 'lower'|'normal'|'higher'|'tooLittle', now: number|null,
 *            typical: number|null, low: number|null, high: number|null, days: number,
 *            needed: number}|null} Null without any scored scan
 */
export function compareWithTypical(points, local = localTime) {
  const scored = points.filter((p) => typeof p.score === 'number');
  if (scored.length === 0) return null;
  const latest = scored.at(-1);
  const here = local(latest.timestamp);
  const near = (hour) => Math.min((hour - here.hour + 24) % 24, (here.hour - hour + 24) % 24) <= 1;

  const perDay = new Map();
  for (const p of scored) {
    const when = local(p.timestamp);
    // Only other days, and only scans that are not newer than a day before the latest.
    if (when.day === here.day || latest.timestamp - p.timestamp > 8 * DAY || !near(when.hour)) continue;
    if (!perDay.has(when.day)) perDay.set(when.day, []);
    perDay.get(when.day).push(p.score);
  }
  const means = [...perDay.values()].map((scores) => scores.reduce((a, b) => a + b, 0) / scores.length)
    .sort((a, b) => a - b);
  const base = {
    now: latest.score, days: means.length, needed: MIN_DAYS,
  };
  if (means.length < MIN_DAYS) {
    return {
      ...base, verdict: 'tooLittle', typical: null, low: null, high: null,
    };
  }
  const middle = Math.floor(means.length / 2);
  const typical = Math.round(means.length % 2 ? means[middle] : (means[middle - 1] + means[middle]) / 2);
  const diff = latest.score - typical;
  let verdict = 'normal';
  if (diff <= -DEVIATION) verdict = 'lower';
  else if (diff >= DEVIATION) verdict = 'higher';
  return {
    ...base, verdict, typical, low: Math.round(means[0]), high: Math.round(means.at(-1)),
  };
}
