(() => {
  'use strict';

  const groupLabels = { group_chat: 'Group chat', discussion: 'Discussion group' };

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

  function field(label, input) {
    const node = element('label', label);
    node.append(input);
    return node;
  }

  function addOption(select, label, value) {
    const option = element('option', label);
    option.value = value;
    select.append(option);
  }

  async function call(supabase, name, params) {
    const { data, error } = await supabase.rpc(name, params);
    if (error) throw new Error(error.message || 'The request could not be completed.');
    return data;
  }

  function mount(root, {
    supabase, viewerId, messages = window.RVACommunityMessages, safety = window.RVACommunitySafety,
    canCreateGroups = false, showTerms = true, showChat = true, readOnly = false,
    onTermsAccepted, onBlocksChanged, onOpenChat
  }) {
    let destroyed = false;
    let revision = 0;
    let selection = null;
    let activeChat = null;
    let groups = [];
    let termsAccepted = false;
    const openReplies = new Set();
    const openManagement = new Set();
    const termsRoot = element('div');
    const blockRoot = element('div');
    const nav = element('nav', '', 'rva-community-group-list');
    nav.setAttribute('aria-label', 'Your groups and invitations');
    const detail = element('section', '', 'rva-community-group-detail');
    const layout = element('div', '', 'rva-community-layout');
    layout.append(nav, detail);
    const feedback = element('p', '', 'rva-community-status');
    feedback.setAttribute('role', 'status');
    const controls = element('div', '', 'rva-community-controls');
    const reload = button('Refresh Community');
    controls.append(reload);
    root.classList.add('rva-community-groups');
    root.replaceChildren(element('h2', 'Community'), safety.contact());
    if (showTerms) root.append(termsRoot);
    root.append(blockRoot, controls, feedback, layout);

    const terms = showTerms && safety.mountTerms(termsRoot, {
      supabase,
      showContact: false,
      onAccepted() {
        refresh();
        onTermsAccepted?.();
      }
    });
    const blocks = safety.mountBlocks(blockRoot, {
      supabase,
      onChanged() {
        refresh();
        onBlocksChanged?.();
      }
    });

    function setStatus(copy, error = false) {
      feedback.textContent = copy;
      feedback.classList.toggle('rva-community-error', error);
    }

    function stopChat() {
      activeChat?.destroy();
      activeChat = null;
    }

    function choose(group) {
      selection = group.id;
      setStatus('');
      refreshDetail();
      renderNavigation();
    }

    function renderNavigation() {
      const sections = [
        ['active', 'Your groups', 'You have no groups.'],
        ['pending', 'Invitations', 'You have no pending invitations.']
      ];
      nav.replaceChildren();
      for (const [membership, heading, empty] of sections) {
        const items = groups.filter((group) => group.membership_status === membership);
        nav.append(element('h3', heading));
        if (!items.length) nav.append(element('p', empty));
        for (const group of items) {
          const item = button(group.title);
          item.setAttribute('aria-current', group.id === selection ? 'true' : 'false');
          item.addEventListener('click', () => choose(group));
          nav.append(item);
        }
      }
    }

    async function doAction(control, task, request, result) {
      if (control.disabled || task !== revision) return;
      control.disabled = true;
      setStatus('');
      try {
        const data = await request();
        if (task === revision) await result(data);
      } catch (error) {
        if (task !== revision) return;
        setStatus(error.message, true);
      } finally {
        control.disabled = false;
      }
    }

    function membershipAction(group, action, label, task) {
      const control = button(label);
      control.addEventListener('click', () => doAction(control, task, () =>
        call(supabase, 'community_update_group_membership', { p_group_id: group.id, p_action: action }),
      () => refresh()));
      return control;
    }

    function renderCreateForm() {
      const disclosure = element('details');
      disclosure.append(element('summary', 'Create a group'));
      const form = element('form', '', 'rva-community-action-form');
      const name = element('input');
      name.type = 'text';
      name.required = true;
      name.maxLength = 100;
      const kind = element('select');
      for (const [value, label] of Object.entries(groupLabels)) addOption(kind, label, value);
      const save = button('Create group', 'submit');
      form.append(field('Group name', name), field('Group type', kind), save);
      disclosure.append(form);
      controls.append(disclosure);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const title = name.value.trim();
        if (!title) return;
        doAction(save, revision, () => call(supabase, 'community_create_group', {
          p_title: title, p_kind: kind.value, p_member_ids: []
        }), async (conversationId) => {
          form.reset();
          disclosure.open = false;
          await refresh(conversationId);
        });
      });
    }

    async function renderManagement(group, task, target) {
      const [recipients, memberships] = await Promise.all([
        call(supabase, 'community_group_recipients'),
        call(supabase, 'community_list_group_members', { p_group_id: group.id })
      ]);
      if (task !== revision) return;
      const panel = element('details', '', 'rva-community-manage');
      panel.append(element('summary', 'Manage members'));
      panel.open = openManagement.has(group.id);
      panel.addEventListener('toggle', () => {
        if (panel.open) openManagement.add(group.id);
        else openManagement.delete(group.id);
      });
      const list = element('ul', '', 'rva-community-action-list');
      for (const partner of memberships || []) {
        if (!['active', 'pending'].includes(partner.status)) continue;
        const row = element('li');
        const name = partner.display_name || 'Member';
        row.append(element('span', partner.status === 'pending' ? `${name} · Invited` : name));
        if (partner.user_id !== viewerId) {
          const remove = button(partner.status === 'pending' ? 'Cancel invitation' : 'Remove');
          remove.setAttribute('aria-label', `${remove.textContent} for ${name}`);
          remove.addEventListener('click', () => doAction(remove, task, () =>
            call(supabase, 'community_remove_group_member', { p_group_id: group.id, p_user_id: partner.user_id }),
          () => refreshDetail()));
          row.append(remove);
        }
        list.append(row);
      }
      panel.append(list);
      const present = new Set((memberships || [])
        .filter((record) => ['active', 'pending'].includes(record.status)).map((record) => record.user_id));
      const eligible = (recipients || []).filter((record) => record.user_id !== viewerId && !present.has(record.user_id));
      if (eligible.length) {
        const form = element('form', '', 'rva-community-action-form');
        const select = element('select');
        for (const record of eligible) addOption(select, record.display_name || 'Member', record.user_id);
        const invite = button('Send invitation', 'submit');
        form.append(field('Member to invite', select), invite);
        form.addEventListener('submit', (event) => {
          event.preventDefault();
          doAction(invite, task, () => call(supabase, 'community_invite_group_member', {
            p_group_id: group.id, p_user_id: select.value
          }), () => refreshDetail());
        });
        panel.append(form);
      }
      target.replaceChildren(panel);
    }

    function compose(group, task, parentId = null) {
      const form = element('form', '', 'rva-community-action-form');
      const text = element('textarea');
      text.required = true;
      text.maxLength = 4000;
      text.rows = parentId ? 2 : 3;
      const send = button(parentId ? 'Post reply' : 'Publish post', 'submit');
      send.disabled = !termsAccepted;
      form.append(field(parentId ? 'Your reply' : 'New discussion post', text), send);
      let requestId = null;
      let attemptedBody = null;
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const body = text.value.trim();
        if (!body) return;
        if (attemptedBody !== body) {
          attemptedBody = body;
          requestId = window.crypto.randomUUID();
        }
        doAction(send, task, () => call(supabase, 'community_send', {
          p_conversation_id: group.conversation_id, p_body: body, p_request_id: requestId, p_parent_id: parentId
        }), () => {
          if (parentId) openReplies.add(parentId);
          return refreshDetail();
        });
      });
      return form;
    }

    function renderMessage(message, tag = 'article') {
      const item = element(tag, '', 'rva-community-post');
      const time = element('time', new Date(message.created_at).toLocaleString());
      time.dateTime = message.created_at;
      const header = element('header', '', 'rva-community-meta');
      header.append(element('strong', message.sender_name || 'Member'), time);
      item.append(header, element('p', message.body, 'rva-community-text'));
      const actions = safety.renderPostActions({ message, supabase, viewerId, onChanged: () => {
        refreshDetail();
        blocks.refresh();
        onBlocksChanged?.();
      } });
      if (actions) item.append(actions);
      return item;
    }

    function pageDiscussion(group, task, target, label, parentId, renderItem, empty, initialLoaded) {
      const more = button(label);
      const limit = 20;
      let before = null;
      async function loadPage() {
        await doAction(more, task, () => call(supabase, 'community_list_discussion', {
          p_conversation_id: group.conversation_id, p_parent_id: parentId,
          p_before_message_id: before, p_limit: limit
        }), (records) => {
          const rows = records || [];
          if (rows.length) {
            before = rows.at(-1).id;
            const items = rows.map(renderItem);
            if (parentId) target.prepend(...items.reverse());
            else target.append(...items);
          } else if (!before && empty) {
            target.append(element('p', empty));
          }
          more.hidden = rows.length < limit;
          initialLoaded?.();
        });
      }
      more.addEventListener('click', loadPage);
      return { more, loadPage };
    }

    function discussionPost(group, task, post) {
      const article = renderMessage(post);
      const thread = element('details', '', 'rva-community-replies');
      thread.append(element('summary', 'Replies'));
      const replies = element('div');
      let loaded = false;
      const page = pageDiscussion(group, task, replies, 'Load earlier replies', post.id,
        (reply) => renderMessage(reply, 'div'), null, () => { loaded = true; });
      thread.append(page.more, replies);
      if (!readOnly) thread.append(compose(group, task, post.id));
      thread.open = openReplies.has(post.id);
      thread.addEventListener('toggle', () => {
        if (thread.open) {
          openReplies.add(post.id);
          if (!loaded) page.loadPage();
        } else {
          openReplies.delete(post.id);
        }
      });
      article.append(thread);
      return article;
    }

    async function renderDiscussion(group, task, target) {
      const list = element('div', '', 'rva-community-list');
      const page = pageDiscussion(group, task, list, 'Load earlier posts', null,
        (post) => discussionPost(group, task, post), 'There are no discussion posts yet.');
      target.append(readOnly ? element('p', 'Community posting is paused.') : compose(group, task), list, page.more);
      await page.loadPage();
    }

    async function refreshDetail() {
      const task = ++revision;
      stopChat();
      detail.replaceChildren();
      const group = groups.find((entry) => entry.id === selection);
      if (!group) return;
      detail.append(element('h3', group.title), element('p', groupLabels[group.kind], 'rva-community-meta'));
      const actions = element('div', '', 'rva-community-controls');
      if (group.membership_status === 'pending') {
        const join = membershipAction(group, 'accept', 'Accept invitation', task);
        join.disabled = !termsAccepted;
        actions.append(join, membershipAction(group, 'decline', 'Decline invitation', task));
        detail.append(element('p', 'You have been invited to join this group.'), actions);
        return;
      }

      const leave = element('details');
      leave.append(element('summary', 'Leave group'), membershipAction(group, 'leave', 'Confirm leave', task));
      actions.append(leave);
      const manager = element('div');
      const sharedSpace = element('div');
      detail.append(actions, manager, sharedSpace);
      if (!termsAccepted) {
        sharedSpace.append(element('p', 'Accept the Community terms to participate.'));
        return;
      }
      try {
        const management = group.can_manage ? renderManagement(group, task, manager) : Promise.resolve();
        if (group.kind === 'group_chat') {
          if (showChat) {
            if (!messages?.mount) throw new Error('Group chat is temporarily unavailable.');
            const chatSafety = { ...safety, renderMessageActions(params) {
              return safety.renderMessageActions({ ...params, onChanged() {
                params.onChanged?.();
                blocks.refresh();
                onBlocksChanged?.();
              } });
            } };
            activeChat = messages.mount(sharedSpace, {
              supabase, viewerId, conversationKinds: ['group_chat'], conversationId: group.conversation_id,
              showRecipients: false, safety: chatSafety, fixedConversation: true, readOnly
            });
          } else if (onOpenChat) {
            const open = button('Open chat');
            open.addEventListener('click', () => onOpenChat(group.conversation_id));
            sharedSpace.append(open);
          } else {
            sharedSpace.append(element('p', 'Open Messages to participate in this group chat.'));
          }
          await management;
        } else {
          await Promise.all([management, renderDiscussion(group, task, sharedSpace)]);
        }
      } catch (error) {
        if (task === revision) setStatus(error.message, true);
      }
    }

    async function refresh(conversationId) {
      if (destroyed) return;
      const task = ++revision;
      stopChat();
      nav.replaceChildren();
      detail.replaceChildren();
      setStatus('Loading groups…');
      try {
        const [visibleGroups, currentTerms] = await Promise.all([
          call(supabase, 'community_list_groups'), safety.getTerms(supabase)
        ]);
        if (task !== revision) return;
        groups = visibleGroups || [];
        termsAccepted = currentTerms.accepted;
        const initial = conversationId && groups.find((group) => group.conversation_id === conversationId);
        selection = initial?.id || groups.find((group) => group.id === selection)?.id || groups[0]?.id || null;
        setStatus('');
        renderNavigation();
        await refreshDetail();
      } catch (error) {
        if (task === revision) setStatus(error.message, true);
      }
    }

    reload.addEventListener('click', () => refresh());
    if (canCreateGroups) renderCreateForm();
    refresh();
    return {
      refresh,
      destroy() {
        destroyed = true;
        revision++;
        if (terms) terms.destroy();
        blocks.destroy();
        stopChat();
        root.replaceChildren();
      }
    };
  }

  window.RVACommunityGroups = Object.freeze({ mount });
})();
