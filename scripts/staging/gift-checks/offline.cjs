'use strict';
// Disposable Node test subprocess only. All authorized test responses must
// be provided by the injected, synthetic transports.
const blocked=()=>{throw Error('External traffic disabled for gift fixtures');};
require('node:net').Socket.prototype.connect=blocked;
globalThis.fetch=blocked;
