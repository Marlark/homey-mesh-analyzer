'use strict';

const Homey = require('homey');

const NEW_CAPABILITIES = [
  'measure_matter_nodes', 'measure_silent_nodes', 'measure_lowest_battery', 'alarm_mesh',
  'measure_health_zigbee', 'measure_health_zwave', 'measure_health_matter',
];

class MeshMonitorDevice extends Homey.Device {

  async onInit() {
    this.onSnapshot = (snapshot) => {
      this.update(snapshot).catch((err) => this.error(err));
    };
    this.homey.on('mesh:snapshot', this.onSnapshot);
    // A device made before these values existed gets them without being added again.
    for (const capability of NEW_CAPABILITIES) {
      if (!this.hasCapability(capability)) await this.addCapability(capability).catch((err) => this.error(err));
    }
    if (this.homey.app.latest) await this.update(this.homey.app.latest);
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
