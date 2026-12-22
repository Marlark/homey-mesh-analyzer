/** How many scans each step skips, for the speeds of the play button. */
export const SPEEDS = [1, 4, 16];

/**
 * The scan to show next while the time line plays.
 * @param {number[]} timestamps Oldest first
 * @param {number} selected the time of the scan that is shown now
 * @param {number} step 1 or more scans
 * @returns {number|null} Null at the end, or when the shown scan is not in the list
 */
export function nextTimestamp(timestamps, selected, step = 1) {
  const index = timestamps.indexOf(selected);
  if (index === -1 || index >= timestamps.length - 1) return null;
  return timestamps[Math.min(timestamps.length - 1, index + Math.max(1, step))];
}

/** Where the play button starts: where the slider is, or the first scan when it is at the end. */
export function startOf(timestamps, selected) {
  const index = timestamps.indexOf(selected);
  return index === -1 || index >= timestamps.length - 1 ? timestamps[0] : selected;
}
