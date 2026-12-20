'use strict';

const SETTING = 'routesToken';
const COMMAND = 'getNetworkTopology';
const TIMEOUT_MS = 30 * 1000;

/** @returns {'missing_scope'|'invalid'|'error'} */
function classify(err) {
  if (/missing scopes/i.test(err.message)) return 'missing_scope';
  if (err.statusCode === 401 || /invalid token|unauthorized/i.test(err.message)) return 'invalid';
  return 'error';
}

const refused = (state) => state === 'missing_scope' || state === 'invalid';

/**
 * Reads the Z-Wave routes with a Personal Access Token from the user, because
 * the app's own token lacks the scope homey.system.
 *
 * Such a key can change a lot on Homey. Therefore: it is used for one read-only
 * command, never anything else (the same endpoint can rebuild routes and remove
 * nodes), and it is never logged or returned.
 */
class RouteAccess {

  constructor({
    settings, getAddress, createApi, log = () => {},
  }) {
    this.settings = settings; // homey.settings
    this.getAddress = getAddress;
    this.createApi = createApi; // HomeyAPI.createLocalAPI
    this.log = log;
    this.client = null;
    this.state = this.token() ? 'untested' : 'no_token';
  }

  token() {
    return this.settings.get(SETTING) || null;
  }

  status() {
    return { saved: Boolean(this.token()), state: this.state };
  }

  async request(token) {
    if (!this.client || this.client.token !== token) {
      const api = await this.createApi({ address: await this.getAddress(), token });
      this.client = { token, api };
    }
    return this.client.api.zwave.runCommand({ command: COMMAND, $timeout: TIMEOUT_MS });
  }

  async attempt(token) {
    try {
      const topology = await this.request(token);
      this.state = 'ok';
      return topology || null;
    } catch (err) {
      this.state = classify(err);
      this.client = null;
      this.log('Z-Wave routes not available:', String(err.message).split(token).join('***'));
      return null;
    }
  }

  /** Never throws. Null without a key, or when Homey has refused this key. */
  async read() {
    const token = this.token();
    if (!token || refused(this.state)) return null;
    return this.attempt(token);
  }

  /** Tests a new key at once. A key that Homey refuses is not stored. */
  async save(input) {
    const token = String(input || '').trim();
    if (!token) return this.status();
    const previous = this.state;
    await this.attempt(token);
    const result = this.state;
    if (refused(result)) {
      // Keep any earlier key and its state.
      this.state = this.token() ? previous : 'no_token';
      return { saved: Boolean(this.token()), state: result };
    }
    this.settings.set(SETTING, token);
    return this.status();
  }

  /** Removes the app's copy. The key itself is revoked in the Homey web app. */
  remove() {
    this.settings.unset(SETTING);
    this.client = null;
    this.state = 'no_token';
    return this.status();
  }

}

module.exports = RouteAccess;
