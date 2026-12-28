(() => {
  'use strict';
  const el = id => document.getElementById(id), workspace = el('hhl-staff-workspace'), management = el('hhl-staff-management'), notice = el('hhl-staff-status');
  const shell = document.querySelector('.office-shell'), sidebar = el('office-navigation');
  const menuToggle = shell.querySelector('.menu-toggle'), workspaceTitle = el('hhl-staff-title');
  const sidebarLinks = [...sidebar.querySelectorAll('[data-hhl-page]')];
  const pageLinks = [...shell.querySelectorAll('[data-hhl-page]')];
  const pages = [...workspace.querySelectorAll('[data-hhl-view]')];
  const manageControls = [...shell.querySelectorAll('[data-hhl-manage]')];
  const people = el('hhl-staff-people'), peopleEmpty = el('hhl-people-empty');
  const masterRows = el('hhl-master-registrants'), nextRows = el('hhl-next-registrants');
  const masterSummary = el('hhl-master-summary'), nextSummary = el('hhl-next-summary');
  const nextDate = el('hhl-next-session-date'), masterMore = el('hhl-master-more');
  const shownRegistrants = new Set();
  const eventFilter = el('hhl-event-filter'), moreGuests = el('hhl-people-more');
  let historyOpener, searchRequest = 0, guestOffset = 0, searchCriteria = {};
  const speaker = row => [row.guest_name && 'With ' + row.guest_name, row.guest_topic].filter(Boolean).join(' · ');
  const eventLabel = row => ['Health & Hope Live', when(row.starts_at), speaker(row)].filter(Boolean).join(' · ');
  let activePage = 'event-operations';
  let headerEpoch = -1, headerRequest = 0, signingOut = false;
  let overviewGeneration=0;
  let registrantGeneration = 0, registrantsLoading = false, registrantsLoaded = false, masterOffset = 0;
  let epoch = 0, currentUser = null, contact = null, historyGeneration = 0, busy = false, allowed = false;

  function setMenu(open) {
    shell.classList.toggle('menu-open', open);
    menuToggle.setAttribute('aria-expanded', String(open));
  }

  function setNavigation(visible, canManage = false) {
    el('hhl-workspace-navigation').hidden = !visible;
    el('hhl-quick-navigation').hidden = !visible;
    el('hhl-staff-role').hidden = !visible;
    for (const control of manageControls) control.hidden = !canManage;
  }

  function updatePeopleView() {
    const verified = activePage === 'verified-attendance';
    people.dataset.verifiedOnly = String(verified);
    peopleEmpty.hidden = Boolean(people.querySelector(verified ? '[data-hhl-attended="true"]' : '.hhl-staff-card'));
    peopleEmpty.textContent = verified
      ? moreGuests.hidden ? 'No attendance recorded for the matching guests.' : 'No attendance in this set of guests. Load more or search by name.'
      : 'No matching registered guests.';
  }

  function showPage(page, {navigate = false, focus = false} = {}) {
    const availableLink = sidebarLinks.find(link => link.dataset.hhlPage === page && !link.closest('[hidden]'));
    const selected = availableLink || sidebarLinks[0];
    if (activePage !== selected.dataset.hhlPage) {
      closeHistory();
      if (groupDialog.open) groupDialog.close();
    }
    activePage = selected.dataset.hhlPage;
    document.querySelector('.hhl-staff-schedule').hidden = activePage === 'classes';
    el('hhl-internal-meetings').hidden = activePage !== 'classes';
    if (activePage === 'classes') void loadTeamEditor();
    else if (!classFields.audience.disabled) classForm.reset();
    for (const section of pages) section.hidden = !section.dataset.hhlView.split(' ').includes(activePage);
    for (const link of pageLinks) {
      if (link.dataset.hhlPage === activePage) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
    workspaceTitle.textContent = selected.textContent.trim();
    updatePeopleView();
    if (['master-registrants', 'next-session-registrants'].includes(activePage) && !registrantsLoaded) void loadRegistrants();
    if (navigate && window.location.hash !== selected.hash) window.history.pushState(null, '', selected.hash);
    if (navigate || focus) setMenu(false);
    if (focus) {
      workspaceTitle.focus({preventScroll: true});
      window.scrollTo(0, 0);
    }
  }

  function closeMenu() {
    setMenu(false);
    menuToggle.focus();
  }

  menuToggle.addEventListener('click', () => {
    if (shell.classList.contains('menu-open')) return closeMenu();
    setMenu(true);
    sidebar.querySelector('.sidebar-close').focus();
  });
  shell.addEventListener('click', event => {
    if (event.target.closest('[data-hhl-menu-close]')) return closeMenu();
    const link = event.target.closest('[data-hhl-page], [data-hhl-home], [data-hhl-review-link]');
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (allowed) showPage(link.hash.slice(1), {navigate: true, focus: true});
    else if (shell.classList.contains('menu-open')) closeMenu();
  });
  shell.addEventListener('keydown', event => {
    if (!shell.classList.contains('menu-open')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
    } else if (event.key === 'Tab') {
      const controls = [...sidebar.querySelectorAll('button, a[href]')].filter(control => !control.closest('[hidden]'));
      const first = controls[0], last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
  window.matchMedia?.('(max-width: 900px)').addEventListener?.('change', () => setMenu(false));
  window.addEventListener('hashchange', () => {
    if (window.location.hash === '#groups' || !coachPanel.hidden || window.location.hash === '#team-meetings' || !el('hhl-team-view').hidden) return void boot();
    if (allowed && window.location.hash !== '#hhl-staff-main') showPage(window.location.hash.slice(1), {focus: true});
  });

  const config = window.RVA_PUBLIC_CONFIG;
  if (!config?.supabaseUrl || !config?.supabaseKey || !window.supabase) {notice.textContent = 'Staff configuration is unavailable. Open the staff portal.'; return;}
  const client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {auth: {persistSession: true, autoRefreshToken: true, detectSessionInUrl: false}});
  const switcherHost = el('hhl-dashboard-switcher'), portalLink = el('hhl-portal-link'), logout = el('hhl-staff-logout');
  const dashboards = window.RVA_DASHBOARD_SWITCHER;
  const switcher = dashboards?.mount(switcherHost, {current: 'health-hope-live'});

  function clear() {
    epoch++; historyGeneration++;overviewGeneration++; currentUser = null; contact = null; allowed = false; workspace.hidden = true; management.hidden = true;
    resetRegistrants();
    setMenu(false);
    setNavigation(false);
    workspaceTitle.textContent = 'Health & Hope Live';
    switcherHost.hidden = true;
    portalLink.hidden = false;
    logout.hidden = true;
    switcher?.close();
    switcher?.update({staffRole: null, advocate: false, healthHope: false});
    for (const id of ['hhl-staff-sessions','hhl-staff-people','hhl-staff-history','hhl-private-join','hhl-reviews','hhl-privacy-queue','hhl-meeting-setup','hhl-acceptance-case']) el(id).replaceChildren();
    ++searchRequest;
    historyOpener = null;
    searchCriteria = {};
    eventFilter.replaceChildren(new Option('All events and dates',''));
    coachPanel.hidden = true;
    el('hhl-team-view').hidden = true;
    el('hhl-team-list').replaceChildren();
    el('hhl-managed-meetings').replaceChildren();
    el('hhl-classes').replaceChildren();
    el('hhl-history-title').textContent = 'Session history';
    el('hhl-participation-summary').textContent = '';
    el('hhl-class-form').reset();
    loadGroups(null);
    loadClassTypes([]);
    el('hhl-acceptance-panel').hidden=true;
    el('hhl-private-join').hidden = true; el('hhl-history-panel').hidden = true;
    el('hhl-session-form').reset(); el('hhl-settings-form').reset();el('hhl-weekly-form').reset();el('hhl-people-search').reset();
  }
  async function refreshDashboardOptions() {
    if (!switcher || !allowed) return;
    const captured = epoch, request = ++headerRequest, user = currentUser;
    const current = () => allowed && captured === epoch && request === headerRequest && !signingOut;
    const getSession = async () => {
      if (!current()) return null;
      const {data, error} = await client.auth.getSession();
      return !error && current() && data?.session?.user?.id === user ? data.session : null;
    };
    // Never open a partial list while the separate Advocate check is pending.
    switcher.close();
    switcherHost.hidden = true;
    portalLink.hidden = false;
    const grants = {staffRole: null, advocate: false, healthHope: true};
    try {
      const session = await getSession();
      if (!session || !current()) return;
      const metadata = session.user.user_metadata;
      if (metadata?.staff_invite === true && metadata.staff_invite_completed !== true) return;
      const {data, error} = await client.rpc('get_my_staff_access');
      if (error || !current()) return;
      const staff = Array.isArray(data) ? data[0] : data;
      const account = staff?.status === 'active';
      grants.staffRole = account ? staff.role : null;

      if (config.affiliateOfficeEnabled !== true || (staff && !account) ||
          (staff?.role === 'coach' && staff.onboarding_status !== 'complete')) return;
      if (account) {
        const {data: permissions, error: permissionError} = await client.from('my_staff_permissions_view').select('*');
        if (permissionError || !current() || !permissions?.some(row => row.permission_key === 'referrals.manage' && row.allowed === true)) return;
      }
      grants.advocate = await dashboards.checkAdvocate({getSession});
    } catch {
      // Keep only options that have already been verified for this session.
    } finally {
      if (current()) {
        switcher.update(grants);
        switcherHost.hidden = false;
        portalLink.hidden = true;
      }
    }
  }

  function showDashboardHeader() {
    if (!switcher || headerEpoch === epoch) return;
    headerEpoch = epoch;
    void refreshDashboardOptions();
  }
  async function eventOperation(action, payload) {
    const {data, error} = await client.rpc('hhl_event_operations', {p_action:action, p_data:payload})
      .abortSignal(AbortSignal.timeout(15000));
    if (error || !data) throw error || Error();
    return data;
  }
  async function api(action, data = {}, route = 'staff') {
    const captured = epoch, user = currentUser, session = (await client.auth.getSession()).data.session;
    if (captured !== epoch || user !== currentUser) throw Error('Staff session changed.');
    if (!session || session.user.id !== user || !user) {clear(); throw Error('Sign in through the staff portal.');}
    // The isolated static TEST preview has no event API proxy.
    if (config.hhlClassGroupsPreview === true && config.supabaseUrl === 'https://ferlxtisjxdvkjkgkqiy.supabase.co'
        && route === 'staff' && ['overview','class-save'].includes(action)) {
      try {
        return await eventOperation(action, data);
      } catch (error) {
        if (captured === epoch && error?.code === '42501') {
          clear();
          notice.textContent = 'Current staff access does not allow this event action.';
        }
        throw Error('Check your staff access and refresh the class schedule to try again.');
      }
    }
    const response = await fetch('/api/health-hope-live/'+route, {method: 'POST', headers: {'Content-Type':'application/json', Authorization: 'Bearer ' + session.access_token}, body: JSON.stringify(route==='staff'?{action,data}:data), cache: 'no-store', signal: AbortSignal.timeout(15000)});
    if (captured !== epoch || user !== currentUser) throw Error('Staff session changed.');
    const result = await response.json();
    if (captured !== epoch || user !== currentUser) throw Error('Staff session changed.');
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        clear();
        logout.hidden = false;
        notice.textContent = 'Current staff access does not allow this event action.';
      }
      throw Error(result.error === 'zoom_held' ? 'Zoom integration remains held for release.' : 'The action is unavailable. Check access, the current session revision and required fields.');
    }
    return result;
  }
  function node(tag, text) {const element = document.createElement(tag); element.textContent = text; if (tag === 'button') element.className = 'button'; return element;}
  const connect = el('hhl-connect'), followForm = el('hhl-connect-form');
  const connectLinks = el('hhl-connect-links'), connectStatus = el('hhl-connect-status');
  let selectedGuest;
  function clearGuest() {
    selectedGuest = null;
    el('hhl-connect-name').textContent = connectStatus.textContent = '';
    connectLinks.replaceChildren();
    followForm.reset();
  }
  el('hhl-connect-close').onclick = () => connect.close();
  connect.addEventListener('close', () => { if (!connect.open) clearGuest(); });

  function connectGuest(person) {
    if (!allowed || !person.contact_id) return;
    clearGuest();
    selectedGuest = {id: person.contact_id, user: currentUser};
    el('hhl-connect-name').textContent = person.name;
    if (person.email) {
      const email = node('a', 'Email ' + person.email);
      email.className = 'button';
      email.href = 'mailto:' + encodeURIComponent(person.email).replace('%40', '@');
      connectLinks.append(email);
    }
    followForm.hidden = false;
    followForm.querySelector('button').disabled = false;
    connect.showModal();
  }

  followForm.addEventListener('submit', async event => {
    event.preventDefault();
    const guest = selectedGuest, submit = followForm.querySelector('button');
    if (!guest || !allowed || submit.disabled || followForm.hidden) return;
    const title = followForm.elements.task.value.trim();
    const due = new Date(followForm.elements.due.value);
    if (!title || !Number.isFinite(due.valueOf())) {
      connectStatus.textContent = 'Enter a task and a valid date and time.';
      return;
    }
    submit.disabled = true;
    connectStatus.textContent = 'Scheduling…';
    try {
      const {data, error} = await client.auth.getSession();
      if (guest !== selectedGuest) return;
      if (error || data.session?.user.id !== guest.user) { clear(); return; }
      // The server rechecks event and CRM access, and derives both staff IDs.
      const result = await client.rpc('hhl_schedule_follow_up', {
        p_contact_id:guest.id, p_title:title, p_due_at:due.toISOString()
      });
      if (guest !== selectedGuest) return;
      if (result.error || !result.data) {
        connectStatus.textContent = 'Could not schedule this task. Check your access and try again.';
        submit.disabled = false;
        return;
      }
      followForm.hidden = true;
      connectStatus.textContent = 'Follow-up scheduled for ' + due.toLocaleString() + '.';
      el('hhl-connect-close').focus();
    } catch {
      if (guest === selectedGuest) connectStatus.textContent = 'Save unconfirmed. Check your tasks before trying again.';
    }
  });

  function resetRegistrants() {
    if (connect.open) connect.close();
    clearGuest();
    registrantGeneration++;
    registrantsLoading = registrantsLoaded = false;
    masterOffset = 0;
    shownRegistrants.clear();
    for (const target of [masterRows, nextRows]) {
      target.replaceChildren();
      target.closest('.table-wrap').hidden = true;
    }
    masterSummary.textContent = nextSummary.textContent = nextDate.textContent = '';
    masterMore.hidden = nextDate.hidden = true;
  }

  function registrantRow(person, next = false) {
    const row = node('tr', '');
    const identity = node('td', '');
    identity.append(node('strong', person.name), node('small', person.email));
    const advocate = person.advocates.map(entry => entry.name).join(', ') || 'No Health Advocate link';
    const registration = next ? (person.status === 'confirmed' ? 'Confirmed' : 'Pending confirmation') : person.registered;
    const actions = node('td', '');
    const link = person.contact_id ? button('Connect & Follow-Up', () => connectGuest(person)) : node('a', 'Review identity');
    link.className = 'button';
    if (!person.contact_id) {
      link.href = '#review-queue';
      link.dataset.hhlReviewLink = '';
    }
    actions.append(link);
    if (person.contact_id) actions.append(historyButton(person));
    row.append(identity, node('td', advocate), node('td', registration), actions);
    return row;
  }

  async function loadRegistrants(append = false) {
    if (!allowed || registrantsLoading) return;
    const generation = ++registrantGeneration;
    registrantsLoading = masterMore.disabled = true;
    if (!append) masterSummary.textContent = nextSummary.textContent = 'Loading registrants…';
    try {
      const data = await api('registrants', {offset: append ? masterOffset : 0});
      if (generation !== registrantGeneration) return;
      for (const person of data.people) {
        const key = person.contact_id || person.registration_id;
        if (shownRegistrants.has(key)) continue;
        shownRegistrants.add(key);
        masterRows.append(registrantRow(person));
      }
      masterOffset += data.people.length;
      masterRows.closest('.table-wrap').hidden = !masterRows.children.length;
      masterMore.hidden = !data.has_more;
      masterSummary.textContent = data.total
        ? `Showing ${shownRegistrants.size} of ${data.total} ${data.total === 1 ? 'registrant' : 'registrants'}.`
        : 'No registered guests are available.';
      if (!append) {
        nextDate.hidden = !data.next_session;
        nextDate.textContent = data.next_session ? eventLabel(data.next_session) : '';
        nextRows.replaceChildren(...data.next_people.map(person => registrantRow(person, true)));
        nextRows.closest('.table-wrap').hidden = !data.next_people.length;
        nextSummary.textContent = !data.next_session ? 'No upcoming published session is scheduled.'
          : data.next_total ? `${data.next_total} signed up` : 'No guests have signed up for this session.';
      }
      registrantsLoaded = true;
    } catch {
      if (generation === registrantGeneration) {
        masterSummary.textContent = 'The master list could not load. Try refreshing.';
        if (!append) nextSummary.textContent = 'The next session list could not load. Try refreshing.';
      }
    } finally {
      if (generation === registrantGeneration) registrantsLoading = masterMore.disabled = false;
    }
  }

  function button(label, action) {const element = node('button', label); element.type = 'button'; element.onclick = async () => {element.disabled = true; const captured = epoch; try {await action();} catch (error) {if (captured === epoch) notice.textContent = error.message;} finally {element.disabled = false;}}; return element;}
  const stageLabel = stage => ({registered_guest:'Registered Guest',engaged_guest:'Engaged Guest',prospective_client:'Prospective Client',client:'Client (existing onboarding)',lead:'Lead (existing relationship)',assessment_lead:'Assessment Lead (existing relationship)',webinar_lead:'Webinar Lead (existing relationship)',applicant:'Applicant (existing relationship)',inactive:'Inactive (existing relationship)'})[stage] || 'Existing CRM relationship';
  function reviewForm(label, action, data, after) {
    const form=node('form','');form.className='hhl-review-form';form.dataset.hhlAction=action;const reason=node('input','');reason.required=true;reason.minLength=5;reason.maxLength=500;reason.placeholder='Reason / evidence for this staff action';reason.setAttribute('aria-label',reason.placeholder);const save=node('button',label);save.type='submit';form.append(reason,save);
    form.onsubmit=async event=>{event.preventDefault();if(!form.reportValidity()||busy||!allowed)return;busy=true;save.disabled=true;const captured=epoch;try{await api(action,{...data,reason:reason.value});if(captured===epoch)await after();}catch(error){if(captured===epoch)notice.textContent=error.message;}finally{busy=false;save.disabled=false;}};
    return form;
  }
  const when = value => new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', dateStyle:'medium', timeStyle:'short'}).format(new Date(value)) + ' Eastern';
  function easternInput(value) {const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {timeZone:'America/New_York', year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(value)).filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;}
  function downloadEventData(data,name) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));const link=node('a','Download event data');link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  function manualAttendanceForm(row,person) {
    const section=node('details','');section.append(node('summary','Record verified manual attendance'),node('p','Use direct host observation or a verified Zoom report. This is manual attendance. Verify the person and selected session; do not enter health details.'));
    const form=node('form','');form.className='hhl-form-card';form.dataset.hhlAction='manual-attendance';
    const source=node('select','');source.setAttribute('aria-label','Manual attendance evidence');for(const[value,label]of [['host_observed','Host personally observed attendance'],['verified_zoom_report','Reviewed Zoom attendance report']]){const option=node('option',label);option.value=value;source.append(option);}
    const timeLabel=node('label','Observed attendance time (Eastern)'),time=node('input','');time.type='datetime-local';time.required=true;timeLabel.append(time);
    const uuidLabel=node('label','Actual Zoom run UUID, if available (optional)'),instance=node('input','');instance.maxLength=200;uuidLabel.append(instance);
    const verifiedLabel=node('label','I verified this person attended this session '),verified=node('input','');verified.type='checkbox';verified.required=true;verifiedLabel.prepend(verified);
    const reasonLabel=node('label','Brief evidence reference; no health details'),reason=node('input','');reason.required=true;reason.minLength=5;reason.maxLength=500;reasonLabel.append(reason);
    const save=node('button','Save verified manual attendance');save.type='submit';form.append(source,timeLabel,uuidLabel,verifiedLabel,reasonLabel,save);section.append(form);const requestId=crypto.randomUUID(),generation=historyGeneration;
    form.onsubmit=async event=>{event.preventDefault();if(busy||!allowed||!form.reportValidity())return;busy=true;save.disabled=true;const captured=epoch;try{await api('manual-attendance',{request_id:requestId,registration_id:row.registration_id,expected_attended_at:row.attendance_method === 'email_link' ? null : row.attended_at,eastern_observed_at:time.value,instance_uuid:instance.value||null,evidence_source:source.value,identity_verified:verified.checked,reason:reason.value});if(captured===epoch&&generation===historyGeneration&&contact===person.contact_id)await history(person);}catch(error){if(captured===epoch)notice.textContent=error.message;}finally{busy=false;save.disabled=false;}};
    return section;
  }
  function acceptanceForm(scope,sessions) {
    const section=el('hhl-acceptance-case');section.replaceChildren(node('p',`One synthetic case: ${scope.email}. Window ends ${when(scope.expires_at)}. Public registration stays held. This uses the website registration handler; a saved registration is not a delivery receipt.`));
    const selected=sessions.find(row=>row.id===scope.session_id);
    if(!selected||selected.status!=='published'||selected.join_mode!=='manual'||selected.revision!==scope.revision){section.append(node('p','The configured test session is unavailable or changed. Review the session and test pins before submitting.'));return;}
    section.append(node('p','Selected Thursday session: '+when(selected.starts_at)+' · Shared Zoom link'));
    const form=node('form','');form.className='hhl-form-card';form.dataset.hhlAction='acceptance-register';const first=node('input',''),last=node('input','');first.required=last.required=true;first.maxLength=last.maxLength=100;first.value='HHL';last.value='Acceptance Test';first.setAttribute('aria-label','Synthetic first name');last.setAttribute('aria-label','Synthetic last name');
    const consentLabel=node('label','I authorize the confirmation for this controlled test '),consent=node('input','');consent.type='checkbox';consent.required=true;consentLabel.prepend(consent);const save=node('button','Submit synthetic registration');save.type='submit';form.append(first,last,consentLabel,node('p','Optional marketing: off. This test does not subscribe the inbox to marketing.'),save);section.append(form);
    form.onsubmit=async event=>{event.preventDefault();if(busy||!allowed||!form.reportValidity())return;busy=true;save.disabled=true;const captured=epoch;try{await api('register',{request_id:scope.request_id,session_id:scope.session_id,first_name:first.value,last_name:last.value,email:scope.email,event_notifications:consent.checked,marketing_requested:false,source:'health_hope_live_website',company_website:''},'register');if(captured===epoch)notice.textContent='Synthetic request accepted. Verify the saved CRM record, confirmation delivery and joining details before accepting the test.';}catch(error){if(captured===epoch)notice.textContent=error.message;}finally{busy=false;save.disabled=false;}};
  }
  function privacyForm(person) {
    const section=node('details','');section.append(node('summary','Verified event export or deletion'));
    section.append(node('p','Verify the requester through an approved contact channel. This covers event data only; shared CRM, client, health, financial and independently governed consent records remain separate. Do not enter health details.'));
    const form=node('form','');form.className='hhl-review-form';const kind=node('select','');kind.setAttribute('aria-label','Event privacy request type');for(const [value,label]of [['export','Export event data'],['delete','Delete event data']]){const option=node('option',label);option.value=value;kind.append(option);}
    const verifiedLabel=node('label','I verified the requester’s identity and request '),verified=node('input','');verified.type='checkbox';verified.required=true;verifiedLabel.prepend(verified);const save=node('button','Open verified request');save.type='submit';const result=node('div','');form.append(kind,verifiedLabel,save);section.append(form,result);
    form.onsubmit=async event=>{event.preventDefault();if(busy||!allowed||!form.reportValidity())return;busy=true;save.disabled=true;const captured=epoch;
      try{const data=await api('privacy-open',{request_id:crypto.randomUUID(),contact_id:person.contact_id,kind:kind.value,identity_verified:verified.checked,verification:'verified_contact_request'});if(captured!==epoch)return;
        result.replaceChildren(node('p','Verified request expires in 15 minutes. Export files contain event data only; transfer them through an approved secure channel.'));
        if(kind.value==='export'){result.append(button('Download verified event export',async()=>{const data=await api('privacy-export',{case_id:dataCase});if(captured===epoch&&data.registrations)downloadEventData(data,'health-hope-live-event-export.json');}));const dataCase=data.case_id;}
        else{result.append(node('p','Event delivery is now on hold. Complete provider cleanup and wait until '+when(data.safe_after)+' before deletion. Shared contacts are preserved.'));
          const label=node('label','Any required Zoom/email provider cleanup has been completed or verified under its approved retention policy '),box=node('input','');box.type='checkbox';label.prepend(box);result.append(label,button('Complete verified event deletion',async()=>{await api('privacy-delete',{case_id:data.case_id,provider_cleanup_confirmed:box.checked});if(captured===epoch)await load();}));}
      }catch(error){if(captured===epoch)notice.textContent=error.message;}finally{busy=false;save.disabled=false;}
    };return section;
  }
  function closeHistory(restoreFocus = false) {
    historyGeneration++;
    contact = null;
    el('hhl-history-panel').hidden = true;
    el('hhl-staff-history').replaceChildren();
    el('hhl-private-join').replaceChildren();
    el('hhl-private-join').hidden = true;
    if (restoreFocus) historyOpener?.focus();
    historyOpener = null;
  }
  function historyButton(person) {
    const opener = button('View session history', () => {
      if (!['registered-guests', 'verified-attendance'].includes(activePage)) {
        showPage('registered-guests', {navigate:true});
      }
      historyOpener = opener;
      return history(person);
    });
    opener.setAttribute('aria-controls', 'hhl-history-panel');
    return opener;
  }
  async function history(person) {
    const captured = epoch, generation = ++historyGeneration;
    contact = person.contact_id;
    const panel = el('hhl-history-panel'), list = el('hhl-staff-history');
    el('hhl-private-join').replaceChildren();
    el('hhl-private-join').hidden = true;
    el('hhl-history-title').textContent = person.name + ' · Session history';
    list.textContent = 'Loading registrations…';
    panel.hidden = false;
    panel.focus({preventScroll:true});
    panel.scrollIntoView?.({block:'start'});
    const current = () => captured === epoch && generation === historyGeneration && contact === person.contact_id;
    let rows;
    try {
      const result = await api('history', {contact_id: person.contact_id});
      rows = Array.isArray(result) ? result : result?.registrations;
      if (!Array.isArray(rows)) throw Error('Invalid history');
    } catch {
      if (current()) list.replaceChildren(node('p','We couldn’t load this history.'), button('Try again', () => history(person)));
      return;
    }
    if (!current()) return;
    list.replaceChildren();
    if (!rows.length) list.textContent = 'No retained registrations for this guest.';
    for (const row of rows) {
      const card = node('article', '');
      card.className = 'hhl-staff-card';
      const canceled = row.session_status === 'cancelled' || row.status === 'cancelled';
      card.append(node('h3', eventLabel(row)), node('p', 'Registered ' + when(row.registered_at) + ' · ' + (canceled ? 'Canceled' : row.status)));
      const method = row.attendance_method === 'email_link' ? 'Email link check-in'
        : row.attendance_method === 'manual' ? 'Host-verified attendance' : 'Zoom attendance';
      if (!canceled) card.append(node('p', row.attended_at ? method + ' · ' + when(row.attended_at)
        : row.attendance_status === 'no_show' ? 'Reviewed no-show' : 'No attendance recorded'));
      card.append(node('small', 'Registration reference ' + row.registration_id));
      if (row.attendance_method === 'manual') card.append(node('p', 'Attendance recorded manually from verified evidence.'));
      if (!canceled && !management.hidden && row.can_review_no_show) {
        card.append(manualAttendanceForm(row,person));
        const target=row.attendance_status==='no_show'?'unreviewed':'no_show';
        card.append(node('p','Confirm attendance evidence before recording a no-show. Unmatched participants must be resolved first.'),reviewForm(target==='no_show'?'Record reviewed no-show':'Clear no-show for review','attendance-status',{registration_id:row.registration_id,attendance_status:target,expected_status:row.review_status || row.attendance_status},()=>history(person)));
      }
      if (!canceled && row.status === 'confirmed' && Date.parse(row.starts_at) + 30 * 60000 > Date.now()) card.append(button('Show private joining info', async () => {
        el('hhl-private-join').replaceChildren(); el('hhl-private-join').hidden = true;
        const info = await api('join-info', {registration_id:row.registration_id});
        if (captured !== epoch || generation !== historyGeneration || contact !== person.contact_id) return;
        if (typeof info.join_url !== 'string' || !/^https:\/\/([a-z0-9-]+\.)?zoom\.us\/j\/\d+(?:\?[^\s]*)?$/.test(info.join_url)) throw Error('Joining information is not ready.');
        const target = el('hhl-private-join'); target.replaceChildren(node('p','Share this private link only with the intended registrant.'));
        const link = node('a',info.join_url); link.href = info.join_url; link.rel = 'noreferrer noopener'; link.target='_blank'; target.append(link, button('Copy joining link', () => navigator.clipboard.writeText(info.join_url))); target.hidden=false;
      }));
      card.append(node('p', 'Event notices: ' + (row.event_notifications ? 'on' : 'off') + ' · Optional marketing requested: ' + (row.marketing_requested ? 'yes' : 'no')));
      if (!management.hidden) {const withdrawal=node('form','');withdrawal.className='hhl-review-form';const eventLabel=node('label','Stop event notices '),eventBox=node('input','');eventBox.type='checkbox';eventLabel.prepend(eventBox);const marketingLabel=node('label','Withdraw optional marketing request '),marketingBox=node('input','');marketingBox.type='checkbox';marketingLabel.prepend(marketingBox);const reason=node('input','');reason.required=true;reason.minLength=5;reason.maxLength=500;reason.placeholder='Recipient request / reason';reason.setAttribute('aria-label',reason.placeholder);const save=node('button','Record requested withdrawal');save.type='submit';withdrawal.append(eventLabel,marketingLabel,reason,save);withdrawal.onsubmit=async event=>{event.preventDefault();if(!withdrawal.reportValidity()||busy)return;busy=true;try{await api('withdraw-consent',{registration_id:row.registration_id,withdraw_event:eventBox.checked,withdraw_marketing:marketingBox.checked,reason:reason.value});if(captured===epoch && generation===historyGeneration)await history(person);}catch(error){if(captured===epoch)notice.textContent=error.message;}finally{busy=false;}};card.append(withdrawal);}
      el('hhl-staff-history').append(card);
    }
  }
  async function teamSchedule(action, payload = {}) {
    const captured = epoch;
    const {data,error} = await client.rpc('hhl_team_schedule', {p_action:action,p_data:payload})
      .abortSignal(AbortSignal.timeout(15000));
    if (captured !== epoch || error || !data) throw Error('Team meetings are unavailable. Check your access and refresh.');
    return data;
  }

  async function showTeamSchedule() {
    workspaceTitle.textContent = 'Team meetings';
    document.querySelector('.hhl-staff-schedule').hidden = true;
    notice.textContent = 'Checking team access…';
    const captured = epoch;
    const meetings = await teamSchedule('list');
    if (captured !== epoch) return;
    const list = el('hhl-team-list');
    for (const meeting of meetings) {
      const card = node('article','');
      card.className = 'hhl-staff-card';
      card.append(node('h3',meeting.title),node('p',when(meeting.starts_at)+' · '+meeting.minutes+' min'));
      if (meeting.description) card.append(node('p',meeting.description));
      if (meeting.has_zoom) card.append(button('Join on Zoom', async () => {
        const url = await teamSchedule('join',{id:meeting.id,starts_at:meeting.starts_at});
        if (captured !== epoch) return;
        if (!/^https:\/\/([a-zA-Z0-9-]+\.)*zoom\.(us|com)\/(j|my)\//.test(url)) throw Error('Meeting link unavailable.');
        window.location.assign(url);
      }));
      list.append(card);
    }
    el('hhl-team-view').hidden = false;
    el('hhl-sign-in').hidden = true;
    notice.textContent = meetings.length ? 'Times shown in Eastern time.' : 'No team meetings are scheduled for you.';
  }

  async function loadTeamEditor() {
    const captured = epoch, generation = overviewGeneration;
    const list = el('hhl-managed-meetings');
    list.replaceChildren();
    try {
      const meetings = await teamSchedule('manage');
      if (captured === epoch && generation === overviewGeneration) renderClasses(meetings,list);
    } catch {
      if (captured === epoch && generation === overviewGeneration) list.textContent = 'Unable to load meetings. Refresh to try again.';
    }
  }

  function meetingMode(audience) {
    const team = Boolean(audience);
    const field = classFields.audience;
    field.value = audience || 'team';
    el('hhl-team-audience').hidden = field.disabled = !team;
    el('hhl-access').disabled = el('hhl-access').hidden = team;
    el('hhl-manage-groups').disabled = team;
    updateFormLabels();
  }
  function updateFormLabels() {
    const team = !classFields.audience.disabled;
    const meeting = typeKind.value === 'meeting';
    el('hhl-form-title').textContent = team ? 'Private team meeting' : groupProgramming ? 'Group class or member meeting' : 'Group class';
    el('hhl-name-label').textContent = team ? 'Meeting name' : meeting ? 'Member meeting name' : 'Class name';
    el('hhl-start-label').textContent = team || meeting ? 'First meeting (Eastern)' : 'First class (Eastern)';
    el('hhl-zoom-hint').textContent = team ? 'Only the selected team can open the meeting link.' : 'Members can open the Zoom link after registration.';
    classForm.querySelector('[type=submit]').textContent = team ? 'Save meeting' : meeting ? 'Save member meeting' : 'Save class';
    classForm.querySelector('[type=reset]').textContent = team ? 'Return to member form' : meeting ? 'Clear meeting' : 'Clear class';
  }
  el('hhl-new-meeting').onclick = () => {
    classForm.reset();
    meetingMode('team');
    classFields.title.focus();
  };

  function typeLabel(type) {
    if (!groupProgramming) return type.name;
    return (type.kind === 'meeting' ? 'Meeting' : 'Class') + ' · ' + type.name;
  }
  function sessionDetails(item) {
    const type = classTypes.get(item.class_type_id);
    const label = type ? typeLabel(type) : item.class_type_id ? 'Type unavailable' : !item.audience && 'General class';
    const status = {published:'Published',draft:'Draft',cancelled:'Canceled'}[item.status];
    return [status, label, when(item.starts_at), item.minutes + ' min', classSummary(item),
      item.until_date && 'through ' + item.until_date, item.zoom_url && 'Zoom'].filter(Boolean).join(' · ');
  }
  function renderClasses(classes,list = el('hhl-classes')) {
    const form = el('hhl-class-form');
    list.replaceChildren();
    for (const item of classes) {
      const row = node('div', '');
      row.className = 'list-row';
      const copy = node('div', '');
      copy.append(node('strong', item.title), node('p', sessionDetails(item)));
      if (item.group_id) copy.append(node('strong', 'Group only · ' + (groups.has(item.group_id) ? groupLabel(groups.get(item.group_id)) : 'Group unavailable')));
      if (item.audience) copy.append(node('strong', {staff:'Staff only',advocates:'Health advocates only',team:'Staff and health advocates'}[item.audience]));
      const meeting = classTypes.get(item.class_type_id)?.kind === 'meeting';
      row.append(copy, button(item.audience ? 'Edit meeting' : meeting ? 'Edit member meeting' : 'Edit class', () => {
        form.reset();
        meetingMode(item.audience);
        for (const key of ['id','title','minutes','repeat','until_date','status','revision','description','zoom_url']) {
          form.elements[key].value = item[key] ?? '';
        }
        form.elements.eastern_start.value = easternInput(item.starts_at);
        for (const box of dayBoxes) box.checked = item.weekdays?.includes(Number(box.value)) ?? false;
        updateSchedule();
        classFields.zoom_url.oninput();
        chooseType(item.class_type_id || '');
        chooseGroup(item.group_id || '');
        form.elements.title.focus();
      }));
      list.append(row);
    }
  }

  function renderGuests(data, append = false) {
    if (!append) {
      people.replaceChildren();
      guestOffset = 0;
    }
    for (const person of data.people) {
      const card = node('article', '');
      card.className = 'hhl-staff-card';
      card.append(node('h3', person.name), node('p', person.email));
      const attended = Number(person.attended);
      const tally = (n, action) => n + (n === 1 ? ' session ' : ' sessions ') + action;
      card.append(node('p', tally(person.registered, 'registered') + ' · ' + tally(attended, 'attended')));
      if (person.link_checkins) card.append(node('p', 'Email link check-ins · ' + person.link_checkins));
      if (person.registration_status) card.append(node('p', 'Registration · ' + person.registration_status));
      if (person.relationship_stage) card.append(node('p', 'CRM relationship · ' +
        (person.active_client ? 'Active Client (approved onboarding)' : stageLabel(person.relationship_stage))));
      card.append(historyButton(person));
      card.dataset.hhlAttended = String(attended > 0);
      if (data.can_manage && person.can_progress && ['registered_guest','engaged_guest'].includes(person.relationship_stage)) {
        const next = person.relationship_stage === 'registered_guest' ? 'engaged_guest' : 'prospective_client';
        card.append(node('p', next === 'engaged_guest'
          ? 'Record a deliberate staff review of engagement. Attendance alone does not advance the relationship.'
          : 'Record an expression of client interest or a deliberate staff qualification decision. Enrollment and access remain separate.'),
          reviewForm('Mark ' + stageLabel(next), 'guest-stage', {contact_id:person.contact_id,stage:next,expected_stage:person.relationship_stage}, load));
      }
      if (data.can_manage) card.append(privacyForm(person));
      people.append(card);
    }
    guestOffset += data.people.length;
    moreGuests.hidden = !data.has_more;
    el('hhl-participation-summary').textContent = searchCriteria.session_id
      ? eventFilter.selectedOptions[0].textContent + ' · ' + guestOffset + ' shown' : '';
    updatePeopleView();
  }
  async function searchGuests(append = false) {
    const request = ++searchRequest;
    if (!append) {
      closeHistory();
      searchCriteria = {query:el('hhl-people-query').value.trim(), session_id:eventFilter.value || null};
      people.replaceChildren();
      peopleEmpty.hidden = moreGuests.hidden = true;
    }
    const summary = el('hhl-participation-summary');
    summary.textContent = 'Loading guests…';
    moreGuests.disabled = true;
    try {
      const data = await api('guests', {...searchCriteria, offset:append ? guestOffset : 0});
      if (request === searchRequest) renderGuests(data, append);
    } catch {
      if (request === searchRequest) summary.textContent = 'Guests could not load. Try searching again.';
    } finally {
      if (request === searchRequest) moreGuests.disabled = false;
    }
  }

  function showSessionDetails(card, session, status, joining) {
    const dialog = node('dialog',''), content = node('div','');
    dialog.className = 'office-dialog';
    dialog.setAttribute('aria-label',eventLabel(session));
    content.className = 'dialog-inner';
    content.append(node('h3',eventLabel(session)), node('p',status + ' · ' + joining));
    if (session.public_note) content.append(node('p',session.public_note));
    if (session.status !== 'cancelled' && session.closes_at) content.append(node('p','Registration closes ' + when(session.closes_at)));
    content.append(node('p',session.registered + ' registered · ' + session.attended + ' attended'),
      button('Close', () => dialog.close()));
    dialog.append(content);
    dialog.addEventListener('close', () => dialog.remove());
    // Clear the read-only view with its source card on refresh or sign-out.
    card.append(dialog);
    dialog.showModal();
  }

  function confirmCancellation(card, session) {
    if (!allowed || busy || management.hidden || !card.isConnected) return;
    const date = when(session.starts_at);
    const dialog = node('dialog',''), content = node('div',''), form = node('form','');
    dialog.className = 'office-dialog';
    dialog.setAttribute('aria-labelledby','hhl-cancel-title');
    content.className = 'dialog-inner';
    const title = node('h3','Cancel Health & Hope Live for ' + date + '?');
    title.id = 'hhl-cancel-title';
    content.append(title, node('p','Only this date will change. We’ll keep registrations on file as canceled and stop reminders. We’ll queue a cancellation email for guests who receive event notices.'));
    form.className = 'hhl-review-form';
    const reason = node('input',''), error = node('p','');
    reason.required = true;
    reason.minLength = 5;
    reason.maxLength = 500;
    reason.placeholder = 'Reason for canceling';
    reason.setAttribute('aria-label', reason.placeholder);
    error.setAttribute('role','alert');
    const keep = button('Keep session', () => dialog.close());
    const save = node('button','Confirm cancellation');
    save.type = 'submit';
    form.append(reason, keep, save);
    content.append(form, error);
    dialog.append(content);
    dialog.onclose = () => dialog.remove();
    dialog.oncancel = event => { if (save.disabled) event.preventDefault(); };
    form.onsubmit = async event => {
      event.preventDefault();
      if (busy || !allowed || !dialog.open || !card.isConnected || !form.reportValidity()) return;
      if (reason.value.trim().length < 5) {
        error.textContent = 'Enter a reason with at least five characters.';
        reason.focus();
        return;
      }
      const captured = epoch;
      busy = save.disabled = keep.disabled = true;
      try {
        // Keep the saved time, binding and note. The server checks the revision,
        // keeps the private link and leaves speaker details alone when omitted.
        const {id, revision, regular_date, starts_at, closes_at, join_mode, zoom_meeting_id, zoom_occurrence_id, public_note} = session;
        const result = await api('session-save', {id, revision, regular_date, starts_at, closes_at, join_mode,
          zoom_meeting_id, zoom_occurrence_id, public_note, status:'cancelled', reason:reason.value.trim()});
        if (captured !== epoch) return;
        if (result.session_id !== id) throw Error();
        dialog.close();
        if (sessionForm.elements.id.value === id) sessionForm.reset();
        await load();
        if (captured === epoch) notice.textContent = 'Canceled Health & Hope Live for ' + date + '.';
      } catch {
        if (captured === epoch) {
          const message = 'Refresh the schedule to check whether the session for ' + date + ' was canceled.';
          if (dialog.open && dialog.isConnected) error.textContent = message;
          else notice.textContent = message;
        }
      } finally {
        busy = save.disabled = keep.disabled = false;
      }
    };
    card.append(dialog);
    dialog.showModal();
  }

  async function load() {
    const captured = epoch, requestGeneration=++overviewGeneration; notice.textContent = 'Loading event history…'; historyGeneration++;contact=null;el('hhl-staff-sessions').replaceChildren();el('hhl-staff-people').replaceChildren();el('hhl-staff-history').replaceChildren();el('hhl-private-join').replaceChildren();el('hhl-private-join').hidden=true;el('hhl-history-panel').hidden=true;
    resetRegistrants();
    ++searchRequest;
    moreGuests.disabled = false;
    searchCriteria = {query:el('hhl-people-query').value.trim(), session_id:eventFilter.value || null};
    const data = await api('overview', searchCriteria); if (captured !== epoch || requestGeneration!==overviewGeneration) return;
    allowed = true; workspace.hidden=false; management.hidden=!data.can_manage; notice.textContent='Event history loaded.'; el('hhl-sign-in').hidden=true;
    setNavigation(true, data.can_manage);
    showDashboardHeader();
    el('hhl-acceptance-case').replaceChildren();el('hhl-acceptance-panel').hidden=!(data.can_manage&&data.acceptance_case);
    if(data.can_manage&&data.acceptance_case)acceptanceForm(data.acceptance_case,data.sessions);
    el('hhl-meeting-setup').replaceChildren();
    if (data.can_manage && data.meeting_setup) {
      const setup=data.meeting_setup;
      el('hhl-meeting-setup').textContent=`Provided by Justyn: ${setup.topic} (${setup.meeting_id}). Leave the optional override blank to use this meeting for new drafts. Shared-link setup; security and joining still need verification. The website controls each Thursday session. Automatic Zoom registration and attendance remain unverified/held.`;
      const session=el('hhl-session-form');
      if(!session.elements.id.value){
        if(!session.elements.zoom_meeting_id.value)session.elements.zoom_meeting_id.value=setup.meeting_id;
      }
    } else if (!data.can_manage) {el('hhl-weekly-form').reset();el('hhl-session-form').reset();}
    for (const key of ['registration_enabled','zoom_enabled','notifications_enabled']) el('hhl-settings-form').elements[key].checked = data.settings[key] === true;
    el('hhl-review-count').textContent = data.can_manage ? data.review_count + ' items need review.' : '';
    el('hhl-staff-sessions').replaceChildren(); el('hhl-staff-people').replaceChildren();
    // Presentation order only: retain the received objects and all existing actions.
    const rank=status=>status==='published'?0:status==='draft'?1:2;
    const sessions=[...data.sessions].sort((a,b)=>rank(a.status)-rank(b.status)||Date.parse(a.starts_at)-Date.parse(b.starts_at));
    // A refresh must never silently change an edited restricted class to General.
    classForm.reset();
    loadGroups(data.can_manage ? data.groups : null, data.classes || [], data.group_programming === true);
    loadClassTypes(data.class_types || []);
    renderClasses(data.classes || []);
    eventFilter.replaceChildren(new Option('All events and dates', ''));
    for (const item of sessions) eventFilter.add(new Option(eventLabel(item), item.id));
    if (sessions.some(item => item.id === searchCriteria.session_id)) eventFilter.value = searchCriteria.session_id;
    const nextSession=sessions.find(row=>row.status==='published'&&Date.parse(row.starts_at)>Date.now());
    const displayedSessions=nextSession?[nextSession,...sessions.filter(row=>row!==nextSession)]:sessions;
    let previousGroup=null;
    for (const session of displayedSessions) {
      const group=session.status==='published'?'Published Sessions':session.status==='draft'?'Draft Sessions':'Other Sessions';
      if(group!==previousGroup){const title=node('h3',group);title.className='hhl-session-group';el('hhl-staff-sessions').append(title);previousGroup=group;}
      const card=node('article','');card.className='hhl-staff-card hhl-session-card';card.dataset.status=session.status;
      const calendar=node('div','');calendar.className='hhl-session-calendar';calendar.setAttribute('aria-hidden','true');calendar.append(node('span',new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short'}).format(new Date(session.starts_at)).toUpperCase()),node('strong',new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',day:'numeric'}).format(new Date(session.starts_at))));
      const copy=node('div',''),badges=node('div',''),badge=node('span',({published:'Published',draft:'Draft',cancelled:'Canceled'})[session.status]||session.status);copy.className='hhl-session-copy';badges.className='hhl-session-badges';badge.className='hhl-session-badge';badges.append(badge);
      if(session===nextSession){const next=node('span','Next Scheduled');next.className='hhl-session-next';badges.append(next);}
      if(session.status!=='cancelled'&&session.join_mode==='zoom'&&!session.zoom_ready){const held=node('span','Joining Held');held.className='hhl-session-badge hhl-session-held';badges.append(held);}
      const heading=node('h3',''), open=node('button',when(session.starts_at));
      open.className='hhl-session-open';
      open.type='button';
      const editable = data.can_manage && session.status !== 'cancelled';
      if(!editable)open.setAttribute('aria-haspopup','dialog');
      heading.append(open);
      const joining=node('p',session.status==='cancelled'?'Registration closed':session.join_mode==='zoom'?(session.zoom_ready?'Zoom validated':'Zoom validation pending'):'Staff-managed joining link');joining.className='hhl-session-joining';copy.append(badges,heading,joining);
      if (speaker(session)) copy.append(node('p',speaker(session)));
      if (session.public_note) copy.append(node('p', session.public_note));
      const stats = node('dl', '');
      stats.className = 'hhl-session-stats';
      const count = button(String(session.registered), () => {
        eventFilter.value = session.id;
        el('hhl-people-query').value = '';
        showPage('registered-guests', {navigate:true, focus:true});
        return searchGuests();
      });
      count.className = 'button hhl-registered';
      count.setAttribute('aria-label', session.registered + ' registered for ' + eventLabel(session));
      for (const [label, value] of [['Registered',count],['Attended',String(session.attended)]]) {
        const metric = node('div', ''), amount = node('dd', '');
        amount.append(value);
        metric.append(node('dt', label), amount);
        stats.append(metric);
      }
      const actions=node('div','');actions.className='hhl-session-actions';card.append(calendar,copy,stats,actions);
      const openSession = () => {
        if (!allowed || !card.isConnected) return;
        if (!editable) return showSessionDetails(card,session,badge.textContent,joining.textContent);
        const form=el('hhl-session-form');
        form.reset();
        for(const key of ['id','revision','regular_date','status','join_mode','zoom_meeting_id','zoom_occurrence_id','public_note','guest_name','guest_topic'])
          form.elements[key].value=session[key]??'';
        form.elements.eastern_start.value=easternInput(session.starts_at);
        form.elements.eastern_close.value=!session.closes_at || session.closes_at===session.starts_at?'':easternInput(session.closes_at);
        form.elements.regular_date.readOnly=true;
        cancelOption.disabled = cancelOption.hidden = true;
        showPage('scheduling', {navigate: true, focus: true});
        form.elements.eastern_start.focus();
      };
      open.addEventListener('click',openSession);
      card.addEventListener('click',event => {
        if (event.target.closest('button,a,dialog')) return;
        open.focus({preventScroll:true});
        openSession();
      });
      if (editable) {
        actions.append(button('Edit session',openSession));
        if (['published','draft'].includes(session.status) && Date.parse(session.starts_at) > Date.now()) {
          const cancel = button('Cancel session', () => confirmCancellation(card,session));
          cancel.setAttribute('aria-label','Cancel session for ' + when(session.starts_at));
          cancel.setAttribute('aria-haspopup','dialog');
          actions.append(cancel);
        }
        if (session.join_mode==='zoom') actions.append(button('Validate Zoom occurrence',async()=>{await api('zoom-validate',{session_id:session.id});await load();}));
      }
      el('hhl-staff-sessions').append(card);
    }
    if(!data.sessions.length)el('hhl-staff-sessions').append(node('p','No event sessions have been configured.'));
    renderGuests(data);
    const route = window.location.hash;
    showPage(route === '#hhl-staff-main' ? activePage : route.slice(1));
  }
  // This route opens the same roster as the scheduler, without requesting
  // event history, registration records or schedule management privileges.
  const coachPanel = el('hhl-coach-groups');
  function canManageRoster() {
    return allowed && (!management.hidden || !coachPanel.hidden);
  }
  async function showCoachGroups(captured) {
    notice.textContent = 'Checking group access…';
    const {data, error} = await client.rpc('my_managed_groups').abortSignal(AbortSignal.timeout(15000));
    if (captured !== epoch) return;
    if (error || !Array.isArray(data)) {
      notice.textContent = error?.code === '42501' ? 'This account cannot manage groups.' : 'Could not load your groups. Refresh to try again.';
      return;
    }
    allowed = true;
    coachPanel.hidden = false;
    el('hhl-sign-in').hidden = true;
    workspaceTitle.textContent = 'Manage groups';
    document.querySelector('.hhl-staff-schedule').hidden = true;
    notice.textContent = '';
    loadGroups(data, [], true);
    openGroups();
  }
  async function boot() {
    if (signingOut) return;
    clear();
    const captured = epoch;
    try {
      const session = (await client.auth.getSession()).data.session;
      if (captured !== epoch) return;
      if (!session) {
        notice.textContent = 'Sign in through the staff portal to view event history.';
        el('hhl-sign-in').hidden = false;
        return;
      }
      currentUser = session.user.id;
      logout.hidden = false;
      if (window.location.hash === '#groups') await showCoachGroups(captured);
      else if (window.location.hash === '#team-meetings') await showTeamSchedule();
      else await load();
    } catch(error) {
      if (captured === epoch) notice.textContent = error.message;
    }
  }

  logout.addEventListener('click', async () => {
    if (signingOut) return;
    signingOut = true;
    clear();
    logout.hidden = false;
    logout.disabled = true;
    notice.textContent = 'Signing out…';
    try {
      const {error} = await client.auth.signOut();
      if (error) throw error;
    } catch {
      signingOut = false;
      logout.disabled = false;
      notice.textContent = 'Sign-out could not finish. Please try again.';
      return;
    }
    window.location.replace('/portal/');
  });
  function submit(form,action,build){form.addEventListener('submit',async event=>{event.preventDefault();if(busy||!allowed||!form.reportValidity())return;busy=true;const captured=epoch,submit=form.querySelector('[type=submit]');submit.disabled=true;try{
      const payload = build(form);
      if (action === 'session-save' && payload.status === 'cancelled') {
        // A future Thursday can be skipped before its first session is prepared.
        const date = payload.eastern_start?.replace('T',' ') || payload.regular_date + ' 18:30';
        if (payload.id || !window.confirm('Cancel Health & Hope Live for ' + date + ' Eastern? Other dates will stay the same.')) return;
      }
      if (action === 'class-save' && payload.audience) {
        await teamSchedule('save',payload);
        if (captured !== epoch) return;
        form.reset();
        await loadTeamEditor();
        if (captured === epoch) notice.textContent = 'Team meeting saved.';
        return;
      }
      await api(action,payload);if(captured!==epoch)return;form.reset();await load();
      if(captured === epoch && action==='session-save') showPage('event-operations',{navigate:true,focus:true});
      if(captured === epoch && action==='class-save') el('hhl-classes').scrollIntoView?.({block:'center'});}catch(error){if(captured===epoch)notice.textContent=error.message;}finally{busy=false;submit.disabled=false;}});}
  const classForm = el('hhl-class-form');
  const dayBoxes = [...classForm.querySelectorAll('[name=weekdays]')];
  const classFields = classForm.elements;
  const classTypes = new Map();
  const typeSelect = classFields.class_type_id;
  const typeKind = el('hhl-type-kind');
  const typeChange = el('hhl-type-change');
  const visibility = el('hhl-type-view');
  const registration = el('hhl-type-join');
  const groupDialog = el('hhl-groups'), groupPicker = el('hhl-group-picker');
  const groupControls = el('hhl-group-controls'), groupStatus = el('hhl-group-status');
  const groupQuery = el('hhl-group-query'), groupName = el('hhl-group-name');
  const groupType = el('hhl-group-type'), groupLinks = el('hhl-group-links');
  const groupUse = el('hhl-group-use'), groupSelect = classFields.group_id;
  const groupMembers = el('hhl-group-members'), groupCandidates = el('hhl-group-candidates');
  const groups = new Map();
  let groupProgramming = false, linkedClasses = [], originalGroup = '', groupRequest = 0;

  function groupLabel(group) {
    return group.group_type ? group.name + ' · ' + group.group_type : group.name;
  }
  function addGroup(group) {
    groups.set(group.id, group);
    groupPicker.add(new Option(groupLabel(group), group.id));
    groupSelect.add(new Option(groupLabel(group), group.id));
  }
  function showGroupSchedule(groupId) {
    if (!coachPanel.hidden) {
      groupLinks.replaceChildren(node('p', 'Group type · ' + (groups.get(groupId).group_type || 'Unspecified')));
      return;
    }
    const linked = linkedClasses.filter(item => item.group_id === groupId);
    groupLinks.replaceChildren(node('h3', 'Group schedule'));
    if (groupProgramming) groupLinks.append(node('p', 'Group type · ' + (groups.get(groupId).group_type || 'Unspecified')));
    if (!linked.length) groupLinks.append(node('p', 'No sessions linked yet.'));
    for (const item of linked) {
      const entry = node('div', '');
      entry.append(node('strong', item.title), node('p', sessionDetails(item)));
      groupLinks.append(entry);
    }
  }
  function resetRoster() {
    ++groupRequest;
    groupControls.disabled = false;
    groupName.value = groupType.value = groupQuery.value = groupStatus.textContent = groupLinks.textContent = '';
    groupMembers.replaceChildren();
    groupCandidates.replaceChildren();
    el('hhl-group-detail').hidden = groupUse.hidden = true;
  }
  function loadGroups(rows, classes = [], programming = false) {
    if (groupDialog.open) groupDialog.close();
    resetRoster();
    groups.clear();
    const enabled = Array.isArray(rows);
    groupProgramming = enabled && programming;
    groupType.disabled = groupType.parentElement.hidden = el('hhl-programming-help').hidden = !groupProgramming;
    el('hhl-class-nav').textContent = groupProgramming ? 'Groups, classes & meetings' : 'Classes & team meetings';
    el('hhl-classes-title').textContent = groupProgramming ? 'Group classes and member meetings' : 'Group classes';
    el('hhl-type-label').textContent = groupProgramming ? 'Class or meeting type' : 'Class type';
    linkedClasses = enabled ? classes.filter(item => item.group_id) : [];
    el('hhl-manage-groups').hidden = el('hhl-class-group').hidden = groupSelect.disabled = !enabled;
    groupPicker.replaceChildren(new Option('Choose a group…', ''));
    groupSelect.replaceChildren(new Option('No group restriction', ''));
    if (enabled) rows.forEach(addGroup);
    chooseGroup('');
  }
  function chooseGroup(id) {
    originalGroup = id;
    groupSelect.value = id;
    updateGroupAccess();
  }
  function updateGroupAccess() {
    const unknown = originalGroup && !groups.has(originalGroup);
    const limited = Boolean(groupSelect.value);
    const confirm = el('hhl-confirm-unlink');
    confirm.checked = false;
    confirm.disabled = el('hhl-unlink-group').hidden = !originalGroup || limited || Boolean(unknown);
    groupSelect.setCustomValidity(unknown ? 'Refresh and reopen this session to verify its group.' : '');
    typeSelect.options[0].text = limited ? 'General · group members' : 'General · all members';
    visibility.options[0].text = registration.options[0].text = limited ? 'All group members' : 'All members';
    el('hhl-group-hint').textContent = unknown ? groupSelect.validationMessage
      : limited ? 'Only members of this group can see this session. The type rules still apply.'
      : 'Choose a group to limit who can see and join each session.';
  }
  groupSelect.onchange = updateGroupAccess;

  function rosterRow(person, member) {
    const row = node('div', '');
    row.className = 'list-row';
    const identity = node('div', '');
    const label = member ? 'Remove' : 'Add';
    const suffix = person.contact_id.slice(-8);
    identity.append(node('strong', person.name), node('small', 'ID …' + suffix));
    const change = node('button', label);
    change.type = 'button';
    change.setAttribute('aria-label', label + ' ' + person.name + ' ' + suffix);
    change.onclick = () => {
      if (!row.isConnected || groupControls.disabled) return;
      if (member && !window.confirm('Remove ' + person.name + ' from ' + groups.get(groupPicker.value).name + ' and revoke access to its linked sessions?')) return;
      void requestGroup(member ? 'group-remove' : 'group-add', {contact_id:person.contact_id});
    };
    row.append(identity, change);
    return row;
  }
  async function requestGroup(action = 'group-roster', payload = {}) {
    if (!canManageRoster() || !groupDialog.open || groupControls.disabled) return;
    const captured = epoch, request = ++groupRequest;
    const current = () => captured === epoch && request === groupRequest && groupDialog.open && canManageRoster();
    groupControls.disabled = groupUse.hidden = true;
    groupStatus.textContent = action === 'group-roster' ? 'Loading members…' : 'Saving…';
    groupMembers.replaceChildren();
    groupCandidates.replaceChildren();
    let saved = '';
    try {
      const session = (await client.auth.getSession()).data.session;
      if (!current()) return;
      if (!session || session.user.id !== currentUser) return clear();
      if (action === 'group-create') {
        const group = await eventOperation(action, payload);
        if (!current()) return;
        addGroup(group);
        groupPicker.value = group.id;
        groupName.value = groupType.value = groupQuery.value = '';
        saved = 'Group created. ';
      } else if (action !== 'group-roster') {
        await eventOperation(action, {group_id:groupPicker.value, ...payload});
        if (!current()) return;
        saved = action === 'group-add' ? 'Member added. ' : 'Member removed. ';
      }
      const group_id = groupPicker.value;
      showGroupSchedule(group_id);
      el('hhl-group-detail').hidden = false;
      const {members, candidates} = await eventOperation('group-roster', {group_id, query:groupQuery.value.trim()});
      if (!current()) return;
      groupMembers.replaceChildren(...members.map(person => rosterRow(person, true)));
      groupCandidates.replaceChildren(...candidates.map(person => rosterRow(person, false)));
      if (!members.length) groupMembers.append(node('p','No members yet.'));
      if (!candidates.length) groupCandidates.append(node('p','No matching accounts.'));
      if (candidates.length === 25) groupCandidates.append(node('p','First 25 results. Refine your search to see more.'));
      groupStatus.textContent = saved + members.length + (members.length === 1 ? ' member' : ' members') + ' in ' + groups.get(group_id).name + '.';
      groupUse.hidden = !coachPanel.hidden;
    } catch (error) {
      if (!current()) return;
      if (error?.code === '42501') {
        clear();
        notice.textContent = 'Sign in with group management access to continue.';
        return;
      }
      groupStatus.textContent = error?.code === '23505' && action === 'group-create'
        ? 'That name is taken. Enter another group name.'
        : saved + 'Could not verify the group. Refresh and check membership before trying again.';
    } finally {
      if (current()) groupControls.disabled = false;
    }
  }
  function openGroups() {
    if (!canManageRoster() || groupSelect.disabled) return;
    resetRoster();
    groupPicker.value = groupSelect.value || '';
    groupDialog.showModal();
    if (groupPicker.value) void requestGroup();
    else (groups.size ? groupPicker : groupName).focus();
  }
  el('hhl-open-roster').onclick = el('hhl-manage-groups').onclick = el('hhl-edit-groups').onclick = openGroups;
  el('hhl-group-close').onclick = () => groupDialog.close();
  groupDialog.onclose = () => { if (!groupDialog.open) resetRoster(); };
  groupPicker.onchange = () => {
    resetRoster();
    if (groupPicker.value) void requestGroup();
  };
  el('hhl-create-group').onsubmit = event => {
    event.preventDefault();
    const name = groupName.value.trim(), group_type = groupType.value.trim();
    if (!name) groupStatus.textContent = 'Enter a group name.';
    else if (groupProgramming && !group_type) groupStatus.textContent = 'Enter a group type.';
    else void requestGroup('group-create', groupProgramming ? {name, group_type} : {name});
  };
  el('hhl-group-search').onsubmit = event => {
    event.preventDefault();
    if (groupPicker.value) void requestGroup();
  };
  groupUse.onclick = () => {
    groupSelect.value = groupPicker.value;
    updateGroupAccess();
    groupDialog.close();
    groupSelect.focus();
  };
  function loadClassTypes(types) {
    classTypes.clear();
    typeSelect.replaceChildren(new Option('General · all members',''));
    for (const type of types) {
      classTypes.set(type.id,type);
      typeSelect.add(new Option(typeLabel(type),type.id));
    }
    typeSelect.add(new Option(groupProgramming ? 'Create a class or meeting type…' : 'Create a class type…','new'));
    chooseType('');
  }
  function restrictJoin() {
    registration.options[0].disabled = visibility.value==='kids';
    if (registration.options[0].disabled && registration.value==='members') registration.value='kids';
    el('hhl-type-hint').hidden = visibility.value!=='kids' && registration.value!=='kids';
  }
  function chooseType(key,editing=false) {
    const type = classTypes.get(key);
    const adding = key==='new';
    typeSelect.value = key;
    typeSelect.required = Boolean(key && !adding && !type);
    typeKind.value = type?.kind || 'class';
    typeKind.disabled = typeKind.parentElement.hidden = !adding || !groupProgramming;
    updateFormLabels();
    classFields.class_type_name.value = '';
    classFields.class_type_name.disabled = el('hhl-type-name').hidden = !adding;
    el('hhl-type-edit').hidden = !type;
    typeChange.checked = editing;
    visibility.disabled = registration.disabled = !adding && !editing;
    visibility.value = type?.visibility ?? (adding ? 'kids' : 'members');
    registration.value = type?.registration ?? (adding ? 'kids' : 'members');
    restrictJoin();
  }
  typeSelect.onchange = () => chooseType(typeSelect.value);
  typeKind.onchange = updateFormLabels;
  typeChange.onchange = () => chooseType(typeSelect.value,typeChange.checked);
  visibility.onchange = registration.onchange = restrictJoin;
  const dayNames = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  const ordinal = ['first','second','third','fourth','fifth'];
  function classSummary(item) {
    if (item.repeat === 'custom') return (item.weekdays || []).map(n => dayNames[n-1].slice(0,3)).join(', ');
    if (item.repeat === 'monthly') return 'Monthly by date';
    if (item.repeat === 'monthly_weekday') return 'Monthly by weekday';
    return item.repeat === 'weekly' ? 'Weekly' : 'Once';
  }
  function updateSchedule() {
    const mode = classFields.repeat.value, custom = mode === 'custom';
    el('hhl-days').disabled = el('hhl-days').hidden = !custom;
    classFields.until_date.disabled = mode === 'once';
    const date = classFields.eastern_start.value.slice(0,10);
    classFields.until_date.min = date;
    const first = new Date(date+'T00:00:00Z');
    const weekday = (first.getUTCDay()+6)%7;
    let hint = '';
    if (custom) {
      if (date && !dayBoxes.some(box=>box.checked)) dayBoxes[weekday].checked = true;
      hint = 'Select all days, including the first session date.';
    } else if (mode === 'monthly_weekday') {
      const slot = date ? ordinal[Math.floor((first.getUTCDate()-1)/7)]+' '+dayNames[weekday] : 'weekday of the first session';
      hint = 'Repeats on the '+slot+' of each month. To rotate sessions, save a separate series for each week. Months without that weekday slot are skipped.';
    } else if (mode === 'monthly') {
      hint = 'Repeats on the same date each month. Months without that date are skipped.';
    }
    el('hhl-repeat-hint').textContent = hint;
    el('hhl-repeat-hint').hidden = !hint;
    dayBoxes.forEach((box,i) => box.setCustomValidity(custom && weekday===i && !box.checked ? 'Include the first session day.' : ''));
  }
  classFields.repeat.onchange = classFields.eastern_start.oninput = updateSchedule;
  el('hhl-days').onchange = updateSchedule;
  classFields.zoom_url.oninput = () => {
    const value = classFields.zoom_url.value.trim();
    const valid = /^https:\/\/([a-zA-Z0-9-]+\.)*zoom\.(us|com)\/(j\/[0-9]{9,12}|my\/[a-zA-Z0-9._-]+)(\?[^\s#\\]*)?$/.test(value);
    classFields.zoom_url.setCustomValidity(!value || valid ? '' : 'Use a Zoom meeting link starting with https:// and containing /j/ or /my/.');
  };
  classForm.onreset = () => {
    meetingMode(null);
    chooseType('');
    chooseGroup('');
    classFields.id.defaultValue = '';
    classFields.revision.defaultValue = '';
    classFields.zoom_url.setCustomValidity('');
    classFields.until_date.min = '';
    classFields.until_date.disabled = true;
    el('hhl-days').disabled = el('hhl-days').hidden = true;
    el('hhl-repeat-hint').hidden = true;
    dayBoxes.forEach(box=>box.setCustomValidity(''));
  };
  submit(classForm,'class-save',form=>{
    const data = new FormData(form);
    const payload = {...Object.fromEntries(data), weekdays:data.getAll('weekdays').map(Number)};
    const adding = typeSelect.value==='new';
    delete payload.class_type_name;
    if (payload.audience) return payload;
    if (adding || typeChange.checked) {
      if (adding) payload.class_type_id = '';
      payload.type_rules = {visibility:visibility.value,registration:registration.value,
        ...(adding ? {name:classFields.class_type_name.value.trim()} : {revision:classTypes.get(typeSelect.value).revision})};
      if (adding && groupProgramming) payload.type_rules.kind = typeKind.value;
    }
    return payload;
  });
  submit(el('hhl-weekly-form'),'prepare-weekly',form=>Object.fromEntries(new FormData(form)));
  const sessionForm = el('hhl-session-form');
  const cancelOption = sessionForm.elements.status.querySelector('[value="cancelled"]');
  submit(sessionForm,'session-save',form=>Object.fromEntries(Array.from(new FormData(form),([k,v])=>[k,v===''?null:v])));
  submit(el('hhl-settings-form'),'settings',form=>({reason:form.elements.reason.value,registration_enabled:form.elements.registration_enabled.checked,zoom_enabled:form.elements.zoom_enabled.checked,notifications_enabled:form.elements.notifications_enabled.checked}));
  sessionForm.addEventListener('reset',()=>{
    sessionForm.elements.regular_date.readOnly = false;
    sessionForm.elements.id.defaultValue = sessionForm.elements.revision.defaultValue = '';
    cancelOption.disabled = cancelOption.hidden = false;
  });
  el('hhl-people-search').addEventListener('submit', event => { event.preventDefault(); void searchGuests(); });
  eventFilter.onchange = () => searchGuests();
  moreGuests.onclick = () => searchGuests(true);
  el('hhl-staff-refresh').onclick=()=>{const captured=epoch;load().catch(error=>{if(captured===epoch)notice.textContent=error.message;});};
  masterMore.onclick = () => loadRegistrants(true);
  el('hhl-history-close').onclick = () => closeHistory(true);
  el('hhl-history-panel').onkeydown = event => { if (event.key === 'Escape') closeHistory(true); };
  el('hhl-privacy-refresh').onclick=async()=>{
    const captured=epoch;el('hhl-privacy-queue').replaceChildren();
    try{const data=await api('privacy-overview');if(captured!==epoch)return;const target=el('hhl-privacy-queue');target.append(node('p','Retention worker: '+(data.retention.enabled?'enabled':'held')+' · Provider policy: '+(data.retention.provider_ready?'verified':'pending')+' · Last heartbeat: '+(data.retention.healthy_at?when(data.retention.healthy_at):'not recorded')));
      if(!data.can_manage_all){target.append(node('p','Provider manifests require existing All People management scope.'));return;}
      for(const row of data.sessions){const card=node('article','');card.className='hhl-staff-card';card.append(node('h3',when(row.starts_at)),node('p','Retention deadline: '+when(row.expires_at)+' · Provider cleanup: '+(row.provider_cleanup_ready?'attested':'pending')),button('Download private provider cleanup manifest',async()=>{const manifest=await api('privacy-provider-manifest',{session_id:row.session_id});if(captured===epoch)downloadEventData(manifest,'health-hope-live-provider-cleanup.json');}));const label=node('label','External provider cleanup or approved provider retention has been verified '),box=node('input','');box.type='checkbox';label.prepend(box);card.append(label,button('Record provider cleanup attestation',async()=>{if(!box.checked)throw Error('Verify provider cleanup before attesting.');await api('privacy-provider-attest',{session_id:row.session_id,provider_cleanup_confirmed:box.checked});if(captured===epoch)el('hhl-privacy-refresh').click();}));target.append(card);}
    }catch(error){if(captured===epoch)notice.textContent=error.message;}
  };
  el('hhl-load-reviews').onclick=async()=>{
    const captured=epoch;el('hhl-reviews').replaceChildren();
    try{const data=await api('review-list',{reason:'Staff requested event review queue'});if(captured!==epoch)return;
      for(const [group,rows]of Object.entries(data)){const title=node('h3',group);el('hhl-reviews').append(title);for(const row of rows){const card=node('article','');card.className='hhl-staff-card';card.append(node('pre',JSON.stringify(row,null,2)));
        if(group==='attendance'){const binding=node('form','');binding.className='hhl-review-form';const session=node('input','');session.required=true;session.placeholder='Reviewed event session ID';session.setAttribute('aria-label',session.placeholder);const reason=node('input','');reason.required=true;reason.minLength=5;reason.maxLength=500;reason.placeholder='Binding evidence';reason.setAttribute('aria-label',reason.placeholder);const save=node('button','Bind reviewed Zoom instance');save.type='submit';binding.append(session,reason,save);binding.onsubmit=async event=>{event.preventDefault();if(!binding.reportValidity()||busy)return;busy=true;try{await api('bind-instance',{session_id:session.value,meeting_id:row.meeting_id,instance_uuid:row.instance_uuid,reason:reason.value});if(captured===epoch)notice.textContent='Reviewed Zoom instance bound. Resolve the participant only after checking the intended registration.';}catch(error){if(captured===epoch)notice.textContent=error.message;}finally{busy=false;}};card.append(binding);}
        if(group==='identities'||group==='attendance'){
          const form=node('form','');form.className='hhl-review-form';const input=node('input','');input.required=true;input.placeholder=group==='identities'?'Verified master contact ID':'Verified registration ID';input.setAttribute('aria-label',input.placeholder);const reason=node('input','');reason.required=true;reason.minLength=5;reason.maxLength=500;reason.placeholder='Reason and evidence';reason.setAttribute('aria-label',reason.placeholder);const save=node('button','Resolve review');save.type='submit';form.append(input,reason,save);form.onsubmit=async event=>{event.preventDefault();if(!form.reportValidity()||busy)return;busy=true;try{await api(group==='identities'?'identity-resolve':'attendance-resolve',{...(group==='identities'?{registration_id:row.id,contact_id:input.value}:{event_key:row.event_key,registration_id:input.value}),reason:reason.value});if(captured===epoch){card.remove();await load();}}catch(error){if(captured===epoch)notice.textContent=error.message;}finally{busy=false;}};card.append(form);
        }
        el('hhl-reviews').append(card);
      }}
    }catch(error){if(captured===epoch)notice.textContent=error.message;}
  };
  client.auth.onAuthStateChange((event,session)=>{
    if(signingOut||event==='INITIAL_SESSION')return;
    if(event==='TOKEN_REFRESHED'&&session?.user.id===currentUser){queueMicrotask(refreshDashboardOptions);return;}
    clear();queueMicrotask(boot);
  });
  document.addEventListener('visibilitychange',()=>{if(document.hidden){clear();notice.textContent='Event history cleared while this page is hidden.';}else boot();});
  window.addEventListener('pagehide',clear);boot();
})();
