(() => {
  'use strict';

  const supportEmail = 'contact@revitalizedacademy.com';

  function element(tag, value, className) {
    const node = document.createElement(tag);
    if (value) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  function button(label, type = 'button') {
    const node = element('button', label, 'rva-community-button');
    node.type = type;
    return node;
  }

  function status() {
    const node = element('p', '', 'rva-community-status');
    node.setAttribute('role', 'status');
    return node;
  }

  function setStatus(node, value, error = false) {
    node.textContent = value;
    node.classList.toggle('rva-community-error', error);
  }

  function contact() {
    const node = element('p', 'Community support ');
    const link = element('a', supportEmail);
    link.href = `mailto:${supportEmail}`;
    node.append(link);
    return node;
  }

  async function call(supabase, name, params) {
    const { data, error } = await supabase.rpc(name, params);
    if (error) throw new Error(error.message || 'The request could not be completed.');
    return data;
  }

  async function getTerms(supabase) {
    const records = await call(supabase, 'community_get_terms');
    if (!records?.[0]) throw new Error('Community terms are currently unavailable.');
    return records[0];
  }

  function mountTerms(root, { supabase, onAccepted, showContact = true }) {
    let revision = 0;
    let destroyed = false;

    async function refresh() {
      if (destroyed) return;
      const task = ++revision;
      const live = status();
      setStatus(live, 'Loading Community terms…');
      root.replaceChildren(live);
      try {
        const terms = await getTerms(supabase);
        if (task !== revision) return;
        const disclosure = element('details', '', 'rva-community-terms');
        disclosure.open = !terms.accepted;
        const summary = element('summary', 'Community terms');
        const rules = element('p', terms.body, 'rva-community-terms-copy');
        disclosure.append(summary, rules);
        if (showContact) disclosure.append(contact());
        root.replaceChildren(disclosure);
        if (terms.accepted) return;

        const label = element('label', '', 'rva-community-agreement');
        const agreement = element('input');
        agreement.type = 'checkbox';
        label.append(agreement, document.createTextNode('I agree to the Community terms.'));
        const accept = button('Accept terms');
        accept.disabled = true;
        agreement.addEventListener('change', () => { accept.disabled = !agreement.checked; });
        disclosure.append(label, accept, live);
        setStatus(live, '');
        accept.addEventListener('click', async () => {
          if (task !== revision || !agreement.checked || accept.disabled) return;
          accept.disabled = true;
          agreement.disabled = true;
          try {
            await call(supabase, 'community_accept_terms', { p_version: terms.version });
            if (task !== revision) return;
          } catch (error) {
            if (task !== revision) return;
            accept.disabled = false;
            agreement.disabled = false;
            setStatus(live, error.message, true);
            return;
          }
          await refresh();
          if (!destroyed) onAccepted?.();
        });
      } catch (error) {
        if (task === revision) {
          const retry = button('Reload terms');
          retry.addEventListener('click', refresh);
          setStatus(live, error.message, true);
          root.append(retry);
        }
      }
    }

    refresh();
    return {
      refresh,
      destroy() {
        destroyed = true;
        revision++;
        root.replaceChildren();
      }
    };
  }

  function renderContentActions({ message, contentType, supabase, viewerId, onChanged }) {
    if (message.is_mine || (message.sender_id && message.sender_id === viewerId)) return null;

    const wrapper = element('div', '', 'rva-community-content-actions');
    const report = element('details');
    report.append(element('summary', contentType === 'post' ? 'Report post' : 'Report message'));
    const reportForm = element('form', '', 'rva-community-action-form');
    const label = element('label', 'Why are you reporting this content?');
    const reason = element('textarea');
    reason.required = true;
    reason.maxLength = 500;
    reason.rows = 3;
    label.append(reason);
    const send = button('Send report', 'submit');
    const feedback = status();
    reportForm.append(label, send);
    report.append(reportForm);
    reportForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const details = reason.value.trim();
      if (!details || send.disabled) return;
      send.disabled = true;
      setStatus(feedback, 'Sending report…');
      try {
        await call(supabase, 'community_report_content', {
          p_content_type: contentType, p_message_id: message.id, p_reason: details
        });
        report.remove();
        setStatus(feedback, 'Report sent to ReVitalized Academy staff.');
      } catch (error) {
        send.disabled = false;
        setStatus(feedback, error.message, true);
      }
    });

    wrapper.append(report, feedback);
    if (!message.sender_id) return wrapper;

    const block = element('details');
    block.append(element('summary', `Block ${message.sender_name || 'this member'}`));
    const instruction = element('p', 'Blocking stops direct contact and hides their content in shared spaces. You can unblock this member in Community.');
    const confirm = button('Confirm block');
    block.append(instruction, confirm);
    confirm.addEventListener('click', async () => {
      if (confirm.disabled) return;
      confirm.disabled = true;
      try {
        await call(supabase, 'community_block_user', { p_user_id: message.sender_id });
        block.remove();
        setStatus(feedback, 'Member blocked.');
        onChanged?.();
        document.dispatchEvent(new Event('rva:community-blocks-changed'));
      } catch (error) {
        confirm.disabled = false;
        setStatus(feedback, error.message, true);
      }
    });
    feedback.before(block);
    return wrapper;
  }

  function renderMessageActions(params) {
    return renderContentActions({ ...params, contentType: 'message' });
  }

  function renderPostActions(params) {
    return renderContentActions({ ...params, contentType: 'post' });
  }

  function mountBlocks(root, { supabase, onChanged }) {
    let revision = 0;
    let destroyed = false;
    const panel = element('details', '', 'rva-community-blocks');
    const summary = element('summary', 'Blocked members');
    const feedback = status();
    const list = element('ul', '', 'rva-community-action-list');
    panel.append(summary, feedback, list);
    root.replaceChildren(panel);

    async function refresh() {
      if (destroyed || !panel.open) return;
      const task = ++revision;
      list.replaceChildren();
      setStatus(feedback, 'Loading blocked members…');
      try {
        const blocks = await call(supabase, 'community_list_blocks') || [];
        if (task !== revision) return;
        setStatus(feedback, blocks.length ? '' : 'You have no blocked members.');
        for (const record of blocks) {
          const row = element('li');
          const unblock = button('Unblock');
          const name = record.display_name || 'Member';
          unblock.setAttribute('aria-label', `Unblock ${name}`);
          row.append(element('span', name), unblock);
          unblock.addEventListener('click', async () => {
            if (task !== revision || unblock.disabled) return;
            unblock.disabled = true;
            try {
              await call(supabase, 'community_unblock_user', { p_user_id: record.user_id });
              if (task === revision) {
                await refresh();
                onChanged?.();
              }
              document.dispatchEvent(new Event('rva:community-blocks-changed'));
            } catch (error) {
              if (task !== revision) return;
              unblock.disabled = false;
              setStatus(feedback, error.message, true);
            }
          });
          list.append(row);
        }
      } catch (error) {
        if (task === revision) setStatus(feedback, error.message, true);
      }
    }

    panel.addEventListener('toggle', refresh);
    return {
      refresh,
      destroy() {
        destroyed = true;
        revision++;
        root.replaceChildren();
      }
    };
  }

  function moderationFilter(supabase) {
    const panel = element('details');
    const feedback = status();
    const phrases = element('ul', '', 'rva-community-action-list');
    const form = element('form', '', 'rva-community-action-form');
    const label = element('label', 'Phrase to filter');
    const input = element('input');
    input.required = true;
    input.maxLength = 80;
    label.append(input);
    const add = button('Add phrase', 'submit');
    form.append(label, add);
    panel.append(element('summary', 'Content filter'), feedback, form, phrases);
    let destroyed = false;
    let current = 0;

    async function refresh() {
      const task = ++current;
      try {
        const enabled = await call(supabase, 'community_list_filter_phrases') || [];
        if (destroyed || task !== current) return;
        const rows = enabled.map(({ phrase }) => {
          const row = element('li');
          const remove = button('Remove phrase');
          remove.setAttribute('aria-label', `Remove phrase ${phrase}`);
          row.append(element('span', phrase), remove);
          remove.addEventListener('click', () => update(remove, phrase, false));
          return row;
        });
        phrases.replaceChildren(...rows);
        if (!rows.length) setStatus(feedback, 'No phrases are currently filtered.');
      } catch (error) {
        if (!destroyed && task === current) setStatus(feedback, error.message, true);
      }
    }

    async function update(control, phrase, enabled) {
      if (!phrase || control.disabled || destroyed) return;
      control.disabled = true;
      try {
        await call(supabase, 'community_set_filter_phrase', { p_phrase: phrase, p_enabled: enabled });
        if (destroyed) return;
        if (enabled) form.reset();
        setStatus(feedback, enabled ? 'Phrase added.' : 'Phrase removed.');
        await refresh();
      } catch (error) {
        if (!destroyed) setStatus(feedback, error.message, true);
      } finally {
        control.disabled = false;
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      update(add, input.value.trim(), true);
    });
    panel.addEventListener('toggle', () => { if (panel.open) refresh(); });
    return { panel, destroy() { destroyed = true; } };
  }

  function mountModeration(root, { supabase, onChanged }) {
    let revision = 0;
    let destroyed = false;
    let offset = 0;
    const pageSize = 30;
    root.classList.add('rva-community-moderation');
    const heading = element('h2', 'Moderation queue');
    const contentFilter = moderationFilter(supabase);
    const filters = element('div', '', 'rva-community-controls');
    const label = element('label', 'Report status');
    const filter = element('select');
    for (const [value, title] of [['open', 'Open'], ['resolved', 'Reviewed']]) {
      const option = element('option', title);
      option.value = value;
      filter.append(option);
    }
    label.append(filter);
    const reload = button('Refresh queue');
    filters.append(label, reload);
    const earlier = button('Next page');
    const later = button('Previous page');
    const pager = element('div', '', 'rva-community-controls');
    pager.append(later, earlier);
    const feedback = status();
    const list = element('div', '', 'rva-community-list');
    root.replaceChildren(heading, contentFilter.panel, filters, feedback, list, pager);

    function renderReport(record, task) {
      const item = element('article', '', 'rva-community-report');
      const submitted = new Date(record.created_at).toLocaleString();
      const content = record.content_type === 'post' ? 'Post report' : 'Message report';
      item.append(element('h3', content), element('p', submitted, 'rva-community-meta'));
      item.append(element('p', record.reason, 'rva-community-text'));
      const quote = element('blockquote', record.body, 'rva-community-text');
      item.append(quote);
      if (record.review_note) item.append(element('p', record.review_note, 'rva-community-text'));

      const form = element('form', '', 'rva-community-action-form');
      const noteLabel = element('label', 'Review note');
      const note = element('textarea');
      note.required = true;
      note.maxLength = 500;
      note.rows = 2;
      noteLabel.append(note);
      const controls = element('div', '', 'rva-community-controls');
      if (record.status === 'open') {
        const hide = button('Hide content', 'submit');
        hide.value = 'hide';
        const dismiss = button('Dismiss report', 'submit');
        dismiss.value = 'dismiss';
        if (!record.content_hidden) controls.append(hide);
        controls.append(dismiss);
      } else if (record.can_restore) {
        const restore = button('Restore content', 'submit');
        restore.value = 'restore';
        controls.append(restore);
      } else {
        return item;
      }
      form.append(noteLabel, controls);
      item.append(form);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const action = event.submitter?.value;
        const reviewNote = note.value.trim();
        if (task !== revision || !action || !reviewNote) return;
        const inputs = form.querySelectorAll('button, textarea');
        inputs.forEach((input) => { input.disabled = true; });
        try {
          await call(supabase, 'community_review_report', {
            p_report_id: record.id, p_action: action, p_note: reviewNote
          });
          if (task !== revision) return;
          await refresh('Moderation decision saved.');
          onChanged?.();
        } catch (error) {
          if (task !== revision) return;
          inputs.forEach((input) => { input.disabled = false; });
          setStatus(feedback, error.message, true);
        }
      });
      return item;
    }

    async function refresh(notice = '') {
      if (destroyed) return;
      const task = ++revision;
      list.replaceChildren();
      later.hidden = true;
      earlier.hidden = true;
      setStatus(feedback, 'Loading reports…');
      try {
        const reports = await call(supabase, 'community_list_moderation', {
          p_status: filter.value, p_offset: offset, p_limit: pageSize
        }) || [];
        if (task !== revision) return;
        if (!reports.length && offset) {
          offset = Math.max(0, offset - pageSize);
          await refresh(notice);
          return;
        }
        list.replaceChildren(...reports.map((record) => renderReport(record, task)));
        later.hidden = offset === 0;
        earlier.hidden = reports.length < pageSize;
        setStatus(feedback, notice || (reports.length ? '' : 'No reports in this queue.'));
      } catch (error) {
        if (task === revision) setStatus(feedback, error.message, true);
      }
    }

    filter.addEventListener('change', () => {
      offset = 0;
      refresh();
    });
    reload.addEventListener('click', () => refresh());
    earlier.addEventListener('click', () => {
      offset += pageSize;
      refresh();
    });
    later.addEventListener('click', () => {
      offset = Math.max(0, offset - pageSize);
      refresh();
    });
    refresh();
    return {
      refresh,
      destroy() {
        destroyed = true;
        revision++;
        contentFilter.destroy();
        root.replaceChildren();
      }
    };
  }

  window.RVACommunitySafety = Object.freeze({
    contact, getTerms, mountTerms, mountBlocks, mountModeration, renderMessageActions, renderPostActions
  });
})();
