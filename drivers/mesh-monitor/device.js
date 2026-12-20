'use strict';

const Homey = require('homey');

class MeshMonitorDevice extends Homey.Device {

  async onInit() {
    this.onSnapshot = (snapshot) => {
      this.update(snapshot).catch((err) => this.error(err));
    };
    this.homey.on('mesh:snapshot', this.onSnapshot);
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
      set('measure_zigbee_nodes', radios.zigbee ? metrics.zigbeeNodes : null),
      set('measure_zwave_nodes', radios.zwave ? metrics.zwaveNodes : null),
      set('measure_anomalies', metrics.anomalies),
    ]);

    const anyRadio = radios.zigbee || radios.zwave;
    await (anyRadio ? this.setAvailable() : this.setUnavailable('No radio could be read'))
      .catch((err) => this.error(err));
  }

}

module.exports = MeshMonitorDevice;
