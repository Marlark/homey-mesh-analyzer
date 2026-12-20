'use strict';

/** Run listener of the card "A certain kind of anomaly was detected". */
const matchesType = async (args, state) => args.type === state.type;

module.exports = { matchesType };
