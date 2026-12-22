/**
 * The line about the latest battery change of a node.
 * @param {{at: number, followedDays: number|null, whole: boolean}|undefined} change
 * @returns {string|null}
 */
export default function replacedText(change, t) {
  if (!change) return null;
  const date = new Date(change.at).toLocaleDateString();
  if (change.followedDays === null) return t('ui.replaced.unknown', { date });
  return t(change.whole ? 'ui.replaced.whole' : 'ui.replaced.partial', { date, days: change.followedDays });
}
