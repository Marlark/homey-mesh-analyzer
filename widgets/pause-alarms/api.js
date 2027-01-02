'use strict';

module.exports = {

  /** GET /: {until} is when the pause of the alarms ends, or null. */
  async getPause({ homey }) {
    return homey.app.pauseStatus();
  },

  /** POST /pause: one hour. A longer pause that is running is not shortened. */
  async pauseHour({ homey }) {
    return homey.app.pauseForHours(1);
  },

  /** POST /resume: ends the pause. */
  async resume({ homey }) {
    return homey.app.setPause(0);
  },

};
