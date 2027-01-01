(() => {
  'use strict';

  const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
  const feed = '/member/community/?tab=wins';

  function node(tag, text, className) {
    const el = document.createElement(tag);
    if (text) el.textContent = text;
    if (className) el.className = className;
    return el;
  }

  function entry(row, preview) {
    const item = node('li');
    const meta = node('div', '', 'wins-meta');
    const kind = node('span', row.post_type === 'win' ? 'Client win' : 'Testimonial', 'wins-kind');
    const stamp = row.imported_date_label
      ? node('span', row.imported_date_label)
      : node('time', date.format(new Date(row.created_at)));
    if (!row.imported_date_label) stamp.dateTime = row.created_at;
    meta.append(kind, stamp);
    item.append(meta);
    if (row.space_name) item.append(node('div', row.space_name, 'wins-group'));
    if (row.title) item.append(node('strong', row.title, 'wins-title'));
    if (row.body) {
      const body = node('p', row.body, 'wins-copy');
      item.append(body);
      if (!preview && (row.body.length > 340 || row.body.split('\n').length > 6)) {
        const short = Array.from(row.body.split('\n').slice(0, 6).join('\n')).slice(0, 320).join('').trimEnd() + '…';
        body.textContent = short;
        const toggle = node('button', 'Read more', 'wins-toggle');
        toggle.type = 'button';
        toggle.setAttribute('aria-expanded', 'false');
        toggle.addEventListener('click', () => {
          const expand = toggle.getAttribute('aria-expanded') === 'false';
          body.textContent = expand ? row.body : short;
          toggle.textContent = expand ? 'Show less' : 'Read more';
          toggle.setAttribute('aria-expanded', String(expand));
        });
        item.append(toggle);
      }
    }
    return item;
  }

  // One authenticated read per page. The member call never takes a client ID.
  // A staff view with a missing contact must never fall back to the member call.
  function mount(root, options) {
    const { client, isCurrent, contactId, preview = false } = options;
    const staff = Object.hasOwn(options, 'contactId');
    let active = true;
    function clear() {
      active = false;
      root.hidden = true;
      root.replaceChildren();
    }
    if (!isCurrent() || (staff && !contactId)) {
      clear();
      return clear;
    }

    const panel = node('section', '', 'personal-wins' + (preview ? ' wins-preview' : ''));
    const header = node('div', '', 'wins-heading');
    const heading = node(staff ? 'h3' : 'h2', staff ? 'Client wins' : 'My wins');
    panel.setAttribute('aria-label', heading.textContent);
    header.append(heading);
    const link = node('a', 'Wins feed', 'wins-link');
    link.href = feed;
    if (!staff) header.append(link);
    const list = node('ol', '', 'wins-list');
    const status = node('p', '', 'wins-status');
    status.setAttribute('role', 'status');
    const more = node('button', 'Show earlier wins', 'wins-more');
    more.type = 'button';
    more.hidden = true;
    panel.append(header, list, status, more);
    root.replaceChildren(panel);
    root.hidden = false;

    let cursor = null;
    let loading = false;
    const ids = new Set();
    const current = () => active && isCurrent() && root.contains(panel);
    async function load() {
      if (!current() || loading) return;
      loading = true;
      more.setAttribute('aria-disabled', 'true');
      status.textContent = cursor ? 'Loading earlier wins…' : 'Loading wins…';
      try {
        // Keep the timestamp as returned, including any submillisecond precision.
        const args = { p_before_at: cursor?.created_at ?? null, p_before_id: cursor?.post_id ?? null,
          p_limit: preview ? 1 : 6 };
        if (staff) args.p_contact_id = contactId;
        const { data, error } = await client.rpc(staff ? 'get_client_win_history' : 'get_my_win_history', args);
        if (!current()) return;
        if (error) throw error;
        if (!Array.isArray(data) || data.length > args.p_limit || data.some(row =>
          !row?.post_id || !['win', 'testimonial'].includes(row.post_type) ||
          !Number.isFinite(Date.parse(row.created_at)) || typeof row.body !== 'string' ||
          ids.has(row.post_id)) || new Set(data.map(row => row.post_id)).size !== data.length) {
          throw Error('Unexpected win history');
        }

        const rows = data.slice(0, preview ? 1 : 5);
        const items = rows.map(row => entry(row, preview));
        const moveFocus = document.activeElement === more;
        rows.forEach(row => ids.add(row.post_id));
        list.append(...items);
        // A direct link can focus the loading card before the entries add height.
        if (!cursor && document.activeElement === root) root.scrollIntoView?.({ block: 'start' });
        if (rows.length) cursor = rows[rows.length - 1];
        if (preview && cursor) {
          link.textContent = 'View history';
          link.href = '/member/coaching/#wins';
        }
        status.textContent = cursor ? '' : staff
          ? 'This client hasn’t shared any wins yet.'
          : 'Wins and testimonials you share in your groups will appear here.';
        more.textContent = 'Show earlier wins';
        more.hidden = data.length <= rows.length;
        if (moveFocus && !items.length && cursor) status.textContent = 'No earlier wins.';
        if (moveFocus) {
          const target = items[0] || status;
          target.tabIndex = -1;
          target.focus();
        }
      } catch (error) {
        if (!current()) return;
        if (error?.code === '42501') {
          clear();
          return;
        }
        status.textContent = cursor ? 'Earlier wins couldn’t be loaded.' : 'Wins couldn’t be loaded.';
        more.textContent = 'Try again';
        more.hidden = false;
      } finally {
        loading = false;
        more.removeAttribute('aria-disabled');
      }
    }
    more.addEventListener('click', load);
    void load();
    return clear;
  }

  window.RVAPersonalWins = Object.freeze({ mount });
})();
