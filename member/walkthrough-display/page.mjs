export function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

export function notice(title, description) {
  const card = element('section', '', 'walk-card');
  card.append(element('h2', title), element('p', description));
  return card;
}

export function tabs(names, buttons, show) {
  buttons.replaceChildren();
  const options = names.map((name, index) => {
    const button = element('button', name);
    button.type = 'button';
    button.addEventListener('click', () => select(index));
    return button;
  });
  function select(index) {
    options.forEach((option, i) => option.setAttribute('aria-pressed', String(i === index)));
    show(index);
  }
  buttons.append(...options);
  buttons.hidden = options.length < 2;
  select(0);
}

function icon(name) {
  const image = element('img');
  image.src = `/member/walkthrough-display/art/${name}.png`;
  image.alt = '';
  return image;
}

function link(label, href, graphic, selected = false) {
  const anchor = element('a');
  anchor.href = href;
  anchor.append(icon(graphic), element('span', label));
  if (selected) anchor.setAttribute('aria-current', 'page');
  return anchor;
}

async function routeExists(path) {
  try {
    const response = await fetch(path, { method: 'HEAD', redirect: 'manual', cache: 'no-cache' });
    return response.ok && response.headers.get('content-type')?.startsWith('text/html');
  } catch {
    return false;
  }
}

function availableLink(label, href, graphic, selected) {
  if (selected) return link(label, href, graphic, true);
  const placeholder = element('span');
  placeholder.setAttribute('aria-disabled', 'true');
  placeholder.append(icon(graphic), element('span', label));
  void routeExists(href).then(exists => {
    if (exists) placeholder.replaceWith(link(label, href, graphic));
  });
  return placeholder;
}

function dock(current) {
  const nav = document.querySelector('[data-walk-dock]');
  const more = element('details');
  const toggle = element('summary');
  const destinations = element('div', '', 'walk-more');
  toggle.append(icon('more'), element('span', 'More'));
  for (const [name, href] of [
    ['Courses', '/member/courses/'], ['Client Files', '/member/files/'],
    ['Help Center', '/member/help/'], ['Account', '/member/account/'],
  ]) {
    const anchor = element('a', name);
    anchor.href = href;
    destinations.append(anchor);
  }
  const family = element('a', 'Family Hub');
  family.href = '/member/family/';
  if (current === 'family') {
    family.setAttribute('aria-current', 'page');
    destinations.prepend(family);
  } else {
    void routeExists('/member/family/').then(exists => { if (exists) destinations.prepend(family); });
  }
  more.append(toggle, destinations);
  nav.append(
    link('Home', '/member/app/', 'home'), link('Coach', '/member/messages/', 'coaching'),
    availableLink('Community', '/member/community/', 'community', current === 'community'),
    availableLink('Shop', '/member/refuel/', 'shop', current === 'refuel'), more,
  );
}

export function start(current, load) {
  const config = window.RVA_ENV;
  const access = document.querySelector('[data-walk-access]');
  const tabsRoot = document.querySelector('[data-walk-tabs]');
  const body = document.querySelector('[data-walk-body]');
  const nav = document.querySelector('[data-walk-dock]');
  if (!config?.supabaseUrl || !config.supabaseKey || !window.supabase) {
    access.textContent = 'Account access is unavailable. Reload the page to try again.';
    return;
  }

  const client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  let run = 0;
  let actor;
  let pending;
  let currentMount;

  function clear(message) {
    actor = undefined;
    pending = undefined;
    currentMount = undefined;
    body.replaceChildren();
    tabsRoot.replaceChildren();
    tabsRoot.hidden = true;
    nav.hidden = true;
    access.hidden = false;
    access.textContent = message;
  }

  async function verify() {
    const generation = ++run;
    try {
      const auth = await client.auth.getUser();
      if (generation !== run) return;
      const identity = auth.data?.user?.id;
      if (!identity) {
        clear('Sign in from your member account to continue.');
        return;
      }
      if (actor && actor !== identity) clear('Checking your account access…');
      pending = identity;
      const paid = await client.rpc('member_paid_access_allowed');
      if (generation !== run) return;
      pending = undefined;
      if (paid.error) throw paid.error;
      if (paid.data !== true) {
        clear('This section is available with active member access.');
        return;
      }
      if (actor === identity) return;
      actor = identity;
      currentMount = {};
      const active = currentMount;
      access.hidden = true;
      if (!nav.childElementCount) dock(current);
      nav.hidden = false;
      body.replaceChildren(element('p', 'Loading…'));
      try {
        await load({ client, body, tabsRoot, isCurrent: () => active === currentMount });
      } catch {
        if (active === currentMount) {
          body.replaceChildren(notice('This section could not be loaded', 'Reload the page to try again.'));
        }
      }
    } catch {
      if (generation === run) clear('Access could not be checked. Reload the page to try again.');
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    const identity = session?.user?.id;
    if (event === 'SIGNED_OUT') {
      run += 1;
      clear('Sign in from your member account to continue.');
    } else if (identity && (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && identity !== (pending || actor)) {
      run += 1;
      clear('Checking your account access…');
      window.setTimeout(verify, 0);
    }
  });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    run += 1;
    clear('Checking your account access…');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void verify(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void verify();
  });
  void verify();
}
