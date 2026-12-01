const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

async function registerD10PushFixture(asActor, actor, hasToken = true) {
  const deviceKey = `d10-device-${randomUUID()}`;
  const token = hasToken ? `synthetic-push-token-${randomUUID()}` : null;
  return asActor(actor, "SELECT public.register_my_device($1,'ios','native',$2)", [deviceKey, token]);
}

async function assertD10NotificationRouting({ db, asActor, host, peer, createRequest }) {
  const hostDevice = await registerD10PushFixture(asActor, host);
  const hostDeviceWithoutToken = await registerD10PushFixture(asActor, host, false);
  await registerD10PushFixture(asActor, peer);
  const requestId = await createRequest();

  const notificationRows = (await db.query(`
    SELECT id, user_id, status
    FROM public.member_notifications
    WHERE source_type = 'scheduling_booking_request' AND source_id = $1
      AND notification_type = 'scheduling_booking_request'`, [requestId])).rows;
  assert.equal(notificationRows.length, 1);
  const [notification] = notificationRows;
  assert.equal(notification.user_id, host);
  assert.equal(notification.status, "unread");

  const deliveryRows = (await db.query(`
    SELECT device_id, user_id, provider, status, block_reason, attempt_count, sent_at
    FROM public.push_delivery_jobs
    WHERE notification_id = $1
    ORDER BY status DESC`, [notification.id])).rows;
  assert.deepEqual(deliveryRows, [
    {
      device_id: hostDevice,
      user_id: host,
      provider: "native",
      status: "queued",
      block_reason: null,
      attempt_count: 0,
      sent_at: null
    },
    {
      device_id: hostDeviceWithoutToken,
      user_id: host,
      provider: "native",
      status: "blocked",
      block_reason: "missing_push_token",
      attempt_count: 0,
      sent_at: null
    }
  ]);
  const { rows: emailAndSms } = await db.query(`
    SELECT channel FROM public.notification_delivery_jobs WHERE notification_id = $1`, [notification.id]);
  assert.deepEqual(emailAndSms, []);

  const websiteCount = "SELECT count(*)::int FROM public.member_notifications WHERE id = $1";
  const pushCount = "SELECT count(*)::int FROM public.push_delivery_jobs WHERE notification_id = $1";
  assert.equal(await asActor(host, websiteCount, [notification.id]), 1);
  assert.equal(await asActor(host, pushCount, [notification.id]), 2);
  assert.equal(await asActor(peer, websiteCount, [notification.id]), 0);
  assert.equal(await asActor(peer, pushCount, [notification.id]), 0);
  return {
    requestId,
    website: { notificationId: notification.id, recipientUserId: host, status: notification.status },
    appPush: {
      recipientUserId: host, provider: deliveryRows[0].provider, status: deliveryRows[0].status,
      noTokenDevice: deliveryRows[1].block_reason
    },
    peerVisibleRecords: 0
  };
}

module.exports = { assertD10NotificationRouting };
