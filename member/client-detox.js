(() => {
  'use strict';

  const stoolTypes = [
    'Unsure', 'Type 1 · Separate hard lumps', 'Type 2 · Lumpy sausage',
    'Type 3 · Sausage with surface cracks', 'Type 4 · Smooth, soft sausage',
    'Type 5 · Soft blobs', 'Type 6 · Mushy pieces', 'Type 7 · Watery',
  ];
  const urineAppearance = [
    ['unknown', 'Unsure'], ['clear', 'Clear'], ['pale_yellow', 'Pale yellow'],
    ['yellow', 'Yellow'], ['dark_yellow', 'Dark yellow'], ['amber', 'Amber'], ['other', 'Other'],
  ];
  const severityLevels = [['1', '1 · Mild'], ['2', '2'], ['3', '3 · Moderate'], ['4', '4'], ['5', '5 · Severe']];
  const fluidUnits = [['ml', 'mL'], ['fl_oz', 'fl oz']];
  const supplementUnits = [
    ['', 'Select a unit'], ['mg', 'mg'], ['mcg', 'mcg'], ['g', 'g'], ['ml', 'mL'],
    ['iu', 'IU'], ['capsule', 'capsules'], ['tablet', 'tablets'], ['scoop', 'scoops'], ['drop', 'drops'],
  ];
  const nameField = label => ({ name: 'name', label, maxlength: 100 });
  const severityField = { name: 'severity', label: 'Severity', options: severityLevels, numeric: true, blank: 'Select severity' };
  const amountField = (label, max, optional = false) => ({ name: 'amount', label, max, numeric: true, optional });
  const categories = {
    bowel_movement: {
      label: 'Bowel movement',
      fields: [{ name: 'stool_type', label: 'Stool type', options: stoolTypes.map((label, index) => [String(index), label]), numeric: true, blank: 'Select stool type' }],
    },
    urination: {
      label: 'Urination',
      fields: [{ name: 'appearance', label: 'Appearance', options: urineAppearance, blank: 'Select appearance' }],
    },
    inflammation_sign: { label: 'Inflammation sign', fields: [nameField('Sign or area observed'), severityField] },
    symptom: { label: 'Symptom', fields: [nameField('Symptom name'), severityField] },
    hydration: {
      label: 'Hydration',
      fields: [amountField('Fluid amount', 10000), { name: 'unit', label: 'Fluid unit', options: fluidUnits }],
    },
    supplement: {
      label: 'Supplement',
      fields: [nameField('Supplement name'), amountField('Dose amount (optional)', 1000000, true),
        { name: 'unit', label: 'Dose unit (optional)', options: supplementUnits, optional: true }],
    },
  };
  const categoryOptions = Object.entries(categories).map(([kind, { label }]) => [kind, label]);
  const pageSize = 30;

  function element(document, tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function select(document, options) {
    const field = document.createElement('select');
    for (const [value, text] of options) {
      const option = element(document, 'option', text);
      option.value = value;
      field.append(option);
    }
    return field;
  }

  function labelField(document, text, field) {
    const label = element(document, 'label', text);
    label.append(field);
    return label;
  }

  function createField(document, definition) {
    const { options, blank, name, max, maxlength, optional } = definition;
    const field = options ? select(document, blank ? [['', blank], ...options] : options) : document.createElement('input');
    field.name = name;
    field.required = !optional;
    if (max) {
      field.type = 'number';
      field.min = '0.01';
      field.max = String(max);
      field.step = '0.01';
      field.inputMode = 'decimal';
    }
    if (maxlength) field.maxLength = maxlength;
    return field;
  }

  function localDateTime(value) {
    const local = new Date(value.getTime() - value.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  }

  function optionLabel(options, value) {
    return options.find(([key]) => key === value)?.[1] || '';
  }

  function detailsText(kind, details) {
    switch (kind) {
      case 'bowel_movement': return stoolTypes[details.stool_type];
      case 'urination': return optionLabel(urineAppearance, details.appearance);
      case 'inflammation_sign':
      case 'symptom': return `${details.name} · Severity ${details.severity}/5`;
      case 'hydration': return `${details.amount} ${optionLabel(fluidUnits, details.unit)}`;
      case 'supplement': return details.amount === undefined ? details.name
        : `${details.name} · ${details.amount} ${optionLabel(supplementUnits, details.unit)}`;
    }
  }

  function mount({ root, client, isCurrent, usesPageHeader }) {
    const document = root.ownerDocument;
    const win = document.defaultView;
    const section = element(document, 'div', undefined, 'rva-detox');
    const entryCard = element(document, 'section', undefined, 'rva-detox-card');
    const form = document.createElement('form');
    const fields = element(document, 'fieldset', undefined, 'rva-detox-form');
    const category = select(document, categoryOptions);
    category.name = 'kind';
    const occurred = document.createElement('input');
    occurred.name = 'occurred_at';
    occurred.type = 'datetime-local';
    occurred.required = true;
    occurred.value = localDateTime(new Date());
    const categoryFields = element(document, 'div', undefined, 'rva-detox-fields');
    const notes = document.createElement('textarea');
    notes.name = 'notes';
    notes.maxLength = 500;
    notes.rows = 3;
    const submit = element(document, 'button', 'Save entry', 'rva-detox-primary');
    submit.type = 'submit';
    const feedback = element(document, 'p', '', 'rva-detox-status');
    feedback.setAttribute('role', 'status');
    fields.append(element(document, 'legend', 'Log an entry'),
      labelField(document, 'What are you recording?', category), labelField(document, 'Date and time', occurred),
      categoryFields, labelField(document, 'Notes (optional)', notes), submit);
    form.append(fields, feedback);
    entryCard.append(form);

    const historyCard = element(document, 'section', undefined, 'rva-detox-card rva-detox-history');
    const filter = select(document, [['', 'All entries'], ...categoryOptions]);
    filter.name = 'history_kind';
    const historyStatus = element(document, 'p', '', 'rva-detox-status');
    historyStatus.setAttribute('role', 'status');
    const entries = element(document, 'ul', undefined, 'rva-detox-entries');
    const older = element(document, 'button', 'Load older entries', 'rva-detox-secondary');
    older.type = 'button';
    older.hidden = true;
    historyCard.append(element(document, 'h2', 'History'), labelField(document, 'Filter by category', filter),
      historyStatus, entries, older);
    if (!usesPageHeader) section.append(element(document, 'h2', 'Detox & Symptoms', 'rva-detox-title'));
    section.append(entryCard, historyCard);
    root.replaceChildren(section);

    const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
    let page;
    let historyRun = 0;
    let pending;
    let currentFields;
    let disposed = false;
    const current = () => !disposed && isCurrent();

    function showFields() {
      currentFields = categories[category.value].fields.map(definition => ({
        definition,
        input: createField(document, definition),
      }));
      categoryFields.replaceChildren(...currentFields.map(({ definition, input }) =>
        labelField(document, definition.label, input)));
    }

    function renderEntry(row) {
      const item = element(document, 'li');
      const heading = element(document, 'h3', categories[row.kind].label);
      const time = element(document, 'time', formatter.format(new Date(row.occurred_at)));
      time.dateTime = row.occurred_at;
      const header = element(document, 'div', undefined, 'rva-detox-entry-heading');
      header.append(heading, time);
      item.append(header, element(document, 'p', detailsText(row.kind, row.details)));
      if (row.notes) item.append(element(document, 'p', row.notes, 'rva-detox-entry-notes'));
      return item;
    }

    async function loadHistory(more = false) {
      const run = ++historyRun;
      if (!more) {
        page = null;
        older.hidden = true;
        entries.replaceChildren();
      }
      older.disabled = true;
      historyStatus.textContent = 'Loading history…';
      try {
        const { data, error } = await client.rpc('get_my_wave2_symptom_history', {
          p_kind: filter.value || null,
          p_before_at: page?.occurred_at || null,
          p_before_id: page?.entry_id || null,
        });
        if (!current() || run !== historyRun) return;
        if (error || !Array.isArray(data)) throw error || new Error('Invalid history response');
        const visible = data.slice(0, pageSize);
        entries.append(...visible.map(renderEntry));
        page = visible.at(-1) || page;
        older.textContent = 'Load older entries';
        older.hidden = data.length <= pageSize;
        historyStatus.textContent = entries.childElementCount ? '' : 'No entries in this view.';
      } catch (error) {
        if (!current() || run !== historyRun) return;
        if (error?.code === '42501') {
          entries.replaceChildren();
          page = null;
          older.hidden = true;
          historyStatus.textContent = 'History is unavailable for this account.';
        } else {
          historyStatus.textContent = 'History could not be loaded.';
          older.textContent = 'Retry history';
          older.hidden = false;
        }
      } finally {
        if (current() && run === historyRun) older.disabled = false;
      }
    }

    function readEntry() {
      const date = new Date(occurred.value);
      if (!Number.isFinite(date.getTime()) || localDateTime(date) !== occurred.value) {
        feedback.textContent = 'Choose a valid date and time.';
        occurred.focus();
        return null;
      }
      const details = {};
      for (const { definition, input } of currentFields) {
        const value = input.value.trim();
        if (value) {
          details[definition.name] = definition.numeric ? Number(value) : value;
        } else if (!definition.optional) {
          feedback.textContent = `Enter ${definition.label.toLowerCase()}.`;
          input.focus();
          return null;
        }
      }
      if (category.value === 'supplement' && ('amount' in details) !== ('unit' in details)) {
        feedback.textContent = 'Enter both the dose amount and its unit, or leave both blank.';
        currentFields.find(({ definition }) => definition.name === ('amount' in details ? 'unit' : 'amount')).input.focus();
        return null;
      }
      return { p_kind: category.value, p_occurred_at: date.toISOString(), p_details: details, p_notes: notes.value.trim() || null };
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!current() || fields.disabled || !form.reportValidity()) return;
      const draft = readEntry();
      if (!draft) return;
      const fingerprint = JSON.stringify(draft);
      if (pending?.fingerprint !== fingerprint) pending = { fingerprint, id: win.crypto.randomUUID() };
      fields.disabled = true;
      feedback.textContent = 'Saving entry…';
      try {
        const { data, error } = await client.rpc('save_my_wave2_symptom_entry', { p_entry_id: pending.id, ...draft });
        if (!current()) return;
        if (error || data !== pending.id) throw error || new Error('Missing save receipt');
        pending = null;
        notes.value = '';
        occurred.value = localDateTime(new Date());
        showFields();
        feedback.textContent = 'Entry saved.';
        if (filter.value && filter.value !== category.value) filter.value = category.value;
        void loadHistory();
      } catch (error) {
        if (!current()) return;
        const message = {
          '22023': 'Check the entry details and choose a time that has already passed.',
          '42501': 'Entry logging is unavailable for this account.',
        }[error?.code];
        feedback.textContent = message || 'The entry could not be confirmed. Try again.';
      } finally {
        if (current()) fields.disabled = false;
      }
    });
    category.addEventListener('change', showFields);
    filter.addEventListener('change', () => loadHistory());
    older.addEventListener('click', () => loadHistory(Boolean(page)));
    showFields();
    void loadHistory();
    return () => {
      disposed = true;
      pending = null;
      section.remove();
    };
  }

  window.RVAClientDetox = Object.freeze({ mount });
})();
