'use strict';

const MAX_FLOORS = 6;
const MAX_POSITIONS = 500;
const MAX_NAME = 40;
const MAX_IMAGE = 400000; // characters of the data address, about 300 kB of picture
const IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

const clamp = (n) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;

/**
 * Makes a floor plan from what the page sends. Only known fields are kept.
 * A floor without the field "image" keeps the picture it has in `stored`.
 * The picture stays in the app. It is not part of a report, a diagnosis or the backup.
 *
 * @param {object} input {floors: [{id, name, image?}], positions: {nodeId: {floor, x, y}}}
 * @param {{floors: object[]}} stored The plan that is saved now
 * @returns {{floors: {id: string, name: string, image: string|null}[], positions: object}}
 */
function cleanPlan(input, stored = { floors: [] }) {
  const old = new Map((stored.floors || []).map((f) => [f.id, f.image || null]));
  const floors = [];
  const ids = new Set();
  for (const f of Array.isArray(input && input.floors) ? input.floors : []) {
    if (floors.length >= MAX_FLOORS) break;
    if (!f || typeof f.id !== 'string' || !f.id || f.id.length > 20 || ids.has(f.id)) continue;
    const name = typeof f.name === 'string' ? f.name.trim().slice(0, MAX_NAME) : '';
    if (!name) continue;
    let image = old.get(f.id) || null;
    if ('image' in f) {
      image = typeof f.image === 'string' && f.image.length <= MAX_IMAGE && IMAGE.test(f.image) ? f.image : null;
    }
    ids.add(f.id);
    floors.push({ id: f.id, name, image });
  }
  const positions = {};
  const given = input && typeof input.positions === 'object' && input.positions ? input.positions : {};
  for (const [nodeId, p] of Object.entries(given)) {
    if (Object.keys(positions).length >= MAX_POSITIONS) break;
    if (nodeId.length > 80 || !p || !ids.has(p.floor) || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    positions[nodeId] = { floor: p.floor, x: clamp(p.x), y: clamp(p.y) };
  }
  return { floors, positions };
}

module.exports = {
  cleanPlan, MAX_FLOORS, MAX_IMAGE, MAX_POSITIONS,
};
