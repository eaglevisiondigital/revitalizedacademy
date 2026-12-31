(() => {
  'use strict';
  const catalog = window.RVA_HEALTH_QUESTIONS;
  const decline = 'Prefer not to answer';
  const answered = values => Array.isArray(values) && values.some(value => String(value ?? '').trim());
  const slug = value => value.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

  // Re-evaluate after each confirmed save. A new symptom can introduce three
  // more questions. An existing symptom can still be missing just one detail.
  function remaining(history) {
    const queue = [];
    for (const [id, q] of Object.entries(catalog.fields)) {
      if (q.when && !history[q.when.key]?.some(value => q.when.values.includes(value))) continue;
      if (!answered(history[id])) {
        queue.push({...q, id});
      } else if (q.symptom) {
        for (const choice of history[id]) {
          if (choice === 'None of these' || !q.options.includes(choice)) continue;
          for (const [suffix, detail] of Object.entries(catalog.details)) {
            const name = id.slice(0,-'_symptoms'.length) + '_' + slug(choice) + '_' + suffix;
            if (!answered(history[name])) queue.push({...detail, id:name, section:q.section, topic:choice});
          }
        }
      }
    }
    return queue;
  }

  // Use the same narrow equivalents as the profile review. Never replace a
  // saved intake response or infer a duration/diagnosis from an adjacent field.
  function matches({roadmap, answers, carried}) {
    if (!roadmap || typeof roadmap !== 'object') return {};
    const single = values => Array.isArray(values) && values.length === 1 ? values[0] : undefined;
    const usable = value => typeof value === 'string' && value.trim() && value.trim() !== decline;
    const copies = {};
    function add(key, value) {
      if (!Object.hasOwn(answers,key) && !Object.hasOwn(carried,key) && usable(value) && value.length <= 3000) copies[key] = value;
    }
    add('health3', single(roadmap.most_concerning_symptoms));
    const frequency = single(roadmap.bowel_movement_frequency);
    if (['1/day','2–4/day','Every other day','Fewer than 3/week'].includes(frequency)) add('health93', frequency);
    if (single(roadmap.regular_supplements) === 'Yes') add('health67', single(roadmap.regular_supplements_details));
    const goals = (Array.isArray(roadmap.primary_goals) ? roadmap.primary_goals : []).map(goal => goal === 'Other' ? single(roadmap.primary_goals_other) : goal)
      .filter(usable);
    if (goals.length >= 3 && goals.length <= 5) add('discovery10', goals.join(', '));
    return copies;
  }

  function page(box, record, {node, button, skipProfile, save, done}) {
    const queue = remaining(record.roadmap);
    if (!queue.length || !record.roadmap_missing) throw Error('Roadmap questions unavailable');
    const section = queue[0].section;
    const items = queue.filter(q => q.section === section).slice(0,6);
    const form = node('form');
    form.dataset.roadmap = '';
    form.autocomplete = 'off';
    form.onsubmit = event => event.preventDefault();
    const title = node('h2', catalog.sections[section]);
    title.tabIndex = -1;
    form.append(node('small','Vitality Roadmap · '+queue.length+' unanswered'), title, skipProfile());
    if (!section) form.append(node('p','Answer for yourself as an adult. Your responses are saved to your profile. This service does not provide urgent care or a diagnosis.'));
    let topic;
    for (const q of items) {
      if (q.topic && q.topic !== topic) form.append(node('h3',q.topic));
      topic = q.topic;
      const group = node('fieldset');
      group.append(node('legend', q.label));
      if (q.help) group.append(node('p', q.help.replace(' Read the complete disclaimer.', '')));
      if (q.id === 'disclaimer_acknowledgment') {
        const link = node('a','Read the complete disclaimer');
        link.href = '/disclaimer.html';
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        group.append(link);
      }
      if (q.id === 'self_perceived_spectrum') {
        const info = node('details');
        info.append(node('summary','About the five stages'));
        for (const [stage, description] of catalog.spectrum) info.append(node('h3',stage),node('p',description));
        group.append(info);
      }
      const options = q.kind === 'range' ? Array.from({length:10},(_,i)=>String(i+1)) : [...(q.options || [])];
      if (q.optional && !options.includes(decline)) options.push(decline);
      if (q.kind === 'checkbox' || q.kind === 'radio') {
        const exclusive = value => value === 'None of these' || value === decline;
        const inputs = options.map(value => {
          const label = node('label');
          const input = node('input');
          input.type = q.kind;
          input.name = q.id;
          input.value = value;
          input.required = q.kind === 'radio';
          label.append(input, value);
          group.append(label);
          return input;
        });
        if (q.kind === 'checkbox') {
          function validate(changed) {
            if (changed?.checked) {
              for (const other of inputs) {
                if (other !== changed && (exclusive(other.value) || exclusive(changed.value))) other.checked = false;
              }
            }
            const count = inputs.filter(input => input.checked).length;
            inputs[0].setCustomValidity(!count ? 'Choose an answer.' :
              count > q.max ? 'Select up to '+q.max+' choices.' : '');
          }
          for (const input of inputs) input.onchange = () => validate(input);
          validate();
        }
      } else {
        const written = q.kind === 'textarea';
        const control = node(written ? 'textarea' : 'select');
        control.name = q.id;
        control.required = true;
        control.setAttribute('aria-label', q.label);
        group.append(control);
        if (written) {
          control.maxLength = 3000;
          control.oninput = () => control.setCustomValidity(control.value.trim() ? '' : 'Enter your answer.');
          if (q.optional) {
            const label = node('label'), opt = node('input');
            opt.type = 'checkbox';
            opt.value = decline;
            opt.name = q.id;
            opt.onchange = () => { control.disabled = opt.checked; };
            label.append(opt, decline);
            group.append(label);
          }
        } else {
          // Never preselect a score of 5 for an unanswered rating.
          control.add(new Option('Choose an answer',''));
          options.forEach(value => control.add(new Option(value,value)));
        }
      }
      if (q.safety) {
        const notice = node('p', q.safety);
        notice.hidden = true;
        notice.setAttribute('role','alert');
        group.append(notice);
        group.onchange = event => { notice.hidden = event.target.value !== 'Yes'; };
      }
      form.append(group);
    }
    const message = node('p'), nav = node('nav');
    message.setAttribute('role','status');
    async function submit(next) {
      if (next && !form.reportValidity()) return;
      const values = new FormData(form), roadmap = {};
      for (const q of items) {
        const selected = values.getAll(q.id).map(value=>value.trim()).filter(Boolean);
        if (!selected.length) continue;
        if (selected.length > q.max) return form.reportValidity();
        roadmap[q.id] = selected;
      }
      if (!Object.keys(roadmap).length) return form.reportValidity();
      const disabled = [...form.elements].filter(control => !control.disabled);
      disabled.forEach(control => { control.disabled = true; });
      message.textContent = 'Saving…';
      try {
        const updated = await save({roadmap, revision:record.revision, source:record.source,
          roadmap_revision:record.roadmap_revision});
        if (!form.isConnected) return;
        if (next) done(updated);
        else {
          const resume = button('Continue', () => done(updated));
          message.textContent = 'Progress saved.';
          nav.replaceChildren(resume);
          resume.focus();
        }
      } catch (error) {
        disabled.forEach(control => { control.disabled = false; });
        message.textContent = '';
        throw error;
      }
    }
    nav.append(button('Save progress', () => submit(false)), button('Save and continue', () => submit(true)));
    form.append(nav, message);
    box.append(form);
    title.focus();
  }

  window.RVAHealthGuide = Object.freeze({page, remaining, matches});
})();
