(() => {
  'use strict';

  const el = id => document.getElementById(id);
  const status = el('family-status');
  const signIn = el('family-sign-in');
  const signOut = el('family-sign-out');
  const retry = el('family-retry');
  const tabs = document.querySelector('.family-tabs');
  const tabButtons = [...tabs.querySelectorAll('[role="tab"]')];
  const calendarTab = el('family-tab-calendar');
  const navigation = el('family-nav');
  const familyHealth = el('family-health');
  const dialog = el('family-dialog');
  const form = el('family-form');
  const formStatus = el('family-form-status');
  const remove = el('family-remove');
  const submit = el('family-submit');
  const add = el('family-add');
  const listIds = ['family-members', 'family-kid-members', 'family-goals', 'family-requests', 'family-schedule'];
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  const requestLabels = { add_member: 'Add member', update_member: 'Change profile', remove_member: 'Remove member' };
  const summaryCategories = {
    coaching_sessions: ['coaching session', 'coaching sessions'],
    workouts: ['workout', 'workouts'],
    meals: ['meal', 'meals'],
    goals_due: ['goal due', 'goals due'],
    challenges_ending: ['challenge ending', 'challenges ending']
  };
  const requestMessages = new Set([
    'Active member access is required', 'Family Hub is not included with this membership',
    'First name is required', 'Choose a valid family relationship', 'Sex must be male or female',
    'A husband must be recorded as male', 'A wife must be recorded as female',
    'This membership has reached its Family Hub profile limit', 'That family member is not available for this request'
  ]);

  if (!window.RVA_ENV || !window.supabase) {
    status.textContent = 'Family Hub is unavailable. Please return to the member area.';
    return;
  }

  const { supabaseUrl, supabaseKey } = window.RVA_ENV;
  const client = window.supabase.createClient(supabaseUrl, supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
  });
  let generation = 0;
  let userId = null;
  let householdId = null;
  let canRequest = false;
  let requestTarget = null;
  let requestPending = false;
  let calendarLoaded = false;
  let signingOut = false;

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function label(value) {
    return (value || '').replaceAll('_', ' ').replace(/^./, char => char.toUpperCase());
  }

  function memberName(member) {
    return [member.first_name, member.last_name].filter(Boolean).join(' ');
  }

  function selectTab(tab, focus = false) {
    for (const button of tabButtons) {
      const current = button === tab;
      button.setAttribute('aria-selected', String(current));
      button.tabIndex = current ? 0 : -1;
      el(button.getAttribute('aria-controls')).hidden = !current;
    }
    if (focus) tab.focus();
    if (tab === calendarTab && !calendarLoaded) loadCalendar();
  }

  function resetDialog() {
    if (dialog.open) dialog.close();
    form.reset();
    formStatus.textContent = '';
    el('family-dialog-detail').textContent = '';
    requestTarget = null;
  }

  function setRequestPending(pending) {
    requestPending = pending;
    el('family-dialog-close').disabled = pending;
    submit.disabled = pending;
    remove.disabled = pending;
  }

  function clearPrivate() {
    generation++;
    userId = null;
    householdId = null;
    canRequest = false;
    calendarLoaded = false;
    tabs.hidden = true;
    calendarTab.hidden = true;
    for (const tab of tabButtons) el(tab.getAttribute('aria-controls')).hidden = true;
    for (const id of listIds) el(id).replaceChildren();
    el('family-name').textContent = 'Your household';
    el('family-type').textContent = '';
    familyHealth.hidden = true;
    delete document.body.dataset.familyBoardPreview;
    navigation.hidden = true;
    signIn.hidden = true;
    signOut.hidden = true;
    el('family-board-search').hidden = true;
    retry.hidden = true;
    add.hidden = true;
    setRequestPending(false);
    resetDialog();
  }

  function renderMembers(targetId, emptyId, members) {
    const target = el(targetId);
    el(emptyId).hidden = members.length > 0;
    target.replaceChildren(...members.map(member => {
      const item = node('li', 'family-person');
      const initials = [member.first_name, member.last_name].map(value => Array.from((value || '').trim())[0]).join('');
      const avatar = window.RVAClientShell?.portrait(member.portrait_url) || node('span', 'family-avatar', initials.toLocaleUpperCase() || '•');
      avatar.setAttribute('aria-hidden', 'true');
      item.dataset.memberId = member.household_member_id;
      const name = memberName(member) || 'Household member';
      item.append(avatar, node('strong', 'family-person-name', name), node('span', 'family-person-role', label(member.relationship_type)));
      if (canRequest && !member.is_primary && member.relationship_type !== 'self') {
        const change = node('button', 'family-text-button', 'Request change');
        change.type = 'button';
        change.setAttribute('aria-label', `Request change for ${name}`);
        change.addEventListener('click', () => openRequest(member));
        item.append(change);
      }
      return item;
    }));
  }

  function listItem(title, detail, mark) {
    const item = node('li', 'family-list-item');
    const copy = node('div', 'family-list-copy');
    copy.append(node('strong', 'family-list-label', title));
    if (detail) copy.append(node('span', 'family-list-detail', detail));
    if (mark) {
      const icon = node('span', 'family-list-mark', mark);
      icon.setAttribute('aria-hidden', 'true');
      item.append(icon);
    }
    item.append(copy);
    return item;
  }

  function renderRequests({ data, error }) {
    const rows = data || [];
    el('family-requests-status').textContent = error ? 'Profile requests could not be loaded.' : rows.length ? '' : 'No profile requests yet.';
    el('family-requests').replaceChildren(...rows.map(request => {
      const title = [requestLabels[request.request_type] || 'Profile change', memberName(request)].filter(Boolean).join(' · ');
      const detail = [label(request.status), request.created_at && dateFormat.format(new Date(request.created_at))].filter(Boolean).join(' · ');
      return listItem(title, detail);
    }));
  }

  async function readOptional(query) {
    try {
      return await query;
    } catch (error) {
      return { error };
    }
  }

  function readRequests() {
    return readOptional(client.from('my_family_requests').select('request_type,first_name,last_name,status,created_at')
      .order('created_at', { ascending: false }).limit(8));
  }

  async function readGoals(run, id) {
    const { data, error } = await readOptional(client.from('my_goals').select('title,status')
      .eq('scope', 'household').eq('household_id', id).in('status', ['active', 'completed']).limit(12));
    if (run !== generation) return;
    const rows = data || [];
    el('family-goals-status').textContent = error ? 'Family goals could not be loaded.' : rows.length ? '' : 'No shared family goals yet.';
    el('family-goals').replaceChildren(...rows.map(goal => listItem(goal.title, label(goal.status), goal.status === 'completed' ? '✓' : '•')));
  }

  async function readFamilyHealth(run, id, preview) {
    const { data, error } = preview ? { data: preview.scores.map(row => ({
      ...row, household_average_score: preview.household_score
    })) } : await readOptional(client.from('my_family_wellness_summary')
      .select('household_member_id,score,household_average_score').eq('household_id', id).eq('score_type', 'revitalized_health_score'));
    if (run !== generation || error || !data?.length) return;
    const scores = new Map(data.map(row => [row.household_member_id, row.score]));
    for (const profile of document.querySelectorAll('.family-person[data-member-id]')) {
      const stored = scores.get(profile.dataset.memberId);
      const individual = Number(stored);
      if (stored == null || !Number.isFinite(individual) || individual < 0 || individual > 100) continue;
      const scoreBadge = node('span', 'family-person-score', String(individual));
      scoreBadge.setAttribute('aria-label', `Health score ${individual}`);
      profile.insertBefore(scoreBadge, profile.querySelector('.family-person-role'));
    }
    const score = Number(data[0].household_average_score);
    if (data[0].household_average_score == null || !Number.isFinite(score) || score < 0 || score > 100) return;
    const value = el('family-health-score');
    value.textContent = String(score);
    value.style.setProperty('--family-score', `${score}%`);
    el('family-health-coverage').textContent = preview?.caption ||
      `${data.length} available ${data.length === 1 ? 'score' : 'scores'}`;
    familyHealth.hidden = false;
  }

  function dayKey(day) {
    return [day.getFullYear(), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')].join('-');
  }

  async function loadCalendar() {
    if (!householdId || calendarTab.hidden) return;
    calendarLoaded = true;
    const run = generation;
    const today = new Date();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 14);
    const message = el('family-schedule-status');
    message.textContent = 'Loading shared schedule…';
    const { data, error } = await readOptional(client.from('my_family_calendar_summary')
      .select('item_date,coaching_sessions,workouts,meals,goals_due,challenges_ending')
      .eq('household_id', householdId).gte('item_date', dayKey(today)).lt('item_date', dayKey(end)).order('item_date'));
    if (run !== generation) return;
    const rows = data || [];
    if (error) calendarLoaded = false;
    message.textContent = error ? 'The shared schedule could not be loaded.' : rows.length ? '' : 'Nothing is scheduled for the next 14 days.';
    el('family-schedule').replaceChildren(...rows.map(day => {
      const detail = Object.entries(summaryCategories).filter(([key]) => day[key] > 0)
        .map(([key, [singular, plural]]) => `${day[key]} ${day[key] === 1 ? singular : plural}`).join(' · ');
      return listItem(dateFormat.format(new Date(`${day.item_date}T12:00:00`)), detail);
    }));
  }

  async function load() {
    clearPrivate();
    status.textContent = 'Loading Family Hub…';
    const run = generation;
    try {
      const auth = await client.auth.getUser();
      if (run !== generation) return;
      if (auth.error && auth.error.name !== 'AuthSessionMissingError' && auth.error.status !== 401) throw auth.error;
      if (!auth.data?.user) {
        status.textContent = 'Sign in to view your Family Hub.';
        signIn.hidden = false;
        return;
      }
      userId = auth.data.user.id;
      signOut.hidden = false;

      const paid = await client.rpc('member_paid_access_allowed');
      if (run !== generation) return;
      if (paid.error) throw paid.error;
      if (paid.data !== true) {
        status.textContent = 'Family Hub is available with active member access.';
        return;
      }

      const entitlement = await client.from('my_member_entitlements').select('limit_value,metadata')
        .eq('entitlement_key', 'family_profiles').eq('status', 'active').limit(1).maybeSingle();
      if (run !== generation) return;
      if (entitlement.error) throw entitlement.error;
      if (!entitlement.data) {
        status.textContent = 'Family Hub is available with memberships that include family profiles.';
        return;
      }

      const [household, profiles, requests, runtime, portraits] = await Promise.all([
        client.from('my_family_hub_summary').select('household_id,household_name,household_type').maybeSingle(),
        client.from('my_household').select('household_member_id,first_name,last_name,relationship_type,sex,is_primary,date_of_birth,email')
          .order('is_primary', { ascending: false }).order('first_name'),
        readRequests(),
        readOptional(client.from('my_app_runtime').select('config').maybeSingle()),
        readOptional(client.rpc('get_my_family_portraits'))
      ]);
      if (run !== generation) return;
      if (household.error || profiles.error) throw household.error || profiles.error;

      householdId = household.data?.household_id || null;
      canRequest = Boolean(householdId && Number.isInteger(entitlement.data.limit_value));
      const members = (profiles.data || []).map(member => ({
        ...member,
        portrait_url: portraits.data?.[member.household_member_id] || member.portrait_url
      }));
      members.sort((left, right) => Number(right.is_primary) - Number(left.is_primary)
        || Number(['husband', 'wife'].includes(right.relationship_type))
          - Number(['husband', 'wife'].includes(left.relationship_type)));
      // Synthetic board values are presentation data on this scoped staging entitlement.
      const fixture = entitlement.data.metadata?.family_board_preview;
      const preview = window.RVA_ENV.environment === 'staging' && fixture?.household_id === householdId &&
        fixture?.synthetic === true && Array.isArray(fixture.scores) && fixture.scores.length === members.length &&
        fixture.scores.every((row, index) => row.household_member_id === members[index].household_member_id)
        ? fixture : null;
      if (preview) {
        document.body.dataset.familyBoardPreview = 'true';
        el('family-board-search').hidden = false;
      }
      el('family-name').textContent = household.data?.household_name || 'Your household';
      el('family-type').textContent = [label(household.data?.household_type), `${members.length} ${members.length === 1 ? 'profile' : 'profiles'}`].filter(Boolean).join(' · ');
      add.hidden = !canRequest;
      renderMembers('family-members', 'family-members-empty', members);
      renderMembers('family-kid-members', 'family-kids-empty', members.filter(member => member.relationship_type === 'child'));
      renderRequests(requests);
      calendarTab.hidden = !householdId || runtime.data?.config?.feature_member_family_vnext !== true;
      tabs.hidden = false;
      navigation.hidden = false;
      status.textContent = '';
      selectTab(tabButtons[0]);

      el('family-goals-status').textContent = householdId ? 'Loading family goals…' : 'No shared family goals yet.';
      if (householdId) {
        if (preview && Array.isArray(preview.goals)) {
          el('family-goals').replaceChildren(...preview.goals.map(goal => {
            const item = listItem(goal, '', '✓');
            const check = node('span', 'family-board-goal-check', '✓');
            check.setAttribute('aria-hidden', 'true');
            item.append(check);
            return item;
          }));
          el('family-goals-status').textContent = '';
        } else {
          readGoals(run, householdId);
        }
        readFamilyHealth(run, householdId, preview);
      }
    } catch {
      if (run !== generation) return;
      status.textContent = 'Family Hub could not be loaded. Please try again.';
      retry.hidden = false;
    }
  }

  function openRequest(member = null) {
    if (!canRequest || requestPending) return;
    resetDialog();
    requestTarget = member;
    el('family-dialog-title').textContent = member ? 'Request a profile change' : 'Request to add a member';
    el('family-dialog-detail').textContent = member ? memberName(member) : 'ReVitalized Academy will review your request.';
    const fields = form.elements;
    fields.firstName.required = !member;
    fields.sex.required = !member;
    fields.firstName.value = member?.first_name || '';
    fields.lastName.value = member?.last_name || '';
    fields.relationship.value = member?.relationship_type || '';
    fields.sex.value = member?.sex || '';
    fields.birthDate.value = member?.date_of_birth || '';
    fields.email.value = member?.email || '';
    remove.hidden = !member;
    dialog.showModal();
  }

  async function sendRequest(removal = false) {
    if (!canRequest || !dialog.open || requestPending || (removal && !requestTarget)) return;
    const fields = form.elements;
    if (!removal && !requestTarget && !fields.firstName.value.trim()) {
      formStatus.textContent = 'First name is required.';
      fields.firstName.focus();
      return;
    }
    const run = generation;
    setRequestPending(true);
    formStatus.textContent = 'Submitting request…';
    try {
      const { data, error } = await client.rpc('request_my_family_change', {
        p_request_type: removal ? 'remove_member' : requestTarget ? 'update_member' : 'add_member',
        p_target_household_member_id: requestTarget?.household_member_id || null,
        p_first_name: removal ? null : fields.firstName.value.trim() || null,
        p_last_name: removal ? null : fields.lastName.value.trim() || null,
        p_relationship_type: removal ? null : fields.relationship.value,
        p_sex: removal ? null : fields.sex.value || null,
        p_date_of_birth: removal ? null : fields.birthDate.value || null,
        p_email: removal ? null : fields.email.value.trim() || null,
        p_notes: fields.notes.value.trim() || null
      });
      if (run !== generation) return;
      if (error || !data) throw error || new Error();
      resetDialog();
      status.textContent = 'Request submitted for review.';
      const requests = await readRequests();
      if (run === generation) renderRequests(requests);
    } catch (error) {
      if (run !== generation) return;
      const message = requestMessages.has(error.message) ? error.message + '.' : 'The request could not be confirmed. Check Profile requests before trying again.';
      if (dialog.open) formStatus.textContent = message;
      else el('family-requests-status').textContent = 'Profile requests could not be refreshed.';
    } finally {
      if (run === generation) setRequestPending(false);
    }
  }

  for (const tab of tabButtons) {
    tab.addEventListener('click', () => selectTab(tab));
    tab.addEventListener('keydown', event => {
      const visible = tabButtons.filter(button => !button.hidden);
      const index = visible.indexOf(tab);
      const next = {
        ArrowLeft: visible[(index + visible.length - 1) % visible.length],
        ArrowRight: visible[(index + 1) % visible.length],
        Home: visible[0], End: visible.at(-1)
      }[event.key];
      if (!next) return;
      event.preventDefault();
      selectTab(next, true);
    });
  }
  retry.addEventListener('click', () => load());
  add.addEventListener('click', () => openRequest());
  el('family-dialog-close').addEventListener('click', resetDialog);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    if (!requestPending) resetDialog();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    sendRequest();
  });
  remove.addEventListener('click', () => {
    if (window.confirm('Send a request to remove this household profile?')) sendRequest(true);
  });

  function showSignedOut() {
    clearPrivate();
    status.textContent = 'Sign in to view your Family Hub.';
    signIn.hidden = false;
  }

  signOut.addEventListener('click', async () => {
    signingOut = true;
    clearPrivate();
    status.textContent = 'Signing out…';
    try {
      const result = await client.auth.signOut();
      if (result.error) throw result.error;
      showSignedOut();
    } catch {
      status.textContent = 'Sign-out could not be completed. Close this tab and try again from the member area.';
    } finally {
      signingOut = false;
    }
  });

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') showSignedOut();
    if (!signingOut && event === 'SIGNED_IN' && session?.user?.id && session.user.id !== userId) {
      clearPrivate();
      status.textContent = 'Loading Family Hub…';
      const run = generation;
      window.setTimeout(() => { if (run === generation) load(); }, 0);
    }
  });
  window.addEventListener('pagehide', clearPrivate);
  window.addEventListener('pageshow', event => { if (event.persisted) load(); });
  load();
})();
