import { element } from '../walkthrough-display/page.mjs';

const postLimit = 12000;
const commentLimit = 5000;
const addedBy = ['moderator', 'owner'];
const writableModes = ['members', 'staff_and_members'];

export function canPublish(space) {
  return space.membership_status === 'active' &&
    (writableModes.includes(space.posting_mode) || addedBy.includes(space.membership_role));
}

export async function ownLikes(client, userId, rows) {
  if (!userId || !rows.length) return new Set();
  const result = await client.from('community_reactions').select('post_id')
    .eq('user_id', userId).eq('reaction', 'like').in('post_id', rows.map(row => row.post_id));
  return result.error ? null : new Set((result.data || []).map(row => row.post_id));
}

function statusLine() {
  const value = element('p', '', 'community-action-status');
  value.setAttribute('role', 'status');
  return value;
}

function labeledInput(caption, input) {
  const label = element('label', caption);
  label.append(input);
  return label;
}

function textarea(limit, rows) {
  const input = element('textarea');
  input.required = true;
  input.maxLength = limit;
  input.rows = rows;
  return input;
}

function submit(label) {
  const button = element('button', label, 'community-primary');
  button.type = 'submit';
  return button;
}

async function saveUnique(client, table, entry, authorId) {
  const result = await client.from(table).upsert(entry, { onConflict: 'id', ignoreDuplicates: true });
  if (result.error) throw result.error;
  const receipt = await client.from(table).select('id').eq('id', entry.id)
    .eq('author_user_id', authorId).maybeSingle();
  if (receipt.error || receipt.data?.id !== entry.id) throw new Error('Saved record could not be confirmed');
}

export function postComposer(action, allowed, refresh, { wins = false } = {}) {
  if (!action.userId || !allowed.length) return null;
  const section = element('section', '', 'walk-card community-composer');
  const composer = element('details');
  const summary = element('summary', wins ? 'Share a win or testimonial' : 'Create a post');
  const form = element('form', '', 'community-entry-form');
  const select = element('select');
  select.required = true;
  if (allowed.length > 1) select.append(new Option('Select a group', ''));
  for (const row of allowed) select.append(new Option(row.name, row.space_id));
  const body = textarea(postLimit, 3);
  const kind = element('select');
  if (wins) {
    kind.append(new Option('Client win', 'win'), new Option('Testimonial', 'testimonial'));
    form.append(labeledInput('Post type', kind),
      element('small', 'Share your own experience with the selected group. Community managers can also see your post.'));
  }
  const publish = submit(wins ? 'Share with group' : 'Publish post');
  const status = statusLine();
  let pending = false;
  let attempt;
  form.append(labeledInput('Group', select), labeledInput('Your post', body), publish);
  composer.append(summary, form);
  section.append(composer, status);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (pending || !action.isCurrent()) return;
    const text = body.value.trim();
    const spaceId = select.value;
    if (!text || !allowed.some(row => row.space_id === spaceId)) {
      status.textContent = 'Choose a group and write your post.';
      return;
    }
    const type = wins ? kind.value : 'discussion';
    if (wins && !['win', 'testimonial'].includes(type)) return;
    if (attempt?.text !== text || attempt?.spaceId !== spaceId || attempt?.type !== type) {
      attempt = { id: crypto.randomUUID(), text, spaceId, type };
    }
    pending = true;
    publish.disabled = kind.disabled = select.disabled = body.disabled = true;
    status.textContent = 'Publishing…';
    try {
      await saveUnique(action.client, 'community_posts', {
        id: attempt.id, space_id: spaceId, author_user_id: action.userId,
        author_contact_id: action.contactId, post_type: type, body: text, status: 'published',
      }, action.userId);
      if (!action.isCurrent()) return;
      attempt = undefined;
      form.reset();
      composer.open = false;
      status.textContent = 'Post published.';
      try { await refresh(); } catch { status.textContent = 'Post published. Reload the feed to see it.'; }
    } catch {
      if (action.isCurrent()) status.textContent = 'Your post could not be confirmed. Try again.';
    } finally {
      pending = false;
      publish.disabled = kind.disabled = select.disabled = body.disabled = false;
    }
  });
  return section;
}

export async function readVisiblePhotos(client, authorIds) {
  // The photo service independently checks every author. A Community roster
  // entry or a visible post on its own never grants access to a private photo.
  try {
    return await window.RVAProfilePhoto?.getVisible(client, authorIds) ?? new Map();
  } catch {
    return new Map();
  }
}

export function bindPostActions(card, row, action, { commentIcon, timestamp, photoFrame }) {
  const canInteract = action.activeSpaces.has(row.space_id) && Boolean(action.userId);
  const footer = element('footer', '', 'community-engagement');
  const like = element('button', '', 'community-stat community-action');
  like.type = 'button';
  const heart = element('span', '♡', 'community-reaction-icon');
  heart.setAttribute('aria-hidden', 'true');
  const reactionCount = element('span');
  like.append(heart, element('span', 'Like'), reactionCount);
  const likeStatus = statusLine();
  let working = false;
  if (canInteract && !action.liked) likeStatus.textContent = 'Likes could not be loaded. Reload the feed to try again.';

  function renderLike() {
    const pressed = action.liked?.has(row.post_id) === true;
    like.setAttribute('aria-pressed', String(pressed));
    heart.textContent = pressed ? '♥' : '♡';
    reactionCount.textContent = String(row.reaction_count ?? '');
    reactionCount.setAttribute('aria-label', `${reactionCount.textContent} reactions`);
    like.disabled = working || !canInteract || !action.liked;
  }
  renderLike();
  like.addEventListener('click', async () => {
    if (like.disabled || !action.isCurrent()) return;
    working = true;
    renderLike();
    likeStatus.textContent = '';
    try {
      const table = action.client.from('community_reactions');
      const wasLiked = action.liked.has(row.post_id);
      const result = wasLiked
        ? await table.delete().eq('post_id', row.post_id).eq('user_id', action.userId).eq('reaction', 'like')
        : await table.upsert({post_id: row.post_id, user_id: action.userId, reaction: 'like'}, {
          onConflict: 'post_id,user_id,reaction', ignoreDuplicates: true,
        });
      if (result.error) throw result.error;
      const [owned, aggregate] = await Promise.all([
        ownLikes(action.client, action.userId, [row]),
        action.client.from('community_reactions').select('id', {count: 'exact', head: true}).eq('post_id', row.post_id),
      ]);
      if (!action.isCurrent()) return;
      if (!owned || aggregate.error || !Number.isSafeInteger(aggregate.count)) throw new Error('Like not confirmed');
      const pressed = owned.has(row.post_id);
      if (pressed) action.liked.add(row.post_id);
      else action.liked.delete(row.post_id);
      row.reaction_count = aggregate.count;
      if (pressed === wasLiked) likeStatus.textContent = 'Your like could not be changed. Try again.';
    } catch {
      if (action.isCurrent()) likeStatus.textContent = 'Your like could not be confirmed. Reload the feed to check it.';
    } finally {
      working = false;
      if (action.isCurrent()) renderLike();
    }
  });

  const thread = element('section', '', 'community-thread');
  thread.id = 'community-comments-' + row.post_id;
  thread.setAttribute('aria-label', 'Post comments');
  thread.hidden = true;
  const comments = element('button', '', 'community-stat community-action');
  comments.type = 'button';
  comments.setAttribute('aria-controls', thread.id);
  comments.setAttribute('aria-expanded', 'false');
  const commentCount = element('span');
  comments.append(commentIcon, element('span', 'Comments'), commentCount);
  const list = element('ul', '', 'community-comment-list');
  const threadStatus = statusLine();
  thread.append(list, threadStatus);
  function renderCommentCount() {
    commentCount.textContent = String(row.comment_count ?? '');
    commentCount.setAttribute('aria-label', `${commentCount.textContent} comments`);
  }
  renderCommentCount();

  let revision = 0;
  async function loadThread() {
    const run = ++revision;
    list.replaceChildren();
    threadStatus.textContent = 'Loading comments…';
    try {
      const result = await action.client.from('my_community_comments')
        .select('id,author_user_id,author_name,body,created_at', { count: 'exact' })
        .eq('post_id', row.post_id)
        .order('created_at', {ascending: false}).order('id', {ascending: false}).limit(50);
      if (!action.isCurrent() || run !== revision) return false;
      if (result.error) throw result.error;
      const entries = [...(result.data || [])].reverse();
      const bylines = [];
      for (const entry of entries) {
        const item = element('li');
        const heading = element('div', '', 'community-comment-byline');
        const fallback = entry.author_user_id === action.userId ? 'You' : 'ReVitalized member';
        heading.append(element('strong', entry.author_name?.trim() || fallback));
        if (entry.author_user_id) bylines.push({ id: entry.author_user_id.toLowerCase(), heading });
        const stamp = timestamp(entry.created_at);
        if (stamp) heading.append(stamp);
        item.append(heading, element('p', entry.body, 'walk-post-body'));
        list.append(item);
      }
      // Show the text immediately. Signing photos can take another round trip.
      if (bylines.length) {
        const authors = [...new Set(bylines.map(byline => byline.id))];
        void readVisiblePhotos(action.client, authors).then(photos => {
          if (!action.isCurrent() || run !== revision || thread.hidden) return;
          for (const { id, heading } of bylines) {
            const portrait = photoFrame(photos.get(id), 'community-avatar');
            if (portrait) heading.prepend(portrait);
          }
        });
      }
      row.comment_count = result.count ?? entries.length;
      renderCommentCount();
      threadStatus.textContent = !entries.length ? 'No comments yet.'
        : row.comment_count > entries.length ? `Showing the latest ${entries.length} comments.` : '';
      return true;
    } catch {
      if (action.isCurrent() && run === revision) threadStatus.textContent = 'Comments could not be loaded. Reopen Comments to try again.';
      return false;
    }
  }
  comments.addEventListener('click', () => {
    if (!action.isCurrent()) return;
    thread.hidden = !thread.hidden;
    comments.setAttribute('aria-expanded', String(!thread.hidden));
    if (!thread.hidden) void loadThread();
    else revision += 1;
  });

  if (canInteract) {
    const form = element('form', '', 'community-entry-form');
    const body = textarea(commentLimit, 2);
    const publish = submit('Post comment');
    const status = statusLine();
    let pending = false;
    let attempt;
    form.append(labeledInput('Your comment', body), publish, status);
    thread.append(form);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (pending || !action.isCurrent()) return;
      const text = body.value.trim();
      if (!text) {
        status.textContent = 'Write a comment first.';
        return;
      }
      if (attempt?.text !== text) attempt = { id: crypto.randomUUID(), text };
      pending = true;
      publish.disabled = body.disabled = true;
      status.textContent = 'Posting…';
      try {
        await saveUnique(action.client, 'community_comments', {
          id: attempt.id, post_id: row.post_id, author_user_id: action.userId,
          author_contact_id: action.contactId, body: text, status: 'published',
        }, action.userId);
        if (!action.isCurrent()) return;
        attempt = undefined;
        form.reset();
        status.textContent = await loadThread() ? 'Comment posted.' : 'Comment posted. Reopen Comments to see it.';
      } catch {
        if (action.isCurrent()) status.textContent = 'Your comment could not be confirmed. Try again.';
      } finally {
        pending = false;
        publish.disabled = body.disabled = false;
      }
    });
  }
  footer.append(like, comments, likeStatus);
  card.append(footer, thread);
}
