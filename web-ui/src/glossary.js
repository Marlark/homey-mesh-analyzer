/** The words that are explained, in the order of the list. The text is under ui.glossary.<term>. */
export const TERMS = [
  'router', 'endDevice', 'coordinator', 'parent', 'hop', 'neighbors', 'silent', 'sendFailure', 'routeChange', 'forecast',
];

/** The row of the node details that a term explains. */
export const ROW_TERM = {
  role: 'router',
  parent: 'parent',
  children: 'parent',
  neighbors: 'neighbors',
  sends: 'sendFailure',
  recent: 'sendFailure',
  batteryLeft: 'forecast',
};
