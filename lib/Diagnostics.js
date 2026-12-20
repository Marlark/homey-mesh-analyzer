'use strict';

const SETTING = 'lastError';
const MAX_ENTRIES = 50;
const MAX_LENGTH = 300;

/**
 * Keeps what a user needs to report a fault: the last scan and the latest log
 * lines. Every text goes through clean(), so no key leaves the app.
 */
class Diagnostics {

  constructor({ settings, getSecret = () => null }) {
    this.settings = settings; // homey.settings
    this.getSecret = getSecret;
    this.entries = [];
    this.lastScan = null;
  }

  clean(value) {
    let text = value instanceof Error ? value.message : String(value);
    const secret = this.getSecret();
    if (secret) text = text.split(secret).join('***');
    // Long hex strings can be keys. Remove before the text is cut.
    return text
      .replace(/\b(?:[0-9a-f]{2}[:-]?){16,}\b/gi, '***')
      .slice(0, MAX_LENGTH);
  }

  add(level, args) {
    const entry = { at: Date.now(), level, text: this.clean(args.map((a) => this.clean(a)).join(' ')) };
    this.entries.push(entry);
    if (this.entries.length > MAX_ENTRIES) this.entries.shift();
    // Stored, so that the last error is still known after a restart.
    if (level === 'error') this.settings.set(SETTING, entry);
  }

  scanDone(startedAt, error = null) {
    this.lastScan = {
      at: startedAt,
      ms: Date.now() - startedAt,
      ok: !error,
      error: error ? this.clean(error) : null,
    };
  }

  report() {
    const lastError = this.settings.get(SETTING);
    return {
      lastScan: this.lastScan,
      // Cleaned again: the key may have been saved after the line was written.
      lastError: lastError ? { ...lastError, text: this.clean(lastError.text) } : null,
      log: this.entries.map((e) => ({ ...e, text: this.clean(e.text) })),
    };
  }

}

module.exports = Diagnostics;
