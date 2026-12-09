(() => {
  'use strict';

  const shell = '/member/app/';
  const svgNS = 'http://www.w3.org/2000/svg';
  const icons = {
    home: 'm3 10 9-7 9 7v10H3zM9 20v-7h6v7',
    coaching: 'M12 4a4 4 0 0 0-4 4v2m8-2a4 4 0 0 0-4-4m4 4v2M8 13a4 4 0 0 0 8 0v-3H8zm-4 8v-1a5 5 0 0 1 4-5m12 6v-1a5 5 0 0 0-4-5',
    learn: 'M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1v14',
    community: 'M9 10a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm6-5a3 3 0 0 1 0 5M3 20h12v-2.5a6 6 0 0 0-12 0zm14 0h4v-2.5a5.5 5.5 0 0 0-4-5.3',
    shop: 'M4 8h16l-1 13H5zm4 0V6a4 4 0 1 1 8 0v2',
    more: 'M5 5h1m5 0h1m5 0h1M5 11h1m5 0h1m5 0h1M5 17h1m5 0h1m5 0h1',
    chevron: 'm9 6 6 6-6 6',
    calendar: 'M4 6h16v14H4zm4-3v6m8-6v6M4 11h16',
    workout: 'M3 8v8m4-10v12m10-12v12m4-10v8M7 12h10',
    package: 'M4 7l8-4 8 4v10l-8 4-8-4zm0 0 8 4 8-4m-8 4v10',
    person: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8v-1a7 7 0 0 1 14 0v1',
  };
  const destinations = [
    ['home', 'Home', '#home'], ['coaching', 'Coaching', '#messages'],
    ['community', 'Community', '#community'], ['shop', 'Shop', '#shop'], ['more', 'More', '#more'],
  ];
  const more = [
    ['Coaching', `${shell}#messages`], ['Courses', `${shell}#courses`], ['Meal Plans', `${shell}#nutrition`], ['Recipes', '/member/recipes/'], ['Nutrition Diary', `${shell}#diary`],
    ['Progress', `${shell}#progress`], ['Files', `${shell}#files`], ['Vitality Roadmap', `${shell}#roadmap`],
    ['Appointments', `${shell}#appointments`], ['Family Hub', '/member/family/'],
    ['Notifications', '/member/account/#notifications'], ['Billing', '/member/account/#billing'],
    ['Help Center', `${shell}#help`], ['Enrollment', '/member/'],
  ];

  function icon(name) {
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    if (name === 'chevron') svg.classList.add('rva-client-chevron');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', icons[name]);
    svg.append(path);
    return svg;
  }

  function portrait(url) {
    const portrait = document.createElement('span');
    portrait.className = 'rva-client-portrait';
    portrait.setAttribute('aria-hidden', 'true');
    let source;
    try { if (url) source = new URL(url, location.origin); } catch {}
    if (!source || source.username || source.password ||
        (source.protocol !== 'https:' && source.origin !== location.origin)) {
      portrait.append(icon('person'));
      return portrait;
    }
    const image = document.createElement('img');
    image.alt = '';
    image.loading = 'lazy';
    image.referrerPolicy = 'no-referrer';
    image.src = source.href;
    image.addEventListener('error', () => portrait.replaceChildren(icon('person')), { once: true });
    portrait.append(image);
    return portrait;
  }

  function setCurrent(nav, route) {
    const learn = route === 'courses';
    const coaching = nav.querySelector('[data-coaching-slot]');
    const secondDestination = learn ? 'learn' : 'coaching';
    if (coaching && coaching.dataset.destination !== secondDestination) {
      coaching.dataset.destination = secondDestination;
      coaching.href = shell + (learn ? '#courses' : '#messages');
      coaching.replaceChildren(icon(secondDestination), document.createTextNode(learn ? 'Learn' : 'Coaching'));
    }
    const current = { messages: 'coaching', appointments: 'coaching', courses: 'learn' }[route] || route;
    const links = [...nav.querySelectorAll('[data-destination]')];
    const key = links.some(link => link.dataset.destination === current) ? current : 'more';
    for (const link of links) {
      if (link.dataset.destination === key) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    }
  }

  function mountDock(nav) {
    for (const [key, label, path] of destinations) {
      const link = document.createElement('a');
      link.href = shell + path;
      link.dataset.destination = key;
      if (key === 'coaching') link.dataset.coachingSlot = '';
      link.append(icon(key), document.createTextNode(label));
      nav.append(link);
    }
    setCurrent(nav, nav.dataset.current || 'home');
  }

  function mountMore({ root, search = false }) {
    const panel = document.createElement('section');
    panel.className = 'rva-client-more';
    const field = document.createElement('input');
    field.type = 'search';
    field.placeholder = 'Find a member section';
    field.setAttribute('aria-label', field.placeholder);
    const list = document.createElement('ul');
    const empty = document.createElement('p');
    empty.textContent = 'No sections match your search.';
    empty.hidden = true;
    for (const [label, href] of more) {
      const row = document.createElement('li');
      const link = document.createElement('a');
      link.href = href;
      link.append(document.createTextNode(label), icon('chevron'));
      row.append(link);
      list.append(row);
    }
    field.addEventListener('input', () => {
      let visible = 0;
      for (const row of list.children) {
        row.hidden = !row.textContent.toLowerCase().includes(field.value.trim().toLowerCase());
        visible += Number(!row.hidden);
      }
      empty.hidden = visible > 0;
    });
    panel.append(field, list, empty);
    const signOut = document.createElement('button');
    signOut.type = 'button';
    signOut.textContent = 'Sign out';
    signOut.addEventListener('click', () => document.getElementById('client-sign-out')?.click());
    panel.append(signOut);
    root.replaceChildren(panel);
    if (search) field.focus();
  }

  function mountShop({ root }) {
    const panel = document.createElement('article');
    panel.className = 'rva-client-shop';
    const image = document.createElement('img');
    image.src = '/assets/images/refuel-vanilla-pouch.png';
    image.alt = 'ReFuel vanilla pouch';
    const title = document.createElement('h2');
    title.textContent = 'ReFuel Meal Replacement Shake';
    const availability = document.createElement('p');
    availability.textContent = 'Coming in 2027';
    panel.append(image, title, availability);
    root.replaceChildren(panel);
  }

  document.querySelectorAll('[data-client-dock]').forEach(mountDock);
  window.RVAClientShell = Object.freeze({ icon, portrait, setCurrent, mountMore, mountShop });
})();
