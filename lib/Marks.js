'use strict';

const SETTING = 'marks';
const MAX_MARKS = 20;
const MAX_NOTE = 200;
const RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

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
