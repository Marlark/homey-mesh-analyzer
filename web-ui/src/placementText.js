/**
 * The sentence for a placement check, see lib/newDevice.mjs.
 * @returns {string|null}
 */
export default function placementText(check, t) {
  if (!check) return null;
  const parts = [t(`ui.check.${check.verdict}`)];
  parts.push(...check.reasons.map((reason) => t(`ui.check.reason.${reason}`)));
  const facts = [];
  if (check.hops !== null) facts.push(check.parent ? t('ui.check.via', { name: check.parent.name, hops: check.hops }) : t('ui.check.direct'));
  if (check.neighbors !== null) facts.push(t('ui.check.neighbors', { count: check.neighbors }));
  return [...parts, facts.join(', ')].filter(Boolean).join(' ');
}
