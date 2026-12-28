import { element, notice } from '../walkthrough-display/page.mjs';
import { bindPostActions } from './actions.mjs?v=3';

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const inAllFields = (query, ...fields) => !query || fields.some(value =>
  typeof value === 'string' && value.toLocaleLowerCase().includes(query));

function svgIcon(name) {
  const paths = {
    calendar: 'M5 7h14v13H5zM8 4v5m8-5v5M5 12h14',
    comment: 'M5 5h14v11H11l-4 3v-3H5z',
    chevron: 'm9 5 7 7-7 7',
  };
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', paths[name]);
  icon.append(path);
  return icon;
}

function validMedia(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, location.origin);
    if (url.origin !== location.origin || url.username || url.password || url.search || url.hash) return null;
    // Community uploads have their own media path. Site artwork and mockups
    // must never be substituted for a member photo or a group cover.
    if (!/^\/member\/community\/media\/[a-z0-9_./-]+\.(?:png|jpe?g|webp|avif)$/i.test(url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

function photo(src, alt) {
  if (!src) return null;
  const image = element('img');
  image.src = src;
  image.alt = typeof alt === 'string' ? alt : '';
  image.referrerPolicy = 'no-referrer';
  image.loading = 'lazy';
  image.decoding = 'async';
  return image;
}

function photoFrame(src, className, fallback) {
  const image = photo(src, '');
  if (!image) return null;
  const frame = element('span', '', className);
  frame.setAttribute('aria-hidden', 'true');
  image.addEventListener('error', () => {
    if (fallback && fallback !== src) {
      image.addEventListener('error', () => frame.remove(), { once: true });
      image.src = fallback;
    } else frame.remove();
  }, { once: true });
  frame.append(image);
  return frame;
}

function friendlyStamp(value, importedLabel) {
  const timestamp = new Date(value);
  if (!value || Number.isNaN(timestamp.getTime())) return null;
  const time = element('time');
  // The captured date has no time zone. Keep its day and Updated label everywhere.
  if (importedLabel) {
    time.dateTime = timestamp.toISOString().slice(0, 10);
    time.textContent = importedLabel;
    return time;
  }
  time.dateTime = timestamp.toISOString();
  time.title = date.format(timestamp);
  const elapsedMinutes = Math.floor((Date.now() - timestamp.getTime()) / 60000);
  if (elapsedMinutes >= 0 && elapsedMinutes < 60) {
    time.textContent = elapsedMinutes < 1 ? 'Just now' : elapsedMinutes + 'm ago';
  } else if (elapsedMinutes >= 60 && elapsedMinutes < 1440) {
    time.textContent = Math.floor(elapsedMinutes / 60) + 'h ago';
  } else {
    time.textContent = date.format(timestamp);
  }
  return time;
}

function announcementAction(details, linkForChallenge) {
  if (details?.action === 'open_course_library') {
    const courseLibrary = element('a', 'Open Course Library', 'community-announcement-action');
    courseLibrary.href = '/member/courses/';
    return courseLibrary;
  }
  const href = details?.challengeId && linkForChallenge(details.challengeId);
  if (!href) return null;
  const link = element('a', 'View challenge', 'community-announcement-action');
  link.href = href;
  return link;
}

function announcement(row, details, linkForChallenge) {
  const card = element('article', '', 'walk-card community-post community-announcement');
  card.append(element('p', 'Pinned announcement', 'community-post-label'));
  const text = element('div', '', 'community-announcement-text');
  const icon = element('span', '', 'community-calendar');
  icon.append(svgIcon('calendar'));
  const copy = element('div');
  if (row.title) copy.append(element('h2', row.title));
  if (row.body) copy.append(element('p', row.body, 'walk-post-body'));
  text.append(icon, copy);
  card.append(text);
  const action = announcementAction(details, linkForChallenge);
  if (action) card.append(action);
  return card;
}

function renderPost(row, details, linkForChallenge, action) {
  if (row.pinned && row.post_type === 'announcement') {
    const card = announcement(row, details, linkForChallenge);
    bindPostActions(card, row, action, { commentIcon: svgIcon('comment'), timestamp: friendlyStamp, photoFrame });
    return card;
  }

  const card = element('article', '', 'walk-card community-post');
  if (row.imported_date_label) card.classList.add('community-imported-win');
  if (row.post_type === 'win' || row.post_type === 'testimonial') {
    const label = row.post_type === 'win' ? 'Client win' : 'Testimonial';
    card.append(element('p', (row.pinned ? 'Pinned · ' : '') + label, 'community-result-kind'));
  } else if (row.pinned) card.append(element('p', 'Pinned post', 'community-post-label'));
  const author = element('header', '', 'community-author');
  const byline = element('div');
  if (row.author_name) {
    const postPortrait = validMedia(details?.avatarUrl);
    const avatar = photoFrame(details?.profilePhotoUrl || postPortrait, 'community-avatar', postPortrait);
    if (avatar) author.append(avatar);
    byline.append(element('strong', row.author_name));
  }
  const stamped = friendlyStamp(row.created_at, row.imported_date_label);
  if (stamped) byline.append(stamped);
  if (row.space_name) byline.append(element('span', row.space_name, 'community-post-space'));
  if (byline.childElementCount) {
    author.append(byline);
    card.append(author);
  }
  if (row.title) card.append(element('h2', row.title));
  if (row.body) card.append(element('p', row.body, 'walk-post-body'));

  const gallery = element('div', '', 'community-photos');
  for (const entry of details?.photos || []) {
    const image = photo(validMedia(entry?.url), entry?.alt);
    if (!image) continue;
    image.addEventListener('error', () => {
      image.remove();
      if (!gallery.childElementCount) gallery.remove();
    }, { once: true });
    gallery.append(image);
  }
  if (gallery.childElementCount) card.append(gallery);
  bindPostActions(card, row, action, { commentIcon: svgIcon('comment'), timestamp: friendlyStamp, photoFrame });
  return card;
}

export function renderFeed(target, rows, details, query, linkForChallenge, emptyMessage, action) {
  const visible = rows.filter(row => inAllFields(query, row.title, row.body, row.author_name, row.space_name, row.post_type));
  target.replaceChildren(...(visible.length
    ? visible.map(row => renderPost(row, details.get(row.post_id), linkForChallenge, action))
    : [query ? notice('No matching posts', 'Try another search.') : notice('No posts yet', emptyMessage)]));
}

function memberLabel(value) {
  if (value === null || value === undefined || !Number.isSafeInteger(Number(value)) || Number(value) < 0) return '';
  return Number(value).toLocaleString() + (Number(value) === 1 ? ' member' : ' members');
}

export function renderGroups(target, groups, query, groupHref) {
  const matched = groups.filter(row => inAllFields(query, row.name, row.description));
  if (!matched.length) {
    target.replaceChildren(notice('Your groups', query ? 'No groups match your search.' : 'You aren’t in any groups yet.'));
    return;
  }
  const list = element('ul', '', 'community-groups');
  for (const row of matched) {
    const group = element('li', '', 'walk-card community-group');
    const link = element('a', '', 'community-group-link');
    link.href = groupHref(row.space_id);
    const cover = photoFrame(validMedia(row.cover_url), 'community-group-cover');
    if (cover) link.append(cover);
    const copy = element('div', '', 'community-group-copy');
    copy.append(element('h2', row.name));
    if (row.description) copy.append(element('p', row.description));
    if (row.space_type === 'household') copy.append(element('p', 'Private household'));
    const count = memberLabel(row.member_count);
    if (count) copy.append(element('span', count, 'community-group-count'));
    link.append(copy, svgIcon('chevron'));
    group.append(link);
    list.append(group);
  }
  target.replaceChildren(list);
}
