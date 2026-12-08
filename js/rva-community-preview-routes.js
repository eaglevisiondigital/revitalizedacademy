(() => {
  'use strict';

  const preview = window.RVA_ENV;
  if (preview?.environment !== 'staging' || preview.projectRef !== 'ferlxtisjxdvkjkgkqiy' ||
      preview.supabaseUrl !== 'https://ferlxtisjxdvkjkgkqiy.supabase.co' || preview.appOrigin !== location.origin) return;

  const byId = id => document.getElementById(id);
  const messagesModule = window.RVACommunityMessages;
  const groupsModule = window.RVACommunityGroups;
  const safety = window.RVACommunitySafety;

  function wireMemberWorkspace(root) {
    const discussions = byId('rva-community-member-discussions');
    const messagesPanel = byId('rva-community-member-messages');
    const messagesLink = byId('rva-community-messages-link');
    const discussionsLink = byId('rva-community-discussions-link');
    const title = document.querySelector('.rva-messages-page main > header h1');
    let peer;
    let groups;
    let chats;
    let direct;

    function navigate() {
      const inCommunity = location.hash === '#community';
      if (title) title.textContent = inCommunity ? 'Community' : 'Messages';
      discussions.hidden = !inCommunity;
      messagesPanel.hidden = inCommunity;
      (inCommunity ? discussionsLink : messagesLink).setAttribute('aria-current', 'page');
      (inCommunity ? messagesLink : discussionsLink).removeAttribute('aria-current');
      if (inCommunity) groups?.refresh();
      else chats?.refresh();
    }

    function reset() {
      peer?.destroy();
      groups?.destroy();
      chats?.destroy();
      peer = null;
      groups = null;
      chats = null;
      direct = null;
      root.replaceChildren();
      discussions.replaceChildren();
    }

    function section(id, label) {
      const element = document.createElement('section');
      element.id = id;
      element.setAttribute('aria-labelledby', `${id}-title`);
      const heading = document.createElement('h2');
      heading.id = `${id}-title`;
      heading.textContent = label;
      const target = document.createElement('div');
      element.append(heading, target);
      root.append(element);
      return target;
    }

    document.addEventListener('rva:community-session-ready', ({ detail }) => {
      reset();
      const { supabase, viewerId, messages } = detail;
      direct = messages;
      const peerRoot = section('rva-community-peer-and-household', 'Peers and Family');
      const chatRoot = section('rva-community-chats', 'Group Chats');
      peer = window.RVACommunityPeer.mount(peerRoot, { supabase, viewerId, safety, readOnly: true });
      chats = messagesModule.mount(chatRoot, {
        supabase, viewerId, safety, readOnly: true, conversationKinds: ['group_chat'], showRecipients: false
      });
      groups = groupsModule.mount(discussions, {
        supabase,
        viewerId,
        safety,
        messages: messagesModule,
        readOnly: true,
        showTerms: false,
        showChat: false,
        onOpenChat(conversationId) {
          location.hash = '#messages';
          chats?.openConversation(conversationId);
        }
      });
    });
    document.addEventListener('rva:community-session-reset', reset);
    document.addEventListener('rva:community-terms-accepted', () => {
      peer?.refresh();
      groups?.refresh();
      chats?.refresh();
    });
    document.addEventListener('rva:community-blocks-changed', () => {
      direct?.refresh();
      peer?.refresh();
      groups?.refresh();
      chats?.refresh();
    });
    window.addEventListener('hashchange', navigate);
    navigate();
  }

  function wireStaffWorkspace(root, portal) {
    const groupPanel = byId('rva-community-staff-spaces');
    const moderationPanel = byId('rva-community-staff-moderation');
    const officeShortcut = byId('rva-community-office-shortcut');
    const contactShortcut = byId('rva-community-contact-shortcut');
    const moderationNav = document.querySelector('button[data-target="#rva-community-staff-moderation"]');
    const groupsNav = document.querySelector('button[data-target="#rva-community-staff-spaces"]');
    const supabase = portal.authClient;
    let session;
    let pending;
    let messages;
    let groups;
    let moderation;

    function setHidden(node, hidden) {
      if (node) node.hidden = hidden;
    }

    function reset() {
      pending = null;
      session = null;
      messages?.destroy();
      groups?.destroy();
      moderation?.destroy();
      messages = null;
      groups = null;
      moderation = null;
      root.replaceChildren();
      byId('rva-community-staff-groups').replaceChildren();
      byId('rva-community-staff-reports').replaceChildren();
      for (const node of [groupPanel, moderationPanel, officeShortcut, contactShortcut, moderationNav, groupsNav]) setHidden(node, true);
    }

    function renderWorkspace() {
      if (!session || !portal.isStaffSessionCurrent(session.token)) return;
      const workspace = document.body.dataset.raWorkspace;
      const canModerate = ['owner', 'admin'].includes(session.staffRole) && Boolean(portal.hasPermission?.('messaging.manage'));
      setHidden(groupPanel, false);
      setHidden(groupsNav, false);
      setHidden(moderationPanel, !canModerate);
      setHidden(moderationNav, !canModerate);
      setHidden(officeShortcut, !['coach', 'health_advocate'].includes(session.role));

      if (workspace === 'messages' && !messages) {
        messages = messagesModule.mount(root, {
          supabase, viewerId: session.token.userId, safety, readOnly: true, conversationKinds: ['care', 'group_chat']
        });
      }
      if (workspace === 'community' && !groups) {
        groups = groupsModule.mount(byId('rva-community-staff-groups'), {
          supabase,
          viewerId: session.token.userId,
          messages: messagesModule,
          safety,
          readOnly: true,
          showChat: false,
          canCreateGroups: canModerate,
          onOpenChat(conversationId) {
            openMessages();
            messages?.openConversation(conversationId);
          }
        });
        session.canCreateGroups = canModerate;
      } else if (groups && session.canCreateGroups !== canModerate) {
        groups.destroy();
        groups = null;
        renderWorkspace();
        return;
      }
      if (workspace === 'community' && canModerate && !moderation) {
        moderation = safety.mountModeration(byId('rva-community-staff-reports'), {
          supabase,
          onChanged() { groups?.refresh(); }
        });
      } else if (!canModerate && moderation) {
        moderation.destroy();
        moderation = null;
      }
    }

    async function start() {
      const token = portal.captureStaffSession();
      if (!token || !portal.isStaffSessionCurrent(token) || pending?.epoch === token.epoch || session?.token.epoch === token.epoch) return;
      reset();
      pending = token;
      let staff;
      let role;
      try {
        [staff, role] = await Promise.all([supabase.rpc('get_my_staff_access'), supabase.rpc('community_viewer_role')]);
      } catch {
        staff = { error: true };
        role = { error: true };
      }
      if (pending !== token || !portal.isStaffSessionCurrent(token)) return;
      pending = null;
      const identity = Array.isArray(staff.data) ? staff.data[0] : staff.data;
      if (staff.error || role.error || identity?.status !== 'active' || !['staff', 'coach', 'health_advocate'].includes(role.data)) {
        root.textContent = 'Messages are unavailable for this account.';
        return;
      }
      session = { token, role: role.data, staffRole: identity.role };
      if (session.role === 'health_advocate') byId('staff-role').textContent = 'Health Advocate';
      renderWorkspace();
    }

    function openMessages() {
      document.querySelector('.ra-nav-item[data-workspace="messages"]')?.click();
      byId('staff-inbox-title')?.focus();
    }

    document.addEventListener('ra:staff-session-ready', start);
    document.addEventListener('ra:staff-access-reset', reset);
    document.addEventListener('ra:staff-access-refreshing', reset);
    document.addEventListener('ra:staff-access-unavailable', reset);
    document.addEventListener('ra:staff-access-refreshed', start);
    document.addEventListener('ra:workspace-changed', renderWorkspace);
    document.addEventListener('ra:permissions-loaded', renderWorkspace);
    document.addEventListener('rva:community-blocks-changed', () => {
      messages?.refresh();
      groups?.refresh();
    });
    document.addEventListener('ra:contact-opened', () => setHidden(contactShortcut, !session));
    document.addEventListener('ra:contact-closed', () => setHidden(contactShortcut, true));
    document.addEventListener('click', event => {
      if (!event.target.closest('[data-rva-open-messages]') || !session || !portal.isStaffSessionCurrent(session.token)) return;
      if (contactShortcut.contains(event.target)) byId('contact-close')?.click();
      openMessages();
    });
    reset();
    start();
  }

  const memberRoot = byId('rva-community-member-extras');
  if (memberRoot) wireMemberWorkspace(memberRoot);
  const staffRoot = byId('rva-community-staff-messages');
  if (staffRoot && window.RA_PORTAL) wireStaffWorkspace(staffRoot, window.RA_PORTAL);
})();
