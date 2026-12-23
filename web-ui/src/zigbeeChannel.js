// Zigbee channel n (11 to 26) is 2 MHz wide, centred on 2405 + 5 * (n - 11) MHz.
// Wi-Fi channel m (1 to 13) is about 22 MHz wide, centred on 2407 + 5 * m MHz.
const ZIGBEE_WIDTH = 2;
const WIFI_WIDTH = 22;
const COMMON = [1, 6, 11];

/**
 * The Wi-Fi channels (2.4 GHz) that a Zigbee channel can overlap.
 * @param {number} channel 11 to 26
 * @returns {{overlaps: number[], clear: boolean}|null} clear: none of the common Wi-Fi channels 1, 6 and 11
 */
export function wifiOverlap(channel) {
  if (!Number.isInteger(channel) || channel < 11 || channel > 26) return null;
  const centre = 2405 + 5 * (channel - 11);
  const overlaps = [];
  for (let wifi = 1; wifi <= 13; wifi++) {
    if (Math.abs(centre - (2407 + 5 * wifi)) < (ZIGBEE_WIDTH + WIFI_WIDTH) / 2) overlaps.push(wifi);
  }
  return { overlaps, clear: !overlaps.some((w) => COMMON.includes(w)) };
}

/** "12–13", or "12" when there is one. Null when there is none. */
export function range(list) {
  if (list.length === 0) return null;
  return list.length === 1 ? String(list[0]) : `${list[0]}–${list.at(-1)}`;
}

/**
 * Does the Wi-Fi channel of the user overlap the Zigbee channel?
 * @param {number} zigbee 11 to 26
 * @param {number} wifi 1 to 13, 0 or missing when the user has not told
 * @returns {boolean|null} Null when either channel is not known
 */
export function wifiConflict(zigbee, wifi) {
  const overlap = wifiOverlap(zigbee);
  if (!overlap || !Number.isInteger(wifi) || wifi < 1 || wifi > 13) return null;
  return overlap.overlaps.includes(wifi);
}

/**
 * Which of the Wi-Fi channels of the user overlap the Zigbee channel?
 * @param {number} zigbee 11 to 26
 * @param {number[]} channels Wi-Fi channels 1 to 13. Anything else is left out.
 * @returns {{overlapping: number[], given: number[]}|null} Null when the Zigbee channel is not known or no Wi-Fi channel is given
 */
export function wifiConflicts(zigbee, channels) {
  const given = (Array.isArray(channels) ? channels : []).filter((w) => Number.isInteger(w) && w >= 1 && w <= 13);
  const overlap = wifiOverlap(zigbee);
  if (!overlap || given.length === 0) return null;
  return { overlapping: given.filter((w) => overlap.overlaps.includes(w)), given };
}
