'use strict';

const Homey = require('homey');

class MeshMonitorDriver extends Homey.Driver {

  /** There is only one monitor, so the id is fixed. */
  async onPairListDevices() {
    return [{ name: this.homey.__('device.name'), data: { id: 'mesh-monitor' } }];
  }

}

module.exports = MeshMonitorDriver;
