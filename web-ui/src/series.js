/** Two missed scans. A longer pause (app stopped) breaks the line. */
export const MAX_GAP_MS = 35 * 60 * 1000;

/** Splits the points into unbroken lines. Points without a score are gaps. */
export function lineSegments(points, maxGap = MAX_GAP_MS) {
  const segments = [];
  let current = [];
  let last = null;
  for (const point of points) {
    const gap = point.score === null || (last !== null && point.timestamp - last > maxGap);
    if (gap && current.length) {
      segments.push(current);
      current = [];
    }
    if (point.score !== null) {
      current.push(point);
      last = point.timestamp;
    }
  }
  if (current.length) segments.push(current);
  return segments;
}
