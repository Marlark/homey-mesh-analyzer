import { diffSnapshots } from '../../lib/compare.mjs';

/**
 * What differs between an older and the newest scan. Problems of ignored nodes
 * are left out, also in the older scan.
 */
export function summarize(older, newer, ignored = [], ignoredTypes = {}) {
  const skip = new Set(ignored);
  const counted = (s) => ({ ...s, anomalies: (s.anomalies || []).filter((a) => !a.ignored && !skip.has(a.nodeId) && !ignoredTypes[a.nodeId]?.includes(a.type)) });
  const diff = diffSnapshots(counted(older), counted(newer));
  const score = (s) => s.metrics?.score ?? null;
  return {
    since: diff.older,
    from: score(older),
    to: score(newer),
    appeared: diff.appeared,
    cleared: diff.cleared,
    routes: diff.routes.length,
    added: diff.added.length,
    removed: diff.removed.length,
  };
}
