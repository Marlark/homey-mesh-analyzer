'use strict';

const SETTING = 'marks';
const MAX_MARKS = 20;
const MAX_NOTE = 200;
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const AUTO_SETTING = 'autoMarks';
const AUTO_KINDS = ['homey_update', 'app_start', 'firmware', 'firmware_many'];
const AUTO_GAP_MS = 30 * 60 * 1000;
const MAX_AUTO_MARKS = 10; // each mark makes /marks read two scans
const MAX_VERSION = 40;
const MAX_NODE = 60;

/** Moments that the user marks, for example "moved the router". */
class Marks {

  constructor(settings) {
    this.settings = settings; // homey.settings
  }

  /** Newest first. A mark older than the stored scans is dropped. */
  list(now = Date.now()) {
    const stored = this.settings.get(SETTING);
    return (Array.isArray(stored) ? stored : [])
      .filter((m) => Number.isFinite(m.at) && typeof m.note === 'string' && m.at > now - RETENTION_MS)
      .sort((a, b) => b.at - a.at);
  }

  /**
   * Marks that the app makes itself: Homey got a new version, or the app started
   * (after a restart of Homey or an update or a crash of the app). The text is
   * made when it is shown, so it follows the language. Newest first.
   */
  listAuto(now = Date.now()) {
    const stored = this.settings.get(AUTO_SETTING);
    return (Array.isArray(stored) ? stored : [])
      .filter((m) => m && Number.isFinite(m.at) && AUTO_KINDS.includes(m.kind) && m.at > now - RETENTION_MS)
      .map((m) => ({
        at: m.at,
        kind: m.kind,
        ...(m.kind === 'homey_update' ? { from: String(m.from).slice(0, MAX_VERSION), to: String(m.to).slice(0, MAX_VERSION) } : {}),
        // A change of firmware: the node and the versions, or only how many nodes changed.
        ...(m.kind === 'firmware' ? { node: String(m.node).slice(0, MAX_NODE), from: String(m.from).slice(0, MAX_VERSION), to: String(m.to).slice(0, MAX_VERSION) } : {}),
        ...(m.kind === 'firmware_many' ? { count: Number(m.count) || 0 } : {}),
      }))
      .sort((a, b) => b.at - a.at);
  }

  /**
   * Adds an automatic mark. A start within 30 minutes of an earlier automatic
   * mark is left out, so a Homey that restarts in a loop does not fill the list.
   * A new Homey version is always noted.
   */
  addAuto(kind, details = {}, now = Date.now()) {
    if (!AUTO_KINDS.includes(kind)) return this.listAuto(now);
    const marks = this.listAuto(now);
    if (kind === 'app_start' && marks.some((m) => now - m.at < AUTO_GAP_MS)) return marks;
    let at = now;
    while (marks.some((m) => m.at === at)) at += 1;
    let mark = { at, kind };
    if (kind === 'homey_update') mark = { at, kind, from: String(details.from), to: String(details.to) };
    if (kind === 'firmware') mark = { at, kind, node: String(details.node), from: String(details.from), to: String(details.to) };
    if (kind === 'firmware_many') mark = { at, kind, count: Number(details.count) || 0 };
    this.settings.set(AUTO_SETTING, [mark, ...marks].slice(0, MAX_AUTO_MARKS));
    return this.listAuto(now);
  }

  /** Adds marks from a backup. A mark that is already there, or older than the scans, is left out. */
  merge(value, now = Date.now()) {
    const marks = this.list(now);
    const added = (Array.isArray(value) ? value : [])
      .filter((m) => m && Number.isFinite(m.at) && m.at <= now && m.at > now - RETENTION_MS && typeof m.note === 'string')
      .map((m) => ({ at: m.at, note: m.note.trim().slice(0, MAX_NOTE) }))
      .filter((m) => m.note && !marks.some((own) => own.at === m.at));
    this.settings.set(SETTING, [...marks, ...added].sort((a, b) => b.at - a.at).slice(0, MAX_MARKS));
    return this.list(now);
  }

  clear() {
    this.settings.set(SETTING, []);
    this.settings.set(AUTO_SETTING, []);
  }

  add(note, now = Date.now()) {
    const text = String(note || '').trim().slice(0, MAX_NOTE);
    if (!text) return this.list(now);
    const marks = this.list(now);
    let at = now;
    while (marks.some((m) => m.at === at)) at += 1;
    this.settings.set(SETTING, [{ at, note: text }, ...marks].slice(0, MAX_MARKS));
    return this.list(now);
  }

  remove(at, now = Date.now()) {
    this.settings.set(SETTING, this.list(now).filter((m) => m.at !== Number(at)));
    return this.list(now);
  }

}

module.exports = Marks;
