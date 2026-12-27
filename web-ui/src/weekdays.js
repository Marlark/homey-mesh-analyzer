/** The short name of a weekday, 1 = Monday, in the language of the browser. */
export default function weekdayName(day) {
  // 1 January 2024 was a Monday.
  return new Date(2024, 0, day).toLocaleDateString(undefined, { weekday: 'short' });
}
