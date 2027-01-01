import why from '../../../lib/why.mjs';

/** One line on why a problem is told, and one on what ends it. */
export default function Why({
  anomaly, node, config, t,
}) {
  const found = why(anomaly, node, config);
  const text = ([key, tokens]) => t(`ui.why.${key}`, tokens);
  return (
    <span className="block text-xs">
      <span className="block">{`${t('ui.why.title')} ${text(found.why)}`}</span>
      <span className="block">{`${t('ui.why.endTitle')} ${text(found.off)}`}</span>
    </span>
  );
}
