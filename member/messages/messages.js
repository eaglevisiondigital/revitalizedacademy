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
  const sendLabel = byId('send-label');
  const attachmentName = byId('attachment-name');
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
  const controls = window.RVAMessageControls.mount(client, byId, env.environment);
  const pageSize = 100;
  const maxMessageLength = 8000;
  const maxFileSize = 10 * 1024 * 1024;
  const attachmentTypes = new Set([
    'application/pdf', 'image/jpeg', 'image/png', 'image/webp',
    'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav',
  ]);
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
  let authRun = 0;
  let expectedUserId = null;
  let account = null;
  let opened = null;
  let signingOut = false;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function dateNode(value, formatter = dateFormat) {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.getTime())) return null;
    const time = element('time', formatter.format(date), 'message-date');
    time.dateTime = date.toISOString();
    return time;
  }

  function clearThread() {
    opened = null;
    controls.clearThread();
    thread.hidden = true;
    threadTitle.textContent = '';
    threadStatus.textContent = '';
    transcript.replaceChildren();
    form.reset();
    body.value = '';
    file.value = '';
    attachmentName.textContent = '';
    form.hidden = true;
    sendStatus.textContent = '';
  }

  function clearWorkspace() {
    account = null;
    clearThread();
    controls.reset();
    workspace.hidden = true;
    signOut.hidden = true;
    listStatus.textContent = '';
    list.replaceChildren();
    byId('tasks').replaceChildren();
    byId('work').hidden = true;
    byId('task-status').textContent = '';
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
    const selected = document.activeElement?.closest('#messages-list li')?.querySelector('button');
    const items = rows.map(row => {
      const item = element('li', null, 'message-summary');
      const button = element('button', null, 'message-conversation');
      button.type = 'button';
      button.dataset.conversationId = row.conversation_id;
      button.setAttribute('aria-controls', thread.id);
      const heading = element('span', null, 'message-conversation-heading');
      heading.append(element('strong', row.title || 'Your coach'));
      const unread = Number(row.unread_count) || 0;
      if (unread > 0) heading.append(element('span', `${unread} unread`, 'message-unread'));
      button.append(heading);
      item.append(button);
      // Links must be siblings of the button that opens the conversation.
      if (row.last_message_preview) {
        const preview = element('span', null, 'message-preview');
        if (authorized.migrated) preview.append(window.RVAMessageExcerpt(row.last_message_preview));
        else void window.RVAMessagePreview(preview, row, client);
        item.append(preview);
      }
      const time = dateNode(row.last_message_at);
      if (time) item.append(time);
      item.addEventListener('click', event => {
        if (!event.target.closest('a') && !button.disabled && account === authorized) openConversation(row);
      });
      return item;
    });
    list.replaceChildren(...items);
    const unread = rows.reduce((total, row) => total + (Number(row.unread_count) || 0), 0);
    count.textContent = unread ? `${unread} unread` : '';
    count.hidden = !unread;
    listStatus.textContent = rows.length ? '' : 'Your conversation will appear here when a coach is assigned to you.';
    setListSelection();
    if (selected) {
      const id = selected.dataset.conversationId;
      Array.from(list.querySelectorAll('button')).find(button => button.dataset.conversationId === id)?.focus();
    }
  }

  async function loadTasks(authorized) {
    const { data, error } = await client.rpc('my_work_desk_tasks');
    if (authorized !== account) return;
    const taskStatus = byId('task-status');
    byId('work').hidden = !error && !data?.length && !taskStatus.textContent;
    if (error) {
      taskStatus.textContent = 'Tasks could not be loaded. Refresh to try again.';
      return;
    }
    const entries = data.map(task => {
      const item = element('li');
      const text = element('div');
      text.append(element('strong', task.title));
      const due = dateNode(task.due_at);
      if (due) text.append(' · Due ', due);
      const button = element('button', 'Complete', 'messages-button');
      button.type = 'button';
      button.addEventListener('click', async () => {
        if (account !== authorized || button.disabled) return;
        button.disabled = true;
        const result = await client.rpc('complete_my_work_desk_task', { p_id: task.id });
        if (account !== authorized) return;
        if (result.error || result.data !== true) {
          button.disabled = false;
          taskStatus.textContent = 'This task could not be completed. Refresh to check its status.';
          return;
        }
        taskStatus.textContent = 'Completed · ' + task.title;
        await loadTasks(authorized);
      });
      item.append(text, button);
      return item;
    });
    byId('tasks').replaceChildren(...entries);
  }

  function renderMigrationConversation(latest) {
    // The migration RPC exposes only the signed-in client's current coach.
    // It marks messages read, so fetch the transcript only when opened.
    renderConversations([{
      conversation_id: 'current-coach',
      title: 'Your coach',
      last_message_at: latest?.created_at,
      last_message_preview: latest?.body,
    }]);
  }

  async function loadConversations(authorized) {
    if (authorized.migrated) {
      renderMigrationConversation(authorized.latest);
      return;
    }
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

  async function loadOwnPhoto(authorized, run) {
    const uploadedPhoto = await window.RVAProfilePhoto?.getOwn(client);
    if (!uploadedPhoto || account !== authorized || run !== authRun) return;
    authorized.profile.uploaded_photo_url = uploadedPhoto;
    controls.setProfile(authorized.profile);
  }

  async function authorize(run, userId) {
    if (run !== authRun) return;
    try {
      const user = await client.auth.getUser();
      if (run !== authRun) return;
      if (user.error || user.data?.user?.id !== userId) {
        showGate('Sign in to see your messages.', { canSignIn: true });
        return;
      }
      signOut.hidden = false;
      const paid = await client.rpc('member_paid_access_allowed');
      if (run !== authRun) return;
      if (paid.error) throw paid.error;
      const migrated = paid.data !== true;
      const access = migrated
        ? await client.rpc('get_my_client_migration_access')
        : await client.from('client_access').select('contact_id,membership_id')
            .eq('user_id', userId).eq('status', 'active').eq('needs_onboarding_claim', false).maybeSingle();
      if (run !== authRun) return;
      if (access.error) throw access.error;
      if (!access.data?.contact_id) {
        showGate('Messages are available when your member access is active.', { canSignIn: true });
        return;
      }

      const metadata = user.data.user.app_metadata;
      const profile = { portrait_url: metadata?.member_profile_portrait };
      controls.setProfile(profile);
      account = {
        userId, contactId: access.data.contact_id, membershipId: access.data.membership_id, listRun: 0,
        profile, migrated,
      };
      file.closest('label').hidden = migrated;
      void loadOwnPhoto(account, run).catch(() => {});
      await loadConversations(account);
      if (run !== authRun) return;
      gate.hidden = true;
      workspace.hidden = false;
      controls.setMember(account);
      void loadTasks(account);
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
    file.disabled = selection.sending || selection.account.migrated;
    send.disabled = selection.sending;
    close.disabled = selection.sending;
    sendLabel.textContent = pendingAttachment ? (file.files.length ? 'Retry Attachment' : 'Done') : 'Send Message';
    send.classList.toggle('messages-send-retry', Boolean(pendingAttachment));
    sendLabel.classList.toggle('messages-visually-hidden', !pendingAttachment);
    attachmentName.textContent = file.files[0]?.name || '';
    setListSelection();
  }

  async function migrationHistory(selection, isCurrent) {
    const messages = [];
    let cursor = {};
    while (isCurrent()) {
      const { data, error } = await client.rpc('get_my_client_migration_messages', cursor);
      if (!isCurrent()) return [];
      if (error) throw error;
      if (!data?.conversation_available) {
        clearThread();
        renderConversations([]);
        return [];
      }
      const page = data.messages;
      messages.unshift(...page);
      if (!data.has_older) break;
      const first = page[0];
      if (!first?.id || !first.created_at || cursor.p_before_id === first.id) throw Error('Invalid cursor');
      cursor = { p_before_id: first.id, p_before_at: first.created_at };
    }
    if (isCurrent()) {
      selection.account.latest = messages.at(-1);
      renderMigrationConversation(selection.account.latest);
    }
    return messages;
  }

  async function loadMessages(selection, isCurrent) {
    if (selection.account.migrated) return migrationHistory(selection, isCurrent);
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
    const portraits = [];
    const fragment = document.createDocumentFragment();
    const today = dayFormat.format(new Date());
    let lastDay;
    for (const message of messages) {
      const mine = selection.account.migrated
        ? message.is_mine === true
        : message.sender_user_id === selection.account.userId;
      const time = dateNode(message.created_at, timeFormat);
      if (time) {
        const day = dayFormat.format(new Date(message.created_at));
        if (day !== lastDay) fragment.append(element('span', day === today ? 'Today' : day, 'message-day'));
        lastDay = day;
      }
      const row = element('article', null, 'message-row');
      row.classList.toggle('is-mine', mine);
      const content = element('div', null, 'message-content');
      const portrait = controls.avatar(mine ? selection.account.profile : { portrait_url: message.sender_portrait_url });
      portraits.push({ userId: message.sender_user_id, picture: portrait });
      const bubble = element('article', null, 'message-bubble');
      bubble.append(element('span', mine ? 'You' : message.sender_display_name || 'Coach', 'messages-visually-hidden'));
      const paragraph = element('p');
      paragraph.append(window.RVAMessageText(message.body));
      bubble.append(paragraph);
      content.append(bubble);
      if (time) content.append(time);
      row.append(portrait, content);
      fragment.append(row);
      bubbles.set(message.id, bubble);
    }
    transcript.replaceChildren(fragment);
    return { bubbles, portraits };
  }

  async function refreshPeople(selection, portraits, isCurrent) {
    const ids = [...new Set(portraits.map(portrait => portrait.userId))].slice(-pageSize);
    const { data, error } = await client.rpc('get_my_client_coach_message_people', {
      p_conversation_id: selection.id, p_sender_ids: ids,
    });
    if (error || !isCurrent()) return;
    const people = data || [];
    const coachName = controls.showPeople(people, portraits);
    if (coachName) threadTitle.textContent = coachName;
    const peerIds = people.filter(person => person.user_id !== selection.account.userId)
      .map(person => person.user_id);
    if (!peerIds.length || !window.RVAProfilePhoto) return;
    const uploadedPhotos = await window.RVAProfilePhoto.getVisible(client, peerIds);
    if (isCurrent() && uploadedPhotos.size) controls.showPeople(people, portraits, uploadedPhotos);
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

    const { bubbles, portraits } = renderMessages(selection, messages);
    threadStatus.textContent = messages.length ? '' : 'No messages yet. Send a message to start the conversation.';
    transcript.scrollTop = transcript.scrollHeight;
    if (selection.account.migrated) {
      form.hidden = false;
      return;
    }
    void refreshPeople(selection, portraits, isCurrent).catch(() => {});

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
      void refreshThread(opened);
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
    if (selection.account.migrated) {
      const { data, error } = await client.rpc('send_my_client_migration_message', {
        p_request_id: pending.messageId, p_body: pending.body,
      });
      if (error || data !== pending.messageId) throw Error('Message could not be confirmed');
      return;
    }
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
    const attachment = selection.account.migrated ? null : file.files[0] || null;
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

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !account || opened?.sending) return;
    if (opened) void refreshThread(opened);
    else void loadConversations(account).catch(() => {
      if (account) listStatus.textContent = 'Conversations could not be refreshed.';
    });
    void loadTasks(account);
  });
  form.addEventListener('submit', sendMessage);
  file.addEventListener('change', () => { if (opened) updateComposer(opened); });
  function closeConversation() {
    const id = opened?.id;
    if (!id || opened.sending) return;
    clearThread();
    setListSelection();
    [...list.querySelectorAll('button')].find(button => button.dataset.conversationId === id)?.focus();
  }
  close.addEventListener('click', closeConversation);
  byId('header-back').addEventListener('click', event => {
    if (!opened) return;
    event.preventDefault();
    closeConversation();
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
    if (signingOut) return;
    const userId = session?.user?.id ?? null;
    if (event === 'INITIAL_SESSION' || event === 'SIGNED_OUT' || userId !== expectedUserId) {
      expectedUserId = userId;
      checkAccess(userId);
    }
  });
})();
