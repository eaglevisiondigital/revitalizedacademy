(() => {
  'use strict';
  const paths = {
    events:'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4M8 15h2m4 0h2',
    home:'m3 10 9-7 9 7v10H3zm6 10v-7h6v7',
    coaching:'M12 4a4 4 0 0 0-4 4v2m8-2a4 4 0 0 0-4-4m4 4v2M8 13a4 4 0 0 0 8 0v-3H8zm-4 8v-1a5 5 0 0 1 4-5m12 6v-1a5 5 0 0 0-4-5',
    community:'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm6-5a3 3 0 0 1 0 6M3 20h12v-2.5a6 6 0 0 0-12 0zm14 0h4v-2.5a5.5 5.5 0 0 0-4-5.3',
    shop:'M4 8h16l-1 13H5zm4 0V6a4 4 0 1 1 8 0v2',
    more:'M5 5h.01M12 5h.01M19 5h.01M5 12h.01M12 12h.01M19 12h.01M5 19h.01M12 19h.01M19 19h.01',
    book:'M12 6v15m0-15C9 3 5 3 2 4v14c4-1 7 0 10 3m0-15c3-3 7-3 10-2v14c-4-1-7 0-10 3',
    food:'M3 3v5a3 3 0 0 0 6 0V3M6 3v18m9-18c-2 3-3 6-3 9h5m0-9v18',
    check:'M7 4h10v3H7zM7 6H4v15h16V6h-3m-9 7 3 3 5-6',
    file:'M5 3h10l4 4v14H5zm10 0v5h4M8 12h8m-8 4h6',
    message:'M3 4h18v12H9l-5 4v-4H3zm4 5h10m-10 3h7',
    advisor:'M11 5H3v12h3v4l5-4h9v-5M17 2v8m-4-4h8M7 9h3m-3 4h6',
    progress:'M3 20V4m0 16h18M6 15l4-4 4 2 6-7',
    heart:'M12 21 3 12C-2 6 7 1 12 7c5-6 14-1 9 5z',
    workout:'M3 9v6m3-8v10m12-10v10m3-8v6M6 12h12',
    bell:'M18 8a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8m-8 12a2 2 0 0 0 4 0',
    card:'M3 5h18v14H3zm0 5h18m-14 5h4',
    help:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm-3-13a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.1',
    share:'M6 12 18 5M6 12l12 7M6 15a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm12-7a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm0 14a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
    exit:'M9 4H4v16h5m2-8h10m-4-4 4 4-4 4',
  };
  const ns = 'http://www.w3.org/2000/svg';
  function icon(key) {
    const svg = document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.setAttribute('focusable','false');
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d',paths[key] || paths.file);
    svg.append(path);
    return svg;
  }

  // The first action is the landing URL. Progress and the course catalog
  // each serve two sections. Match their query parameters first.
  const sections = {
    dashboard: {
      name: 'Dashboard', icon: 'home',
      actions: [
        ['/member/app/', 'Today', 'home'],
        ['/member/coaching/', 'Coaching', 'coaching'],
        ['/member/progress/', 'Progress', 'progress'],
        ['/member/files/', 'My Files', 'file'],
        ['/member/messages/', 'Messaging', 'message'],
      ],
    },
    program: {
      name: 'My Program', icon: 'check',
      actions: [
        ['/member/progress/?section=program', 'Progress', 'progress'],
        ['/member/nutrition/', 'Nutrition', 'food'],
        ['/member/courses/?view=detox', 'Detox', 'book'],
        ['/member/workouts/', 'Workouts', 'workout'],
        ['/member/habits/', 'Habits', 'check'],
        ['/member/recipes/', 'Recipes', 'food'],
      ],
    },
    community: {
      name: 'Community', icon: 'community',
      actions: [
        ['/member/community/', 'Feed', 'message'],
        ['/member/family/', 'Family Hub', 'home'],
        ['/member/events/', 'Events', 'events'],
        ['/member/community/?tab=challenges', 'Challenges', 'progress'],
        ['/member/community/?tab=groups', 'Groups', 'community'],
      ],
    },
    learn: {
      name: 'Learn', icon: 'book',
      actions: [
        ['/member/courses/?view=mine', 'My Courses', 'book'],
        ['/member/courses/?view=resources', 'Core Content', 'file'],
        ['/member/courses/', 'Library', 'book'],
      ],
    },
    advisor: {
      name: 'Advisor', icon: 'advisor',
      actions: [
        ['/member/ai-coach/', 'AI Health Advisor', 'advisor'],
        ['/member/ai-coach/?action=history', 'Conversation History', 'message'],
      ],
    },
  };
  const accountPages = [
    ['/member/', 'Account', 'coaching'],
    ['/member/account/#notifications', 'Notifications', 'bell'],
    ['/member/account/#billing', 'Billing', 'card'],
    ['/member/help/', 'Help Center', 'help'],
    ['/portal/', 'Staff portal', 'coaching'],
  ];
  const otherPages = [
    ['/member/program-library/', 'Program library', 'book'],
    ['/member/challenges/', 'My challenges', 'progress'],
    ['/member/community/?tab=wins', 'Wins', 'heart'],
    ['/member/courses/?view=articles', 'Articles', 'file'],
    ['/member/refuel/', 'Shop', 'shop'],
    ['/member/ambassador/', 'Advocate Center', 'share'],
    ['/member/share-graphics/', 'Share Graphics', 'share'],
  ];
  const category = location.pathname.split('/')[2];
  const params = new URLSearchParams(location.search);
  const route = '/member/' + category + '/';
  const key = category === 'courses' ? (params.get('view') === 'detox' ? 'program' : 'learn')
    : category === 'program-library' ? 'program'
    : category === 'progress' && params.get('section') === 'program' ? 'program'
    : category === 'challenges' ? 'community'
    : Object.keys(sections).find(id => sections[id].actions.some(([href]) => href.startsWith(route))) || 'dashboard';
  const section = sections[key];
  const docks = [...document.querySelectorAll('.rva-home-dock, [data-rva-dock]')];
  if (!docks.length) return;

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function link([href, label, artwork]) {
    const a = node('a');
    a.href = href;
    a.append(icon(artwork), node('span', label));
    return a;
  }

  function control(name, style) {
    const button = node('button', '', style);
    button.type = 'button';
    button.setAttribute('aria-label', name);
    button.title = name;
    return button;
  }

  function panel(id, title) {
    const dialog = node('dialog', '', 'shell-panel');
    dialog.id = id;
    dialog.setAttribute('aria-labelledby', id + '-title');
    const heading = node('div', '', 'shell-heading');
    const label = node('h2', title);
    label.id = id + '-title';
    const close = control('Close ' + title, 'shell-close');
    close.textContent = '×';
    if (id === 'shell-menu') heading.append(close, label);
    else heading.append(label, close);
    dialog.append(heading);
    document.body.append(dialog);
    dialog.addEventListener('click', event => {
      if (event.target.closest('a,button') || (id === 'shell-menu' && heading.contains(event.target))) dialog.close();
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX >= box.right ||
          event.clientY < box.top || event.clientY >= box.bottom) dialog.close();
    });
    return dialog;
  }

  function trigger(button, dialog) {
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog.id);
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('click', () => {
      if (dialog.open) return dialog.close();
      button.setAttribute('aria-expanded', 'true');
      dialog.showModal();
      dialog.scrollTop = 0;
    });
    dialog.addEventListener('close', () => button.setAttribute('aria-expanded', 'false'));
  }

  const drawer = panel('shell-menu', 'Menu');
  const main = node('nav');
  main.setAttribute('aria-label', 'Sections');
  for (const [id, item] of Object.entries(sections)) {
    const a = link([item.actions[0][0], item.name, item.icon]);
    if (id === key) a.setAttribute('aria-current', 'true');
    main.append(a);
  }
  drawer.append(main);
  function group(title, pages) {
    const nav = node('nav');
    nav.setAttribute('aria-label', title);
    nav.append(...pages.map(link));
    drawer.append(node('h3', title), nav);
    return nav;
  }
  const account = group('Account and support', accountPages);
  const signOut = document.getElementById('client-sign-out');
  if (signOut) {
    signOut.prepend(icon('exit'));
    account.append(signOut);
  }
  // Keep the existing Home exclusion. The Roadmap remains available elsewhere.
  if (category !== 'app' && !signOut) otherPages.push(['/member/roadmap/', 'Vitality Roadmap', 'heart']);
  group('Other pages', otherPages);
  const menu = control('Menu', 'shell-toggle');
  menu.append(node('span'));
  trigger(menu, drawer);

  // Most pages have a back arrow. Keep that control beside the new button.
  // Workouts and Share Graphics replace their headers after member checks.
  function mountHeader() {
    const header = document.querySelector('.member-home > .masthead, .walk-title, .ai-coach-toolbar, .rva-client-header, ' +
      '.client-workouts-header, .rvan-masthead .rvan-shell, .messages-header-row, .account-topbar, ' +
      '.share-header, body > header:not(.rvan-masthead,.messages-header,.account-masthead)');
    if (!header || header.contains(menu)) return;
    if (header.matches('.member-home > .masthead') || header.firstElementChild?.querySelector('img[alt="ReVitalized Academy"]')) {
      header.prepend(menu);
    } else {
      const group = node('div', '', 'shell-controls');
      const back = header.querySelector('a');
      if (!back) return header.prepend(menu);
      back.before(group);
      group.append(menu, back);
      header.classList.add('shell-bar');
    }
  }
  mountHeader();
  if (category === 'workouts' || category === 'share-graphics') {
    const target = document.querySelector('#client-section-content, #share-workspace');
    if (target) new MutationObserver(mountHeader).observe(target, { childList: true });
  }

  const more = section.actions.length > 4 ? panel('shell-more', section.name + ' shortcuts') : null;
  if (more) more.append(...section.actions.slice(4).map(link));

  // These pages put the dock outside the workspace and don't toggle it
  // themselves. Follow the existing gate without changing any access checks.
  const gate = document.querySelector('#ai-coach-workspace, [data-files-workspace], #habit-workspace, #share-workspace, ' +
    '[data-help-workspace], #rm-recipes-card, #recipe-detail-page, #workspace[aria-label="Your Advocate work"]');
  const visibility = new MutationObserver(sync);
  const watch = el => visibility.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  if (gate) watch(gate);

  function mount(dock) {
    if (!dock || dock.classList.contains('shell-dock')) return;
    if (!docks.includes(dock)) docks.push(dock);
    if (!dock.classList.contains('rva-home-dock')) dock.classList.add('rva-unified-dock');
    dock.classList.add('shell-dock');
    dock.setAttribute('aria-label', section.name + ' shortcuts');
    dock.style.setProperty('--shell-columns', Math.min(5, section.actions.length));
    const caption = node('span', section.name, 'shell-caption');
    if (document.documentElement.hasAttribute('data-navigation-sample')) caption.append(' · Sample account · Read only');
    const legacy = dock.querySelector('#account-notification-more');
    dock.replaceChildren(caption, ...section.actions.slice(0, 4).map(link));
    if (more) {
      const button = control('More', 'shell-overflow');
      button.append(icon('more'), node('span', 'More'));
      trigger(button, more);
      dock.append(button);
    }
    // The existing pages close these disclosures on sign-out and history changes.
    if (legacy || dock.id === 'progress-dock') {
      const details = legacy || node('details');
      details.hidden = true;
      dock.append(details);
    }
    for (let el = dock; el && el !== document.body; el = el.parentElement) watch(el);
  }
  window.RVAMemberDock = { mount };
  const env = window.RVA_ENV;
  if (env?.projectRef === 'ferlxtisjxdvkjkgkqiy' &&
      ['local','staging'].includes(env.environment) && env.paymentMode === 'synthetic') {
    // Keep the separate Notifications links. A direct load starts with no
    // billing shortcut, even when the dashboard has a restored session.
    const billing = [...document.querySelectorAll('a[href="/member/account/#billing"], #more-links a[href="/member/account/"]')]
      .map(anchor => ({ anchor, original: anchor.getAttribute('href'), slot: document.createComment('billing') }));
    const reset = () => {
      for (const { anchor, slot } of billing) anchor.replaceWith(slot);
    };
    reset();
    window.RVAMemberDock.resetAccount = reset;
    window.RVAMemberDock.checkAccount = async (client, current) => {
      reset();
      try {
        const { data, error } = await client.rpc('get_my_enrollment_role');
        if (!current() || error || !(data?.role === 'adult' || (data?.role === 'guardian' && data.family_hub === true))) return;
        for (const { anchor, original, slot } of billing) {
          anchor.href = data.role === 'guardian' ? '/member/' : original;
          slot.replaceWith(anchor);
        }
      } catch { /* The optional shortcut stays unavailable. */ }
    };
  }
  docks.forEach(mount);

  function currentRoute() {
    const query = new URLSearchParams(location.search);
    if (category === 'courses') {
      const view = query.get('view');
      return view === 'mine' || view === 'resources' || view === 'detox' ? route + '?view=' + view : route;
    }
    if (category === 'community') {
      // Group details keep their original URL when the member changes tabs.
      const selected = document.querySelector('[data-walk-tabs] [aria-pressed="true"]');
      const tab = selected?.textContent.trim().toLowerCase() || query.get('tab');
      return tab === 'groups' || tab === 'challenges' ? route + '?tab=' + tab : route;
    }
    if (category === 'challenges') return '/member/community/?tab=challenges';
    if (category === 'progress' && key === 'program') return route + '?section=program';
    if (category === 'ai-coach' && query.get('action') === 'history') return route + '?action=history';
    return route;
  }

  function sync() {
    if (gate && docks[0].hidden !== gate.hidden) docks[0].hidden = gate.hidden;
    menu.hidden = !docks.some(dock => !dock.closest('[hidden]'));
    if (menu.hidden) {
      if (drawer.open) drawer.close();
      if (more?.open) more.close();
    }
    const current = currentRoute();
    for (const a of document.querySelectorAll('.shell-dock > a, #shell-more > a')) {
      if (a.getAttribute('href') === current) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const overflowSelected = more?.querySelector('a[aria-current]');
    for (const button of document.querySelectorAll('.shell-overflow')) {
      button.toggleAttribute('data-current', !!overflowSelected);
    }
  }
  sync();
  // Community and Learn replace the URL in place when a tab changes.
  document.addEventListener('click', event => {
    if (event.target.closest('[data-walk-tabs], #course-catalog')) queueMicrotask(sync);
  });
  window.addEventListener('pageshow', sync);
  window.addEventListener('popstate', sync);
  window.addEventListener('pagehide', () => { drawer.close(); more?.close(); });

  // Enter a real control once it is enabled. A link never submits a form,
  // adds water or records a workout. A missing assignment stays on Workouts.
  const actions = {
    'nutrition/water': ['[data-nutrition="add-water"]:enabled', el => {
      if (el.getAttribute('aria-expanded') === 'false') el.click();
    }],
    'nutrition/meal': ['[data-nutrition="search"]:enabled', el => {
      const field = document.querySelector('.rvan-log-form [data-nutrition="source"]:enabled') || el;
      field.focus();
      field.scrollIntoView({ block: 'center' });
    }],
    'workouts/start': [':is(.client-workouts-next, .client-workouts-featured) button[data-workout-id]:enabled', el => el.click()],
  };
  const action = actions[category + '/' + params.get('action')];
  if (action) {
    const observer = new MutationObserver(enter);
    function enter() {
      const target = document.querySelector(action[0]);
      if (!target || target.closest('[hidden]') || docks[0].closest('[hidden]')) return;
      observer.disconnect();
      action[1](target);
    }
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'disabled'] });
    enter();
    window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
  }
})();
