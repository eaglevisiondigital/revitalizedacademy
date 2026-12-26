'use strict';
// Synthetic preview tests may use their injected transports only.
const deny=()=>{throw Error('Network disabled during managed setup checks');};
require('node:net').Socket.prototype.connect=deny;
globalThis.fetch=deny;
