// Fewer sends than this say nothing about the share that fails.
const MIN_SENDS = 10;

/**
 * Sums the hours of the timeline by time of day, in the time zone of the viewer.
 * problems null: no scan covers that time of day.
 */
export function byTimeOfDay(timeline, hourOf = (at) => new Date(at).getHours()) {
  const day = Array.from({ length: 24 }, (_, hour) => ({
    hour, problems: null, tx: 0, failed: 0,
  }));
  for (const entry of timeline) {
    const sum = day[hourOf(entry.at)];
    sum.problems = (sum.problems ?? 0) + entry.problems;
    sum.tx += entry.tx;
    sum.failed += entry.failed;
  }
  return day.map((h) => ({ ...h, share: h.tx >= MIN_SENDS ? Math.round((h.failed / h.tx) * 100) : null }));
}
