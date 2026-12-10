(() => {
  'use strict';

  const providers = {
    apple_health: {
      name: 'Apple Health',
      device: 'iPhone',
      detail: 'Apple Watch and other devices can share readings they save to Apple Health. Heart rate variability is reported as SDNN.',
    },
    health_connect: {
      name: 'Android Health Connect',
      device: 'Android',
      detail: 'Compatible devices and apps can share readings they save to Health Connect. Heart rate variability is reported as RMSSD.',
    },
  };
  const groups = [
    ['Resting heart rate', ['resting_heart_rate']],
    ['Pulse', ['heart_rate']],
    ['Heart rate variability', ['heart_rate_variability_sdnn', 'heart_rate_variability_rmssd']],
    ['Sleep duration', ['sleep_duration']],
    ['Sleep stages', ['sleep_awake_minutes', 'sleep_light_minutes', 'sleep_deep_minutes', 'sleep_rem_minutes', 'sleep_unclassified_minutes']],
    ['Steps', ['steps']],
    ['Active minutes', ['active_minutes']],
    ['Blood oxygen (SpO₂)', ['oxygen_saturation']],
    ['Respiratory rate', ['respiratory_rate']],
    ['Skin temperature', ['skin_temperature_c', 'skin_temperature_delta_c']],
    ['Workout heart rate', ['workout_heart_rate']],
    ['Blood pressure from a compatible cuff', ['blood_pressure_systolic', 'blood_pressure_diastolic']],
    ['Weight from a compatible scale', ['weight']],
    ['Body mass index (BMI)', ['bmi']],
  ];
  const pressure = groups.find(([label]) => label.startsWith('Blood pressure'))[1];
  const keys = new Set(groups.flatMap(([, metrics]) => metrics));

  const enabled = () => ['staging', 'local'].includes(window.RVA_ENV?.environment);
  const supportedKeys = input => Array.isArray(input) ? [...new Set(input.filter(key => keys.has(key)))] : [];
  const completePairs = input => pressure.every(key => input.includes(key)) ? input : input.filter(key => !pressure.includes(key));

  function mount({ root, client, userId, activeMember, isCurrent = () => true, onSkip }) {
    if (!enabled()) return () => {};
    const document = root.ownerDocument;
    const bridge = document.defaultView.RVAWearableBridge;
    const hasBridge = typeof bridge?.getStatus === 'function' &&
      typeof bridge.requestPermissions === 'function' && typeof bridge.readSamples === 'function';
    let disposed = false;
    let provider;
    let supported = [];
    let allowedByProvider = new Map();
    let connections = [];
    let canChangeSharing = false;
    let loading = true;
    let pending = false;
    const current = () => !disposed && isCurrent();

    function node(tag, content) {
      const element = document.createElement(tag);
      if (content !== undefined) element.textContent = content;
      return element;
    }

    function button(title, action) {
      const element = node('button', title);
      element.type = 'button';
      element.addEventListener('click', action);
      return element;
    }

    const panel = node('div');
    panel.className = 'rva-wearable';
    const details = node('div');
    details.className = 'rva-wearable-platforms';
    for (const { name, device, detail } of Object.values(providers)) {
      const box = node('div');
      box.append(node('h3', name), node('p', device + ' · ' + detail));
      details.append(box);
    }
    const availability = node('p', 'Checking this device’s health-store support…');
    availability.setAttribute('role', 'status');
    const controls = node('div');
    const actionBar = node('div');
    actionBar.className = 'rva-wearable-actions';
    const feedback = node('p', '');
    feedback.setAttribute('role', 'status');
    const linked = node('div');
    const manual = node('a', 'Enter readings manually');
    manual.href = '/member/app/#devices';
    const progress = node('a', 'See readings in Progress');
    progress.href = '/member/app/#progress';
    if (!activeMember) {
      manual.textContent = 'Record readings manually once your membership is active.';
      manual.removeAttribute('href');
    }
    const footer = node('div');
    footer.className = 'rva-wearable-actions';
    footer.append(manual);
    if (activeMember) footer.append(progress);
    if (onSkip) footer.append(button('Skip for now', onSkip));

    panel.append(
      node('h2', 'Connect your wearable'),
      node('p', 'Choose which readings ReVitalized may receive through your phone’s health store. This step is optional.'),
      details, availability,
      node('p', 'Your device can supply only the readings it measures and shares to the health store. Some devices cannot provide sleep stages, blood oxygen, respiratory rate, skin temperature, or BMI.'),
      node('p', 'Workout heart rate can sync when your health store has heart-rate samples during a recorded workout. Set personal zone cutoffs in Progress to group device and entered samples.'),
      node('p', 'Blood pressure sync requires a compatible connected cuff that saves both numbers to your health store. Watch-based blood pressure is excluded. Weight sync requires a smart scale whose readings the health store identifies as device measurements.'),
      controls, actionBar, feedback, linked, footer
    );
    root.replaceChildren(panel);

    const checkboxes = new Map();
    const save = button('Allow selected readings', requestPermissions);
    const sync = button('Sync recent readings', syncReadings);
    const settings = button('Open device settings', openSettings);

    function setBusy(value) {
      pending = value;
      save.disabled = pending || (activeMember && !canChangeSharing) || !selected().length;
      sync.disabled = pending || !canChangeSharing || !syncSignals().length;
      settings.disabled = pending;
      for (const control of linked.querySelectorAll('button')) control.disabled = pending;
      for (const input of checkboxes.keys()) input.disabled = pending;
    }

    function selected() {
      return [...checkboxes].flatMap(([input, metrics]) => input.checked ? metrics : []);
    }

    function syncSignals() {
      const selection = new Set(selected());
      return completePairs((allowedByProvider.get(provider) || []).filter(key => selection.has(key)));
    }

    function refreshLinked() {
      linked.replaceChildren();
      if (!activeMember || loading || !canChangeSharing) return;
      const summary = node('ul');
      for (const [key, { name }] of Object.entries(providers)) {
        const existing = connections.find(row => row.provider_key === key);
        const granted = allowedByProvider.get(key) || [];
        if (!granted.length && !existing?.last_successful_sync_at) continue;
        const item = node('li');
        const at = new Date(existing?.last_successful_sync_at || NaN);
        item.append(node('span', Number.isFinite(at.getTime()) ?
          name + ' last imported ' + new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(at) :
          name + ' sharing enabled. No successful sync yet.'));
        if (granted.length) item.append(button('Turn off ' + name + ' sharing', () => revokeSharing(key)));
        summary.append(item);
      }
      if (summary.childNodes.length) linked.append(node('h3', 'Health-store sharing'), summary);
    }

    function renderControls() {
      if (!provider || !supported.length) return;
      const fieldset = node('fieldset');
      fieldset.append(node('legend', 'Readings available through ' + providers[provider].name));
      const unavailable = [];
      const saved = allowedByProvider.get(provider) || [];
      for (const [label, metrics] of groups) {
        const available = metrics.filter(key => supported.includes(key));
        if (!available.length || (metrics === pressure && available.length !== pressure.length)) {
          unavailable.push(label);
          continue;
        }

        const input = node('input');
        input.type = 'checkbox';
        input.checked = metrics === pressure ? pressure.every(key => saved.includes(key)) : available.some(key => saved.includes(key));
        const text = node('label');
        text.append(input, node('span', label));
        input.addEventListener('change', () => setBusy(false));
        checkboxes.set(input, available);
        fieldset.append(text);
      }
      controls.append(fieldset);
      if (unavailable.length) controls.append(node('p', 'Unavailable through this app and health store on this device · ' + unavailable.join(', ') + '.'));
      actionBar.append(save);
      if (activeMember) actionBar.append(sync);
      if (typeof bridge.openSettings === 'function') actionBar.append(settings);
      setBusy(false);
    }

    async function loadSharing() {
      if (!activeMember) return;
      try {
        const { data, error } = await client.rpc('get_my_wave2_device_profile');
        if (!current()) return;
        if (error || !data?.consents || typeof data.consents !== 'object' || Array.isArray(data.consents) ||
            !Array.isArray(data.connections)) throw new Error('Missing sharing data');
        canChangeSharing = true;
        allowedByProvider = new Map(Object.keys(providers).map(key => [key, completePairs(supportedKeys(data.consents[key]))]));
        connections = data.connections;
      } catch {
        if (!current()) return;
        canChangeSharing = false;
        feedback.textContent = 'Health sharing preferences could not be read. Reload before changing your choices.';
      }
    }

    async function inspectDevice() {
      if (!hasBridge) {
        availability.textContent = 'This browser cannot ask for health-store permissions. Open the ReVitalized app on your phone to connect.';
        return;
      }
      try {
        const info = await bridge.getStatus();
        if (!current()) return;
        if (!info?.available || !Object.hasOwn(providers, info.provider)) {
          availability.textContent = 'Health-store access is unavailable on this device. You can enter readings manually.';
          return;
        }
        provider = info.provider;
        supported = completePairs(supportedKeys(info.supported));
        availability.textContent = supported.length ? providers[provider].name + ' is available on this device. Select readings to review device permissions.' :
          'There are no supported readings available through this device’s health store.';
        if (!activeMember) availability.textContent += ' Your readings stay on your device until your membership is active and you enable sharing in Settings.';
      } catch {
        if (current()) availability.textContent = 'Device permissions could not be checked. You can enter readings manually.';
      }
    }

    async function identityCurrent() {
      if (!current()) return false;
      const { data, error } = await client.auth.getUser();
      return current() && !error && data?.user?.id === userId;
    }

    async function applyConsent(key, metrics) {
      if (!await identityCurrent()) return false;
      const { data, error } = await client.rpc('set_my_wave2_wearable_consents', {
        p_provider_key: key,
        p_metric_keys: completePairs(metrics),
      });
      if (!current()) return false;
      if (error || !Array.isArray(data)) throw new Error('Sharing update failed');
      allowedByProvider.set(key, completePairs(supportedKeys(data)));
      canChangeSharing = true;
      refreshLinked();
      return true;
    }

    async function requestPermissions() {
      const signals = selected();
      if (!current() || pending || !provider || !signals.length) return;
      setBusy(true);
      feedback.textContent = 'Checking device permissions…';
      try {
        const result = await bridge.requestPermissions({ signals });
        if (!current()) return;
        if (result?.provider !== provider) throw new Error('Permission provider mismatch');
        if (!activeMember) {
          feedback.textContent = 'Device permission review finished. Return to Settings after activation to enable sharing.';
          return;
        }
        const deviceGrants = new Set(supportedKeys(result.granted));
        const granted = provider === 'health_connect'
          ? completePairs(signals.filter(key => deviceGrants.has(key)))
          : signals;
        if (result.permissionStatus === 'denied' || !granted.length) {
          feedback.textContent = 'No readings were newly allowed. Review the permissions in your phone settings.';
          return;
        }
        if (provider === 'apple_health' && !['granted', 'requested', 'unknown'].includes(result.permissionStatus)) {
          throw new Error('Permission request was not completed');
        }
        if (!await applyConsent(provider, granted)) return;
        feedback.textContent = provider === 'apple_health'
          ? 'Sharing choices saved. Apple Health may keep read access private. Sync recent readings to see what your device shared.'
          : 'Sharing choices saved for readings Health Connect allowed.';
      } catch {
        if (current()) feedback.textContent = 'Permissions could not be saved. Review your choices and try again.';
      } finally {
        if (current()) setBusy(false);
      }
    }

    async function syncReadings() {
      const signals = syncSignals();
      if (!current() || pending || !activeMember || !signals.length || !provider) return;
      setBusy(true);
      feedback.textContent = 'Reading recent health-store samples…';
      try {
        if (!await identityCurrent()) return;
        const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        const batch = await bridge.readSamples({ signals, since });
        if (!await identityCurrent()) return;
        if (batch?.provider !== provider || !Array.isArray(batch.records)) throw new Error('Invalid health-store batch');
        const records = batch.records.filter(row => row && signals.includes(row.metric_key));
        if (records.length > 1000) {
          feedback.textContent = 'The device returned too many readings for one sync. Try again or enter readings manually.';
          return;
        }
        const unavailable = groups.filter(([, metrics]) =>
          metrics.some(key => signals.includes(key) && supportedKeys(batch.unavailable).includes(key)))
          .map(([label]) => label);
        const missing = unavailable.length ? ' No readings available for ' + unavailable.join(', ') + '.' : '';
        if (!records.length) {
          feedback.textContent = 'There are no recent readings to import. Check that your device shares readings and review phone permissions.' + missing;
          return;
        }
        const { data, error } = await client.rpc('sync_my_wave2_wearable_readings', {
          p_provider_key: provider, p_records: records,
        });
        if (!current()) return;
        if (error || !Number.isInteger(data?.imported) || !Number.isInteger(data.duplicates)) throw new Error('Import failed');
        if (data.imported > 0) {
          feedback.textContent = data.imported + (data.imported === 1 ? ' reading added to Progress.' : ' readings added to Progress.') + missing;
        } else {
          feedback.textContent = data.duplicates > 0 ? 'These readings are already in Progress.' + missing : 'No readings were added.' + missing;
        }
        await loadSharing();
        if (current()) refreshLinked();
      } catch {
        if (current()) feedback.textContent = 'Readings could not be imported. Try again or enter them manually.';
      } finally {
        if (current()) setBusy(false);
      }
    }

    async function revokeSharing(key) {
      if (!current() || pending || !canChangeSharing) return;
      setBusy(true);
      try {
        if (!await applyConsent(key, [])) return;
        if (key === provider) for (const input of checkboxes.keys()) input.checked = false;
        feedback.textContent = 'Sharing is off. Readings already saved in Progress are kept.';
      } catch {
        if (current()) feedback.textContent = 'Sharing could not be turned off. Try again.';
      } finally {
        if (current()) setBusy(false);
      }
    }

    async function openSettings() {
      try { await bridge.openSettings(); }
      catch { if (current()) feedback.textContent = 'Open your phone’s settings to manage health-store permissions.'; }
    }

    Promise.all([inspectDevice(), loadSharing()]).then(() => {
      if (!current()) return;
      loading = false;
      renderControls();
      refreshLinked();
    });
    return () => {
      disposed = true;
      root.replaceChildren();
    };
  }

  window.RVAWearableConnect = Object.freeze({ enabled, mount });
})();
