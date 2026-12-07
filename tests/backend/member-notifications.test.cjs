const { test, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable local database required');
}

const db = new Client();
let first;
let second;
let ownUnread;
let ownOlderUnread;
let ownDismissed;
let otherUnread;

async function clientUser() {
  const user = randomUUID();
  await db.query('INSERT INTO auth.users(id,email,email_confirmed_at) VALUES($1,$2,now())', [user, `${user}@example.invalid`]);
  const { rows: [{ contact_id: contact }] } = await db.query('SELECT contact_id FROM public.profiles WHERE user_id=$1', [user]);
  await db.query("INSERT INTO public.client_access(contact_id,user_id,status) VALUES($1,$2,'ready')", [contact, user]);
  return { user, contact };
}

async function asClient(user, query, values = []) {
  await db.query('SAVEPOINT client_notification_actor');
  try {
    await db.query('SET LOCAL ROLE authenticated');
    await db.query("SELECT set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claim.role','authenticated',true)", [user]);
    const result = await db.query(query, values);
    await db.query('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub','',true),set_config('request.jwt.claim.role','',true)");
    await db.query('RELEASE SAVEPOINT client_notification_actor');
    return result;
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT client_notification_actor');
    await db.query('RELEASE SAVEPOINT client_notification_actor');
    throw error;
  }
}

async function notification(recipient, title, status, daysAgo) {
  const { rows: [{ id }] } = await db.query(`
    INSERT INTO public.member_notifications(user_id,contact_id,notification_type,title,status,created_at)
    VALUES($1,$2,'billing_access_suspended',$3,$4,now() - $5 * interval '1 day')
    RETURNING id
  `, [recipient.user, recipient.contact, title, status, daysAgo]);
  return id;
}

before(() => db.connect());
after(() => db.end());
beforeEach(async () => {
  await db.query('BEGIN');
  first = await clientUser();
  second = await clientUser();
  ownUnread = await notification(first, 'Own recent notice', 'unread', 1);
  ownOlderUnread = await notification(first, 'Own older notice', 'unread', 2);
  ownDismissed = await notification(first, 'Own dismissed notice', 'dismissed', 0);
  otherUnread = await notification(second, 'Other client notice', 'unread', 0);
});
afterEach(() => db.query('ROLLBACK'));

test('notification RLS restricts inbox rows and unread count to the signed-in recipient', async () => {
  const inbox = await asClient(first.user, `
    SELECT id,title,body,status,created_at FROM public.member_notifications
    WHERE status <> 'dismissed' ORDER BY created_at DESC,id DESC
  `);
  assert.deepEqual(inbox.rows.map(({ id }) => id), [ownUnread, ownOlderUnread]);
  const other = await asClient(second.user, 'SELECT id FROM public.member_notifications WHERE user_id=$1', [first.user]);
  assert.equal(other.rowCount, 0);
  const unauthorizedCount = await asClient(first.user, "SELECT count(*)::int AS n FROM public.member_notifications WHERE user_id=$1 AND status='unread'", [second.user]);
  assert.equal(unauthorizedCount.rows[0].n, 0);
  const authorizedCount = await asClient(first.user, "SELECT count(*)::int AS n FROM public.member_notifications WHERE status='unread'");
  assert.equal(authorizedCount.rows[0].n, 2);
});

test('marking one or all notifications read leaves other recipients and dismissed rows untouched', async () => {
  const read = "SELECT public.update_my_notification($1,'read') AS changed";
  assert.equal((await asClient(first.user, read, [otherUnread])).rows[0].changed, false);
  assert.equal((await asClient(first.user, read, [ownUnread])).rows[0].changed, true);
  const markAll = 'SELECT public.mark_all_my_notifications_read() AS changed';
  assert.equal((await asClient(first.user, markAll)).rows[0].changed, 1);
  assert.equal((await asClient(first.user, markAll)).rows[0].changed, 0);

  const { rows } = await db.query('SELECT id,status,read_at FROM public.member_notifications WHERE id=ANY($1::uuid[])', [
    [ownUnread, ownOlderUnread, ownDismissed, otherUnread]
  ]);
  const byId = Object.fromEntries(rows.map(row => [row.id, row]));
  for (const id of [ownUnread, ownOlderUnread]) {
    assert.equal(byId[id].status, 'read');
    assert.ok(byId[id].read_at instanceof Date);
  }
  assert.equal(byId[ownDismissed].status, 'dismissed');
  assert.equal(byId[ownDismissed].read_at, null);
  assert.equal(byId[otherUnread].status, 'unread');
  assert.equal(byId[otherUnread].read_at, null);
});
