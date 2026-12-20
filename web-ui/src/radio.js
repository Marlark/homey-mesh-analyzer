const NAMES = { zigbee: 'Zigbee', zwave: 'Z-Wave', matter: 'Matter' };
const NETWORKS = { thread: 'Thread', wifi: 'Wi-Fi', ethernet: 'Ethernet' };

/** The name of a radio as shown to the user. */
export const radioName = (protocol) => NAMES[protocol] ?? protocol;

/** The network that a Matter node uses, for example Thread. */
export const networkName = (network) => NETWORKS[network] ?? network;
