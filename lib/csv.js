'use strict';

/**
 * Tables as CSV text for a spreadsheet. Rows end with CRLF and fields are
 * separated by a comma. A text that starts with =, +, - or @ gets a quote mark
 * in front, so that a spreadsheet never runs it as a formula (a node name is
 * free text). Numbers are written as they are.
 */

const KINDS = ['health', 'problems', 'batteries'];

function field(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function table(header, rows) {
  return `${[header, ...rows].map((row) => row.map(field).join(',')).join('\r\n')}\r\n`;
}

const iso = (at) => new Date(at).toISOString();

/** @param {number[][]} hours [hour, average, lowest] as longHealth.view gives it */
function healthCsv(hours) {
  return table(['time_utc', 'average_health', 'lowest_health'], hours.map(([at, average, lowest]) => [iso(at), average, lowest]));
}

/** @param {{at: number, tx: number, failed: number, problems: number}[]} hours as history.timeline gives it */
function problemsCsv(hours) {
  return table(['time_utc', 'new_problems', 'sends', 'failed_sends'], hours.map((h) => [iso(h.at), h.problems, h.tx, h.failed]));
}

/**
 * @param {Object<string, [number, number][]>} history Node id -> [time, level]
 * @param {{id: string, name: string}[]} nodes Names of the latest scan
 */
function batteriesCsv(history, nodes = []) {
  const names = new Map(nodes.map((n) => [n.id, n.name]));
  const rows = [];
  for (const id of Object.keys(history || {}).sort()) {
    for (const point of history[id]) {
      if (Array.isArray(point) && Number.isFinite(point[0])) rows.push([id, names.get(id) ?? '', iso(point[0]), point[1]]);
    }
  }
  return table(['node_id', 'name', 'time_utc', 'battery_percent'], rows);
}

module.exports = {
  KINDS, healthCsv, problemsCsv, batteriesCsv, field,
};
