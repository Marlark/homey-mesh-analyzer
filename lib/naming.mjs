/**
 * Nodes that are hard to find for a person: no zone, or a name that the radio
 * or the Homey driver gave and nobody changed. Good names and zones make the
 * health per zone and every list in the app more useful.
 */

// A word that says nothing about where the node is, with an optional number.
const GENERIC = /^(node|nod|device|enhet|sensor|unknown|okänd|unbekannt|onbekend|ukjent|ukendt|switch|plug|lamp|light|bulb|remote|button)(?:[\s_-]*(\d+|[0-9a-f]{4,}))?$/i;
// A word for a kind of device. Alone it is a fair name in a zone.
const OBJECT = /^(sensor|switch|plug|lamp|light|bulb|remote|button)$/;
// An address in place of a name.
const ADDRESS = /^(0x)?(?=.*\d)[0-9a-f]{4,}$|^([0-9a-f]{2}[:-]){3,}[0-9a-f]{2}$/i;

const clean = (text) => String(text ?? '').trim().toLowerCase();

/** Does the name say nothing, for example "Sensor 3", the model name or an address? A bare word counts only without a zone. */
export function isDefaultName(node) {
  const name = clean(node.name);
  if (!name) return true;
  const generic = GENERIC.exec(name);
  // A bare word such as "Lamp" is a fair name for a lamp in a zone, but a word with a number is not.
  if (generic && (generic[2] || !node.zone || !OBJECT.test(name))) return true;
  if (ADDRESS.test(name)) return true;
  if (name === clean(node.id) || name === clean(node.id.split(':')[1])) return true;
  const { model, manufacturer } = node;
  return [model, manufacturer && model ? `${manufacturer} ${model}` : null]
    .filter(Boolean).some((text) => clean(text) === name);
}

/**
 * @returns {{noZone: {id: string, name: string}[], defaultName: {id: string, name: string}[]}}
 *   Only nodes with a Homey device are listed, since a node without one has no name to change.
 */
export function namingIssues({ nodes = [], anomalies = [] }) {
  const ignored = new Set(anomalies.filter((a) => a.ignored && !a.ignoredType).map((a) => a.nodeId));
  const noZone = [];
  const defaultName = [];
  for (const node of nodes) {
    if (node.role === 'coordinator' || ignored.has(node.id) || !node.deviceId) continue;
    const entry = { id: node.id, name: node.name };
    if (!node.zone) noZone.push(entry);
    if (isDefaultName(node)) defaultName.push(entry);
  }
  const byName = (a, b) => a.name.localeCompare(b.name);
  return { noZone: noZone.sort(byName), defaultName: defaultName.sort(byName) };
}
