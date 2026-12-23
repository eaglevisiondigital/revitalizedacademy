(() => {
  'use strict';

  const shell = '/member/app/';
  const shellDestinations = new Set(['home', 'appointments', 'community', 'shop', 'more']);
  const productionPaths = Object.freeze({
    appointments: '/member/coaching/#appointments',
    community: '/member/community/',
    shop: '/member/refuel/',
    notifications: '/member/account/#notifications',
  });
  const portraitPath = /^\/assets\/images\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\.(?:png|jpe?g|webp)$/i;
  const appointmentTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function showPortrait(container, person) {
    const fallback = portraitPath.test(person?.portrait_url || '') ? person.portrait_url : null;
    const source = person?.uploaded_photo_url || fallback;
    if (source && container.querySelector('img')?.getAttribute('src') === source) return;
    container.replaceChildren();
    container.hidden = true;
    if (!source) return;
    const image = node('img');
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.addEventListener('load', () => {
      if (image.parentNode === container) container.hidden = false;
    }, { once: true });
    image.addEventListener('error', () => {
      if (image.parentNode === container && fallback && source !== fallback) {
        showPortrait(container, { portrait_url: fallback });
      } else {
        image.remove();
      }
    }, { once: true });
    container.append(image);
    image.src = source;
  }

  function avatar(person) {
    const portrait = node('span', null, 'message-avatar');
    portrait.setAttribute('aria-hidden', 'true');
    showPortrait(portrait, person);
    return portrait;
  }

  function callUrl(value, format) {
    if (format === 'phone') return /^tel:\+[1-9]\d{6,14}$/i.test(value || '') ? value : null;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  function mount(client, byId, environment) {
    const dock = byId('dock');
    const profile = byId('member-profile');
    const profilePhoto = profile.querySelector('.message-avatar');
    const notifications = byId('notifications');
    const coachPicture = byId('coach-portrait');
    const coachStatus = byId('coach-status');
    const coachActions = byId('coach-actions');
    const dialog = byId('dialog');
    const dialogTitle = byId('dialog-title');
    const dialogBody = byId('dialog-body');
    const accountActions = byId('account-actions');
    const home = byId('home-link');
    const community = byId('community-link');
    const back = byId('header-back');
    const production = environment === 'production';
    let member = null;
    let coach = null;
    let shellRoutes = new Set();
    let dialogRequest = 0;

    function openDialog(title) {
      const request = ++dialogRequest;
      dialogTitle.textContent = title;
      dialogBody.replaceChildren();
      accountActions.hidden = true;
      if (!dialog.open) dialog.showModal();
      dialogTitle.focus();
      return () => dialog.open && request === dialogRequest;
    }

    function showAccount() {
      openDialog('More');
      accountActions.hidden = false;
    }

    function openShell(route) {
      if (production && Object.hasOwn(productionPaths, route)) {
        window.location.assign(productionPaths[route]);
        return true;
      }
      if (!shellRoutes.has(route)) return false;
      window.location.assign(`${shell}#${route}`);
      return true;
    }

    function setShell(routes) {
      shellRoutes = routes;
      const accountPath = production ? shell : '/member/';
      const homePath = routes.has('home') ? `${shell}#home` : accountPath;
      const communityPath = production ? productionPaths.community
        : routes.has('community') ? `${shell}#community` : null;
      if (home) home.href = homePath;
      if (community) community.href = communityPath || '/member/messages/';
      back.href = member && communityPath ? communityPath : homePath;
      back.setAttribute('aria-label', member && communityPath ? 'Back to Community'
        : production ? 'Back to Member Home' : 'Back to Member Access');
    }

    async function releasedShellRoutes() {
      const response = await window.fetch(shell, { method: 'HEAD', cache: 'no-store' });
      return response.ok && (response.headers.get('content-type') || '').includes('text/html')
        ? shellDestinations : new Set();
    }

    function setProfile(person) {
      showPortrait(profilePhoto, person);
      byId('transcript').querySelectorAll('.message-row.is-mine .message-avatar')
        .forEach(picture => showPortrait(picture, person));
      profile.hidden = false;
    }

    function setMember(account) {
      member = account;
      dock.hidden = notifications.hidden = false;
      setShell(new Set());
      if (production || typeof window.fetch !== 'function') return;
      void releasedShellRoutes().then(routes => {
        if (member === account) setShell(routes);
      }).catch(() => {});
    }

    function clearThread() {
      coach = null;
      coachStatus.hidden = coachActions.hidden = true;
      coachStatus.textContent = '';
      showPortrait(coachPicture);
      if (dialog.open && dialog.dataset.coaching === 'true') dialog.close();
    }

    function reset() {
      member = null;
      clearThread();
      dock.hidden = profile.hidden = notifications.hidden = true;
      showPortrait(profilePhoto);
      back.href = '/member/';
      back.setAttribute('aria-label', 'Back to Member Access');
      dialogBody.replaceChildren();
      accountActions.hidden = true;
      setShell(new Set());
      if (dialog.open) dialog.close();
    }

    function showPeople(people, portraits, uploadedPhotos = new Map()) {
      const byUser = new Map(people.map(person => [person.user_id, person]));
      coach = people.find(person => person.person_role === 'coach') || null;
      function pictureFor(userId) {
        const person = byUser.get(userId);
        if (userId === member?.userId) {
          return { ...member.profile, portrait_url: person?.portrait_url || member.profile.portrait_url };
        }
        if (!person) return null;
        return {
          uploaded_photo_url: uploadedPhotos.get(userId),
          portrait_url: person === coach ? person.portrait_url : null,
        };
      }
      if (member) showPortrait(profilePhoto, pictureFor(member.userId));
      showPortrait(coachPicture, coach ? pictureFor(coach.user_id) : null);
      coachStatus.hidden = coachActions.hidden = !coach;
      coachStatus.textContent = coach ? 'Your assigned coach' : '';
      for (const { userId, picture } of portraits) {
        showPortrait(picture, pictureFor(userId));
      }
      return coach?.display_name;
    }

    async function appointments(assignedCoach) {
      if (!assignedCoach || !member) return [];
      const now = new Date().toISOString();
      const legacyAppointments = client.from('my_coaching_sessions')
        .select('coach_user_id,scheduled_start,scheduled_end,format,location_url')
        .eq('coach_user_id', assignedCoach.user_id).eq('membership_id', member.membershipId)
        .eq('status', 'scheduled').or(`scheduled_start.gte.${now},scheduled_end.gte.${now}`)
        .order('scheduled_start').limit(12);
      const sharedAppointments = production ? null : client.rpc('rva_scheduling_member_workspace');
      const [legacy, shared] = await Promise.allSettled([legacyAppointments, sharedAppointments]);
      if (!(legacy.status === 'fulfilled' && !legacy.value.error) &&
          !(shared.value && !shared.value.error)) throw Error('Appointments unavailable');
      const sessions = (legacy.value?.data || []).map(row => ({
        // Team Calendar stores “Zoom / video” and “Phone”. Older sessions use lowercase keys.
        format: row.format === 'Zoom / video' ? 'video' : row.format?.toLowerCase(),
        startsAt: row.scheduled_start, endsAt: row.scheduled_end, url: row.location_url,
      }));
      for (const row of shared.value?.data?.appointments || []) {
        if (row.host_id !== assignedCoach.user_id || row.status !== 'scheduled') continue;
        if (row.meeting_url) sessions.push({ format: 'video', startsAt: row.starts_at, endsAt: row.ends_at, url: row.meeting_url });
        if (typeof row.location === 'string' && /^phone(?:\s|$)/i.test(row.location)) {
          sessions.push({ format: 'phone', startsAt: row.starts_at, endsAt: row.ends_at });
        }
      }
      return sessions.filter(row => Number.isFinite(Date.parse(row.startsAt)) &&
        Date.parse(row.endsAt || row.startsAt) >= Date.now()).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    }

    async function showAppointment(format) {
      const title = format ? `${format === 'video' ? 'Video' : 'Phone'} appointment` : 'Coaching appointments';
      const isCurrent = openDialog(title);
      dialog.dataset.coaching = 'true';
      const selectedCoach = coach;
      if (!selectedCoach) {
        dialogBody.append(node('p', 'Open your coach conversation to view appointment details.'));
        return;
      }
      dialogBody.append(node('p', 'Checking your appointments…'));
      let sessions;
      try {
        sessions = await appointments(selectedCoach);
      } catch {
        if (isCurrent()) dialogBody.replaceChildren(node('p', 'Appointment details could not be loaded.'));
        return;
      }
      if (!isCurrent() || selectedCoach?.user_id !== coach?.user_id) return;
      const appointment = sessions.find(row => !format || row.format === format);
      dialogBody.replaceChildren();
      if (!appointment) {
        dialogBody.append(node('p', format ? `No ${format} appointment is scheduled with your coach.` : 'No coaching appointment is scheduled.'));
      } else {
        dialogBody.append(node('p', appointmentTime.format(new Date(appointment.startsAt))));
        const url = callUrl(appointment.url, appointment.format);
        if (url) {
          const join = node('a', appointment.format === 'phone' ? 'Dial scheduled call' : 'Open meeting link', 'messages-button');
          join.href = url;
          if (appointment.format !== 'phone') {
            join.target = '_blank';
            join.rel = 'noopener noreferrer';
          }
          dialogBody.append(join);
        } else if (appointment.format === 'phone') {
          dialogBody.append(node('p', 'No dial-in number has been shared for this appointment.'));
        }
      }
      if (production || shellRoutes.has('appointments')) {
        const booking = node('a', 'View appointments');
        booking.href = production ? productionPaths.appointments : `${shell}#appointments`;
        dialogBody.append(booking);
      }
    }

    async function showNotifications() {
      const isCurrent = openDialog('Notifications');
      dialogBody.append(node('p', 'Loading notifications…'));
      try {
        const { data, error } = await client.from('my_notifications')
          .select('title,created_at').order('created_at', { ascending: false }).limit(8);
        if (!isCurrent()) return;
        if (error) throw error;
        const list = node('ul');
        for (const row of data || []) list.append(node('li', row.title));
        dialogBody.replaceChildren(list.childElementCount ? list : node('p', 'No notifications yet.'));
      } catch {
        if (isCurrent()) dialogBody.replaceChildren(node('p', 'Notifications could not be loaded.'));
      }
    }

    profile.addEventListener('click', showAccount);
    notifications.addEventListener('click', () => {
      if (!openShell('notifications')) void showNotifications();
    });
    byId('video').addEventListener('click', () => void showAppointment('video'));
    byId('phone').addEventListener('click', () => void showAppointment('phone'));
    byId('coaching-link')?.addEventListener('click', () => {
      if (!openShell('appointments')) void showAppointment();
    });
    byId('shop-link')?.addEventListener('click', () => {
      if (openShell('shop')) return;
      openDialog('ReFuel Store');
      dialogBody.append(node('p', 'ReFuel Meal Replacement Shake is coming in 2027.'));
    });
    byId('more-link')?.addEventListener('click', () => {
      if (!openShell('more')) showAccount();
    });
    dialog.addEventListener('close', () => {
      dialogRequest++;
      delete dialog.dataset.coaching;
    });

    return { avatar, clearThread, reset, setMember, setProfile, showPeople };
  }

  window.RVAMessageControls = Object.freeze({ mount });
})();
