// Run from the exact candidate checkout with Node 22+.
// RVA_COMMUNITY_PREVIEW_ORIGIN is the immutable dedicated staging draft URL.
// RVA_COMMUNITY_ACCEPTANCE_ACCOUNTS is a JSON file outside this checkout. For
// the hosted read-only run, provide the seven synthetic role accounts under
// "accounts" and the UUIDs of existing synthetic content under "fixtures".
// Assign the approved preview proof account to clientA.
// The full write scenario is exercised only through the injected local fixture.
const { createHash, randomUUID } = require('node:crypto');
const { mkdtempSync, readFileSync, realpathSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { build, previewConfig } = require('./build-rva-community-preview.cjs');

const preview = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const checkout = path.join(__dirname, '..');
const roles = {
  staff: 'staff', coach: 'coach', healthAdvocate: 'health_advocate',
  clientA: 'client', clientB: 'client', familyA: 'client', familyB: 'client'
};
const roleNames = Object.keys(roles);
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const hostedReads = new Set([
  'community_viewer_role', 'community_list_groups', 'community_list_threads',
  'community_list_messages', 'community_list_discussion'
]);

function check(condition, label) {
  if (!condition) throw new Error(label);
}

function validateAccounts(accounts) {
  const emails = new Set();
  for (const name of roleNames) {
    const account = accounts?.[name];
    const email = typeof account?.email === 'string' ? account.email.trim().toLowerCase() : '';
    check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && typeof account.password === 'string' && account.password.length > 0,
      `Missing synthetic ${name} email or password`);
    check(!emails.has(email), 'Each role pattern requires its own synthetic account');
    emails.add(email);
  }
}

function loadAccounts(file) {
  check(file, 'Set RVA_COMMUNITY_ACCEPTANCE_ACCOUNTS to the synthetic sign-in JSON file');
  const resolved = realpathSync(file);
  const relative = path.relative(realpathSync(checkout), resolved);
  check(relative === '..' || relative.startsWith(`..${path.sep}`), 'The synthetic sign-in file must be outside this checkout');
  try {
    return JSON.parse(readFileSync(resolved, 'utf8'));
  } catch {
    throw new Error('The synthetic sign-in file must contain valid JSON');
  }
}

function deploymentOrigin(origin) {
  const config = previewConfig({ RVA_COMMUNITY_PREVIEW_ORIGIN: origin, RVA_COMMUNITY_PREVIEW_PUBLISHABLE_KEY: 'sb_publishable_acceptance_validation' });
  return config.appOrigin;
}

async function request(fetcher, origin, endpoint, init = {}) {
  return fetcher(new URL(endpoint, origin), { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) });
}

async function verifyDeployment(fetcher, origin, compareArtifact = false) {
  async function asset(file) {
    const response = await request(fetcher, origin, `/${file}`);
    check(response.ok, `Draft asset /${file} returned HTTP ${response.status}`);
    return response.text();
  }

  const runtime = await asset('runtime-config.js');
  const json = /^window\.RVA_PUBLIC_CONFIG\s*=\s*(\{[^]*\});\s*$/.exec(runtime)?.[1];
  check(json, 'The draft did not serve the candidate runtime configuration');
  let config;
  try {
    config = JSON.parse(json);
  } catch {
    throw new Error('The draft runtime configuration was invalid');
  }
  check(config.environment === 'staging' && config.paymentMode === 'synthetic' && config.appOrigin === origin &&
    config.projectRef === 'ferlxtisjxdvkjkgkqiy' && config.supabaseUrl === preview, 'The hosted draft has an unexpected project or app origin');
  previewConfig({ RVA_COMMUNITY_PREVIEW_ORIGIN: origin, RVA_COMMUNITY_PREVIEW_PUBLISHABLE_KEY: config.supabaseKey });

  const html = await Promise.all(['portal/', 'member/', 'member/messages/'].map(asset));
  check(html[0].includes('id="rva-community-staff-messages"') && html[0].includes('id="rva-community-staff-moderation"') &&
    !html[0].includes('portal-member-messaging.js'), 'The draft portal is missing the reconciled Messages or Moderation route');
  check(html[1].includes('href="/member/messages/"') && html[1].includes('href="/member/messages/#community"') &&
    html[2].includes('id="rva-community-member-discussions"'), 'The draft member entry is missing the Messages or Community route');
  const files = [
    'js/rva-community-preview-routes.js', 'js/rva-community-messages.js', 'js/rva-community-peer.js',
    'js/rva-community-groups.js', 'js/rva-community-safety.js', 'member/messages/messages.js'
  ];
  const hash = value => createHash('sha256').update(value).digest('hex');
  await Promise.all(files.map(async file => {
    const deployed = await asset(file);
    check(hash(deployed) === hash(readFileSync(path.join(checkout, file))), `Draft /${file} differs from the candidate checkout`);
  }));
  if (compareArtifact) {
    const temp = mkdtempSync(path.join(tmpdir(), 'rva-community-acceptance-'));
    try {
      const output = path.join(temp, 'candidate');
      build(output, { RVA_COMMUNITY_PREVIEW_ORIGIN: origin, RVA_COMMUNITY_PREVIEW_PUBLISHABLE_KEY: config.supabaseKey });
      for (const [index, file] of ['portal/index.html', 'member/index.html', 'member/messages/index.html'].entries()) {
        check(hash(html[index]) === hash(readFileSync(path.join(output, file))), `Draft /${file} differs from the built candidate`);
      }
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  }
  return config.supabaseKey;
}

function previewApi(fetcher, key, allowedRpcs) {
  async function call(endpoint, { body, token, operation, denied }) {
    const headers = { apikey: key };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    const response = await request(fetcher, preview, endpoint, {
      method: body ? 'POST' : 'GET', headers, body: body ? JSON.stringify(body) : undefined
    });
    const data = await response.json().catch(() => null);
    if (denied) {
      const expected = typeof denied === 'string' ? { code: denied } : denied;
      check(!response.ok && data?.code === expected.code && (!expected.message || data.message === expected.message),
        `${operation} did not return the expected ${expected.code} denial`);
      return;
    }
    const code = /^[A-Z0-9]{5}$/.test(data?.code) ? ` (${data.code})` : '';
    check(response.ok, `${operation} returned HTTP ${response.status}${code}`);
    return data;
  }

  async function login(name, account) {
    const data = await call('/auth/v1/token?grant_type=password', {
      operation: `${name} password sign-in`, body: { email: account.email.trim(), password: account.password }
    });
    check(uuid.test(data?.user?.id) && typeof data.access_token === 'string' && data.access_token.length > 0,
      `Missing authenticated preview session for ${name}`);
    return {
      name,
      id: data.user.id,
      rpc(operation, body = {}, denied) {
        check(!allowedRpcs || allowedRpcs.has(operation), `Hosted acceptance cannot invoke ${operation}`);
        return call(`/rest/v1/rpc/${operation}`, { body, token: data.access_token, operation: `${name} ${operation}`, denied });
      },
      readConversationRow(id) {
        return call(`/rest/v1/rva_community_conversations?select=id&id=eq.${id}`, {
          token: data.access_token, operation: `${name} conversation RLS`
        });
      }
    };
  }

  return { login };
}

const read = (actor, id, denied) => actor.rpc('community_list_messages', { p_conversation_id: id, p_limit: 100 }, denied);
const thread = async (actor, id) => (await actor.rpc('community_list_threads')).find(row => row.id === id);

async function proveDenied(actor, id) {
  check(!(await thread(actor, id)), `${actor.name} saw an out-of-scope thread in the inbox`);
  check((await actor.readConversationRow(id)).length === 0, `${actor.name} read an out-of-scope conversation row`);
  await read(actor, id, '42501');
}

async function proveExchange(first, second, id, send, purpose, unread = false) {
  const firstId = await send(first, id, `${purpose} initial message`);
  if (unread) {
    check(Number((await thread(second, id))?.unread_count) > 0, `${purpose} incoming message did not become unread`);
  }
  check((await read(second, id)).some(row => row.id === firstId && row.sender_id === first.id), `${purpose} second participant did not read the first message`);
  if (unread) {
    await second.rpc('community_mark_read', { p_conversation_id: id, p_message_id: firstId });
    check(Number((await thread(second, id))?.unread_count) === 0, `${purpose} unread count did not clear`);
  }
  const replyId = await send(second, id, `${purpose} reply`);
  check((await read(first, id)).some(row => row.id === replyId && row.sender_id === second.id), `${purpose} first participant did not read the reply`);
  return firstId;
}

async function openGroup(staff, title, kind, invitees) {
  const id = await staff.rpc('community_create_group', { p_title: title, p_kind: kind, p_member_ids: invitees.map(actor => actor.id) });
  check(uuid.test(id), 'Creating a group did not return a conversation ID');
  for (const actor of invitees) {
    const invite = (await actor.rpc('community_list_groups')).find(row => row.conversation_id === id);
    check(invite?.membership_status === 'pending', `${actor.name} did not receive a pending group invitation`);
    await read(actor, id, '42501');
    await actor.rpc('community_update_group_membership', { p_group_id: invite.id, p_action: 'accept' });
    const member = (await actor.rpc('community_list_groups')).find(row => row.conversation_id === id);
    check(member?.membership_status === 'active', `${actor.name} did not become an active group member`);
  }
  return id;
}

async function signInRoles(api, accounts) {
  const actors = {};
  for (const name of roleNames) {
    const actor = await api.login(name, accounts[name]);
    check(await actor.rpc('community_viewer_role') === roles[name], `${name} did not resolve to its expected Community role`);
    actors[name] = actor;
  }
  check(new Set(Object.values(actors).map(actor => actor.id)).size === roleNames.length, 'Role-pattern sign-ins returned duplicate identities');
  return actors;
}

async function acceptHosted({ origin, accounts, fixtures, fetcher = globalThis.fetch, log = console.log }) {
  origin = deploymentOrigin(origin);
  check(/^[a-f0-9]{24}--revitalizedacademy-staging\.netlify\.app$/.test(new URL(origin).hostname),
    'Hosted acceptance requires the immutable staging deploy URL');
  validateAccounts(accounts);
  const fixtureNames = ['peerThread', 'familyThread', 'groupChat', 'groupMessage', 'discussion', 'discussionPost'];
  check(fixtureNames.every(name => typeof fixtures?.[name] === 'string' && uuid.test(fixtures[name])),
    `Provide the UUIDs for the existing synthetic fixtures: ${fixtureNames.join(', ')}`);
  const key = await verifyDeployment(fetcher, origin, true);
  log('PASS immutable draft URL, exact preview project and candidate surfaces');
  const { clientA, clientB, familyA, familyB } = await signInRoles(previewApi(fetcher, key, hostedReads), accounts);
  log('PASS seven distinct hosted sign-ins and Community roles');

  const groups = await clientA.rpc('community_list_groups');
  for (const id of [fixtures.groupChat, fixtures.discussion]) {
    check(groups.some(row => row.conversation_id === id && row.membership_status === 'active'),
      'The approved preview client did not see a seeded group membership');
  }
  check((await read(clientA, fixtures.groupChat)).some(row => row.id === fixtures.groupMessage),
    'The approved preview client did not see the seeded group chat message');
  const feed = await clientA.rpc('community_list_discussion', { p_conversation_id: fixtures.discussion });
  check(feed.some(row => row.id === fixtures.discussionPost), 'The approved preview client did not see the seeded discussion post');
  log('PASS hosted reads of the seeded group chat and discussion feed');

  for (const actor of [clientA, clientB]) {
    check(await thread(actor, fixtures.peerThread), `${actor.name} did not see its seeded peer thread`);
  }
  await proveDenied(familyA, fixtures.peerThread);
  for (const actor of [familyA, familyB]) {
    check(await thread(actor, fixtures.familyThread), `${actor.name} did not see its seeded family thread`);
  }
  await proveDenied(clientA, fixtures.familyThread);
  log('PASS hosted peer non-participant and cross-household denials');
  log('OWED hosted posting, moderation and blocking walkthrough');
}

async function accept({ origin, accounts, fetcher, log = console.log }) {
  check(typeof fetcher === 'function' && fetcher !== globalThis.fetch, 'The full Community scenario requires an injected local fixture transport');
  origin = deploymentOrigin(origin);
  validateAccounts(accounts);
  const key = await verifyDeployment(fetcher, origin);
  log('PASS dedicated draft, exact preview project and candidate assets');
  const actors = await signInRoles(previewApi(fetcher, key), accounts);
  log('PASS seven distinct fixture sign-ins and Community roles');

  const all = Object.values(actors);
  const { staff, coach, healthAdvocate, clientA, clientB, familyA, familyB } = actors;
  const eligible = new Set((await staff.rpc('community_group_recipients')).map(row => row.user_id));
  check(all.slice(1).every(actor => eligible.has(actor.id)), 'Staff lacks moderation authority or contact scope for the synthetic group invitees');
  const run = randomUUID();
  const send = async (actor, id, label, parent) => {
    const message = await actor.rpc('community_send', {
      p_conversation_id: id, p_body: `RVA synthetic acceptance ${run} ${label}`, p_request_id: randomUUID(), p_parent_id: parent ?? null
    });
    check(uuid.test(message), `${actor.name} send did not return a message ID`);
    return message;
  };
  for (const actor of all) {
    const [terms] = await actor.rpc('community_get_terms');
    check(terms?.version && /zero tolerance/i.test(terms.body), `Current conduct terms missing for ${actor.name}`);
    if (!terms.accepted) await actor.rpc('community_accept_terms', { p_version: terms.version });
    check((await actor.rpc('community_get_terms'))[0]?.accepted === true, `Terms acceptance missing for ${actor.name}`);
  }
  log('PASS current conduct terms recorded per role-pattern account');

  let staffThread;
  let staffMessage;
  for (const actor of [staff, coach, healthAdvocate]) {
    const label = actor === healthAdvocate ? 'Health Advocate' : actor.name;
    const id = await actor.rpc('community_open_care', { p_recipient_id: clientA.id });
    check(uuid.test(id) && await clientA.rpc('community_open_care', { p_recipient_id: actor.id }) === id,
      `${label} and client did not open the same scoped thread`);
    const message = await proveExchange(actor, clientA, id, send, `${label} and client`, actor === staff);
    if (actor === staff) {
      staffThread = id;
      staffMessage = message;
    }
    log(`PASS ${label} and client exchange in both directions`);
  }
  await proveDenied(clientB, staffThread);
  await proveDenied(coach, staffThread);
  log('PASS unrelated client and non-participating coach denied private care reads');

  const homeA = await clientA.rpc('community_open_household');
  const homeB = await clientB.rpc('community_open_household');
  const familyHome = await familyA.rpc('community_open_household');
  check([homeA, homeB, familyHome].every(id => uuid.test(id)) && homeA !== homeB &&
    await familyB.rpc('community_open_household') === familyHome, 'Synthetic household assignments do not match the acceptance roles');
  await proveExchange(familyA, familyB, familyHome, send, 'household family');
  await proveDenied(clientA, homeB);
  await proveDenied(clientB, homeA);
  await proveDenied(homeA !== familyHome ? clientA : clientB, familyHome);
  log('PASS household exchange and cross-household denial in both directions');

  const initialOptIn = await Promise.all([clientA, clientB].map(actor => actor.rpc('community_peer_opt_in')));
  check(initialOptIn.every(value => typeof value === 'boolean'), 'Peer opt-in state was unavailable');
  let blocked = false;
  let scenarioError;
  try {
    for (const actor of [clientA, clientB]) await actor.rpc('community_set_peer_opt_in', { p_enabled: true });
    const peer = await clientA.rpc('community_open_peer', { p_recipient_id: clientB.id });
    check(uuid.test(peer) && await clientB.rpc('community_open_peer', { p_recipient_id: clientA.id }) === peer,
      'Bilateral opt-in did not open one peer conversation');
    await proveExchange(clientA, clientB, peer, send, 'client peer');
    await proveDenied(familyA, peer);
    log('PASS opted-in peer exchange and non-participant peer denial');

    const chat = await openGroup(staff, `RVA acceptance chat ${run}`, 'group_chat', all.slice(1));
    const chatMessages = await Promise.all(all.map(actor => send(actor, chat, `${actor.name} group chat`)));
    for (const actor of all) {
      const ids = new Set((await read(actor, chat)).map(message => message.id));
      check(chatMessages.every(id => ids.has(id)), `${actor.name} did not see every accepted group member's message`);
    }
    log('PASS explicit group joins and group chat across all seven accounts');

    const discussion = await openGroup(staff, `RVA acceptance discussion ${run}`, 'discussion', [clientA]);
    const post = await send(staff, discussion, 'discussion post');
    const reply = await send(clientA, discussion, 'discussion reply', post);
    const replies = await staff.rpc('community_list_discussion', { p_conversation_id: discussion, p_parent_id: post });
    check(replies.some(row => row.id === reply), 'Discussion reply was not readable under its parent');
    await staff.rpc('community_send', {
      p_conversation_id: discussion, p_request_id: randomUUID(), p_body: 'I will hurt you'
    }, { code: 'P0001', message: 'Please revise your message to meet the Community rules.' });
    log('PASS discussion reply and server-side content filter');

    const messageReport = await clientA.rpc('community_report_content', { p_content_type: 'message', p_message_id: staffMessage, p_reason: `Synthetic message report ${run}` });
    const postReport = await clientA.rpc('community_report_content', { p_content_type: 'post', p_message_id: post, p_reason: `Synthetic post report ${run}` });
    const queue = await staff.rpc('community_list_moderation', { p_status: 'open', p_limit: 100 });
    check(queue.some(row => row.id === messageReport && row.content_type === 'message') &&
      queue.some(row => row.id === postReport && row.content_type === 'post'), 'Message and post reports did not reach staff moderation');
    await clientA.rpc('community_list_moderation', { p_status: 'open' }, '42501');
    await staff.rpc('community_review_report', { p_report_id: messageReport, p_action: 'dismiss', p_note: 'Synthetic message review' });
    await staff.rpc('community_review_report', { p_report_id: postReport, p_action: 'hide', p_note: 'Synthetic post review' });
    const resolved = await staff.rpc('community_list_moderation', { p_status: 'resolved', p_limit: 100 });
    check(resolved.some(row => row.id === messageReport && row.status === 'dismissed') &&
      resolved.some(row => row.id === postReport && row.status === 'removed' && row.content_hidden), 'Staff review was not recorded');
    check(!(await clientA.rpc('community_list_discussion', { p_conversation_id: discussion })).some(row => row.id === post),
      'Moderated content was still visible to a member');
    log('PASS message and post reports worked in the staff moderation queue');

    await clientA.rpc('community_block_user', { p_user_id: clientB.id });
    blocked = true;
    await proveDenied(clientA, peer);
    await proveDenied(clientB, peer);
    for (const actor of [clientA, clientB]) {
      await actor.rpc('community_send', { p_conversation_id: peer, p_request_id: randomUUID(), p_body: `RVA synthetic denied send ${run}` }, '42501');
    }
    log('PASS block prevents peer reads and sends in both directions');
  } catch (error) {
    scenarioError = error;
    throw error;
  } finally {
    const restore = [clientA, clientB].map((actor, i) => actor.rpc('community_set_peer_opt_in', { p_enabled: initialOptIn[i] }));
    if (blocked) restore.push(clientA.rpc('community_unblock_user', { p_user_id: clientB.id }));
    const restored = await Promise.allSettled(restore);
    if (restored.some(result => result.status === 'rejected')) {
      const reason = 'Synthetic block or opt-in cleanup did not complete';
      if (!scenarioError) throw new Error(reason);
      log(`FAIL ${reason}`);
    }
  }
}

module.exports = { accept, acceptHosted };

if (require.main === module) {
  (async () => {
    const origin = process.env.RVA_COMMUNITY_PREVIEW_ORIGIN;
    const { accounts, fixtures } = loadAccounts(process.env.RVA_COMMUNITY_ACCEPTANCE_ACCOUNTS);
    await acceptHosted({ origin, accounts, fixtures });
  })().catch(error => {
    console.error(`Hosted Community acceptance stopped: ${error.message}`);
    process.exitCode = 1;
  });
}
