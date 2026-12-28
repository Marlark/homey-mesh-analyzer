/**
 * A grade for the link of each node, from the share of sends that succeed.
 * Homey counts the sends to a node, not those of each radio hop, so the grade
 * of a node stands for its link to the next step.
 *
 *   good: 95 % or more. fair: 85 %. weak: 70 %. bad: under 70 %.
 */

// The same as the detector: too few sends say nothing about the rate.
export const MIN_SENDS = 20;

export function linkLevel(percent) {
  if (percent >= 95) return 'good';
  if (percent >= 85) return 'fair';
  if (percent >= 70) return 'weak';
  return 'bad';
}

/**
 * The newest sends are used when there are enough of them, else all sends since
 * the radio started. Null when there are too few, or no counters (Matter).
 */
export function linkOf({ stats, recent }) {
  const isRecent = (recent?.tx ?? 0) >= MIN_SENDS;
  const counts = isRecent ? recent : stats;
  if (!counts || !(counts.tx >= MIN_SENDS)) return null;
  const failed = Math.min(counts.txError, counts.tx);
  // Rounded down, so a link never shows the limit of a better level.
  const percent = Math.floor((100 * (counts.tx - failed)) / counts.tx);
  return {
    level: linkLevel(percent), percent, failed, sent: counts.tx, since: isRecent ? counts.since : null,
  };
}

/** The links with a grade, the weakest first. parent is null when the route is unknown. */
export function linkGrades({ nodes, edges }) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const up = new Map(edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
  return nodes
    .filter((node) => node.role !== 'coordinator')
    .map((node) => ({ node, parent: byId.get(up.get(node.id)) ?? null, link: linkOf(node) }))
    .filter(({ link }) => link)
    .map(({ node, parent, link }) => ({ node, parent, ...link }))
    .sort((a, b) => a.percent - b.percent || b.sent - a.sent || a.node.name.localeCompare(b.node.name));
}

/**
 * The steps from a node towards Homey. Each step is one link: from, to and the
 * grade of the from node (null without one). complete is false when the route is
 * unknown somewhere on the way, or goes in a loop.
 */
export function pathHome({ nodes, edges }, id) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const up = new Map(edges.filter((e) => e.routeKnown).map((e) => [e.source, e.target]));
  const steps = [];
  const seen = new Set();
  let from = byId.get(id);
  while (from && from.role !== 'coordinator' && !seen.has(from.id)) {
    seen.add(from.id);
    const to = byId.get(up.get(from.id));
    if (!to) break;
    steps.push({ from, to, link: linkOf(from) });
    from = to;
  }
  return { steps, complete: from?.role === 'coordinator' };
}
