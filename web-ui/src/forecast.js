/** "Lasts about 6 more weeks", from the days left. Null if not known. */
export default function forecastText(days, t) {
  if (typeof days !== 'number') return null;
  if (days < 14) return t('ui.forecast.soon');
  if (days < 70) return t('ui.forecast.weeks', { count: Math.round(days / 7) });
  if (days <= 365) return t('ui.forecast.months', { count: Math.round(days / 30.4) });
  return t('ui.forecast.year');
}
