import { useEffect, useState } from 'react';

/**
 * The flows that use the device of this node, so that you see what stops
 * working when the node is silent. The list is read from Homey when the node is
 * opened. Only the name of the flow is shown, and nothing is saved.
 */
export default function NodeFlows({ api, nodeId, t }) {
  const [answer, setAnswer] = useState(undefined);

  useEffect(() => {
    let live = true;
    setAnswer(undefined);
    api('GET', `/node-flows?nodeId=${encodeURIComponent(nodeId)}`)
      .then((reply) => { if (live) setAnswer(reply); }, () => { if (live) setAnswer(null); });
    return () => { live = false; };
  }, [api, nodeId]);

  if (answer === undefined) return null;
  if (answer === null || !answer.available) return <p className="mt-2 text-xs text-slate-500">{t('ui.nodeFlows.unavailable')}</p>;
  if (answer.flows.length === 0) return <p className="mt-2 text-xs text-slate-500">{t('ui.nodeFlows.none')}</p>;
  return (
    <div className="mt-2">
      <p className="text-slate-500">{t('ui.nodeFlows.title', { count: answer.flows.length })}</p>
      <ul className="list-disc pl-5">
        {answer.flows.map((flow) => (
          <li key={`${flow.kind}-${flow.name}`}>
            {flow.name}
            {!flow.enabled && <span className="text-slate-500">{` (${t('ui.nodeFlows.off')})`}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
