/**
 * Turns the hourly points [hour, average, lowest] into days in the time zone of the browser.
 * The average of a day is the mean of its hours.
 *
 * @param {number[][]} hours
 * @returns {{day: number, average: number, lowest: number}[]} Oldest first. day is the start of the local day.
 */
export function dailyHealth(hours) {
  const days = new Map();
  for (const [hour, average, lowest] of hours) {
    const date = new Date(hour);
    const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const entry = days.get(day) || { day, sum: 0, count: 0, lowest: 100 };
    entry.sum += average;
    entry.count += 1;
    entry.lowest = Math.min(entry.lowest, lowest);
    days.set(day, entry);
  }
  return [...days.values()]
    .sort((a, b) => a.day - b.day)
    .map((d) => ({ day: d.day, average: Math.round((d.sum / d.count) * 10) / 10, lowest: d.lowest }));
}

/**
 * The change between the first and the last 7 days of the days, or null when there are fewer than 14 days.
 * @returns {{before: number, now: number}|null}
 */
export function trendOf(days) {
  if (days.length < 14) return null;
  const mean = (list) => Math.round((list.reduce((sum, d) => sum + d.average, 0) / list.length) * 10) / 10;
  return { before: mean(days.slice(0, 7)), now: mean(days.slice(-7)) };
}
