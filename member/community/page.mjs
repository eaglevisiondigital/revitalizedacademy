import { element, notice, start, tabs } from '../walkthrough-display/page.mjs';
import { renderFeed, renderGroups } from './feed-groups.mjs?v=4';
import { loadChallengeCards, showChallengeCards } from './challenges.mjs';
import { canPublish, ownLikes, postComposer } from './actions.mjs?v=2';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const feedColumns = 'post_id,space_id,title,body,pinned,created_at,author_user_id,author_name,space_name,post_type,reaction_count,comment_count';
const groupHref = id => '/member/community/?' + new URLSearchParams({ tab: 'groups', group: id });
const allGroupsHref = '/member/community/?tab=groups';

function loadPosts(client, space) {
  let request = client.from('my_community_feed').select(feedColumns).neq('post_type', 'win').neq('post_type', 'testimonial');
  if (space) request = request.eq('space_id', space);
  return request.order('pinned', { ascending: false }).order('created_at', { ascending: false }).limit(24);
}

async function mediaForPosts(client, rows) {
  const posts = rows.filter(row => uuid.test(row.post_id));
  if (!posts.length) return { details: new Map(), links: new Map() };
  const authorIds = [...new Set(posts.filter(row =>
    row.author_name && !(row.pinned && row.post_type === 'announcement') && uuid.test(row.author_user_id)
  ).map(row => row.author_user_id))];
  const [result, visiblePhotos] = await Promise.all([
    client.from('community_posts').select(
      'id,avatar_url:metadata->>member_board_avatar_url,photos:metadata->member_board_photos,challenge_id:metadata->>member_board_challenge_id,action:metadata->>member_board_action'
    ).in('id', posts.map(row => row.post_id)),
    authorIds.length ? readVisiblePhotos(client, authorIds) : new Map(),
  ]);
  const metadata = new Map((result.error ? [] : result.data || []).map(row => [row.id, row]));
  const details = new Map(posts.map(row => {
    const source = metadata.get(row.post_id);
    return [row.post_id, {
      profilePhotoUrl: visiblePhotos.get(row.author_user_id?.toLowerCase()),
      avatarUrl: source?.avatar_url,
      photos: Array.isArray(source?.photos) ? source.photos.slice(0, 4) : [],
      action: source?.action,
      challengeId: uuid.test(source?.challenge_id) ? source.challenge_id : null,
    }];
  }));
  const challengeIds = [...new Set([...details.values()].map(entry => entry.challengeId).filter(Boolean))];
  if (!challengeIds.length) return { details, links: new Map() };

  const challenge = await client.from('my_challenges').select('challenge_id,enrollment_id').in('challenge_id', challengeIds);
  const links = new Map((challenge.error ? [] : challenge.data || []).filter(row => uuid.test(row.enrollment_id))
    .map(row => [row.challenge_id, '/member/challenges/?' + new URLSearchParams({ enrollment: row.enrollment_id })]));
  return { details, links };
}

async function readVisiblePhotos(client, authorIds) {
  // The photo service independently checks every author. A Community roster
  // entry or a visible post on its own never grants access to a private photo.
  try {
    return await window.RVAProfilePhoto?.getVisible(client, authorIds) ?? new Map();
  } catch {
    return new Map();
  }
}

async function enrichGroups(client, rows) {
  if (!rows.length) return rows;
  // The optional projection returns approved covers and full counts only for own groups.
  // Older live schemas keep the scoped group list and have no authoritative cover/count.
  try {
    const result = await client.rpc('get_my_community_group_cards');
    if (result.error || !Array.isArray(result.data)) return rows;
    const details = new Map(result.data.map(row => [row.space_id, row]));
    return rows.map(row => ({ ...row, cover_url: details.get(row.space_id)?.cover_url,
      member_count: details.get(row.space_id)?.member_count }));
  } catch {
    return rows;
  }
}

function groupHeader(row) {
  const card = element('section', '', 'walk-card community-group-header');
  const back = element('a', 'All groups');
  back.href = allGroupsHref;
  card.append(back, element('h2', row.name));
  if (row.description) card.append(element('p', row.description));
  return card;
}

start('community', async ({ client, body, tabsRoot, isCurrent }) => {
  const searchButton = document.getElementById('community-search-toggle');
  const searchPanel = document.getElementById('community-search-panel');
  const search = document.getElementById('community-search-input');
  searchButton.hidden = searchPanel.hidden = true;
  search.value = '';
  searchButton.setAttribute('aria-expanded', 'false');

  const params = new URLSearchParams(location.search);
  const groupId = params.get('group');
  const groupVisit = params.get('tab') === 'groups' && uuid.test(groupId);
  let [feed, memberships, identity] = await Promise.all([
    groupVisit ? Promise.resolve(null) : loadPosts(client),
    client.from('my_community_spaces')
      .select('space_id,name,description,space_type,posting_mode,membership_role,membership_status').order('name'),
    client.auth.getUser(),
  ]);
  if (!isCurrent()) return;
  let groups = (memberships.data || []).filter(row => row.space_type !== 'challenge' && uuid.test(row.space_id));
  const group = groupVisit ? groups.find(row => row.space_id === groupId) : null;
  let [groupPosts, mainMedia] = await Promise.all([
    group ? loadPosts(client, group.space_id) : Promise.resolve(null),
    mediaForPosts(client, feed?.data || []),
  ]);
  let groupMedia = groupPosts ? await mediaForPosts(client, groupPosts.data || []) : null;
  const userId = identity.error ? null : identity.data?.user?.id;
  const activeSpaces = new Set((memberships.data || []).filter(row => row.membership_status === 'active').map(row => row.space_id));
  const [liked, memberAccess] = await Promise.all([
    ownLikes(client, userId, groupPosts?.data || feed?.data || []),
    userId && activeSpaces.size ? client.from('client_access').select('contact_id')
      .eq('user_id', userId).eq('status', 'active').maybeSingle() : null,
  ]);
  if (!isCurrent()) return;
  const action = { client, isCurrent, userId, activeSpaces, liked, contactId: memberAccess?.data?.contact_id ?? null };
  const allowedGroups = groupVisit ? (group && canPublish(group) ? [group] : []) : groups.filter(canPublish);
  const composer = postComposer(action, allowedGroups, refreshPosts);
  let active = 0;
  let challengeCards;
  function refreshChallenges() {
    if (!isCurrent()) return;
    challengeCards = undefined;
    if (active === 2) update();
  }
  window.addEventListener('rva:local-day', refreshChallenges);
  let groupsPending;

  // Fetch this section separately. It has its own cursor, likes and composer
  // so switching tabs can't submit a feed draft as a testimonial.
  const winAction = { ...action, liked: new Set() };
  const winComposer = postComposer(winAction, groups.filter(canPublish), () => loadWins(false), { wins: true });
  let wins, winError = false, loadingWins = false, hasMore = false;
  let winRequest = 0;
  async function loadWins(append) {
    const request = ++winRequest;
    loadingWins = true;
    winError = false;
    const offset = append ? wins.rows.length : 0;
    try {
      const { data, error } = await client.from('my_community_wins').select(feedColumns + ',imported_date_label')
        .order('created_at', { ascending: false })
        .order('imported_position', { ascending: true, nullsFirst: false })
        .order('post_id', { ascending: false }).range(offset, offset + 24);
      if (error) throw error;
      if (!isCurrent() || request !== winRequest) return;
      const rows = [...new Map([...(append ? wins.rows : []), ...data.slice(0, 24)]
        .map(row => [row.post_id, row])).values()];
      const [media, likes] = await Promise.all([mediaForPosts(client, rows), ownLikes(client, userId, rows)]);
      if (!isCurrent() || request !== winRequest) return;
      winAction.liked = likes;
      wins = { rows, media };
      hasMore = data.length > 24;
    } catch {
      if (isCurrent() && request === winRequest) winError = true;
    } finally {
      if (isCurrent() && request === winRequest) {
        loadingWins = false;
        if (active === 3) update();
      }
    }
  }

  function showWins(query) {
    if (winError) {
      const card = notice('Wins unavailable', 'Try loading your wins and testimonials again.');
      const retry = element('button', 'Retry', 'community-primary');
      retry.onclick = () => { retry.disabled = true; void loadWins(false); };
      card.append(retry);
      body.replaceChildren(card);
      return;
    }
    if (!wins) {
      body.replaceChildren(element('p', 'Loading wins…'));
      if (!loadingWins) void loadWins(false);
      return;
    }
    renderFeed(body, wins.rows, wins.media.details, query, id => wins.media.links.get(id),
      'Wins and testimonials shared with your groups will appear here.', winAction);
    if (!query && winComposer) body.prepend(winComposer);
    body.prepend(element('h2', 'Client wins & testimonials', 'community-wins-title'));
    if (hasMore) {
      const more = element('button', 'Load more', 'community-primary');
      more.disabled = loadingWins;
      more.onclick = () => { more.disabled = true; void loadWins(true); };
      body.append(more);
    }
  }

  async function refreshPosts() {
    const posts = await loadPosts(client, group?.space_id);
    if (posts.error) throw posts.error;
    const [media, nextLikes] = await Promise.all([
      mediaForPosts(client, posts.data || []), ownLikes(client, userId, posts.data || []),
    ]);
    if (!isCurrent()) return;
    action.liked = nextLikes;
    if (groupVisit) {
      groupPosts = posts;
      groupMedia = media;
    } else {
      feed = posts;
      mainMedia = media;
    }
    update();
  }

  function update() {
    if (!isCurrent()) return;
    const query = search.value.trim().toLocaleLowerCase();
    if (active === 3) return showWins(query);
    if (active === 0) {
      if (!feed) {
        location.replace('/member/community/');
        return;
      }
      if (feed.error) body.replaceChildren(notice('Feed unavailable', 'Reload the page to try again.'));
      else {
        renderFeed(body, feed.data || [], mainMedia.details, query, id => mainMedia.links.get(id),
          'Posts shared with your groups will appear here.', action);
        if (!query && composer) body.prepend(composer);
      }
      return;
    }
    if (active === 2) {
      const cards = challengeCards ||= loadChallengeCards(client);
      body.replaceChildren(element('p', 'Loading challenges…'));
      void cards.then(result => {
        if (isCurrent() && challengeCards === cards && active === 2 && search.value.trim().toLocaleLowerCase() === query) {
          showChallengeCards(body, result, query);
        }
      });
      return;
    }
    if (memberships.error) {
      body.replaceChildren(notice('Your groups could not be loaded', 'Reload the page to try again.'));
      return;
    }
    if (!groupVisit) {
      renderGroups(body, groups, query, groupHref);
      return;
    }
    if (!group) {
      const unavailable = notice('Group unavailable', 'This group isn’t available to your account.');
      const back = element('a', 'All groups');
      back.href = allGroupsHref;
      unavailable.append(back);
      body.replaceChildren(unavailable);
      return;
    }
    const header = groupHeader(group);
    if (groupPosts?.error) body.replaceChildren(notice('Posts unavailable', 'Reload the page to try again.'));
    else {
      renderFeed(body, groupPosts?.data || [], groupMedia.details, query, id => groupMedia.links.get(id),
        'Posts shared with this group will appear here.', action);
      if (!query && composer) body.prepend(composer);
    }
    body.prepend(header);
  }

  searchButton.hidden = false;
  searchButton.onclick = () => {
    if (!isCurrent()) return;
    searchPanel.hidden = !searchPanel.hidden;
    searchButton.setAttribute('aria-expanded', String(!searchPanel.hidden));
    if (searchPanel.hidden) {
      search.value = '';
      update();
    } else search.focus();
  };
  search.oninput = update;
  const section = params.get('tab');
  const requestedTab = section === 'groups' ? 1 : section === 'challenges' ? 2 : section === 'wins' ? 3 : 0;
  let initial = true;
  tabs(['Feed', 'Groups', 'Challenges', 'Wins'], tabsRoot, selected => {
    active = selected;
    search.value = '';
    if (initial && requestedTab) {
      initial = false;
      return;
    }
    initial = false;
    if (!groupVisit) {
      const url = new URL(location.href);
      if (active) url.searchParams.set('tab', ['feed', 'groups', 'challenges', 'wins'][active]);
      else url.searchParams.delete('tab');
      history.replaceState(history.state, '', url);
    }
    update();
    if (active === 1 && !groupVisit && !groupsPending) {
      groupsPending = enrichGroups(client, groups);
      void groupsPending.then(data => {
        if (!isCurrent()) return;
        groups = data;
        if (active === 1) update();
      });
    }
  });
  if (requestedTab) tabsRoot.children[requestedTab].click();

  const access = document.querySelector('[data-walk-access]');
  const observer = new MutationObserver(() => {
    if (access.hidden || isCurrent()) return;
    searchButton.hidden = searchPanel.hidden = true;
    searchButton.setAttribute('aria-expanded', 'false');
    search.value = '';
    window.removeEventListener('rva:local-day', refreshChallenges);
    observer.disconnect();
  });
  observer.observe(access, { attributes: true, attributeFilter: ['hidden'] });
});
