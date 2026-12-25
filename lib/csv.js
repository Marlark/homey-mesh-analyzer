'use strict';

/**
 * Tables as CSV text for a spreadsheet. Rows end with CRLF and fields are
 * separated by a comma (or a semicolon, for a spreadsheet in a language with a decimal comma). A text that starts with =, +, - or @ gets a quote mark
 * in front, so that a spreadsheet never runs it as a formula (a node name is
 * free text). Numbers are written as they are.
 */

const KINDS = ['health', 'problems', 'batteries'];

function field(value, delimiter = ',') {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /["\r\n]/.test(text) || text.includes(delimiter) ? `"${text.replace(/"/g, '""')}"` : text;
}

function table(header, rows, delimiter = ',') {
  return `${[header, ...rows].map((row) => row.map((v) => field(v, delimiter)).join(delimiter)).join('\r\n')}\r\n`;
}

const iso = (at) => new Date(at).toISOString();

/** @param {number[][]} hours [hour, average, lowest] as longHealth.view gives it */
function healthCsv(hours, delimiter = ',') {
  return table(['time_utc', 'average_health', 'lowest_health'], hours.map(([at, average, lowest]) => [iso(at), average, lowest]), delimiter);
}

/** @param {{at: number, tx: number, failed: number, problems: number}[]} hours as history.timeline gives it */
function problemsCsv(hours, delimiter = ',') {
  return table(['time_utc', 'new_problems', 'sends', 'failed_sends'], hours.map((h) => [iso(h.at), h.problems, h.tx, h.failed]), delimiter);
}

/**
 * @param {Object<string, [number, number][]>} history Node id -> [time, level]
 * @param {{id: string, name: string}[]} nodes Names of the latest scan
 */
function batteriesCsv(history, nodes = [], delimiter = ',') {
  const names = new Map(nodes.map((n) => [n.id, n.name]));
  const rows = [];
  for (const id of Object.keys(history || {}).sort()) {
    for (const point of history[id]) {
      if (Array.isArray(point) && Number.isFinite(point[0])) rows.push([id, names.get(id) ?? '', iso(point[0]), point[1]]);
    }
  }
  return table(['node_id', 'name', 'time_utc', 'battery_percent'], rows, delimiter);
}

module.exports = {
  KINDS, healthCsv, problemsCsv, batteriesCsv, field,
};
