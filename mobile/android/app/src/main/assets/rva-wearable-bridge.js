(() => {
  'use strict';
  const channel = window.rvaHealthNative;
  if (!channel || window.top !== window) return;
  const pending = new Map();
  let counter = 0;
  channel.onmessage = ({ data }) => {
    let response;
    try { response = JSON.parse(data); } catch { return; }
    const call = pending.get(response.id);
    if (!call) return;
    pending.delete(response.id);
    clearTimeout(call.timeout);
    if (response.error) call.reject(new Error(response.error));
    else call.resolve(response.value);
  };
  function invoke(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = String(++counter);
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error('Android Health Connect did not respond. Try again.'));
      }, 180000);
      pending.set(id, { resolve, reject, timeout });
      try {
        channel.postMessage(JSON.stringify({ id, method, params }));
      } catch (error) {
        clearTimeout(timeout);
        pending.delete(id);
        reject(error);
      }
    });
  }
  Object.defineProperty(window, 'RVAWearableBridge', {
    value: Object.freeze({
      version: 1,
      getStatus: () => invoke('getStatus'),
      requestPermissions: options => invoke('requestPermissions', options),
      readSamples: options => invoke('readSamples', options),
      openSettings: () => invoke('openSettings')
    })
  });
})();
