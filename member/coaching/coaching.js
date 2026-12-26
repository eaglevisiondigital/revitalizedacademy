(() => {
  'use strict';

  const name = 'Coaching';
  const gate = document.getElementById('gate');
  const status = document.getElementById('gate-status');
  const signin = document.getElementById('sign-in');
  const retry = document.getElementById('retry');
  const workspace = document.getElementById('workspace');
  const dock = document.getElementById('dock');
  const more = document.getElementById('board-more');
  const search = document.getElementById('coaching-search');
  const searchToggle = document.getElementById('coaching-search-toggle');
  const query = document.getElementById('coaching-query');
  const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  const timeOfDay = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
  const portraitPath = /^\/assets\/images\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:png|jpe?g|webp)$/i;
  let revision = 0;
  let currentUser;
  let coachingData;

  function showGate(message, action) {
    workspace.hidden = dock.hidden = true;
    workspace.replaceChildren();
    coachingData = null;
    if (more) more.open = false;
    if (search) {
      search.hidden = searchToggle.hidden = true;
      searchToggle.setAttribute('aria-expanded', 'false');
      query.value = '';
    }
    gate.hidden = false;
    status.textContent = message;
    signin.hidden = action !== 'sign-in';
    retry.hidden = action !== 'retry';
  }

  const env = window.RVA_ENV;
  if (!env || !window.supabase) {
    showGate(name + ' is currently unavailable.');
    return;
  }
  const db = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });

  function node(tag, content, className) {
    const element = document.createElement(tag);
    if (content !== undefined) element.textContent = content;
    if (className) element.className = className;
    return element;
  }

  function link(text, url, className) {
    const element = node('a', text, className);
    element.href = url;
    return element;
  }

  function card(title) {
    const section = node('section', undefined, 'card');
    section.append(node('h2', title));
    return section;
  }

  function read(result) {
    if (result.error) throw result.error;
    return result.data;
  }

  function dateNode(value, relative = false) {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.valueOf())) return node('span');
    const today = relative && date.toDateString() === new Date().toDateString();
    const time = node('time', today ? 'Today at ' + timeOfDay.format(date) : dateTime.format(date));
    time.dateTime = date.toISOString();
    return time;
  }

  function httpsLink(value) {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url : null;
    } catch {
      return null;
    }
  }

  function portrait(source) {
    if (typeof source !== 'string' || !portraitPath.test(source)) return null;
    const avatar = node('span', undefined, 'avatar');
    avatar.setAttribute('aria-hidden', 'true');
    avatar.hidden = true;
    const image = node('img');
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('load', () => { avatar.hidden = false; }, { once: true });
    image.addEventListener('error', () => avatar.remove(), { once: true });
    avatar.append(image);
    image.src = source;
    return avatar;
  }

  async function loadCoaching(user) {
    const [profileResult, coachResult, conversationsResult] = await Promise.all([
      db.from('my_member_dashboard').select('assigned_coach_id,assigned_coach_name,membership_id')
        .eq('user_id', user.id).maybeSingle(),
      db.rpc('get_my_member_primary_coach'),
      db.from('my_client_coach_conversations').select('conversation_id')
        .eq('status', 'active').order('last_message_at', { ascending: false, nullsFirst: false }).limit(1).maybeSingle(),
    ]);
    const profile = profileResult.data;
    const identity = coachResult.error ? null : coachResult.data;
    const conversation = conversationsResult.data;
    const coachId = identity?.coach_user_id || profile?.assigned_coach_id;
    const now = new Date().toISOString();
    // Keep the join button available while a scheduled call is in progress.
    const upcoming = `scheduled_start.gte.${now},scheduled_end.gte.${now}`;
    const [sessionsResult, requestsResult, messageResult] = await Promise.all([
      profile?.membership_id ? db.from('my_coaching_sessions')
        .select('appointment_id,coach_user_id,coach_name,scheduled_start,format,location_url')
        .eq('membership_id', profile.membership_id).eq('status', 'scheduled')
        .or(upcoming).order('scheduled_start').limit(12) : { data: [] },
      db.from('my_coaching_requests').select('appointment_id,assigned_to,assigned_coach_name,scheduled_start,format,location_url')
        .eq('status', 'scheduled').or(upcoming).order('scheduled_start').limit(12),
      conversation ? db.from('member_messages').select('sender_user_id,body,created_at')
        .eq('conversation_id', conversation.conversation_id).is('deleted_at', null)
        .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(3) : { data: [] },
    ]);
    const sessions = [...(sessionsResult.data || [])];
    const byAppointment = new Map(sessions.filter(s => s.appointment_id).map(s => [s.appointment_id, s]));
    for (const row of requestsResult.data || []) {
      const session = byAppointment.get(row.appointment_id);
      if (session) {
        // The corresponding request may be the only row with the meeting link.
        if (!httpsLink(session.location_url)) session.location_url = row.location_url;
        continue;
      }
      sessions.push({ ...row, coach_user_id: row.assigned_to, coach_name: row.assigned_coach_name });
    }
    sessions.sort((left, right) => Date.parse(left.scheduled_start) - Date.parse(right.scheduled_start));

    const messages = messageResult.data || [];
    const people = new Map();
    if (conversation) {
      const senderIds = [...new Set([coachId, ...messages.map(message => message.sender_user_id)].filter(Boolean))];
      const result = await db.rpc('get_my_client_coach_message_people', {
        p_conversation_id: conversation.conversation_id, p_sender_ids: senderIds,
      });
      if (!result.error && Array.isArray(result.data)) {
        for (const person of result.data) people.set(person.user_id, person);
      }
    }
    const currentPerson = people.get(coachId);
    const coach = coachId ? {
      id: coachId,
      name: identity?.display_name || currentPerson?.display_name
        || (profile?.assigned_coach_id === coachId ? profile.assigned_coach_name : null),
      photo: identity?.portrait_url || currentPerson?.portrait_url,
    } : null;

    return {
      coach, sessions: sessions.slice(0, 12), conversation, messages, people,
      appointmentUnavailable: !!(profileResult.error || sessionsResult.error || requestsResult.error),
      coachUnavailable: !coach && !!(profileResult.error && coachResult.error),
      messagesUnavailable: !!(conversationsResult.error || messageResult.error),
      memberPhoto: user.app_metadata?.member_profile_portrait,
    };
  }

  function appointmentDetails(session, showHostPhoto = false) {
    const details = node('div');
    const host = coachingData.people.get(session.coach_user_id);
    const primaryCoach = session.coach_user_id === coachingData.coach?.id ? coachingData.coach : null;
    const hostName = primaryCoach?.name || host?.display_name || session.coach_name;
    details.append(node('strong', 'Coaching session'), dateNode(session.scheduled_start, true));
    if (hostName) details.append(node('p', hostName, 'quiet'));
    if (session.format) {
      const format = { video: 'Video call', 'Zoom / video': 'Video call', phone: 'Phone call',
        Phone: 'Phone call', in_person: 'In person', 'In person': 'In person' }[session.format];
      if (format) details.append(node('p', format, 'quiet'));
    }

    const info = node('div', undefined, showHostPhoto ? 'appointment' : '');
    const hostPhoto = showHostPhoto && portrait(primaryCoach?.photo || host?.portrait_url);
    if (hostPhoto) info.append(hostPhoto);
    info.append(details);

    const parts = [info];
    const meeting = httpsLink(session.location_url);
    if (meeting) {
      const zoom = /(^|\.)zoom\.(us|com)$/i.test(meeting.hostname);
      const join = link(zoom ? 'Join Zoom meeting' : 'Join meeting', meeting.href, 'primary');
      join.target = '_blank';
      join.rel = 'noopener noreferrer';
      parts.push(join);
    }
    return parts;
  }

  function renderCoaching() {
    const { coach, sessions, conversation, messages, people, memberPhoto,
      appointmentUnavailable, coachUnavailable, messagesUnavailable } = coachingData;
    const appointmentEmpty = appointmentUnavailable
      ? 'Appointment details couldn’t be loaded.' : 'You have no upcoming coaching appointments.';
    const appointments = location.hash === '#appointments';
    const searchTerm = (query?.value || '').trim().toLocaleLowerCase();
    const tabs = node('nav', undefined, 'tabs');
    tabs.setAttribute('aria-label', 'Coaching sections');
    const overviewTab = link('My Coach', '#coach');
    const appointmentsTab = link('Appointments', '#appointments');
    (appointments ? appointmentsTab : overviewTab).setAttribute('aria-current', 'page');
    tabs.append(overviewTab, appointmentsTab);

    if (appointments) {
      const panel = card('Upcoming Appointments');
      const matches = sessions.filter(session => [
        session.coach_name, session.format, dateNode(session.scheduled_start, true).textContent,
      ].some(value => String(value ?? '').toLocaleLowerCase().includes(searchTerm)));
      if (matches.length) {
        const list = node('ul', undefined, 'appointments');
        matches.forEach(session => {
          const row = node('li');
          row.append(...appointmentDetails(session));
          list.append(row);
        });
        panel.append(list);
      } else {
        panel.append(node('p', sessions.length
          ? 'No upcoming appointments match your search.'
          : appointmentEmpty));
      }
      workspace.replaceChildren(tabs, panel);
      return;
    }

    const next = card('Next Appointment');
    if (coach) {
      const person = node('div', undefined, 'coaching-primary');
      const description = node('div');
      description.append(node('strong', coach.name || 'Your assigned coach'));
      if (coach.name) description.append(node('span', 'Your primary coach', 'quiet'));
      const coachPhoto = portrait(coach.photo);
      if (coachPhoto) person.append(coachPhoto);
      person.append(description);
      next.append(person);
    } else {
      next.append(node('p', coachUnavailable ? 'Coach details couldn’t be loaded.' : 'Your primary coach hasn’t been assigned yet.'));
    }
    if (sessions.length) next.append(...appointmentDetails(sessions[0], true));
    else next.append(node('p', appointmentEmpty, 'coaching-appointment-empty'));

    const recent = card('Recent Messages');
    const matchingMessages = messages.filter(message => [
      message.body, message.sender_user_id === currentUser ? 'You' : people.get(message.sender_user_id)?.display_name,
    ].some(value => String(value ?? '').toLocaleLowerCase().includes(searchTerm)));
    if (matchingMessages.length) {
      const list = node('ol', undefined, 'messages');
      matchingMessages.forEach(message => {
        const author = people.get(message.sender_user_id);
        const mine = message.sender_user_id === currentUser;
        const isPrimary = coach && message.sender_user_id === coach.id;
        const sender = mine ? 'You' : author?.display_name || (isPrimary ? coach.name : null) || 'Your care team';
        const row = node('li', undefined, 'message');
        const senderPhoto = portrait(mine ? memberPhoto : author?.portrait_url || (isPrimary ? coach.photo : null));
        if (senderPhoto) row.append(senderPhoto);
        const copy = node('div', undefined, 'coaching-message-copy');
        const heading = node('div', undefined, 'message-heading');
        heading.append(node('strong', sender), dateNode(message.created_at));
        const body = node('p');
        body.append(window.RVAMessageExcerpt(message.body || 'Attachment'));
        copy.append(heading, body);
        row.append(copy);
        list.append(row);
      });
      recent.append(list);
    } else {
      recent.append(node('p', messagesUnavailable ? 'Recent messages couldn’t be loaded.'
        : messages.length ? 'No recent messages match your search.'
        : conversation ? 'You have no coach messages yet.' : 'Your messages will appear when your coaching conversation is ready.'));
    }
    if (conversation || coach) recent.append(link('Open Coach Messages', '/member/messages/', 'coaching-more-messages'));
    workspace.replaceChildren(tabs, next, recent);
  }

  async function verify(rev, uid) {
    try {
      const user = await db.auth.getUser();
      if (rev !== revision) return;
      if (user.error || user.data?.user?.id !== uid) {
        showGate('Sign in to open ' + name + '.', 'sign-in');
        return;
      }

      const paid = read(await db.rpc('member_paid_access_allowed'));
      if (rev !== revision) return;
      if (paid !== true) {
        showGate(name + ' is available with active member access.', 'sign-in');
        return;
      }
      const data = await loadCoaching(user.data.user);
      if (rev !== revision) return;

      coachingData = data;
      searchToggle.hidden = false;
      renderCoaching();
      gate.hidden = true;
      workspace.hidden = dock.hidden = false;
    } catch {
      if (rev === revision) showGate(name + ' couldn’t be loaded. Try again.', 'retry');
    }
  }

  function checkAccess(uid) {
    const rev = ++revision;
    currentUser = uid;
    if (!uid) {
      showGate('Sign in to open ' + name + '.', 'sign-in');
      return;
    }
    showGate('Checking your member access…');
    setTimeout(() => verify(rev, uid), 0);
  }

  db.auth.onAuthStateChange((event, session) => {
    const uid = session?.user?.id ?? null;
    if (event === 'SIGNED_OUT' || uid !== currentUser) checkAccess(uid);
  });
  window.addEventListener('hashchange', () => {
    if (coachingData) renderCoaching();
  });
  searchToggle?.addEventListener('click', () => {
    search.hidden = !search.hidden;
    searchToggle.setAttribute('aria-expanded', String(!search.hidden));
    if (search.hidden) {
      query.value = '';
      if (coachingData) renderCoaching();
    } else {
      query.focus();
    }
  });
  query?.addEventListener('input', () => {
    if (coachingData) renderCoaching();
  });
  retry.addEventListener('click', () => checkAccess(currentUser));
  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    revision += 1;
    showGate('Checking your member access…');
  });
  window.addEventListener('pageshow', event => {
    if (event.persisted) checkAccess(currentUser);
  });
})();
