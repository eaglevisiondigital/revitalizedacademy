'use strict';

const assert = require('node:assert/strict');
const preview = 'https://deploy-preview-427--revitalizedacademy.netlify.app';
const test = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const wait = {timeout: 30000};
const uuid = /^[a-f0-9-]{36}$/i;

// Each navigation must retain the expected signed-in identity on the TEST preview.
async function visit(ctx, role, page, path) {
  const {origin, run} = ctx;
  assert.equal(origin, preview);
  assert(typeof run === 'string' && /^[a-z0-9_-]{1,50}$/i.test(run));
  assert.equal(new URL(path, origin).origin, preview);
  const options = {waitUntil: 'domcontentloaded', timeout: 45000};
  // goto on the same #groups URL is a fragment navigation with no HTTP response.
  // Force a fresh document when checking that the roster survived a reload.
  const response = page.url() === origin + path
    ? await page.reload(options)
    : await page.goto(origin + path, options);
  assert(response?.ok() && response.headers()['x-nf-request-id'] &&
    new URL(page.url()).origin === origin, 'Preview navigation failed');
  await page.waitForFunction(() => !!window.__qa?.auth, null, wait);
  await verify(ctx, role, page);
}

async function verify({origin, users}, role, page) {
  assert.equal(origin, preview);
  assert.equal(new URL(page.url()).origin, origin);
  assert(uuid.test(users[role].id));
  const verified = await page.evaluate(async ({test, id}) => {
    const env = window.RVA_ENV;
    if (env?.appOrigin !== location.origin || env?.supabaseUrl !== test || window.__qa.supabaseUrl !== test ||
        env.environment !== 'staging' || env.paymentMode !== 'synthetic') return false;
    const {data, error} = await window.__qa.auth.getUser();
    return !error && data.user?.id === id && data.user.email?.endsWith('@example.invalid');
  }, {test, id: users[role].id});
  assert(verified, 'Expected TEST role is not signed in');
}

// Allow one fresh signed-in document if an interrupted navigation left this
// page without an authenticated client. Only cleanup is retried, never delivery.
async function restore(ctx, role, operation) {
  const page = ctx[role];
  try {
    await verify(ctx, role, page);
    await operation();
  } catch {
    await visit(ctx, role, page, '/member/');
    await operation();
  }
}

async function observe(page, method, path, action, status) {
  const [response] = await Promise.all([
    page.waitForResponse(r => {
      const url = new URL(r.url());
      return url.origin === test && url.pathname === '/rest/v1/' + path && r.request().method() === method;
    }, wait),
    action()
  ]);
  assert(status ? response.status() === status : response.ok(), path + ' returned HTTP ' + response.status());
  return response;
}

async function C4(ctx) {
  const {a, users, post, run, shot, note} = ctx;
  assert(uuid.test(post?.id) && post.body?.trim());
  await visit(ctx, 'a', a, '/member/community/');
  const text = 'I took a walk after lunch today. Test ' + run;
  const card = a.locator('article.community-post').filter({hasText: post.body});
  const thread = card.locator('#community-comments-' + post.id);
  await card.locator('button[aria-controls="community-comments-' + post.id + '"]').click(wait);
  await thread.getByLabel('Your comment').fill(text, wait);
  const saved = await observe(a, 'POST', 'community_comments', () =>
    thread.getByRole('button', {name: 'Post comment', exact: true}).click(wait));
  await thread.getByText('Comment posted.', {exact: true}).waitFor(wait);
  const comment = thread.locator('.community-comment-list > li').filter({hasText: text});
  const byline = comment.locator('.community-comment-byline');
  const name = (await byline.locator('strong').innerText(wait)).trim();
  assert(name && (users.a.firstName ? name === users.a.firstName :
    name === users.a.name.split(/\s+/)[0]), 'Wrong first name');
  const img = byline.locator('.community-avatar img');
  await img.scrollIntoViewIfNeeded(wait);
  const matches = await img.evaluate(async (image, {test, postId, text, id, name}) => {
    const client = window.__qa;
    const author = await client.from('my_community_comments').select('author_name')
      .eq('post_id', postId).eq('author_user_id', id).eq('body', text).single();
    const photo = await client.rpc('get_my_member_profile_photo');
    if (author.error || author.data?.author_name?.trim() !== name || photo.error ||
        !photo.data?.startsWith(id + '/')) return false;
    await image.decode();
    const url = new URL(image.currentSrc);
    return image.complete && image.naturalWidth > 0 && image.naturalHeight > 0 &&
      url.origin === test && url.searchParams.has('token') &&
      decodeURIComponent(url.pathname) === '/storage/v1/object/sign/member-profile-photos/' + photo.data;
  }, {test, postId: post.id, text, id: users.a.id, name});
  assert(matches, 'Comment byline or decoded private photo did not match member A');
  await shot(card, 'c4-community-comment');
  note('C4', 'Member A posted a comment (HTTP ' + saved.status() +
    '). The first name “' + name + '” matched the saved comment and the picture decoded from A’s signed profile photo.');
}

async function C5(ctx) {
  const {coach, users, run, a, shot, note} = ctx;
  assert(uuid.test(users.a.contactId) && users.a.name);
  const suffix = users.a.contactId.slice(-8);
  const name = 'Round C walking group ' + run;
  const route = '/portal/health-hope-live#groups';
  const dialog = coach.locator('#hhl-groups');
  const picker = dialog.locator('#hhl-group-picker');
  const status = dialog.locator('#hhl-group-status');
  const roster = dialog.locator('#hhl-group-members');
  const ready = async text => {
    await status.filter({hasText: text + ' in ' + name + '.'}).waitFor(wait);
    await dialog.locator('#hhl-group-controls:enabled').waitFor(wait);
    assert(await picker.inputValue() === ctx.groupId, 'Unexpected group selection');
  };
  const search = async () => {
    // Limit the available accounts shown in the screenshot to this synthetic member.
    await dialog.locator('#hhl-group-query').fill(suffix);
    await observe(coach, 'POST', 'rpc/hhl_event_operations', () =>
      dialog.locator('#hhl-group-search button[type="submit"]').click(wait));
    await ready('0 members');
  };
  await visit(ctx, 'coach', coach, route);
  await dialog.waitFor(wait);
  assert.equal(await picker.locator('option').filter({hasText: name}).count(), 0);
  await dialog.locator('#hhl-group-name').fill(name);
  await dialog.locator('#hhl-group-type').fill('Walking');
  const created = await observe(coach, 'POST', 'rpc/hhl_event_operations', () =>
    dialog.locator('#hhl-create-group button[type="submit"]').click(wait));
  ctx.groupId = (await created.json()).id;
  assert(uuid.test(ctx.groupId), 'Group creation did not return an ID');
  await ready('Group created. 0 members');
  await shot(status, 'c5-coach-created');
  await search();
  const label = users.a.name + ' ' + suffix;
  const add = dialog.getByRole('button', {name: 'Add ' + label, exact: true});
  const remove = roster.getByRole('button', {name: 'Remove ' + label, exact: true});
  await add.click(wait);
  await ready('Member added. 1 member');
  await remove.waitFor(wait);
  await shot(dialog, 'c5-coach-added');
  note('C5', 'Coach created the group and added member A as its only member.');

  await visit(ctx, 'coach', coach, route);
  await dialog.waitFor(wait);
  await picker.selectOption({value: ctx.groupId}, wait);
  await ready('1 member');
  await remove.waitFor(wait);
  // Limit the reload capture to the saved group and roster, excluding other candidates.
  await shot(roster, 'c5-coach-reloaded');
  const confirm = d => d.type() === 'confirm' && d.message().includes(name) && d.message().includes(users.a.name)
    ? d.accept() : d.dismiss();
  coach.once('dialog', confirm);
  try { await remove.click(wait); } finally { coach.off('dialog', confirm); }
  await ready('Member removed. 0 members');
  await shot(status, 'c5-coach-removed');
  await search();
  await add.waitFor(wait);
  assert.equal(await roster.locator('button').count(), 0);
  await shot(dialog, 'c5-coach-empty');
  note('C5', 'Membership persisted across reload. Coach removed A and confirmed the empty roster.');

  const denied = await observe(a, 'POST', 'rpc/my_managed_groups',
    () => visit(ctx, 'a', a, route), 403);
  assert.equal((await denied.json()).code, '42501');
  await a.getByText('This account cannot manage groups.', {exact: true}).waitFor(wait);
  assert.equal(await a.locator('#hhl-create-group:visible, #hhl-manage-groups:visible, #hhl-groups:visible').count(), 0);
  await shot(a, 'c5-member-a-denied');
  note('C5', 'Member A opened the same URL. Management controls stayed hidden and the list returned 403 / 42501.');
}

async function C6(ctx) {
  const {coach, users, post, a, b, shot, note} = ctx;
  assert(users.a.id !== users.b.id && uuid.test(users.a.contactId));
  assert(uuid.test(post?.id) && post.body?.trim());
  await visit(ctx, 'coach', coach, '/portal/?contact=' + users.a.contactId);
  await coach.waitForFunction(() => window.RA_PORTAL?.hasPermission?.('coaching.manage') &&
    window.RA_PORTAL.hasPermission('coaching.view'), null, wait);
  await coach.locator('#client-manage-coaching').click(wait);
  const recipient = coach.locator('#coach-content-recipient');
  await recipient.waitFor(wait);
  assert((await recipient.innerText()).trim() === 'Tag ' + users.a.name, 'Unexpected tag recipient');
  await coach.locator('#coach-content-search').fill(post.body.slice(0, 90).trim());
  await coach.locator('#coach-content-item').selectOption({value: 'post:' + post.id}, wait);
  const tagged = await observe(coach, 'POST', 'rpc/tag_core_content', () =>
    coach.locator('#coach-content-submit').click(wait));
  const args = tagged.request().postDataJSON();
  assert(args.p_contact_id === users.a.contactId && args.p_kind === 'post' && args.p_item_id === post.id);
  await coach.locator('#coach-content-status.success').filter({hasText: 'Added to Core Content.'}).waitFor(wait);
  await shot(coach.locator('#coach-delivery'), 'c6-coach-tagged');
  note('C6', 'Coach tagged the discussion for A. tag_core_content returned HTTP ' + tagged.status() + '.');

  for (const [role, page] of [['a', a], ['b', b]]) {
    const response = await observe(page, 'GET', 'my_coach_content', () =>
      visit(ctx, role, page, '/member/courses/?view=resources'));
    const rows = await response.json();
    const feed = page.locator('#coach-content-feed');
    await feed.getByRole('heading', {name: 'From your coach', exact: true}).waitFor(wait);
    await feed.locator('[role=status]').waitFor({...wait, state: 'detached'});
    const expected = role === 'a' ? 1 : 0;
    assert.equal(rows.filter(row => row.post_body === post.body).length, expected);
    assert.equal(await feed.locator('.coach-post-body').filter({hasText: post.body}).count(), expected);
    if (!rows.length) await feed.getByText(/coach hasn.t tagged you/i).waitFor(wait);
    // The page is paginated. Also check the complete member-scoped view.
    const count = await page.evaluate(async body => {
      const result = await window.__qa.from('my_coach_content').select('id').eq('post_body', body);
      return result.error ? null : result.data.length;
    }, post.body);
    assert.equal(count, expected);
    await shot(page, 'c6-member-' + role + '-content');
    note('C6', 'Member ' + role.toUpperCase() + ' loaded Core Content (HTTP ' + response.status() +
      '). The screen and scoped feed each showed ' + expected + (expected ? ' matching post.' : ' matching posts.'));
  }
}

module.exports = {C4, C5, C6, visit, verify, restore, observe};
