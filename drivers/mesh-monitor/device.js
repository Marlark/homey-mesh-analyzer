'use strict';

const Homey = require('homey');

// The same list and order as in driver.compose.json.
const CAPABILITIES = [
  'measure_health_score',
  'alarm_mesh',
  'measure_anomalies',
  'measure_silent_nodes',
  'measure_health_zigbee',
  'measure_zigbee_nodes',
  'measure_health_zwave',
  'measure_zwave_nodes',
  'measure_health_matter',
  'measure_matter_nodes',
  'measure_lowest_battery',
];
// Raise this when the order changes, so devices that exist are put in order once more.
const ORDER_VERSION = 1;

class MeshMonitorDevice extends Homey.Device {

  async onInit() {
    this.onSnapshot = (snapshot) => {
      this.update(snapshot).catch((err) => this.error(err));
    };
    this.homey.on('mesh:snapshot', this.onSnapshot);
    await this.arrangeCapabilities().catch((err) => this.error(err));
    if (this.homey.app.latest) await this.update(this.homey.app.latest);
  }

  /**
   * Gives an old device the new values and the order of the list. Homey only adds at the end,
   * so every value from the first wrong place is removed and added again. That clears their
   * Insights history, so it is done once. A failure leaves it to the next start.
   */
  async arrangeCapabilities() {
    if (this.getStoreValue('order') !== ORDER_VERSION) {
      const current = this.getCapabilities();
      let first = 0;
      while (first < CAPABILITIES.length && current[first] === CAPABILITIES[first]) first += 1;
      for (const capability of CAPABILITIES.slice(first)) {
        if (this.hasCapability(capability)) await this.removeCapability(capability);
      }
    }
    for (const capability of CAPABILITIES) {
      if (!this.hasCapability(capability)) await this.addCapability(capability);
    }
    await this.setStoreValue('order', ORDER_VERSION);
  }

  async onUninit() {
    this.homey.removeListener('mesh:snapshot', this.onSnapshot);
  }

  async onDeleted() {
    this.homey.removeListener('mesh:snapshot', this.onSnapshot);
  }

  /** @param {import('../../lib/types').MeshSnapshot} snapshot */
  async update({ metrics, radios }) {
    const set = (capability, value) => this.setCapabilityValue(capability, value)
      .catch((err) => this.error(err));

    await Promise.all([
      set('measure_health_score', metrics.score),
      // Null when the radio is not read or has no nodes.
      set('measure_health_zigbee', metrics.radioScores?.zigbee ?? null),
      set('measure_health_zwave', metrics.radioScores?.zwave ?? null),
      set('measure_health_matter', metrics.radioScores?.matter ?? null),
      set('measure_zigbee_nodes', radios.zigbee ? metrics.zigbeeNodes : null),
      set('measure_zwave_nodes', radios.zwave ? metrics.zwaveNodes : null),
      set('measure_matter_nodes', radios.matter ? metrics.matterNodes : null),
      set('measure_anomalies', metrics.anomalies),
      set('measure_silent_nodes', metrics.silentNodes ?? null),
      set('measure_lowest_battery', metrics.lowestBattery ?? null),
      set('alarm_mesh', (metrics.meshProblems ?? metrics.anomalies) > 0),
    ]);

    const anyRadio = radios.zigbee || radios.zwave || radios.matter;
    await (anyRadio ? this.setAvailable() : this.setUnavailable('No radio could be read'))
      .catch((err) => this.error(err));
  }

}

module.exports = MeshMonitorDevice;
