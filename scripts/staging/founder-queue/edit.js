// In the TEST queue closure only. No new reader, writer or storage.
// Retain the original text outside the editable spans. Never reconstruct a
// questionnaire, a score, a heading or a source row from the rendered DOM.
function editBody(form, f) {
  const original = f.value;
  const unchanged = {path: f.path, input: {value: original}};
  const lines = original.split(/\r?\n/);
  const eol = original.includes('\r\n') ? '\r\n' : '\n';
  const notes = lines.findIndex(line => /^FOUNDER-ONLY REVIEW NOTES\b/.test(line));
  const end = notes < 0 ? lines.length : notes;
  const headers = [];
  for (let i = 0; i < end; i++) {
    const [title, score] = lines[i].split('|').map(part => part.trim());
    const key = savedDrivers.find(id => labels[id] === title);
    if (key && /^\d{1,3}(?:\s*\/\s*100)?$/.test(score)) headers.push({key, start:i});
  }
  const root = n('section', undefined, 'v4-edit');
  root.dataset.v4Edit = '';
  const heading = n('h2', 'Edit Roadmap text');
  heading.tabIndex = -1;
  root.append(heading);
  form.append(root);
  if (headers.length !== 12 || new Set(headers.map(h => h.key)).size !== 12 || lines.join(eol) !== original) {
    notice(root, 'This version has unfamiliar headings or line breaks. Open Full Roadmap to check the text. Text editing is paused for this version.');
    return unchanged;
  }

  const tabs = n('div', undefined, 'v4-edit-tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Edit Roadmap text');
  root.append(n('p','Edit the text in place. Switch tabs to review your changes, then save them together as a private version.'), tabs);
  const fields = [], panels = new Map();
  const entries = [['overview', 'Overview'], ...matrixGroups.flatMap(group =>
    group.keys.map(key => [key, labels[key]])), ['recommendations', 'Recommendations']];
  function select(key, focus = false) {
    for (const [id, {tab, panel}] of panels) {
      const current = id === key;
      tab.setAttribute('aria-selected', String(current));
      tab.tabIndex = current ? 0 : -1;
      panel.hidden = !current;
    }
    if (focus) {
      const {tab} = panels.get(key);
      tab.focus({preventScroll:true});
      tab.scrollIntoView({block:'nearest',inline:'nearest'});
    }
  }
  for (const [index, [key, name]] of entries.entries()) {
    const tab = button(name, () => select(key));
    const panel = n('section');
    panel.dataset.v4EditPanel = key;
    panel.id = 'edit-panel-' + key;
    panel.setAttribute('role', 'tabpanel');
    tab.dataset.v4EditTab = key;
    tab.id = 'edit-tab-' + key;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', panel.id);
    panel.setAttribute('aria-labelledby', tab.id);
    tab.onkeydown = event => {
      const size = entries.length;
      const next = {Home:0, End:size-1, ArrowRight:(index+1)%size, ArrowLeft:(index+size-1)%size}[event.key];
      if (Number.isInteger(next)) {
        event.preventDefault();
        select(entries[next][0], true);
      }
    };
    tabs.append(tab);
    root.append(panel);
    panels.set(key,{tab,panel});
  }
  select('overview');
  const recommendations = panels.get('recommendations').panel;
  recommendations.append(n('p','Give each Driver one to three numbered steps. Use one line per step, starting with 1.'));
  // Display the text directly in its section. A live read-through below each
  // changed field uses text nodes and never interprets pasted markup.
  function add(key, title, start, stop, steps = false, owner = key) {
    while (start < stop && !lines[start].trim()) start++;
    while (stop > start && !lines[stop - 1].trim()) stop--;
    if (start === stop) return;
    const panel = panels.get(key).panel;
    const initial = lines.slice(start,stop).join('\n');
    const input = field(panel, title, initial);
    input.rows = Math.min(12, Math.max(2, stop-start + Math.floor(initial.length / 90)));
    input.autocomplete = 'off';
    input.maxLength = 60000;
    const preview = n('div', undefined, 'v4-draft');
    preview.hidden = true;
    panel.append(preview);
    const span = {key, title, start, stop, input, initial, steps, owner};
    fields.push(span);
    input.oninput = () => {
      input.removeAttribute('aria-invalid');
      preview.hidden = input.value === initial;
      preview.replaceChildren(n('strong','Draft preview'));
      savedParagraphs(preview,input.value.split('\n'),'h4');
    };
  }
  let start = 0, title = 'Overview';
  for (let i = 0; i < headers[0].start; i++) {
    const name = lines[i].split('|',1)[0].trim();
    const ranked = /^[1-4]\. .+ \(\d{1,3}\)$/.test(lines[i]);
    if (reportHeadings.has(name) || ranked || /^.+:\s*\d{1,3}\s*\/\s*100\b/.test(lines[i])) {
      add('overview', title, start, i);
      title = reportHeadings.get(name) || (ranked ? lines[i] : 'Overview');
      start = i+1;
    }
  }
  add('overview', title, start, headers[0].start);
  if (!fields.length) panels.get('overview').panel.append(n('p','This version has no overview text.'));
  for (const [index, header] of headers.entries()) {
    const {key} = header;
    const panel = panels.get(key).panel;
    panel.append(n('h3',labels[key]));
    const stop = headers[index+1]?.start ?? end;
    let first = header.start+1, label = labels[key];
    for (let i = first; i <= stop; i++) {
      const line = lines[i]?.trim() || '';
      const evidence = /^(Your answers|Source answers\b|Founder review only\b)/i.test(line);
      if (i !== stop && !evidence && !/^(What your answers suggest|Why this matters|Our focus|How we review|Coach['’]s recommendations)$/i.test(line)) continue;
      const steps = /^Coach['’]s recommendations$/i.test(label);
      add(steps ? 'recommendations' : key, steps ? labels[key] : label, first, i, steps, key);
      if (steps) panel.append(button('Edit recommendations', () => {
        select('recommendations',true);
        const link = fields.find(entry => entry.owner === key && entry.steps);
        if (link) link.input.focus();
      }));
      if (evidence) {
        const details = n('details');
        details.append(n('summary','Source answers'));
        for (const answer of lines.slice(i+1,stop)) if (answer.trim()) details.append(n('p',answer));
        panel.append(details);
        break;
      }
      first = i+1;
      label = line;
    }
  }
  if (!fields.some(s => s.steps)) recommendations.append(n('p','This version has no separate recommendation sections.'));
  const feedback = n('p',undefined,'roadmap-error');
  feedback.setAttribute('role','alert');
  root.append(feedback);
  // Spans are collected in file order, independent of the visible tab order.
  const body = {
    get value() {
      let cursor = 0;
      const result = [];
      for (const {start,stop,input} of fields) {
        result.push(...lines.slice(cursor,start),input.value.replaceAll('\n',eol));
        cursor = stop;
      }
      result.push(...lines.slice(cursor));
      return result.join(eol);
    },
    valid() {
      feedback.textContent = '';
      for (const {key, input, initial, steps} of fields) {
        const value = input.value;
        if (value === initial) continue;
        const rows = value.split('\n');
        const invalid = !value.trim() ||
          /^(?:FOUNDER-ONLY REVIEW NOTES|Source answers|Your answers|Founder review only|Coach['’]s recommendations|What your answers suggest|Why this matters|How we review|Day \d+:|.+?\s*\|\s*\d{1,3}\b)/im.test(value);
        const badList = steps && (rows.length > 3 || new Set(rows.map(row => row.slice(3).trim().toLowerCase())).size !== rows.length ||
          rows.some((row,i) => !row.startsWith((i+1)+'. ') || !row.slice(3).trim() || /[<>]|\b40[ -]day\b/i.test(row)));
        if (invalid || badList) {
          select(key);
          feedback.textContent = steps ? 'Use one to three different numbered steps, starting with 1. Keep the daily plan separate.' : 'Enter text without adding report headings or source lists.';
          input.setAttribute('aria-invalid','true');
          input.focus();
          return false;
        }
      }
      if (this.value.length > 60000 || this.value.length < 100) {
        feedback.textContent = 'Keep the full Roadmap between 100 and 60,000 characters.';
        feedback.tabIndex = -1;
        feedback.focus();
        return false;
      }
      return true;
    }
  };
  if (body.value !== original) throw Error('This Roadmap cannot be divided safely.');
  inlineDraft(form, fields);
  return {path:f.path,input:body};
}

// Offer editing at the point of reading too. Bind only an exact run of
// paragraphs in the matching section. Scores, source notes and any ambiguous
// text stay read-only. The tabbed form remains the single save boundary.
function inlineDraft(form, fields) {
  const viewer = dialog.querySelector('[data-v4-viewer]');
  if (!viewer) return;
  const toolbar = n('div',undefined,'v4-inline-tools');
  const status = n('span');
  status.setAttribute('role','status');
  const controls = [];
  let editing = false;
  const toggle = button('Edit in report',() => {
    editing = !editing;
    toggle.textContent = editing ? 'Show saved report' : 'Edit in report';
    toggle.setAttribute('aria-pressed',String(editing));
    for (const {field, paragraphs, label, input} of controls) {
      input.value = field.value;
      label.hidden = !editing;
      for (const paragraph of paragraphs) paragraph.hidden = editing;
    }
    changed();
  });
  toggle.setAttribute('aria-pressed','false');
  const review = button('Review and save', () => {
    const reason = form.querySelector('input[required]');
    reason?.focus();
    reason?.scrollIntoView({block:'center'});
  });
  function changed() {
    const dirty = fields.some(({input,initial})=>input.value!==initial);
    review.hidden = !dirty;
    status.textContent = dirty ? 'Private changes are waiting to be saved.'
      : editing ? 'Edit the text below. Scores and submitted answers stay as saved.' : '';
  }
  const used = new Set();
  for (const {initial, input:field, owner, title, key} of fields) {
    const scope = viewer.querySelector(owner==='overview'?'[data-v4-panel="overview"]':'[data-v4-driver="'+owner+'"]');
    if (!scope) continue;
    const nodes = [];
    for (const el of scope.children) {
      if (/^Founder-only review notes/.test(el.textContent)) break;
      if (el.nodeName==='P') nodes.push(el);
    }
    const expected = initial.split('\n').map(s=>s.trim()).filter(Boolean);
    const starts = nodes.filter(el => expected[0]===el.textContent && !used.has(el));
    if (starts.length!==1) continue;
    const paragraphs = nodes.slice(nodes.indexOf(starts[0]),nodes.indexOf(starts[0])+expected.length);
    if (expected.some((text,i)=>paragraphs[i]?.textContent!==text || used.has(paragraphs[i]))) continue;
    paragraphs.forEach(p=>used.add(p));
    const label = n('label',undefined,'v4-inline-field');
    const input = n('textarea');
    input.dataset.v4Inline = key;
    input.setAttribute('aria-label', 'Edit '+title);
    input.rows = field.rows;
    input.maxLength = field.maxLength;
    input.autocomplete = 'off';
    input.oninput = () => {
      field.value = input.value;
      field.dispatchEvent(new Event('input'));
    };
    field.addEventListener('input',() => {
      if (field.value !== input.value) input.value = field.value;
    });
    label.hidden = true;
    label.append(input);
    paragraphs[0].before(label);
    controls.push({field,paragraphs,label,input});
  }
  if (!controls.length) return;
  for (const {input} of fields) input.addEventListener('input',changed);
  changed();
  toolbar.append(toggle,status,review);
  viewer.prepend(toolbar);
}
