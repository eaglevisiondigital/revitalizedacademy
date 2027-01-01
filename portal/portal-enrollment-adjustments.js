// Staff overrides are scoped and audited by the enrollment finance RPCs.
// A preview is local. Only an explicit confirmation can submit an action.
(() => {
  'use strict';
  const portal = window.RA_PORTAL;
  const section = document.getElementById('enrollment-adjustments');
  if (!portal || !section) return;
  const open = document.getElementById('adjustment-open');
  const body = document.getElementById('adjustment-body');
  const status = document.getElementById('adjustment-status');
  const currencies = ['CAD', 'USD', 'GBP'];
  const actions = {
    receipt: 'Record external payment',
    credit: 'Apply or reverse credit',
    plan: 'Set payment schedule',
    terms: 'Revise program, price or schedule',
    signature: 'Record signature evidence',
    withdraw_signature: 'Withdraw staff signature evidence',
    access: 'Early member access',
  };
  let contact = null;
  let generation = 0;
  const allowed = () => contact && contact.user === portal.currentUserId() &&
    ['owner', 'admin'].includes(portal.currentStaffRole?.()) && portal.hasPermission?.('finance.manage') === true;
  const current = run => run === generation && !body.hidden && allowed();
  const money = (cents, currency) => new Intl.NumberFormat('en-CA', {
    style: 'currency', currency, currencyDisplay: 'code',
  }).format(cents / 100);
  const balanceLabel = (cents, currency) =>
    (cents < 0 ? 'Surplus credit ' : 'Balance due ') + money(Math.abs(cents), currency);

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    if (className) el.className = className;
    return el;
  }
  function button(label, fn, primary = false) {
    const el = node('button', label, primary ? 'primary-button' : 'secondary-button');
    el.type = 'button';
    if (fn) el.addEventListener('click', fn);
    return el;
  }
  function field(parent, label, name, type = 'text', value = '') {
    const wrap = node('label', label);
    const input = node(type === 'select' || type === 'textarea' ? type : 'input');
    if (input.tagName === 'INPUT') input.type = type;
    input.name = name;
    input.required = true;
    input.value = value;
    wrap.style.minWidth = '0';
    input.style.maxWidth = '100%';
    wrap.append(input);
    parent.append(wrap);
    return input;
  }
  function select(parent, label, name, choices, value) {
    const input = field(parent, label, name, 'select');
    if (value === undefined) input.add(new Option('Choose…', ''));
    for (const [key, text] of choices) input.add(new Option(text, key));
    if (value !== undefined) input.value = value;
    return input;
  }
  function amount(parent, label, name, cents) {
    const el = field(parent, label, name, 'text', cents == null ? '' : (cents / 100).toFixed(2));
    el.inputMode = 'decimal';
    el.placeholder = '0.00';
    return el;
  }
  function cents(input, maximum = 2000000000) {
    const text = input.value.trim();
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text)) throw Error('Enter an amount with up to two decimal places.');
    const [whole, fraction = ''] = text.split('.');
    const n = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (n < 1 || n > maximum) throw Error('Enter a positive amount within the supported range.');
    return n;
  }
  function required(input) {
    const value = input.value.trim();
    if (!value) throw Error('Complete every required field, including the reason.');
    if (input.tagName === 'INPUT' && (/[\u0000-\u001f\u007f]/.test(value) ||
      (input.maxLength > 0 && value.length > input.maxLength))) throw Error('Check the length and format of the details.');
    return value;
  }
  function localNow() {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
  function receiptFields(grid, entry) {
    const method = select(grid, 'Payment method', 'method',
      [['terminal','Terminal'], ['cash','Cash'], ['check','Check'], ['square','Square'], ['other','Other']]);
    const provider = field(grid, 'Provider or source', 'provider');
    const reference = field(grid, 'Receipt reference', 'reference');
    provider.maxLength = 80;
    reference.maxLength = 120;
    const collected = field(grid, 'Collection date (Toronto)', 'collected_on', 'date');
    collected.max = new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Toronto'}).format(new Date());
    const paid = amount(grid, 'Amount collected', 'amount');
    const currency = select(grid, 'Collected currency', 'currency', currencies.map(c => [c,c]), entry.currency);
    const rate = field(grid, 'Exchange rate', 'fx_rate');
    rate.inputMode = 'decimal';
    function showRate() {
      rate.value = '';
      rate.parentElement.firstChild.textContent = currency.value + ' collected per 1 ' + entry.currency;
      rate.disabled = rate.parentElement.hidden = currency.value === entry.currency;
    }
    currency.onchange = showRate;
    showRate();
    return () => {
      const units = cents(paid, 9999999999);
      const fx = currency.value === entry.currency ? '1' : rate.value.trim();
      if (!/^\d{1,4}(?:\.\d{1,6})?$/.test(fx) || !Number(fx) || Number(fx) > 2000) {
        throw Error('Enter the exchange rate in collected currency per unit of enrollment currency.');
      }
      // Match positive, half-up rounding to a single minor unit.
      const scale = 10n ** BigInt((fx.split('.')[1] || '').length);
      const denominator = BigInt(fx.replace('.', ''));
      const credited = Number((BigInt(units) * scale + denominator / 2n) / denominator);
      if (credited < 1 || credited > 2000000000) throw Error('Review the converted amount and exchange rate.');
      const payload = {method: required(method), provider: required(provider), reference: required(reference),
        collected_on: required(collected), amount_cents: units, currency: currency.value, fx_rate: Number(fx)};
      const lines = [
        method.selectedOptions[0].text + ' · ' + payload.provider + ' · ' + payload.reference,
        payload.collected_on + ' · ' + money(units, currency.value),
      ];
      if (currency.value !== entry.currency) lines.push('1 ' + entry.currency + ' = ' + fx + ' ' + currency.value);
      lines.push('Credit ' + money(credited, entry.currency));
      return {payload, lines, balance: entry.balance_cents - credited};
    };
  }
  function creditFields(grid, entry) {
    const direction = select(grid, 'Credit adjustment', 'direction', [['apply','Add credit'], ['reverse','Reverse credit']]);
    const value = amount(grid, 'Adjustment amount in ' + entry.currency, 'amount');
    return () => {
      const n = cents(value) * (required(direction) === 'reverse' ? -1 : 1);
      if (entry.credited_cents + n < 0) throw Error('The reversal exceeds the current credit.');
      return {payload:{amount_cents:n}, lines:[direction.selectedOptions[0].text + ' ' + money(Math.abs(n), entry.currency)],
        balance:entry.balance_cents - n};
    };
  }
  function signatureFields(grid, entry) {
    const agreements = (entry.agreements || []).map(a => [
      a.agreement_id, [a.name, a.status, a.agreement_id].filter(Boolean).join(' · '),
    ]);
    agreements.push(['paper-only', 'Paper record without a portal agreement']);
    const agreement = select(grid, 'Agreement', 'agreement_id', agreements);
    const signer = field(grid, 'Signer’s full name', 'signer_name');
    signer.maxLength = 200;
    const when = field(grid, 'Signed on (your local time)', 'signed_at', 'datetime-local');
    when.max = localNow();
    const method = select(grid, 'How it was signed', 'method',
      [['paper','Paper'], ['poa','Power of attorney'], ['other','Other']]);
    const custom = field(grid, 'Signing method', 'other_method');
    custom.maxLength = 120;
    custom.disabled = custom.parentElement.hidden = true;
    method.onchange = () => {custom.disabled = custom.parentElement.hidden = method.value !== 'other';};
    const ref = field(grid, 'Signed document or evidence reference', 'reference');
    ref.maxLength = 500;
    return () => {
      const instant = new Date(required(when));
      if (!Number.isFinite(instant.getTime()) || instant > new Date()) throw Error('Enter when the signing took place.');
      const payload = {agreement_id: required(agreement) === 'paper-only' ? null : agreement.value,
        signer_name:required(signer), signed_at:instant.toISOString(),
        method:required(method) === 'other' ? required(custom) : method.value, reference:required(ref)};
      return {payload, lines:[agreement.selectedOptions[0].text, payload.signer_name + ' · ' + instant.toLocaleString(),
        (method.value === 'other' ? payload.method : method.selectedOptions[0].text) + ' · ' + payload.reference]};
    };
  }

  function planFields(grid, entry, programs, changeTerms) {
    const ccy = entry.currency;
    let program, total;
    if (changeTerms) {
      const choices = new Map(programs.map(p => [p.program_code,p.name]));
      if (!choices.has(entry.program_code)) choices.set(entry.program_code, entry.program_name);
      program = select(grid, 'Program', 'program_code', choices, entry.program_code);
      total = amount(grid, 'Revised total in ' + ccy, 'total', entry.total_cents);
    }
    const editor = node('div', undefined, 'lifecycle-wide');
    const rows = node('div');
    const note = node('p');
    const remainder = () => total ? cents(total) - entry.credited_cents : entry.balance_cents;
    function update() {
      try {
        const due = remainder();
        const assigned = Array.from(rows.querySelectorAll('[name=installment]')).reduce((sum, input) =>
          sum + (input.value ? cents(input) : 0), 0);
        note.textContent = balanceLabel(due,ccy) + ' · Scheduled ' + money(assigned,ccy);
        if (due <= 0) note.textContent += '. No installments are due.' + (rows.childElementCount ? ' Remove all payment rows.' : '');
        add.disabled = due <= 0 || rows.childElementCount >= 120;
      } catch (error) {
        note.textContent = error.message;
      }
    }
    function addRow(item = {}) {
      if (rows.childElementCount >= 120) return;
      const row = node('div', undefined, 'lifecycle-grid lifecycle-plan-detail');
      field(row, 'Due date', 'due_on', 'date', item.due_on || '');
      amount(row, 'Amount in ' + ccy, 'installment', item.amount_cents);
      row.append(button('Remove payment', () => {row.remove(); update();}));
      rows.append(row);
      return row;
    }
    const add = button('Add payment', () => {
      const row = addRow();
      update();
      row?.querySelector('input').focus();
    });
    const once = button('Use one payment', () => {
      try {
        const due = remainder();
        rows.replaceChildren();
        if (due > 0) addRow({amount_cents:due}).querySelector('input').focus();
        update();
      } catch (error) {note.textContent = error.message;}
    });
    const controls = node('div', undefined, 'lifecycle-actions');
    controls.append(once,add);
    editor.append(node('h4','Payment dates and amounts'),note,rows,controls);
    grid.append(editor);
    const existing = entry.schedule || [];
    if (existing.length) existing.forEach(addRow);
    else if (entry.balance_cents > 0) addRow({amount_cents:entry.balance_cents});
    grid.addEventListener('input',update);
    update();
    return () => {
      const due = remainder();
      let sum = 0, last = '';
      const schedule = Array.from(rows.children, row => {
        const due_on = required(row.querySelector('[name=due_on]'));
        const amount_cents = cents(row.querySelector('[name=installment]'));
        if (due_on < last) throw Error('List payments in due date order.');
        last = due_on;
        sum += amount_cents;
        return {due_on,amount_cents};
      });
      if (sum !== Math.max(0,due) || schedule.length > 120) {
        throw Error('Scheduled amounts must equal the outstanding balance of ' + money(Math.max(0,due),ccy) + '.');
      }
      const payload = {schedule};
      const lines = [];
      if (changeTerms) {
        payload.program_code = required(program);
        payload.total_cents = cents(total);
        lines.push(program.selectedOptions[0].text + ' · Revised total ' + money(payload.total_cents,ccy));
      }
      if (!schedule.length) lines.push('No payments due.');
      for (const item of schedule) lines.push(item.due_on + ' · ' + money(item.amount_cents,ccy));
      return {payload, lines, balance:due};
    };
  }

  function renderDetails(parent, entry) {
    const {currency:ccy, balance_cents:balance} = entry;
    const summary = node('dl', undefined, 'lifecycle-summary');
    const pairs = [
      ['Enrollment total', money(entry.total_cents,ccy)], ['Credited',money(entry.credited_cents,ccy)],
      [balance < 0 ? 'Surplus credit' : 'Balance due',money(Math.abs(balance),ccy)],
      ['Agreement',entry.agreement_status], ['Access',entry.access_status],
    ];
    if (entry.early_access) pairs.push(['Early access','Granted until enrollment is complete or staff revoke it']);
    for (const [key, value] of pairs) {
      const row = node('div');
      row.append(node('dt',key),node('dd',value || 'Not recorded'));
      summary.append(row);
    }
    parent.append(summary);
    if (entry.schedule?.length) {
      const dates = node('details');
      dates.append(node('summary','Scheduled payments (' + entry.schedule.length + ')'));
      for (const row of entry.schedule) dates.append(node('p',row.due_on + ' · ' + money(row.amount_cents,ccy)));
      parent.append(dates);
    }
    const history = node('details');
    history.append(node('summary','Adjustment history (' + entry.history.length + ')'));
    for (const event of entry.history) {
      const row = node('div',undefined,'lifecycle-plan-detail');
      row.append(node('strong', actions[event.action] || event.action),
        node('p', [event.actor_name,event.actor].filter(Boolean).join(' · ') + ' · ' + new Date(event.created_at).toLocaleString()), node('p',event.reason));
      const detail = event.details || {};
      if (event.amount_cents) row.append(node('p','Credit change ' + money(event.amount_cents,ccy)));
      if (event.action === 'access') {
        row.append(node('p', detail.grant ? 'Early access granted' : 'Early access revoked'));
      } else if (event.action === 'receipt' && currencies.includes(detail.currency)) {
        row.append(node('p',[detail.collected_on, detail.method, detail.provider, detail.reference,
          money(detail.amount_cents,detail.currency)].join(' · ')));
      } else if (event.action === 'withdraw_signature') {
        row.append(node('p','Withdrawn evidence ' + detail.evidence_id));
      } else if (event.action === 'signature') {
        if (event.evidence_id) row.append(node('p','Evidence ' + event.evidence_id));
        row.append(node('p',[detail.signer_name, detail.method, detail.signed_at, detail.reference,
          detail.agreement_id || 'Paper only'].join(' · ')));
      } else if (event.action === 'terms' && detail.total_cents) {
        row.append(node('p', detail.program_code + ' · ' + money(detail.total_cents,ccy)));
      }
      for (const item of detail.schedule || []) row.append(node('p',item.due_on + ' · ' + money(item.amount_cents,ccy)));
      history.append(row);
    }
    if (!entry.history.length) history.append(node('p','No adjustments recorded.'));
    parent.append(history);
  }

  function renderEditor(parent, entry, programs, selector, run, currencyChoice) {
    const form = node('form',undefined,'lifecycle-plan-detail');
    const fields = node('fieldset');
    Object.assign(fields.style,{border:'0',margin:'0',padding:'0',minWidth:'0'});
    const withdrawn = new Set(entry.history.filter(e=>e.action==='withdraw_signature').map(e=>e.details?.evidence_id));
    const evidence = entry.history.filter(e=>e.action==='signature' && e.evidence_id && !withdrawn.has(e.evidence_id))
      .map(e=>[e.evidence_id,[e.details?.signer_name,e.details?.reference,e.details?.signed_at,e.evidence_id].join(' · ')]);
    const choices = Object.entries(actions).filter(([key]) => {
      if (key==='access') return entry.can_adjust_access === true && !currencyChoice;
      if (key==='withdraw_signature') return evidence.length && !currencyChoice;
      return true;
    });
    const type = select(fields,'Manual override','action',choices);
    const changes = node('div');
    const review = node('div');
    fields.append(changes);
    form.append(fields,review);
    parent.append(form);
    let prepare, reason, pending;
    type.onchange = () => {
      changes.replaceChildren();
      review.replaceChildren();
      pending = null;
      if (!type.value) return;
      const grid = node('div',undefined,'lifecycle-grid');
      if (type.value === 'access') {
        const grant = !entry.early_access;
        const decision = grant ? 'Grant early member access' : 'Revoke early member access';
        grid.append(node('strong',decision));
        prepare = () => ({payload:{grant},lines:[decision,'The payment and agreement records stay unchanged.']});
      } else if (type.value === 'withdraw_signature') {
        const prior = select(grid,'Evidence to withdraw','evidence_id',evidence);
        prepare = () => ({payload:{evidence_id:required(prior)},lines:[
          prior.selectedOptions[0].text,'Access may stop if this was the only valid evidence of signing.',
        ]});
      } else if (type.value === 'receipt') prepare = receiptFields(grid,entry);
      else if (type.value === 'credit') prepare = creditFields(grid,entry);
      else if (type.value === 'signature') prepare = signatureFields(grid,entry);
      else prepare = planFields(grid,entry,programs,type.value === 'terms');
      const reasonBox = node('div',undefined,'lifecycle-grid');
      reason = field(reasonBox,'Reason for this adjustment','reason','textarea');
      reason.maxLength = 1000;
      reason.rows = 3;
      reason.parentElement.className = 'lifecycle-wide';
      const submit = button('Review adjustment',null,true);
      submit.type = 'submit';
      const note = type.value === 'access' ? (entry.early_access
        ? 'The usual payment and signature requirements will apply immediately.'
        : 'A verified adult can use the app before signing or paying. Early access ends when enrollment is complete or staff revoke it.') :
        type.value === 'withdraw_signature' ? 'The original stays in history. Any signature made in the portal still applies.' :
        type.value === 'signature' ? 'Record a signature already obtained. Keep the original evidence on file.' :
        type.value === 'receipt' ? 'Record funds already received outside this portal. No charge will be made.' :
        type.value === 'credit' ? 'An adjustment changes the enrollment balance. It does not issue a refund.' :
        'The dates and amounts below will replace the current schedule. Include only the outstanding balance.';
      changes.append(node('p',note),grid,reasonBox,submit);
    };
    form.onsubmit = event => {
      event.preventDefault();
      if (!current(run) || selector.value !== entry.activation_id || pending || !type.value || !form.reportValidity()) return;
      status.textContent = '';
      try {
        const {payload, lines, balance} = prepare();
        if (currencyChoice) {
          payload.enrollment_currency = entry.currency;
          lines.unshift('Set enrollment currency to ' + entry.currency);
        }
        const why = required(reason);
        if (why.length > 1000) throw Error('Limit the reason to 1,000 characters.');
        pending = {p_contact_id:contact.id, p_activation_id:entry.activation_id, p_action:type.value,
          p_reason:why, p_payload:{...payload,expected_revision:entry.history.length}, p_nonce:crypto.randomUUID()};
        fields.hidden = fields.disabled = selector.disabled = true;
        if (currencyChoice) currencyChoice.disabled = true;
        review.replaceChildren(node('h4','Confirm adjustment'), node('strong',actions[type.value]),
          node('p',contact.name + ' · ' + entry.program_name + ' · ' + entry.activation_id));
        for (const line of lines) review.append(node('p',line));
        if (balance !== undefined) review.append(node('strong',balanceLabel(balance,entry.currency)));
        review.append(node('p','Reason for change'),node('p',why),node('p','Your name and reason will appear in the adjustment history.'));
        const controls = node('div',undefined,'lifecycle-actions');
        const edit = button('Back to edit', () => {
          pending = null;
          fields.hidden = fields.disabled = selector.disabled = false;
          if (currencyChoice) currencyChoice.disabled = false;
          review.replaceChildren();
          reason.focus();
        });
        const confirm = button('Confirm and save', async () => {
          if (!current(run) || !pending || confirm.disabled || selector.value !== entry.activation_id) return;
          confirm.disabled = edit.disabled = open.disabled = true;
          status.textContent = 'Saving adjustment…';
          try {
            const {data,error} = await portal.authClient.rpc('record_enrollment_finance_action',pending);
            if (!current(run)) return;
            if (error) {
              if (error.code === '42501') {close(); status.textContent = 'You no longer have access to this enrollment.'; return;}
              if (error.code) {
                if (error.code === '40001') {
                  status.textContent = 'Enrollment changed. Reload and review the latest balance.';
                  controls.replaceChildren(button('Reload enrollment',()=>load(entry.activation_id)));
                  return;
                }
                status.textContent = error.code === '23505' ? 'Reference already used. Check the adjustment history.' :
                  error.code === '22023' ? 'Adjustment declined. ' + error.message :
                  'Adjustment declined. Check the details and try again.';
                confirm.hidden = true;
                edit.disabled = false;
                edit.textContent = 'Review details';
                return;
              }
              throw Error('Unknown result');
            }
            const updated = data?.enrollments?.find(row => row.activation_id === entry.activation_id);
            if (!updated || !(updated.history?.length > entry.history.length)) throw Error('Unconfirmed adjustment');
            render(data,entry.activation_id);
            status.textContent = 'Adjustment saved. ' + balanceLabel(updated.balance_cents,updated.currency) + '.';
            const detail = {contactId:contact.id,activationId:entry.activation_id};
            document.dispatchEvent(new CustomEvent('ra:lifecycle-enrollment-saved',{detail}));
            if (['signature','withdraw_signature','terms'].includes(pending.p_action)) {
              document.dispatchEvent(new CustomEvent('ra:lifecycle-agreement-updated',{detail}));
            }
          } catch {
            if (!current(run)) return;
            status.textContent = 'Save not confirmed. Check the history or retry this same adjustment.';
            // Reuse the reviewed nonce if the reply was lost. Never retry automatically.
            confirm.textContent = 'Retry same adjustment';
            confirm.disabled = false;
            edit.hidden = true;
            if (controls.childElementCount === 2) controls.append(button('Check history',()=>load(entry.activation_id)));
          } finally {
            if (current(run)) open.disabled = false;
          }
        },true);
        controls.append(edit,confirm);
        review.append(controls);
        edit.focus();
      } catch (error) {status.textContent = error.message;}
    };
  }

  function render(data, selected) {
    const entries = data?.enrollments;
    if (!Array.isArray(entries) || !Array.isArray(data.programs)) throw Error('Missing enrollment details');
    ++generation;
    open.disabled = false;
    body.replaceChildren();
    if (!entries.length) {
      status.textContent = 'This contact has no enrollments available for adjustment.';
      return;
    }
    const choices = entries.map(e => [e.activation_id,
      [e.program_name,e.currency,e.access_status,e.activation_id].filter(Boolean).join(' · ')]);
    if (selected && !entries.some(e=>e.activation_id===selected)) {
      status.textContent = 'The requested enrollment is unavailable for this contact.';
      return;
    }
    const choice = selected || (entries.length===1 ? entries[0].activation_id : undefined);
    const picker = node('div',undefined,'lifecycle-grid');
    const selector = select(picker,'Enrollment','activation_id',choices,choice);
    selector.parentElement.className = 'lifecycle-wide';
    const content = node('div');
    body.append(picker,content);
    selector.onchange = () => {
      if (!allowed() || !body.contains(selector)) return;
      const run = ++generation;
      content.replaceChildren();
      status.textContent = '';
      const entry = entries.find(e=>e.activation_id===selector.value);
      if (!entry) return;
      if ((entry.currency && !currencies.includes(entry.currency)) || !Array.isArray(entry.history) ||
        ![entry.total_cents,entry.credited_cents,entry.balance_cents].every(Number.isSafeInteger)) {
        status.textContent = 'Enrollment details are incomplete. Review the currency and balance before adjusting.';
        return;
      }
      if (!entry.currency) {
        const currencyChoice = select(content,'Enrollment currency','enrollment_currency',
          ['USD','CAD','GBP'].map(c => [c,c]));
        content.append(node('p','This enrollment has no saved currency. The currency you select will be recorded with your adjustment.'));
        const editor = node('div');
        content.append(editor);
        currencyChoice.onchange = () => {
          if (!current(generation) || !body.contains(currencyChoice)) return;
          const revision = ++generation;
          editor.replaceChildren();
          if (!currencies.includes(currencyChoice.value)) return;
          const updated = {...entry,currency:currencyChoice.value};
          renderDetails(editor,updated);
          renderEditor(editor,updated,data.programs,selector,revision,currencyChoice);
        };
        return;
      }
      renderDetails(content,entry);
      renderEditor(content,entry,data.programs,selector,run);
    };
    selector.onchange();
  }

  async function load(selected,action) {
    if (!allowed()) return;
    const run = ++generation;
    body.hidden = false;
    body.replaceChildren();
    open.disabled = false;
    open.textContent = 'Close manual override';
    open.setAttribute('aria-expanded','true');
    status.textContent = 'Loading enrollments…';
    try {
      const {data,error} = await portal.authClient.rpc('enrollment_finance_context',
        {p_contact_id:contact.id,p_activation_id:null});
      if (!current(run)) return;
      if (error) throw error;
      render(data,selected);
      if (action === 'access') {
        const selector=body.querySelector('select[name="action"]');
        if (selector?.querySelector('option[value="access"]')) {
          selector.value='access';
          selector.onchange();
          body.querySelector('[name="reason"]')?.focus();
        } else status.textContent='Early access requires membership override permission and a saved enrollment currency.';
      }
    } catch {
      if (!current(run)) return;
      close();
      status.textContent = 'Could not load enrollments. Check your access and try again.';
    }
  }
  function close() {
    ++generation;
    body.hidden = true;
    body.replaceChildren();
    open.disabled = false;
    open.textContent = 'Open manual override';
    open.setAttribute('aria-expanded','false');
    status.textContent = '';
  }
  function reset() {
    contact = null;
    section.hidden = true;
    close();
  }
  function permissions() {
    if (contact && contact.user !== portal.currentUserId()) return reset();
    section.hidden = !allowed();
    if (section.hidden) close();
  }
  body.style.overflowWrap = 'anywhere';
  open.addEventListener('click', () => body.hidden ? load() : close());
  document.addEventListener('ra:contact-opened',({detail})=>{
    reset();
    const user = portal.currentUserId();
    const record = detail?.contact;
    if (!user || !record?.id || (detail.contactId && record.id !== detail.contactId)) return;
    contact = {id:record.id, user, name:[record.first_name,record.last_name].filter(Boolean).join(' ') || record.id};
    permissions();
  });
  document.addEventListener('ra:enrollment-adjustments-requested',({detail})=>{
    if (!allowed() || detail?.contactId !== contact.id || !detail.activationId || open.disabled) return;
    section.hidden = false;
    load(detail.activationId,detail.action);
    section.scrollIntoView?.({block:'start'});
  });
  document.addEventListener('ra:permissions-loaded',permissions);
  for (const event of ['ra:contact-closed','ra:identity-reset','ra:staff-access-reset','ra:permissions-reset','ra:staff-access-unavailable']) {
    document.addEventListener(event,reset);
  }
  portal.authClient.auth?.onAuthStateChange?.((event,session)=>{
    if (event === 'SIGNED_OUT' || (contact && session?.user?.id !== contact.user)) reset();
  });
})();
