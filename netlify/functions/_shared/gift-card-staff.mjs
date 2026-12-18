import {PaymentError} from './payment-domain.mjs';
import {paymentRpc, sandboxRecipient} from './payment-rpc.mjs';
import {newGiftCode, requireGiftPreview, validateGiftDetails} from './gift-common.mjs';
import {requireGiftMail, sendGiftMail} from './gift-mail.mjs';

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const fields = {
  list: ['search', 'status', 'offset'],
  detail: ['id'],
  issue: ['request_id', 'amount_cents', 'currency', 'recipient_name', 'recipient_email', 'recipient_message', 'reason'],
  resend: ['id', 'expected_updated_at'],
  void: ['id', 'reason'],
};
const cardFields = [
  'id', 'code_last4', 'initial_amount_cents', 'balance_cents', 'currency', 'status',
  'purchaser_name', 'purchaser_email', 'recipient_name', 'recipient_email', 'recipient_message',
  'source', 'created_by', 'created_at', 'updated_at',
];
const entryFields = [
  'id', 'gift_card_id', 'entry_type', 'amount_cents', 'balance_after_cents',
  'reference_type', 'reference_id', 'actor', 'note', 'created_at',
];
const pick = (row, keys) => Object.fromEntries(keys.map(key => [key, row[key]]));

async function staffIdentity(request, env, fetcher) {
  const {url} = requireGiftPreview(env);
  const auth = request.headers.get('Authorization');
  if (!/^Bearer [^\s]+$/.test(auth || '')) throw new PaymentError('sign_in_required', 401);
  const key = env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY');
  if (!key) throw new PaymentError('database_not_configured', 503);
  const response = await fetcher(url + '/auth/v1/user', {
    headers: {apikey: key, Authorization: auth}, signal: AbortSignal.timeout(10000), redirect: 'error',
  });
  if (!response.ok) throw new PaymentError('invalid_session', 401);
  const user = await response.json();
  if (typeof user.id !== 'string' || !uuid.test(user.id) || !user.email_confirmed_at || user.is_anonymous) {
    throw new PaymentError('verified_sign_in_required', 403);
  }
  return user.id;
}

export async function handleGiftStaff(action, body, {env, fetcher = fetch, request}) {
  if (!Object.hasOwn(fields, action) || Object.keys(body).some(key => !fields[action].includes(key))) {
    throw new PaymentError('invalid_request');
  }
  const actor_id = await staffIdentity(request, env, fetcher);
  const rpc = paymentRpc(env, fetcher);
  // The service-only RPC checks live staff access and audits the verified actor in the transaction.
  const command = (name, data = {}) => rpc('gift_card_command', {p_action: name, p_data: {...data, actor_id}});
  if (action === 'list') {
    const {search = '', status = '', offset = 0} = body;
    if (typeof search !== 'string' || search.length > 254 || !['', 'active', 'fully_redeemed', 'voided'].includes(status)
        || !Number.isSafeInteger(offset) || offset < 0 || offset > 2_147_483_597) {
      throw new PaymentError('invalid_request');
    }
    const result = await command('list', {search: search.trim(), status, offset});
    return {total: result.total, cards: result.cards.map(card => pick(card, cardFields))};
  }

  const id = action === 'issue' ? body.request_id : body.id;
  if (typeof id !== 'string' || !uuid.test(id)) throw new PaymentError('invalid_request');
  if (action === 'detail') {
    const {card, ledger} = await command('detail', {id});
    return {card: pick(card, cardFields), ledger: ledger.map(entry => pick(entry, entryFields))};
  }
  const reason = typeof body.reason === 'string' && body.reason.trim();
  if ((action === 'issue' || action === 'void') && (!reason || reason.length > 500)) {
    throw new PaymentError('gift_card_reason_required');
  }
  if (action === 'void') {
    const {card} = await command('void', {id, reason});
    return {card: pick(card, cardFields)};
  }

  let input;
  if (action === 'issue') {
    // Check access before consulting the TEST recipient allowlist.
    await command('authorize');
    const details = validateGiftDetails(body, {manual: true});
    sandboxRecipient(env, details.recipient_email);
    input = {...details, reason, request_id: id};
  } else {
    // A resend can only go to the original address. Verify it before rotating the credential.
    const {card} = await command('detail', {id});
    // Keep the timestamp from the staff member's view, including PostgreSQL microseconds.
    const {expected_updated_at} = body;
    if (typeof expected_updated_at !== 'string' || !expected_updated_at || expected_updated_at !== card.updated_at) {
      throw new PaymentError('gift_card_changed', 409);
    }
    sandboxRecipient(env, card.recipient_email);
    input = {id, expected_updated_at};
  }
  requireGiftMail(env);
  const {code, code_hash, code_last4} = newGiftCode();
  const {card} = await command(action, {...input, code_hash, code_last4});
  const {delivered} = await sendGiftMail({env, fetcher, card, code, receipt: false});
  return {card: pick(card, cardFields), delivered: delivered === true};
}
