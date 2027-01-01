(() => {
  'use strict';

  const states = new Set(['pending', 'completed', 'skipped']);
  const photoRoute = '/member/progress/?view=photos#progress-photo-intake';
  const deviceTypes = [['smartwatch', 'Smartwatch'], ['band', 'Band'], ['ring', 'Ring'], ['tracker', 'Tracker'], ['other', 'Other']];
  const items = [
    { key: 'age', title: 'Age', missing: 'No age recorded',
      fields: [number('age', 'Age in years', 18, 120)],
      save: ['save_my_member_intake_age', values => ({ p_age_years: Number(values.get('age')) })] },
    { key: 'height', title: 'Height', missing: 'No height recorded',
      fields: [number('height', 'Height (cm)', 20, 300, '0.01')],
      save: ['save_my_intake_body_measurements', values => ({ p_height_cm: Number(values.get('height')) })] },
    { key: 'weight', title: 'Weight', missing: 'No weight recorded',
      fields: [number('weight', 'Weight (kg)', 1, 1000, '0.01')],
      save: ['save_my_intake_body_measurements', values => ({ p_weight_kg: Number(values.get('weight')) })] },
    { key: 'blood_pressure', title: 'Blood pressure', missing: 'No blood pressure recorded',
      description: 'Enter your current self-reported reading.',
      fields: [number('systolic', 'Systolic (mmHg)', 1, 2147483647), number('diastolic', 'Diastolic (mmHg)', 1, 2147483647)],
      save: ['save_my_member_intake_vitals', values => ({
        p_systolic: Number(values.get('systolic')), p_diastolic: Number(values.get('diastolic')),
      })] },
    { key: 'resting_pulse', title: 'Resting pulse', missing: 'No resting pulse recorded',
      description: 'Enter your current self-reported resting pulse.',
      fields: [number('pulse', 'Resting pulse (bpm)', 1, 2147483647)],
      save: ['save_my_member_intake_vitals', values => ({ p_resting_pulse: Number(values.get('pulse')) })] },
    { key: 'wearable', title: 'Wearable device', missing: 'No wearable information recorded',
      save: ['member_intake_save_wearable', values => ({
        p_ownership: values.get('ownership'),
        p_device_type: values.get('ownership') === 'yes' ? values.get('device_type') : null,
        p_device_name: values.get('ownership') === 'yes' ? values.get('device_name')?.trim() : null,
      })] },
    { key: 'progress_before', title: 'Before progress photo', missing: 'No Before photo uploaded', photo: 'Before' },
    { key: 'progress_after', title: 'After progress photo', missing: 'No After photo uploaded', photo: 'After' },
    { key: 'goals', title: 'Goals', missing: 'No goal recorded',
      fields: [
        { name: 'title', label: 'Goal', type: 'text', maxLength: 220, required: true, wide: true },
        { name: 'description', label: 'Details (optional)', type: 'textarea', maxLength: 2000, wide: true },
      ],
      save: ['save_my_member_intake_goal', values => ({
        p_title: values.get('title')?.trim(), p_description: values.get('description')?.trim() || null,
      })] },
  ];

  function number(name, label, min, max, step = '1') {
    return { name, label, type: 'number', min, max, step, required: true };
  }

  function el(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function control(label, onClick, className) {
    const button = el('button', label, className);
    button.type = 'button';
    if (onClick) button.addEventListener('click', onClick);
    return button;
  }

  function field(descriptor) {
    const label = el('label', descriptor.label, descriptor.wide ? 'intake-wide' : '');
    const input = el(descriptor.type === 'textarea' ? 'textarea' : descriptor.options ? 'select' : 'input');
    input.name = descriptor.name;
    input.required = Boolean(descriptor.required);
    if (descriptor.type && descriptor.type !== 'textarea') input.type = descriptor.type;
    if (descriptor.min !== undefined) input.min = descriptor.min;
    if (descriptor.max !== undefined) input.max = descriptor.max;
    if (descriptor.step) input.step = descriptor.step;
    if (descriptor.type === 'number') input.inputMode = descriptor.step === '1' ? 'numeric' : 'decimal';
    if (descriptor.maxLength !== undefined) input.maxLength = descriptor.maxLength;
    if (descriptor.options) {
      const blank = el('option', 'Choose an option');
      blank.value = '';
      input.append(blank);
      for (const [value, text] of descriptor.options) {
        const option = el('option', text);
        option.value = value;
        input.append(option);
      }
    }
    label.append(input);
    return [label, input];
  }

  function validate(item, payload) {
    if (item.key === 'blood_pressure' && payload.p_systolic <= payload.p_diastolic) {
      return 'Systolic pressure must be greater than diastolic pressure.';
    }
    if (item.key === 'wearable' && payload.p_ownership === 'yes' && !payload.p_device_name) return 'Enter the device name.';
    if (item.key === 'goals' && !payload.p_title) return 'Enter a goal before saving.';
    return '';
  }

  // Reuse the profile's units, validation and exact member RPC payloads
  // for an intentional update from Biometrics, even after intake is complete.
  function measurementEditor(key) {
    const item = items.find(entry => entry.key === key);
    if (!item?.fields?.every(input => input.type === 'number')) return null;
    const form = document.createElement('form');
    for (const input of item.fields) form.append(field(input)[0]);
    const [operation, values] = item.save;
    return { form, operation, read() {
      const payload = values(new FormData(form));
      return { payload, problem: validate(item, payload) };
    } };
  }

  function wearableFields(fields) {
    const [ownershipLabel, ownership] = field({ name: 'ownership', label: 'Do you own a smartwatch or another Bluetooth wearable?',
      required: true, wide: true, options: [['yes', 'Yes'], ['no', 'No']] });
    const [typeLabel, type] = field({ name: 'device_type', label: 'Device type', options: deviceTypes });
    const [nameLabel, name] = field({ name: 'device_name', label: 'Which device?', type: 'text', maxLength: 100 });
    function update() {
      const hasDevice = ownership.value === 'yes';
      typeLabel.hidden = nameLabel.hidden = !hasDevice;
      type.required = name.required = hasDevice;
      type.disabled = name.disabled = !hasDevice;
    }
    ownership.addEventListener('change', update);
    fields.append(ownershipLabel, typeLabel, nameLabel);
    update();
  }

  function connect(client, { refreshAge, onSummary } = {}) {
    const card = document.getElementById('member-intake');
    const heading = document.getElementById('member-intake-title');
    const step = document.getElementById('member-intake-step');
    const status = document.getElementById('member-intake-status');
    const details = document.getElementById('member-intake-details');
    const list = document.getElementById('member-intake-items');
    const editor = document.getElementById('profile-editor');
    const linked = document.getElementById('profile-source');
    const dismiss = document.getElementById('profile-dismiss');
    const paused = document.getElementById('profile-paused');
    const resume = document.getElementById('profile-resume');
    const remove = document.getElementById('profile-remove');
    const resumeStatus = document.getElementById('profile-resume-status');
    const readError = 'Profile details couldn’t be loaded.';
    let scope;

    async function setProfileDisplay(action) {
      const current = scope;
      if (!current || current.busy || current.removed) return;
      if (action === 'dismiss' ? dismiss.hidden : paused.hidden) return;
      ++current.revision;
      setBusy(current, true);
      const message = action === 'dismiss' ? status : resumeStatus;
      message.textContent = 'Saving your preference…';
      try {
        await window.RVAProfilePreferences[action](client, current.userId);
        if (current !== scope) return;
        current.dismissed = action !== 'resume';
        current.removed = action === 'remove';
        current.selected = undefined;
        message.textContent = '';
        render(current);
        if (current.removed) document.getElementById('dashboard-greeting').focus();
        else if (!current.dismissed) heading.focus();
      } catch {
        if (current === scope) {
          const error = 'We couldn’t save your preference. Please try again.';
          message.textContent = action === 'dismiss' && !current.summary ? readError + ' ' + error : error;
        }
      } finally {
        if (current === scope) {
          setBusy(current, false);
          if (action === 'dismiss' && current.dismissed) resume.focus();
        }
      }
    }

    dismiss.addEventListener('click', () => void setProfileDisplay('dismiss'));
    resume.addEventListener('click', () => void setProfileDisplay('resume'));
    remove.addEventListener('click', () => void setProfileDisplay('remove'));

    async function rpc(name, args) {
      const result = await client.rpc(name, args);
      if (result.error) throw result.error;
      return result.data;
    }

    async function readState() {
      let summary;
      try {
        summary = await rpc('member_health_questions', { op: 'summary' });
      } catch (error) {
        // Only a missing function in the schema cache permits a narrower read.
        if (error?.code !== 'PGRST202') throw error;
        try {
          summary = await rpc('review_member_profile', { op: 'summary' });
        } catch (profileError) {
          if (profileError?.code !== 'PGRST202') throw profileError;
          summary = { items: await rpc('member_intake_state'), intakeOnly: true };
        }
      }
      if (!summary?.items) throw new Error('Missing profile');
      const values = summary.items;
      summary.items = Object.fromEntries(items.filter(item => states.has(values[item.key])).map(item => [item.key, values[item.key]]));
      return summary;
    }

    function reset() {
      scope = undefined;
      paused.hidden = dismiss.hidden = true;
      remove.disabled = resume.disabled = dismiss.disabled = false;
      resumeStatus.textContent = '';
      card.hidden = details.hidden = linked.hidden = true;
      editor.textContent = 'Update answers';
      details.open = false;
      step.replaceChildren();
      list.replaceChildren();
      status.textContent = '';
    }

    function setBusy(current, busy) {
      current.busy = busy;
      remove.disabled = resume.disabled = busy;
      for (const button of card.querySelectorAll('button')) button.disabled = busy;
    }

    // The member can still change a display preference without access to profile answers.
    function showPrompt(current, incomplete) {
      card.hidden = current.removed || (current.dismissed && incomplete);
      paused.hidden = current.removed || !card.hidden;
      dismiss.hidden = !incomplete || card.hidden;
    }

    function paintError(current) {
      showPrompt(current, true);
      details.hidden = linked.hidden = true;
      heading.textContent = 'Your profile';
      current.summary = null;
      onSummary?.();
      step.replaceChildren(control('Try again', () => {
        if (scope === current) void load(current.userId);
      }, 'intake-primary'));
      status.textContent = readError;
    }

    async function load(userId, metadata) {
      if (scope?.userId !== userId) {
        reset();
        // Skipping a single question is distinct from dismissing the whole prompt.
        // Neither gives score credit or writes a placeholder measurement.
        const storageKey = 'rva:profile:deferred:' + userId;
        const deferred = new Set();
        try {
          const keys = JSON.parse(sessionStorage.getItem(storageKey) || '[]');
          for (const item of items) if (keys.includes(item.key)) deferred.add(item.key);
        } catch { /* Private browsing can disable storage. */ }
        scope = { userId, storageKey, deferred, requests: new Map(), revision: 0,
          guided: new URLSearchParams(location.search).has('health-score') };
      }
      const current = scope;
      if (current.busy) return;
      // Removing the box never changes the profile or stops the score read.
      if (metadata?.rva_profile_box_removed_v1 === true) {
        current.removed = true;
        card.hidden = paused.hidden = true;
      }
      const dismissed = metadata ? metadata.rva_profile_prompt_dismissed_v1 === true : Boolean(current.dismissed);
      const revision = ++current.revision;
      try {
        const server = await readState();
        if (scope !== current || current.revision !== revision) return;
        if (dismissed === current.dismissed && JSON.stringify(server) === JSON.stringify(current.summary)) return;
        current.dismissed = dismissed;
        current.summary = server;
        current.items = server.items;
        render(current, current.guided);
      } catch (error) {
        if (scope !== current || current.revision !== revision || current.items) return;
        current.dismissed = dismissed;
        paintError(current);
      }
    }

    function submissionId(current, key, payload) {
      const signature = JSON.stringify(payload);
      const previous = current.requests.get(key);
      if (previous?.signature === signature) return previous.id;
      const id = crypto.randomUUID();
      current.requests.set(key, { signature, id });
      return id;
    }

    function complete(current, message) {
      current.selected = undefined;
      setBusy(current, false);
      render(current, true);
      status.textContent = message;
    }

    async function save(current, item, form) {
      if (scope !== current || current.busy) return;
      const [operation, values] = item.save;
      const payload = values(new FormData(form));
      const validation = validate(item, payload);
      if (validation) {
        status.textContent = validation;
        return;
      }
      if (operation === 'save_my_member_intake_vitals') payload.p_submission_id = submissionId(current, item.key, payload);
      ++current.revision;
      setBusy(current, true);
      status.textContent = 'Saving…';
      let saved = false;
      try {
        // A previous write can have succeeded even if its immediate read-back failed.
        const before = current.verifying === item.key ? await readState() : null;
        if (scope !== current) return;
        if (before?.items[item.key] !== 'completed') {
          if (current.summary.standalone) {
            const value = item.key === 'height' ? payload.p_height_cm : payload.p_weight_kg;
            await rpc('review_member_profile', { op: 'measurement', payload: { metric: item.key, value } });
          } else await rpc(operation, payload);
        }
        saved = true;
        const after = before?.items[item.key] === 'completed' ? before : await readState();
        if (scope !== current) return;
        if (after.items[item.key] !== 'completed') throw new Error('Intake completion is not recorded');
        current.verifying = undefined;
        current.summary = after;
        current.items = after.items;
        current.requests.delete(item.key);
        complete(current, item.title + ' saved.');
        if (item.key === 'age' && refreshAge) void Promise.resolve().then(refreshAge).catch(() => {});
      } catch {
        if (scope === current) {
          current.verifying = item.key;
          setBusy(current, false);
          status.textContent = saved ? 'We couldn’t confirm the update. Try again to check it.' : 'Your response couldn’t be saved. Try again.';
        }
      }
    }

    async function skip(current, item) {
      if (scope !== current || current.busy) return;
      if (current.summary.standalone || current.guided) {
        current.deferred.add(item.key);
        try { sessionStorage.setItem(current.storageKey, JSON.stringify([...current.deferred])); } catch {}
        complete(current, item.title + ' skipped for now. You can add it later.');
        return;
      }
      ++current.revision;
      setBusy(current, true);
      status.textContent = 'Updating your choices…';
      try {
        const final = await rpc('member_intake_skip', { p_item: item.key });
        if (scope !== current) return;
        if (final !== 'skipped' && final !== 'completed') throw new Error('Intake choice is not recorded');
        current.items[item.key] = final;
        complete(current, final === 'skipped' ? item.title + ' skipped.' : item.title + ' is already saved.');
      } catch {
        if (scope === current) {
          setBusy(current, false);
          status.textContent = 'That choice couldn’t be saved. Try again.';
        }
      }
    }

    function paintStep(current, item, focus) {
      const title = el('h3', item.title);
      title.tabIndex = -1;
      step.append(title);
      if (item.description) step.append(el('p', item.description));
      if (item.photo) step.append(el('p', 'Add this photo in Biometrics.'));
      const actions = el('div', '', 'intake-actions');
      if (item.photo) {
        const link = el('a', 'Add ' + item.photo + ' photo', 'intake-link intake-primary');
        link.href = photoRoute;
        actions.append(link);
        step.append(actions);
      } else {
        const form = el('form');
        form.dataset.metric = item.key;
        const fields = el('div', '', 'intake-fields');
        if (item.key === 'wearable') wearableFields(fields);
        else for (const descriptor of item.fields) fields.append(field(descriptor)[0]);
        const submit = control('Save', undefined, 'intake-primary');
        submit.type = 'submit';
        actions.append(submit);
        form.append(fields, actions);
        form.addEventListener('submit', event => {
          event.preventDefault();
          if (form.reportValidity()) void save(current, item, form);
        });
        step.append(form);
      }
      if (!current.deferred.has(item.key) && (current.guided || current.items[item.key] === 'pending')) {
        actions.append(control('Skip this question', () => void skip(current, item)));
      } else if (current.selected) actions.append(control('Cancel', () => { current.selected = undefined; render(current, true); }));
      if (focus) title.focus();
    }

    function render(current, focus = false) {
      if (!current.summary) return paintError(current);
      // An old ?health-score link must not turn a completed member's normal
      // profile editor back into a score questionnaire.
      if (current.summary.roadmap_state === 'completed') current.guided = false;
      const missing = items.filter(item => (!current.guided || !item.photo) && ['pending','skipped'].includes(current.items[item.key]));
      const active = missing.find(item => item.key === current.selected)
        || missing.find(item => !current.deferred.has(item.key) && (current.guided || current.items[item.key] === 'pending'));
      const remaining = missing.filter(item => item !== active);
      const summary = current.summary;
      const incomplete = !summary.profile_complete || missing.length > 0 || summary.roadmap_missing === true;
      showPrompt(current, incomplete);
      if (card.hidden) {
        step.replaceChildren();
        list.replaceChildren();
        onSummary?.();
        return;
      }
      linked.hidden = !summary.linked;
      details.hidden = !remaining.length;
      details.open = false;
      status.textContent = '';
      step.replaceChildren();
      list.replaceChildren();
      heading.textContent = current.guided ? (active || missing.length ? 'Health Score questions' : 'Your answers are saved')
        : active || !summary.profile_complete ? 'Complete your profile' : 'Your profile';
      editor.textContent = summary.profile_complete ? 'Update answers'
        : summary.next_section ? 'Continue to ' + summary.next_section : 'Finish your profile';
      if (active) {
        paintStep(current, active, focus);
        if (!active.photo && active.fields?.length === 1) {
          // The field label already names the measurement and its units.
          step.querySelector('h3').textContent = 'Next step';
        }
      } else {
        if (missing.length) step.append(el('p', 'You can add skipped details any time.'));
        if (current.guided) {
          const home = el('a', 'Return to Member Home', 'intake-link intake-primary');
          home.href = '/member/app/';
          step.append(home);
        }
        if (focus) heading.focus();
      }
      for (const item of remaining) {
        const row = el('li');
        const edit = control('Add', () => select(item.key));
        edit.setAttribute('aria-label', 'Add ' + item.title.toLowerCase());
        row.append(el('strong', item.title), edit);
        list.append(row);
      }
      onSummary?.();
    }

    function select(key) {
      if (!scope?.items || scope.busy || !['pending','skipped'].includes(scope.items[key])) return;
      if (step.querySelector('form')?.dataset.metric !== key) {
        scope.selected = key;
        render(scope);
      }
      card.scrollIntoView({block:'center'});
      step.querySelector('input,select,a')?.focus();
    }

    // The intake-only response has no verified Roadmap status or starting score.
    return { load, reset, select, dismissed: () => Boolean(scope?.dismissed), summary: () => scope?.summary?.intakeOnly ? null : scope?.summary };
  }

  window.RVAMemberIntake = Object.freeze({ connect, measurementEditor });
})();
