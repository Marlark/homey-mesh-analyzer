'use strict';

const RADIOS = ['zigbee', 'zwave', 'matter'];

/**
 * Keeps the set of nodes in the mesh, to tell when one is new or gone. A change
 * counts when a later scan, at least confirmMs later, still has it.
 *
 * A radio that was not read, or that lists no nodes at all, changes nothing:
 * that cannot be told apart from a failed read. The first read of a radio only
 * learns its nodes.
 *
 * Nothing is announced before notBefore. A change that is still there then is
 * announced once. One that has gone by then is not announced.
 *
 * @param {{radios: object, nodes: object}|null|undefined} previous
 * @param {import('./types').MeshSnapshot} snapshot
 * @returns {{state: object, added: object[], gone: object[]}}
 */
function watchNodes(previous, snapshot, { confirmMs = 0, notBefore = 0, paused = [] } = {}) {
  // A change of a paused node waits, like the changes during a pause of all alarms.
  const held = new Set(paused);
  const radios = { ...previous?.radios };
  const nodes = { ...previous?.nodes };
  const added = [];
  const gone = [];
  const now = snapshot.timestamp;

  for (const protocol of RADIOS) {
    const current = snapshot.radios[protocol]
      ? snapshot.nodes.filter((n) => n.protocol === protocol && n.role !== 'coordinator')
      : [];
    if (current.length === 0) continue;
    const learning = !radios[protocol];
    radios[protocol] = true;
    const present = new Set();

    for (const { id, name, zone } of current) {
      present.add(id);
      const old = nodes[id];
      // Without the device list the names are only addresses. Keep the old ones.
      const entry = old && snapshot.devicesKnown === false
        ? { name: old.name, zone: old.zone }
        : { name, zone: zone || null };
      const newSince = old ? old.newSince : (!learning && now) || undefined;
      // When the node was announced as new, so the page can offer a check of the new device.
      if (old?.addedAt !== undefined) entry.addedAt = old.addedAt;
      if (newSince !== undefined) {
        if (now - newSince >= confirmMs && now >= notBefore && !held.has(id)) {
          added.push({ id, protocol, ...entry });
          entry.addedAt = now;
        } else entry.newSince = newSince;
      }
      nodes[id] = entry;
    }

    for (const [id, old] of Object.entries(nodes)) {
      if (!id.startsWith(`${protocol}:`) || present.has(id)) continue;
      // Gone before it was announced as new: say nothing.
      if (old.newSince !== undefined) {
        delete nodes[id];
        continue;
      }
      const missingSince = old.missingSince ?? now;
      if (now - missingSince >= confirmMs && now >= notBefore && !held.has(id)) {
        gone.push({
          id, protocol, name: old.name, zone: old.zone,
        });
        delete nodes[id];
      } else {
        nodes[id] = { ...old, missingSince };
      }
    }
  }

  return { state: { radios, nodes }, added, gone };
}

module.exports = { watchNodes };
