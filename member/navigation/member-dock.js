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
  const top = [
    ['/member/app/','Home','home'],
    ['/member/community/','Community','community'],
    ['/member/events/','Events','events'],
    ['/member/program-library/','My Program','book'],
    ['/member/ai-coach/','Vitality Advisor','advisor'],
  ];
  const morePages = [
    ['/member/courses/?view=mine','My Courses','book'],
    ['/member/coaching/','Coaching','coaching'],
    ['/member/refuel/','Shop','shop'],
    ['/member/nutrition/','Nutrition','food'],
    ['/member/recipes/','Recipes','food'],
    ['/member/workouts/','Workouts','workout'],
    ['/member/courses/','Learn','book'],
    ['/member/progress/','Progress','progress'],
    ['/member/habits/','Habit Tracker','check'],
    ['/member/challenges/','Challenges','progress'],
    ['/member/roadmap/','Vitality Roadmap','heart'],
    ['/member/messages/','Coach Messages','message'],
    ['/member/files/','Client Files','file'],
    ['/member/ambassador/','Advocate Center','share'],
    ['/member/share-graphics/','Share Graphics','share'],
    ['/member/family/','Family Hub','community'],
    ['/member/account/#notifications','Notifications','bell'],
    ['/member/account/#billing','Billing','card'],
    ['/member/help/','Help Center','help'],
    ['/member/','Account','coaching'],
    ['/portal/','Staff portal','coaching'],
  ];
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

  function anchor(href,label,key,active) {
    const a = document.createElement('a');
    const name = document.createElement('span');
    a.href = href;
    name.textContent = label;
    a.append(icon(key),name);
    if (active) a.setAttribute('aria-current','page');
    return a;
  }

  function activeKey(nav) {
    if (/^\/member\/program-library(?:\/|$)/.test(location.pathname)) return 'book';
    if (/^\/member\/courses(?:\/|$)/.test(location.pathname)) return 'more';
    if (/^\/member\/ai-coach(?:\/|$)/.test(location.pathname)) return 'advisor';
    const key = nav.dataset.rvaDock;
    return top.some(([, , item]) => item === key) ? key : 'more';
  }

  function topLinks(active) {
    return top.map(([href, label, item]) => anchor(href, label, item, item === active));
  }

  function renderMoreControl(control) {
    control.setAttribute('aria-label', 'More');
    control.title = 'More';
    control.replaceChildren(icon('more'));
  }

  function updateSelection(nav) {
    const same = new URL(location.href);
    for (const a of nav.querySelectorAll('.rva-more-list a')) {
      const href = new URL(a.href);
      const match = href.pathname === same.pathname &&
        (href.pathname === '/member/courses/'
          ? (href.searchParams.get('view') === 'mine') === (same.searchParams.get('view') === 'mine')
          : !href.search || href.search === same.search) &&
        (href.pathname !== '/member/account/' || (href.hash === '#notifications') === (same.hash === '#notifications'));
      if (match) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    nav.querySelector('summary')?.toggleAttribute('data-current',activeKey(nav) === 'more');
  }

  function mount(nav) {
    if (!nav || nav.classList.contains('rva-unified-dock')) return;
    const more = nav.querySelector('details') || document.createElement('details');
    more.className = 'rva-dock-more';
    more.open = false;
    const summary = document.createElement('summary');
    renderMoreControl(summary);
    const items = document.createElement('div');
    items.className = 'rva-more-list';
    items.append(...morePages.map(([href,label,item])=>anchor(href,label,item,false)));
    more.replaceChildren(summary,items);
    // Learn switches between the catalog, articles and My Courses without a page load.
    more.addEventListener('toggle', () => { if (more.open) updateSelection(nav); });
    nav.classList.add('rva-unified-dock');
    nav.replaceChildren(...topLinks(activeKey(nav)), more);
    updateSelection(nav);
  }

  function styleHomeMore() {
    const menu = document.querySelector('#more-links');
    if (!menu) return;
    menu.classList.add('rva-more-list');
    const items = morePages.filter(([href])=>href!=='/member/roadmap/')
      .map(([href,label,key])=>anchor(href,label,key,false));
    const signOut = menu.querySelector('#client-sign-out');
    signOut?.prepend(icon('exit'));
    if (signOut) items.push(signOut);
    menu.replaceChildren(...items);
    const dock = document.querySelector('.member-home .dock');
    const more = dock?.querySelector('[data-panel="more"]');
    if (more) {
      renderMoreControl(more);
      dock.replaceChildren(...topLinks('home'), more);
      dock.classList.add('rva-home-dock');
    }
  }

  window.RVAMemberDock = { mount };
  for (const nav of document.querySelectorAll('[data-rva-dock]')) mount(nav);
  styleHomeMore();
  document.addEventListener('pointerdown',event=>{
    for (const more of document.querySelectorAll('.rva-dock-more[open]')) {
      if (!more.contains(event.target)) more.open = false;
    }
  });
  document.addEventListener('click',event=>{
    const link = event.target.closest('.rva-dock-more a');
    if (link) link.closest('details').open = false;
  });
  document.addEventListener('keydown',event=>{
    if (event.key !== 'Escape') return;
    const open = event.target.closest('.rva-dock-more[open]') || document.querySelector('.rva-dock-more[open]');
    if (open) {
      open.open = false;
      open.querySelector('summary')?.focus();
    }
  });
  window.addEventListener('hashchange',()=>{
    for (const nav of document.querySelectorAll('.rva-unified-dock')) updateSelection(nav);
  });
})();
