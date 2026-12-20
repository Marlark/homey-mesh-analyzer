'use strict';

const Homey = require('homey');

class MeshMonitorDriver extends Homey.Driver {

  /** There is only one monitor, so the id is fixed. */
  async onPairListDevices() {
    const sv = this.homey.i18n.getLanguage() === 'sv';
    return [{ name: sv ? 'Nätövervakare' : 'Mesh monitor', data: { id: 'mesh-monitor' } }];
  }

}

module.exports = MeshMonitorDriver;
