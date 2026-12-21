// Branch preview only. The existing member dock supplies the links and artwork.
(() => {
  'use strict';
  const docks = [...document.querySelectorAll('.rva-home-dock, [data-rva-dock]')];
  if (!docks.length) return;

  // First four are visible. The rest appear under More. Keep the sample choices
  // here so the founders' final list can replace them without changing the pages.
  const sections = {
    dashboard: {
      name: 'Dashboard', home: 'app',
      actions: [
        ['app', 'Today'], ['progress', 'Progress'], ['events', 'Events'], ['messages', 'Messages'],
        ['habits', 'Today’s habits'], ['coaching', 'Coaching'], ['recipes', 'Recipes'],
        ['files', 'Client files'], ['account/#notifications', 'Notifications'], ['help', 'Help Center'],
      ],
    },
    community: {
      name: 'Community', home: 'community',
      actions: [
        ['community/?action=post', 'New post', 'messages'], ['community/?tab=groups', 'Groups', 'family'],
        ['community/?tab=challenges', 'Challenges', 'challenges'], ['community/?tab=wins', 'Wins', 'habits'],
        ['events', 'Events'], ['family', 'Family Hub'], ['share-graphics', 'Share graphics'],
        ['community', 'Feed'], ['messages', 'Coach messages'], ['help', 'Help Center'],
      ],
    },
    program: {
      name: 'My Program', home: 'program-library',
      actions: [
        ['nutrition/?action=meal', 'Add meal'], ['workouts/?action=start', 'Start workout'],
        ['habits', 'Record habit'], ['progress', 'Progress'],
        ['program-library', 'My Program'], ['nutrition', 'Meal plans'], ['recipes', 'Recipes'],
        ['workouts', 'All workouts'], ['courses/?view=mine', 'My courses'], ['files', 'Client files'],
      ],
    },
    education: {
      name: 'Education', home: 'courses',
      actions: [
        ['courses', 'Library'], ['courses/?view=mine', 'My courses', 'habits'],
        ['courses/?view=articles', 'Articles', 'files'], ['courses/?view=resources', 'Resources', 'refuel'],
        ['program-library', 'My Program'], ['events', 'Events'], ['files', 'Client files'],
        ['recipes', 'Recipes'], ['share-graphics', 'Share graphics'], ['help', 'Help Center'],
      ],
    },
    advisor: {
      name: 'Advisor', home: 'ai-coach',
      actions: [
        ['ai-coach', 'Advisor'], ['ai-coach/?action=history', 'Questions', 'messages'],
        ['ai-coach/?action=week', 'Nutrition', 'nutrition'], ['messages', 'Message coach'],
        ['coaching', 'Coaching'], ['nutrition', 'Meal plans'], ['progress', 'Progress'],
        ['habits', 'Habit Tracker'], ['files', 'Client files'], ['help', 'Help Center'],
      ],
    },
  };

  const path = location.pathname.replace(/index\.html$/, '');
  const params = new URLSearchParams(location.search);
  const category = path.split('/')[2];
  const homes = Object.entries(sections);
  const defaultSection = homes.find(([, section]) => section.home === category)?.[0] ||
    ({ nutrition: 'program', recipes: 'program', workouts: 'program', habits: 'program',
      challenges: 'community', family: 'community', messages: 'advisor', coaching: 'advisor' })[category] || 'dashboard';
  const requested = params.get('section');
  const key = Object.hasOwn(sections, requested) && sections[requested].actions.some(([route]) =>
    route.split('/')[0] === category) ? requested : defaultSection;
  const section = sections[key];
  const links = new Map([...document.querySelectorAll('.rva-home-dock a, #more-links a, .rva-unified-dock a')]
    .map(a => [a.getAttribute('href'), a]));
  const moreIcon = document.querySelector('.rva-dock-more summary svg, .rva-home-dock button svg');

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function link([route, label, icon], shortcut = false) {
    const base = route.split('/')[0];
    const url = new URL('/member/' + (route.includes('/') ? route : route + '/'), location.origin);
    // Shared pages keep the bar that opened them. A drawer selection always
    // starts with a clean home URL, including when reselecting the same section.
    if (shortcut && base !== section.home) url.searchParams.set('section', key);
    const original = links.get('/member/' + (icon || base) + '/') || links.get(url.pathname + url.hash);
    const a = node('a');
    a.href = url;
    a.append(original.querySelector('svg').cloneNode(true), node('span', label));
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
  for (const [id, { name, home }] of homes) {
    const a = link([home, name]);
    if (id === key) a.setAttribute('aria-current', 'true');
    main.append(a);
  }
  drawer.append(main, node('h3', 'Account and support'));
  // Preserve every legacy destination, including the course filter, billing
  // and notification hashes, and Home's wired sign-out control.
  const account = node('nav');
  account.setAttribute('aria-label', 'Account and support');
  const secondary = node('nav');
  secondary.setAttribute('aria-label', 'Other pages');
  for (const [href, original] of links) {
    if (homes.some(([, item]) => href === '/member/' + item.home + '/')) continue;
    const a = original.cloneNode(true);
    a.removeAttribute('aria-current');
    const group = ['/member/', '/member/account/', '/member/help/', '/portal/'].includes(a.pathname)
      ? account : secondary;
    group.append(a);
  }
  const signOut = document.getElementById('client-sign-out');
  if (signOut) account.append(signOut);
  drawer.append(account, node('h3', 'Other pages'), secondary);
  const menu = control('Menu', 'shell-toggle');
  menu.append(node('span'));
  trigger(menu, drawer);

  // Most pages have a back arrow. Keep that control beside the new button.
  // Workouts renders its header only after it has read the member's plan.
  function mountHeader() {
    const header = document.querySelector('.member-home > .masthead, .walk-title, .ai-coach-toolbar, .rva-client-header, ' +
      '.client-workouts-header, .rvan-masthead .rvan-shell, .messages-header-row, .account-topbar, ' +
      '.share-header, body > header:not(.rvan-masthead,.messages-header,.account-masthead)');
    if (!header) return;
    if (header.matches('.member-home > .masthead') || header.firstElementChild?.querySelector('img[alt="ReVitalized Academy"]')) {
      header.prepend(menu);
    } else {
      const group = node('div', '', 'shell-controls');
      const back = header.querySelector('a');
      back.before(group);
      group.append(menu, back);
      header.classList.add('shell-bar');
    }
  }
  mountHeader();
  if (!menu.isConnected && category === 'workouts') {
    const target = document.getElementById('client-section-content');
    new MutationObserver(mountHeader).observe(target, { childList: true });
  }

  const more = panel('shell-more', section.name + ' shortcuts');
  const shortcuts = section.actions.map(action => link(action, true));
  more.append(...shortcuts.slice(4));
  for (const dock of docks) {
    const button = control('More', 'shell-overflow');
    button.append(moreIcon.cloneNode(true), node('span', 'More'));
    trigger(button, more);
    dock.classList.add('shell-dock');
    dock.setAttribute('aria-label', section.name + ' sample shortcuts');
    const caption = node('span', section.name + ' · Sample shortcuts · Read only', 'shell-caption');
    // Progress and Account close their legacy details on logout and history changes.
    const legacy = dock.querySelector('details');
    dock.replaceChildren(caption, ...shortcuts.slice(0, 4).map(a => a.cloneNode(true)), button);
    if (legacy && (dock.id === 'progress-dock' || legacy.id === 'account-notification-more')) {
      legacy.hidden = true;
      legacy.replaceChildren();
      dock.append(legacy);
    }
  }

  // Community and Learn update their view and URL without reloading the page.
  const advisor = document.getElementById('ai-coach-workspace');
  function sync() {
    if (advisor && docks[0].hidden !== advisor.hidden) docks[0].hidden = advisor.hidden;
    const visible = docks.some(dock => !dock.closest('[hidden]'));
    menu.hidden = !visible;
    if (!visible) {
      drawer.close();
      more.close();
    }
    const current = new URL(location.href);
    const matches = a => ['view', 'tab', 'action'].every(name => {
      const selected = name === 'action' && current.searchParams.has('tab') ? null : current.searchParams.get(name);
      const value = new URL(a.href).searchParams.get(name);
      return selected === value || (name === 'view' && selected === 'library' && !value);
    });
    for (const a of document.querySelectorAll('.shell-dock > a, #shell-more > a')) {
      if (a.pathname === path && a.hash === current.hash && matches(a)) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
  }
  sync();
  const visibility = new MutationObserver(sync);
  if (advisor) visibility.observe(advisor, { attributes: true, attributeFilter: ['hidden'] });
  for (const dock of docks) {
    for (let el = dock; el && el !== document.body; el = el.parentElement) {
      visibility.observe(el, { attributes: true, attributeFilter: ['hidden'] });
    }
  }
  document.addEventListener('click', event => {
    if (event.target.closest('[data-walk-tabs], #course-catalog')) queueMicrotask(sync);
  });
  window.addEventListener('hashchange', sync);
  window.addEventListener('pagehide', () => { drawer.close(); more.close(); });

  // Enter the real control only once, after the page's own access and data
  // checks. Never submit a form, finish a workout or record a habit on a tap.
  const actions = {
    'nutrition/meal': ['.rvan-log-form [data-nutrition="source"]:enabled', el => {
      el.focus();
      el.scrollIntoView({ block: 'center' });
    }],
    'community/post': ['.community-composer details', el => {
      el.open = true;
      el.querySelector('textarea').focus();
    }],
    'workouts/start': ['.client-workouts-featured button[data-workout-id]', el => el.click()],
    'ai-coach/week': ['#ai-coach-workspace details:not([hidden])', el => {
      el.open = true;
      el.querySelector('summary').focus();
    }],
    'ai-coach/history': ['#ai-coach-history-panel:not([hidden])', el => {
      el.tabIndex = -1;
      el.focus();
    }],
  };
  const action = actions[category + '/' + params.get('action')];
  if (action) {
    const observer = new MutationObserver(enter);
    function enter() {
      const target = document.querySelector(action[0]);
      if (!target || target.closest('[hidden]')) return;
      observer.disconnect();
      action[1](target);
    }
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'disabled'] });
    enter();
    window.addEventListener('pagehide', () => observer.disconnect(), { once: true });
  }
})();
