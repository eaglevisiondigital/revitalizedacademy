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

  function mount({ root, client, userId, isCurrent }) {
    const config = window.RVA_ENV;
    if (config?.environment !== 'staging' || config.projectRef !== 'ferlxtisjxdvkjkgkqiy' || config.appOrigin !== location.origin) {
      root.textContent = 'Community is currently unavailable.';
      return;
    }
    const tabs = element('div', null, 'rva-client-pills');
    tabs.setAttribute('aria-label', 'Community sections');
    const panel = element('div', null, 'rva-community-member-panel');
    root.replaceChildren(tabs, panel);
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
      if (!isCurrent()) return;
      current = view;
      groups?.destroy();
      groups = undefined;
      for (const button of tabs.children) button.setAttribute('aria-pressed', String(button.textContent === view));
      panel.dataset.communityView = view.toLowerCase();
      if (view === 'Challenges') {
        void challenges();
        return;
      }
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
