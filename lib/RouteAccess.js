'use strict';

const SETTING = 'routesToken';
const COMMAND = 'getNetworkTopology';
const TIMEOUT_MS = 30 * 1000;
const PING_TIMEOUT_MS = 15 * 1000;
// A key that Homey refused is tried again for reading after this long, since one
// refusal can be a short fault (for example right after Homey starts).
const RETRY_AFTER_MS = 6 * 60 * 60 * 1000;
// Homey's own developer tool waits 5 minutes for the same command.
const HEAL_TIMEOUT_MS = 5 * 60 * 1000;

/** @returns {'missing_scope'|'invalid'|'error'} */
function classify(err) {
  if (/missing scopes/i.test(err.message)) return 'missing_scope';
  if (err.statusCode === 401 || /invalid token|unauthorized/i.test(err.message)) return 'invalid';
  return 'error';
}

/**
 * Only the names of the fields in the route answer, never a value or a node number.
 * It shows in the diagnostics, to find out what Homey gives (idea nr 104).
 */
function fieldNamesOf(topology) {
  const names = { entry: new Set(), props: new Set(), base: new Set() };
  for (const entry of Object.values(topology || {})) {
    if (!entry || typeof entry !== 'object') continue;
    Object.keys(entry).forEach((k) => names.entry.add(k));
    Object.keys(entry.props && typeof entry.props === 'object' ? entry.props : {}).forEach((k) => names.props.add(k));
    Object.keys(entry.base && typeof entry.base === 'object' ? entry.base : {}).forEach((k) => names.base.add(k));
  }
  return Object.fromEntries(Object.entries(names).map(([k, v]) => [k, [...v].sort()]));
}

const refused = (state) => state === 'missing_scope' || state === 'invalid';

/**
 * Reads the Z-Wave routes with a Personal Access Token from the user, because
 * the app's own token lacks the scope homey.system.
 *
 * Such a key can change a lot on Homey. Therefore: it is used for three fixed
 * commands and never anything else (the same endpoint can also rebuild the
 * whole network and remove nodes). The commands are reading the routes, one
 * empty Z-Wave frame (a ping) to one node, and "heal" (rebuild the routes) of
 * one node. A ping is sent when the user presses the button, and once an hour
 * for the few nodes the user chose to follow. A heal is sent only when the
 * user presses the button and confirms. The name "heal" is the one that
 * Homey's own developer tool for Z-Wave sends; it is not in the API reference.
 * The key is never logged or returned.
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
    this.refusedAt = 0;
    this.state = this.token() ? 'untested' : 'no_token';
  }

  token() {
    return this.settings.get(SETTING) || null;
  }

  status() {
    return { saved: Boolean(this.token()), state: this.state };
  }

  async request(token) {
    const api = await this.clientFor(token);
    return api.zwave.runCommand({ command: COMMAND, $timeout: TIMEOUT_MS });
  }

  async clientFor(token) {
    if (!this.client || this.client.token !== token) {
      const api = await this.createApi({ address: await this.getAddress(), token });
      this.client = { token, api };
    }
    return this.client.api;
  }

  /**
   * Sends one empty Z-Wave frame (command class 0, no supervision) to one node
   * and times the answer. The command is fixed here. Nothing from a caller is
   * passed on, except the node number, which must be a whole number.
   * Never throws. An error here does not change the state of the route reading,
   * except when Homey refuses the key.
   * @param {number} nodeNumber
   * @returns {Promise<{ok: true, ms: number}|{ok: false, reason: 'no_token'|'missing_scope'|'invalid'|'timeout'|'error'}>}
   */
  async pingZwave(nodeNumber) {
    const token = this.token();
    if (!token || refused(this.state)) return { ok: false, reason: this.state === 'no_token' || !token ? 'no_token' : this.state };
    if (!Number.isInteger(nodeNumber) || nodeNumber < 2 || nodeNumber > 232) return { ok: false, reason: 'error' };
    const started = Date.now();
    try {
      const api = await this.clientFor(token);
      await api.zwave.runCommand({
        command: 'sendCommand',
        opts: { nodeId: nodeNumber, command: [0], flags: { supervision: false } },
        $timeout: PING_TIMEOUT_MS,
      });
      return { ok: true, ms: Date.now() - started };
    } catch (err) {
      const kind = classify(err);
      this.log('Ping failed:', String(err.message).split(token).join('***'));
      if (kind === 'missing_scope' || kind === 'invalid') {
        this.state = kind;
        this.client = null;
        return { ok: false, reason: kind };
      }
      // The radio itself can say that the node did not confirm (NO_ACK or FAIL). That is also no answer.
      const silent = err.statusCode === 408 || /timeout|TRANSMIT_COMPLETE_(NO_ACK|FAIL)/i.test(String(err.message));
      return { ok: false, reason: silent ? 'timeout' : 'error' };
    }
  }

  /**
   * Asks Homey to rebuild the routes of one node ("heal"). It can take minutes.
   * The command is fixed here. Nothing from a caller is passed on, except the
   * node number, which must be a whole number. Never throws.
   * @param {number} nodeNumber
   * @returns {Promise<{ok: true}|{ok: false, reason: 'no_token'|'missing_scope'|'invalid'|'timeout'|'error'}>}
   */
  async healZwave(nodeNumber) {
    const token = this.token();
    if (!token || refused(this.state)) return { ok: false, reason: this.state === 'no_token' || !token ? 'no_token' : this.state };
    if (!Number.isInteger(nodeNumber) || nodeNumber < 2 || nodeNumber > 232) return { ok: false, reason: 'error' };
    try {
      const api = await this.clientFor(token);
      await api.zwave.runCommand({ command: 'heal', opts: { nodeId: nodeNumber }, $timeout: HEAL_TIMEOUT_MS });
      return { ok: true };
    } catch (err) {
      const kind = classify(err);
      this.log('Heal failed:', String(err.message).split(token).join('***'));
      if (kind === 'missing_scope' || kind === 'invalid') {
        this.state = kind;
        this.client = null;
        return { ok: false, reason: kind };
      }
      return { ok: false, reason: err.statusCode === 408 || /timeout/i.test(String(err.message)) ? 'timeout' : 'error' };
    }
  }

  async attempt(token) {
    try {
      const topology = await this.request(token);
      this.state = 'ok';
      this.fieldNames = fieldNamesOf(topology);
      return topology || null;
    } catch (err) {
      this.state = classify(err);
      this.client = null;
      if (refused(this.state)) this.refusedAt = Date.now();
      this.log('Z-Wave routes not available:', String(err.message).split(token).join('***'));
      return null;
    }
  }

  /** Never throws. Null without a key, or when Homey has refused this key. */
  async read() {
    const token = this.token();
    if (!token) return null;
    if (refused(this.state) && Date.now() - this.refusedAt < RETRY_AFTER_MS) return null;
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
