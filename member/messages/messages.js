(() => {
  'use strict';

  const byId = name => document.getElementById(`messages-${name}`);
  const gate = byId('gate');
  const gateStatus = byId('gate-status');
  const signIn = byId('sign-in');
  const retry = byId('retry');
  const signOut = byId('sign-out');
  const workspace = byId('workspace');
  const count = byId('count');
  const list = byId('list');
  const listStatus = byId('list-status');
  const thread = byId('thread');
  const threadTitle = byId('thread-title');
  const threadStatus = byId('thread-status');
  const transcript = byId('transcript');
  const close = byId('close');
  const form = byId('form');
  const body = byId('body');
  const file = byId('file');
  const send = byId('send');
  const sendStatus = byId('send-status');
  const env = window.RVA_ENV;

  function showGate(message, { canSignIn = false, canRetry = false } = {}) {
    gate.hidden = false;
    gateStatus.textContent = message;
    signIn.hidden = !canSignIn;
    retry.hidden = !canRetry;
  }

  if (!env || !window.supabase) {
    showGate('Messages are currently unavailable. Please try again later.');
    return;
  }

  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const pageSize = 100;
  const maxMessageLength = 8000;
  const maxFileSize = 10 * 1024 * 1024;
  const attachmentTypes = new Set([
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav',
  ]);
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  let authRun = 0;
  let expectedUserId = null;
  let account = null;
  let opened = null;
  let signingOut = false;
  let pageSuspended = false;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function dateNode(value) {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.getTime())) return null;
    const time = element('time', dateFormat.format(date), 'message-date');
    time.dateTime = date.toISOString();
    return time;
  }

  function clearThread() {
    opened = null;
    thread.hidden = true;
    threadTitle.textContent = '';
    threadStatus.textContent = '';
    transcript.replaceChildren();
    form.reset();
    body.value = '';
    file.value = '';
    form.hidden = true;
    sendStatus.textContent = '';
  }

  function clearWorkspace() {
    account = null;
    clearThread();
    workspace.hidden = true;
    signOut.hidden = true;
    listStatus.textContent = '';
    list.replaceChildren();
    count.textContent = '';
    count.hidden = true;
  }

  function setListSelection() {
    for (const button of list.querySelectorAll('button')) {
      button.disabled = Boolean(opened?.sending);
      button.setAttribute('aria-expanded', String(button.dataset.conversationId === opened?.id));
    }
  }

  function renderConversations(rows) {
    const authorized = account;
    const activeButton = list.contains(document.activeElement) ? document.activeElement : null;
    const buttons = rows.map(row => {
      const button = element('button', null, 'message-conversation');
      button.type = 'button';
      button.dataset.conversationId = row.conversation_id;
      button.setAttribute('aria-controls', thread.id);
      const heading = element('span', null, 'message-conversation-heading');
      heading.append(element('strong', row.title || 'Your coach'));
      const unread = Number(row.unread_count) || 0;
      if (unread > 0) heading.append(element('span', `${unread} unread`, 'message-unread'));
      button.append(heading);
      if (row.last_message_preview) button.append(element('span', row.last_message_preview, 'message-preview'));
      const time = dateNode(row.last_message_at);
      if (time) button.append(time);
      button.addEventListener('click', () => {
        if (account === authorized) openConversation(row);
      });
      return button;
    });
    list.replaceChildren(...buttons.map(button => {
      const item = element('li');
      item.append(button);
      return item;
    }));
    const unread = rows.reduce((total, row) => total + (Number(row.unread_count) || 0), 0);
    count.textContent = unread ? `${unread} unread` : '';
    count.hidden = !unread;
    listStatus.textContent = rows.length ? '' : 'Your conversation will appear here when a coach is assigned to you.';
    setListSelection();
    if (activeButton) buttons.find(button => button.dataset.conversationId === activeButton.dataset.conversationId)?.focus();
  }

  async function loadConversations(authorized) {
    const run = ++authorized.listRun;
    const { data, error } = await client.from('my_client_coach_conversations')
      .select('conversation_id,title,last_message_at,last_message_preview,unread_count')
      .eq('conversation_type', 'coach_client')
      .eq('status', 'active')
      .order('last_message_at', { ascending: false, nullsFirst: false });
    if (account !== authorized || run !== authorized.listRun) return;
    if (error) throw error;
    const rows = data || [];
    if (opened && !rows.some(row => row.conversation_id === opened.id)) clearThread();
    renderConversations(rows);
  }

  async function authorize(run, expectedId) {
    if (run !== authRun) return;
    try {
      const user = await client.auth.getUser();
      if (run !== authRun) return;
      const userId = user.data?.user?.id;
      if (user.error || !userId || (expectedId && userId !== expectedId)) {
        showGate('Sign in to see your messages.', { canSignIn: true });
        return;
      }
      expectedUserId = userId;
      signOut.hidden = false;

      const paid = await client.rpc('member_paid_access_allowed');
      if (run !== authRun) return;
      if (paid.error) throw paid.error;
      if (paid.data !== true) {
        showGate('Messages are available when your member access is active.', { canSignIn: true });
        return;
      }

      const access = await client.from('client_access').select('contact_id')
        .eq('user_id', userId).eq('status', 'active').eq('needs_onboarding_claim', false).maybeSingle();
      if (run !== authRun) return;
      if (access.error) throw access.error;
      if (!access.data?.contact_id) {
        showGate('Messages are available when your member access is active.', { canSignIn: true });
        return;
      }

      account = { userId, contactId: access.data.contact_id, listRun: 0 };
      await loadConversations(account);
      if (run !== authRun) return;
      gate.hidden = true;
      workspace.hidden = false;
    } catch {
      if (run !== authRun) return;
      clearWorkspace();
      signOut.hidden = false;
      showGate('Messages could not be loaded. Please try again.', { canSignIn: true, canRetry: true });
    }
  }

  function checkAccess(userId) {
    const run = ++authRun;
    clearWorkspace();
    if (!userId) {
      showGate('Sign in to see your messages.', { canSignIn: true });
      return;
    }
    showGate('Checking your member access…');
    // Supabase holds its auth lock while invoking the session callback.
    setTimeout(() => authorize(run, userId), 0);
  }

  function updateComposer(selection) {
    const pendingAttachment = selection.pending?.saved;
    body.disabled = selection.sending || Boolean(pendingAttachment);
    file.disabled = selection.sending;
    send.disabled = selection.sending;
    close.disabled = selection.sending;
    send.textContent = pendingAttachment ? (file.files.length ? 'Retry Attachment' : 'Done') : 'Send Message';
    setListSelection();
  }

  async function loadMessages(selection, isCurrent) {
    const messages = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await client.from('member_messages')
        .select('id,sender_user_id,body,created_at')
        .eq('conversation_id', selection.id).is('deleted_at', null)
        .order('created_at').order('id').range(offset, offset + pageSize - 1);
      if (!isCurrent()) return [];
      if (error) throw error;
      const page = data || [];
      messages.push(...page);
      if (page.length < pageSize) return messages;
    }
  }

  function renderMessages(selection, messages) {
    const bubbles = new Map();
    const fragment = document.createDocumentFragment();
    for (const message of messages) {
      const mine = message.sender_user_id === selection.account.userId;
      const bubble = element('article', null, 'message-bubble');
      bubble.classList.toggle('is-mine', mine);
      bubble.append(element('span', mine ? 'You' : 'Coach', 'message-sender'));
      bubble.append(element('p', message.body));
      const time = dateNode(message.created_at);
      if (time) bubble.append(time);
      fragment.append(bubble);
      bubbles.set(message.id, bubble);
    }
    transcript.replaceChildren(fragment);
    return bubbles;
  }

  async function renderAttachments(bubbles, isCurrent) {
    const ids = [...bubbles.keys()];
    for (let offset = 0; offset < ids.length; offset += pageSize) {
      const { data, error } = await client.from('my_message_attachments')
        .select('message_id,storage_path,original_filename').in('message_id', ids.slice(offset, offset + pageSize));
      if (!isCurrent()) return;
      if (error) throw error;
      const groupedLinks = new Map();
      for (const attachment of data || []) {
        const bubble = bubbles.get(attachment.message_id);
        if (!bubble) continue;
        const signed = await client.storage.from('member-message-attachments').createSignedUrl(attachment.storage_path, 900);
        if (!isCurrent()) return;
        if (signed.error || !signed.data?.signedUrl) continue;
        const url = new URL(signed.data.signedUrl, env.supabaseUrl);
        if (url.origin !== env.supabaseUrl) continue;

        const link = element('a', attachment.original_filename || 'Attachment');
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        let links = groupedLinks.get(bubble);
        if (!links) {
          links = element('div', null, 'message-attachments');
          groupedLinks.set(bubble, links);
          bubble.append(links);
        }
        links.append(link);
      }
    }
  }

  async function refreshThread(selection) {
    const run = ++selection.threadRun;
    const isCurrent = () => selection === opened && selection.threadRun === run;
    let messages;
    try {
      messages = await loadMessages(selection, isCurrent);
    } catch {
      if (isCurrent()) {
        transcript.replaceChildren();
        form.hidden = true;
        threadStatus.textContent = 'This conversation could not be loaded. Open it again to retry.';
      }
      return;
    }
    if (!isCurrent()) return;

    const bubbles = renderMessages(selection, messages);
    threadStatus.textContent = messages.length ? '' : 'No messages yet. Send a message to start the conversation.';
    transcript.scrollTop = transcript.scrollHeight;

    const loadAttachments = renderAttachments(bubbles, isCurrent).catch(() => {
      if (isCurrent()) threadStatus.textContent = 'Some attachments could not be loaded.';
    });
    try {
      const read = await client.rpc('mark_my_conversation_read', {
        p_conversation_id: selection.id,
        p_message_id: messages.at(-1)?.id ?? null,
      });
      if (!isCurrent()) return;
      if (read.error) throw read.error;
      if (read.data !== true) {
        checkAccess(selection.account.userId);
        return;
      }
      await loadConversations(selection.account);
    } catch {
      if (isCurrent()) threadStatus.textContent = 'The unread status could not be refreshed.';
    }
    if (isCurrent()) form.hidden = false;
    await loadAttachments;
    if (isCurrent()) transcript.scrollTop = transcript.scrollHeight;
  }

  function openConversation(row) {
    if (!account || opened?.sending) return;
    if (opened?.id === row.conversation_id && !form.hidden) {
      threadTitle.focus();
      return;
    }
    clearThread();
    const selection = { id: row.conversation_id, account, threadRun: 0, sending: false, pending: null };
    opened = selection;
    threadTitle.textContent = row.title || 'Your coach';
    thread.hidden = false;
    threadStatus.textContent = 'Loading messages…';
    updateComposer(selection);
    threadTitle.focus();
    void refreshThread(selection);
  }

  async function saveMessage(selection, pending) {
    const { userId, contactId } = selection.account;
    const { error } = await client.from('member_messages').insert({
      id: pending.messageId,
      conversation_id: selection.id,
      sender_user_id: userId,
      sender_contact_id: contactId,
      body: pending.body,
      message_type: 'text',
    });
    if (selection !== opened || !error) return;
    if (error.code !== '23505') throw error;

    const existing = await client.from('member_messages').select('id,conversation_id,sender_user_id,body')
      .eq('id', pending.messageId).eq('conversation_id', selection.id)
      .eq('sender_user_id', userId).is('deleted_at', null).maybeSingle();
    const row = existing.data;
    if (existing.error || row?.id !== pending.messageId || row.conversation_id !== selection.id ||
        row.sender_user_id !== userId || row.body !== pending.body) throw error;
  }

  async function uploadAttachment(selection, pending) {
    const payload = new FormData();
    payload.append('request_id', pending.attachmentId);
    payload.append('conversation_id', selection.id);
    payload.append('message_id', pending.messageId);
    payload.append('file', pending.file);
    const { data, error } = await client.functions.invoke('member-message-attachment-upload', { body: payload });
    if (error || data?.ok !== true) throw Error('Attachment could not be saved.');
  }

  async function sendMessage(event) {
    event.preventDefault();
    const selection = opened;
    if (!selection || selection.sending || form.hidden) return;
    const message = body.value.trim();
    if (!message || message.length > maxMessageLength) {
      sendStatus.textContent = 'Enter a message of 1 to 8,000 characters.';
      body.focus();
      return;
    }
    const attachment = file.files[0] || null;
    if (attachment && (!attachment.size || attachment.size > maxFileSize || !attachmentTypes.has(attachment.type))) {
      sendStatus.textContent = 'Choose a supported file up to 10 MB.';
      file.focus();
      return;
    }

    if (selection.pending?.body !== message) {
      selection.pending = { messageId: crypto.randomUUID(), body: message, saved: false };
    }
    const pending = selection.pending;
    if (pending.file !== attachment) {
      pending.file = attachment;
      pending.attachmentId = attachment ? crypto.randomUUID() : null;
    }

    selection.sending = true;
    updateComposer(selection);
    sendStatus.textContent = pending.saved ? 'Uploading attachment…' : 'Sending…';
    try {
      if (!pending.saved) await saveMessage(selection, pending);
      if (selection !== opened) return;
      pending.saved = true;
      if (attachment) {
        sendStatus.textContent = 'Uploading attachment…';
        await uploadAttachment(selection, pending);
      }
      if (selection !== opened) return;
      selection.pending = null;
      form.reset();
      sendStatus.textContent = 'Message sent.';
      await refreshThread(selection);
    } catch {
      if (selection !== opened) return;
      sendStatus.textContent = pending.saved
        ? 'Message sent. The attachment could not be confirmed. Retry the attachment.'
        : 'The message could not be confirmed. Try sending it again.';
      if (pending.saved) await refreshThread(selection);
    } finally {
      if (selection === opened) {
        selection.sending = false;
        updateComposer(selection);
        if (sendStatus.textContent === 'Message sent.' && !form.hidden) body.focus();
      }
    }
  }

  form.addEventListener('submit', sendMessage);
  file.addEventListener('change', () => { if (opened) updateComposer(opened); });
  close.addEventListener('click', () => {
    const id = opened?.id;
    if (!id || opened.sending) return;
    clearThread();
    setListSelection();
    [...list.querySelectorAll('button')].find(button => button.dataset.conversationId === id)?.focus();
  });
  retry.addEventListener('click', () => checkAccess(expectedUserId));
  signOut.addEventListener('click', async () => {
    signingOut = true;
    expectedUserId = null;
    ++authRun;
    clearWorkspace();
    showGate('Signing out…');
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      showGate('Signed out.', { canSignIn: true });
    } catch {
      showGate('Sign-out could not be completed. Close this tab and retry.');
    } finally {
      signingOut = false;
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    if (signingOut || pageSuspended) return;
    const userId = session?.user?.id ?? null;
    if (event === 'INITIAL_SESSION' || event === 'SIGNED_OUT' || userId !== expectedUserId) {
      expectedUserId = userId;
      checkAccess(userId);
    }
  });

  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    pageSuspended = true;
    expectedUserId = null;
    ++authRun;
    clearWorkspace();
    showGate('Checking your member access…');
  });
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    pageSuspended = false;
    const run = ++authRun;
    void authorize(run);
  });
})();
