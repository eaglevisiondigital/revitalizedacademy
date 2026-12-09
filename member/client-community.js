(() => {
  'use strict';

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function challengeCard(challenge) {
    const card = element('article', null, 'rva-community-challenge');
    card.append(element('h2', challenge.title));
    if (challenge.description) card.append(element('p', challenge.description));
    const percent = challenge.completion_percent;
    if (Number.isFinite(percent) && percent >= 0 && percent <= 100) {
      const progress = element('progress');
      progress.max = 100;
      progress.value = percent;
      progress.setAttribute('aria-label', `${challenge.title} completion`);
      card.append(progress, element('span', `${percent}% complete`));
    }
    return card;
  }

  function mountLifestyle(panel, client, isCurrent) {
    const section = element('section', null, 'rva-community-challenge rva-lifestyle');
    section.innerHTML = `
      <header><h2>Lifestyle engagement</h2><p>Last 30 days</p></header>
      <dl class="rva-lifestyle-metrics">
        <div><dt>Group classes attended</dt><dd data-lifestyle-classes>—</dd></div>
        <div><dt>Community activity</dt><dd data-lifestyle-community>—</dd></div>
        <div><dt>Average coach reply time</dt><dd data-lifestyle-coach>—</dd></div>
        <div><dt>Member connections</dt><dd data-lifestyle-peers>—</dd></div>
      </dl>
      <form class="rva-lifestyle-form" data-lifestyle-form>
        <h3>Log a group class</h3>
        <label>Class name <input name="className" required maxlength="120" autocomplete="off"></label>
        <label>Date attended <input name="attendedOn" type="date" required></label>
        <button type="submit" data-lifestyle-save disabled>Log attendance</button>
      </form>
      <p role="status" aria-live="polite" data-lifestyle-status></p>
      <h3>Attendance history</h3>
      <ul class="rva-lifestyle-history" aria-label="Attendance history" data-lifestyle-history></ul>
      <button type="button" data-lifestyle-refresh>Refresh activity</button>`;
    panel.replaceChildren(section);

    const form = section.querySelector('[data-lifestyle-form]');
    const save = section.querySelector('[data-lifestyle-save]');
    const refresh = section.querySelector('[data-lifestyle-refresh]');
    const status = section.querySelector('[data-lifestyle-status]');
    const history = section.querySelector('[data-lifestyle-history]');
    const className = form.elements.namedItem('className');
    const attendedOn = form.elements.namedItem('attendedOn');
    const isActive = () => isCurrent() && section.parentElement === panel;
    const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
    let busy = false;
    let loaded = false;

    const write = async (name, parameters) => {
      const { error } = await client.rpc(name, parameters);
      if (error) throw error;
    };

    function metric(name, value) {
      section.querySelector(`[data-lifestyle-${name}]`).textContent = value;
    }

    function render({ inputs, attendance }) {
      metric('classes', inputs.classes_attended);
      const { community_posts: posts, community_replies: replies } = inputs;
      const postLabel = posts === 1 ? 'post' : 'posts';
      const replyLabel = replies === 1 ? 'reply or group message' : 'replies or group messages';
      metric('community', posts == null ? 'Unavailable' : `${posts} ${postLabel} · ${replies} ${replyLabel}`);
      metric('coach', inputs.coach_reply_minutes == null ? 'No replies recorded'
        : `${inputs.coach_reply_minutes} min across ${inputs.coach_replies} ${inputs.coach_replies === 1 ? 'reply' : 'replies'}`);
      metric('peers', inputs.peer_connections ?? 'Unavailable');
      attendedOn.max = inputs.through;
      if (!attendedOn.value) attendedOn.value = inputs.through;
      if (!attendance.length) {
        history.replaceChildren(element('li', 'No classes logged yet.'));
        return;
      }
      history.replaceChildren(...attendance.map(row => {
        const line = element('li');
        const detail = element('div');
        const date = element('time', dateFormat.format(new Date(`${row.attended_on}T00:00:00Z`)));
        date.dateTime = row.attended_on;
        detail.append(element('strong', row.class_name), date, element('small', 'Self-reported'));
        const remove = element('button', 'Remove');
        remove.type = 'button';
        remove.setAttribute('aria-label', `Remove ${row.class_name} from attendance history`);
        remove.addEventListener('click', () => run({
          change: () => write('remove_my_wave2_class_attendance', { p_attendance_id: row.id }),
          success: 'Attendance removed.', failure: 'Attendance could not be removed. Try again.',
        }));
        line.append(detail, remove);
        return line;
      }));
    }

    async function run({ change, success, failure } = {}) {
      if (!isActive() || busy) return;
      busy = true;
      save.disabled = refresh.disabled = true;
      status.textContent = change ? 'Saving attendance…' : 'Loading engagement…';
      let changed = false;
      try {
        if (change) {
          await change();
          changed = true;
        }
        if (!isActive()) return;
        const { data, error } = await client.rpc('get_my_wave2_lifestyle');
        if (!isActive()) return;
        if (error) throw error;
        render(data);
        loaded = true;
        status.textContent = success || '';
      } catch {
        if (isActive()) status.textContent = changed ? `${success} Refresh activity to see the update.`
          : (failure || 'Engagement could not be loaded. Try refreshing.');
      } finally {
        busy = false;
        if (isActive()) {
          refresh.disabled = false;
          save.disabled = !loaded;
        }
      }
    }

    form.addEventListener('submit', event => {
      event.preventDefault();
      const name = className.value.trim();
      const day = attendedOn.value;
      if (!name || !day || !form.reportValidity()) return;
      void run({
        change: async () => {
          await write('save_my_wave2_class_attendance', { p_class_name: name, p_attended_on: day });
          if (isActive() && className.value.trim() === name) className.value = '';
        },
        success: 'Attendance logged.', failure: 'Attendance could not be logged. Check the class name and date.',
      });
    });
    refresh.addEventListener('click', () => run());
    void run();
  }

  function mount({ root, client, userId, isCurrent }) {
    const config = window.RVA_ENV;
    if (config?.environment !== 'staging' || config.projectRef !== 'ferlxtisjxdvkjkgkqiy' || config.appOrigin !== location.origin) {
      root.textContent = 'Community is currently unavailable.';
      return;
    }
    const tabs = element('div', null, 'rva-client-pills');
    tabs.setAttribute('aria-label', 'Community sections');
    const panel = element('div', null, 'rva-community-member-panel');
    const engagement = element('button', 'Lifestyle engagement', 'rva-lifestyle-open');
    engagement.type = 'button';
    engagement.addEventListener('click', () => select('Engagement'));
    root.replaceChildren(tabs, engagement, panel);
    let groups;
    let current;

    async function challenges() {
      const status = element('p', 'Loading challenges…');
      status.setAttribute('role', 'status');
      panel.replaceChildren(status);
      try {
        const { data, error } = await client.from('my_challenges')
          .select('enrollment_id,title,description,enrollment_status,completion_percent').limit(40);
        if (!isCurrent() || current !== 'Challenges') return;
        if (error) throw error;
        if (data.length) panel.replaceChildren(...data.map(challengeCard));
        else status.textContent = 'Your assigned challenges will appear here.';
      } catch {
        if (isCurrent() && current === 'Challenges') status.textContent = 'Challenges could not be loaded. Select Challenges to retry.';
      }
    }

    function select(view) {
      if (!isCurrent() || (view === 'Engagement' && current === view)) return;
      current = view;
      groups?.destroy();
      groups = undefined;
      for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.textContent === view));
      engagement.setAttribute('aria-pressed', String(view === 'Engagement'));
      panel.dataset.communityView = view.toLowerCase();
      if (view === 'Challenges') {
        void challenges();
        return;
      }
      if (view === 'Engagement') {
        mountLifestyle(panel, client, isCurrent);
        return;
      }
      panel.replaceChildren();
      groups = window.RVACommunityGroups.mount(panel, { supabase: client, viewerId: userId, readOnly: true });
    }

    for (const view of ['Feed', 'Groups', 'Challenges']) {
      const button = element('button', view);
      button.type = 'button';
      button.addEventListener('click', () => select(view));
      tabs.append(button);
    }
    select('Feed');
    return () => { current = undefined; groups?.destroy(); };
  }

  window.RVAClientCommunity = Object.freeze({ mount });
})();
