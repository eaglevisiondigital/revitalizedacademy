(() => {
  'use strict';

  const kindNames = {
    care: 'Care team',
    peer: 'Member',
    household: 'Household',
    group_chat: 'Group chat',
    discussion: 'Discussion'
  };
  const roleNames = {
    staff: 'Staff',
    coach: 'Coach',
    advocate: 'Health Advocate',
    health_advocate: 'Health Advocate',
    client: 'Client'
  };
  const postingErrors = new Set([
    'Community posting is paused.',
    'Accept the Community terms before posting.',
    'Please revise your message to meet the Community rules.'
  ]);

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text) {
    const node = element('button', text);
    node.type = 'button';
    return node;
  }

  function status() {
    const node = element('p', '', 'rva-messages-status');
    node.setAttribute('role', 'status');
    return node;
  }

  function mount(root, options) {
    const {
      supabase, viewerId, conversationId, conversationKinds = ['care'], showRecipients = true,
      fixedConversation = false, readOnly = false
    } = options;
    const safety = options.safety || window.RVACommunitySafety;
    const kinds = new Set(conversationKinds);
    const drafts = new Map();
    const sending = new Set();
    let threads = [];
    let selectedId = null;
    let messages = [];
    let threadRequest = 0;
    let listRequest = 0;
    let recipientRequest = 0;
    let selectionRequest = 0;
    let destroyed = false;
    let loadedThreads = false;
    let starting = false;

    async function rpc(name, parameters) {
      const { data, error } = await supabase.rpc(name, parameters);
      if (error) throw error;
      return data;
    }

    const workspace = element('div', '', 'rva-messages');
    const menu = element('section', '', 'rva-messages-menu');
    menu.setAttribute('aria-label', 'Conversations');
    const menuTitle = element('h2', 'Conversations');
    const refreshButton = button('Refresh');
    const listStatus = status();
    const list = element('ul', '', 'rva-messages-list');
    const openForm = element('form', '', 'rva-messages-open');
    const recipientLabel = element('label', 'Start a conversation');
    const recipientSelect = element('select');
    recipientSelect.required = true;
    recipientLabel.append(recipientSelect);
    const startButton = button('Open conversation');
    startButton.type = 'submit';
    const startStatus = status();
    openForm.append(recipientLabel, startButton, startStatus);
    menu.append(menuTitle, refreshButton, listStatus);
    if (showRecipients && kinds.has('care')) menu.append(openForm);
    menu.append(list);

    const thread = element('section', '', 'rva-messages-thread');
    thread.setAttribute('aria-label', 'Conversation');
    const threadTitle = element('h2', 'Choose a conversation');
    threadTitle.tabIndex = -1;
    const threadStatus = status();
    const historyButton = button('Load earlier messages');
    const history = element('ol', '', 'rva-messages-history');
    history.setAttribute('aria-label', 'Messages');
    const sendForm = element('form', '', 'rva-messages-send');
    const draftLabel = element('label', 'Message');
    const draftInput = element('textarea');
    draftInput.rows = 3;
    draftInput.maxLength = 4000;
    draftInput.required = true;
    draftLabel.append(draftInput);
    const sendButton = button('Send message');
    sendButton.type = 'submit';
    const sendStatus = status();
    sendForm.append(draftLabel, sendButton, sendStatus);
    historyButton.hidden = true;
    sendForm.hidden = true;
    thread.append(threadTitle, threadStatus, historyButton, history);
    thread.append(readOnly ? element('p', 'Community posting is paused.') : sendForm);
    workspace.append(menu, thread);
    root.replaceChildren(workspace);
    const visibleThread = () => threads.find(row => row.id === selectedId);

    function renderThreads() {
      list.replaceChildren();
      for (const row of threads) {
        const li = element('li');
        const title = row.title || kindNames[row.kind] || 'Conversation';
        const choice = button(title);
        if (row.id === selectedId) choice.setAttribute('aria-current', 'true');
        const names = Array.isArray(row.participant_names) && row.participant_names.filter(name => name !== title).join(', ');
        if (names) choice.append(element('span', names));
        const unread = Number(row.unread_count) || 0;
        if (unread) choice.append(element('span', `${unread} unread`, 'rva-messages-unread'));
        if (row.last_message) choice.append(element('span', row.last_message, 'rva-messages-preview'));
        choice.addEventListener('click', () => openConversation(row.id));
        li.append(choice);
        list.append(li);
      }
    }

    function resetThread() {
      threadRequest++;
      selectedId = null;
      messages = [];
      threadTitle.textContent = 'Choose a conversation';
      threadStatus.textContent = '';
      sendStatus.textContent = '';
      history.replaceChildren();
      historyButton.hidden = true;
      sendForm.hidden = true;
      draftInput.value = '';
    }

    async function loadThreads() {
      const request = ++listRequest;
      try {
        const rows = await rpc('community_list_threads');
        if (destroyed || request !== listRequest) return false;
        loadedThreads = true;
        threads = (rows || []).filter(row => kinds.has(row.kind) && (!fixedConversation || row.id === conversationId));
        if (selectedId && !visibleThread()) {
          drafts.delete(selectedId);
          resetThread();
          threadStatus.textContent = 'This conversation is no longer available.';
        }
        renderThreads();
        listStatus.textContent = threads.length ? '' : 'No conversations yet.';
        return true;
      } catch {
        if (destroyed || request !== listRequest) return false;
        loadedThreads = false;
        threads = [];
        resetThread();
        renderThreads();
        listStatus.textContent = 'Conversations could not be loaded. Try refreshing.';
        return false;
      }
    }

    async function loadRecipients() {
      if (!openForm.isConnected) return;
      const request = ++recipientRequest;
      const emptyOption = element('option', 'Choose a person');
      emptyOption.value = '';
      try {
        const rows = await rpc('community_care_recipients');
        if (destroyed || request !== recipientRequest) return;
        const previous = recipientSelect.value;
        recipientSelect.replaceChildren(emptyOption);
        for (const row of rows || []) {
          const role = roleNames[row.role];
          const option = element('option', [row.display_name, role].filter(Boolean).join(' · '));
          option.value = row.user_id;
          recipientSelect.append(option);
        }
        if ([...recipientSelect.options].some(option => option.value === previous)) recipientSelect.value = previous;
        recipientSelect.disabled = recipientSelect.options.length === 1;
        startButton.disabled = starting || recipientSelect.disabled;
        startStatus.textContent = recipientSelect.disabled ? 'No care-team contacts are available.' : '';
      } catch {
        if (destroyed || request !== recipientRequest) return;
        recipientSelect.replaceChildren(emptyOption);
        recipientSelect.disabled = true;
        startButton.disabled = true;
        startStatus.textContent = 'Care-team contacts could not be loaded. Try refreshing.';
      }
    }

    function renderHistory() {
      const conversation = visibleThread();
      history.replaceChildren();
      for (const message of messages) {
        const own = message.sender_id === viewerId;
        const entry = element('li', '', `rva-message${own ? ' rva-message-own' : ''}`);
        const meta = element('p', '', 'rva-message-meta');
        meta.append(element('strong', own ? 'You' : message.sender_name || 'Conversation participant'));
        if (message.created_at) {
          const date = new Date(message.created_at);
          const time = element('time', date.toLocaleString());
          time.dateTime = message.created_at;
          meta.append(time);
        }
        entry.append(meta, element('p', message.body, 'rva-message-body'));
        if (!own && safety?.renderMessageActions) {
          const actions = safety.renderMessageActions({ message, conversation, supabase, viewerId, onChanged: refresh });
          if (actions) entry.append(actions);
        }
        history.append(entry);
      }
    }

    async function readConversation(id, { earlier = false } = {}) {
      const request = ++threadRequest;
      const isCurrent = () => !destroyed && request === threadRequest && selectedId === id;
      const before = earlier ? messages[0]?.id : null;
      if (earlier && !before) return;
      historyButton.disabled = true;
      threadStatus.textContent = earlier ? 'Loading earlier messages…' : 'Loading messages…';
      let page;
      try {
        page = await rpc('community_list_messages', {
          p_conversation_id: id, p_before_message_id: before, p_limit: 50
        }) || [];
      } catch {
        if (!isCurrent()) return;
        if (earlier) {
          historyButton.disabled = false;
          threadStatus.textContent = 'Earlier messages could not be loaded.';
        } else {
          messages = [];
          history.replaceChildren();
          historyButton.hidden = true;
          sendForm.hidden = true;
          draftInput.value = '';
          threadStatus.textContent = 'Messages could not be loaded. Try refreshing.';
        }
        return;
      }
      if (!isCurrent()) return;
      messages = earlier ? [...page.slice().reverse(), ...messages] : page.slice().reverse();
      renderHistory();
      historyButton.hidden = page.length < 50;
      historyButton.disabled = false;
      sendForm.hidden = false;
      sendButton.disabled = draftInput.disabled = sending.has(id);
      threadStatus.textContent = messages.length ? '' : 'No messages yet.';
      if (earlier || !page.length) return;
      try {
        await rpc('community_mark_read', { p_conversation_id: id, p_message_id: page[0].id });
        if (isCurrent()) await loadThreads();
      } catch {
        if (isCurrent()) threadStatus.textContent = 'The unread status could not be updated. Try refreshing.';
      }
    }

    async function openConversation(id, { focus = true } = {}) {
      if (destroyed) return;
      const request = ++selectionRequest;
      if (!threads.some(row => row.id === id)) await loadThreads();
      if (destroyed || request !== selectionRequest) return;
      const row = threads.find(item => item.id === id);
      if (!row) {
        if (loadedThreads) threadStatus.textContent = 'This conversation is unavailable.';
        return;
      }
      resetThread();
      selectedId = id;
      threadTitle.textContent = row.title || kindNames[row.kind] || 'Conversation';
      draftInput.value = drafts.get(id)?.body || '';
      renderThreads();
      if (focus) threadTitle.focus();
      await readConversation(id);
    }

    async function refresh() {
      if (destroyed) return;
      refreshButton.disabled = true;
      try {
        const [updated] = await Promise.all([loadThreads(), loadRecipients()]);
        if (updated && selectedId) await readConversation(selectedId);
      } finally {
        refreshButton.disabled = false;
      }
    }

    refreshButton.addEventListener('click', refresh);
    historyButton.addEventListener('click', () => readConversation(selectedId, { earlier: true }));
    openForm.addEventListener('submit', async event => {
      event.preventDefault();
      if (starting || !recipientSelect.value) return;
      starting = true;
      startButton.disabled = true;
      startStatus.textContent = 'Opening conversation…';
      try {
        const id = await rpc('community_open_care', { p_recipient_id: recipientSelect.value });
        if (destroyed) return;
        startStatus.textContent = '';
        await openConversation(id);
        if (selectedId === id) draftInput.focus();
      } catch {
        if (!destroyed) startStatus.textContent = 'This care-team conversation could not be opened.';
      } finally {
        starting = false;
        startButton.disabled = recipientSelect.disabled;
      }
    });

    draftInput.addEventListener('input', () => {
      if (!selectedId) return;
      const prior = drafts.get(selectedId);
      const requestId = prior?.body.trim() === draftInput.value.trim() ? prior.requestId : undefined;
      drafts.set(selectedId, { body: draftInput.value, requestId });
    });

    sendForm.addEventListener('submit', async event => {
      event.preventDefault();
      const id = selectedId;
      const body = draftInput.value.trim();
      if (!id || !body || sending.has(id)) return;
      const prior = drafts.get(id);
      const requestId = (prior?.body.trim() === body && prior.requestId) || window.crypto.randomUUID();
      drafts.set(id, { body: draftInput.value, requestId });
      sending.add(id);
      sendButton.disabled = draftInput.disabled = true;
      sendStatus.textContent = 'Sending…';
      try {
        await rpc('community_send', { p_conversation_id: id, p_body: body, p_request_id: requestId });
        drafts.delete(id);
        if (destroyed) return;
        if (selectedId === id) {
          draftInput.value = '';
          sendStatus.textContent = 'Message sent.';
          await readConversation(id);
        } else {
          await loadThreads();
        }
      } catch (error) {
        if (!destroyed && selectedId === id) {
          sendStatus.textContent = postingErrors.has(error?.message)
            ? error.message : 'Message could not be sent. Try again.';
        }
      } finally {
        sending.delete(id);
        if (!destroyed && selectedId === id) {
          sendButton.disabled = draftInput.disabled = false;
          if (!sendForm.hidden) draftInput.focus();
        }
      }
    });

    listStatus.textContent = 'Loading conversations…';
    recipientSelect.disabled = startButton.disabled = true;
    refresh().then(() => {
      if (conversationId && !selectedId) return openConversation(conversationId, { focus: false });
    });
    return {
      refresh,
      openConversation,
      destroy() {
        destroyed = true;
        drafts.clear();
        threads = [];
        messages = [];
        draftInput.value = '';
        workspace.remove();
      }
    };
  }

  window.RVACommunityMessages = Object.freeze({ mount });
})();
