// Proposed transport only; not mounted in the Mac Office or deployed.
// Auth, NDA, membership, role, row ownership and attribution remain server checks.
export const TRANSPORT_VERSION = 'rva-affiliate-limited-20261124-v1';
export const PRODUCTION_ORIGIN = 'https://revitalizedacademy.com';

export class AffiliateApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = 'AffiliateApiError';
    this.code = code;
    this.status = status;
  }
}

const fail = (code, status) => { throw new AffiliateApiError(code, status); };
const identifier = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(value);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const contactFields = ['first_name', 'last_name', 'email', 'phone'];
const followUpStatuses = ['new', 'needs_follow_up', 'contacted', 'consultation_scheduled',
  'consultation_completed', 'nurture', 'not_ready', 'closed'];
const taskCreateFields = ['contact_id', 'title', 'due_at', 'priority'];
const taskUpdateFields = ['title', 'due_at', 'priority', 'status'];

function selected(input, allowed) {
  if (!object(input) || Object.keys(input).length === 0 ||
      Object.keys(input).some(key => !allowed.includes(key))) fail('unsupported_write_fields');
  // Copy only own allowlisted primitives; never propagate inherited properties.
  const result = Object.create(null);
  for (const [key, value] of Object.entries(input)) {
    if (!(value === null || typeof value === 'string') ||
        (typeof value === 'string' && value.length > 4000)) fail('invalid_write_value');
    result[key] = value;
  }
  return result;
}

function contactUpdate(input) {
  const body = selected(input, [...contactFields, 'follow_up_status']);
  if (Object.hasOwn(body, 'follow_up_status') && !followUpStatuses.includes(body.follow_up_status)) {
    fail('invalid_follow_up_status');
  }
  return body;
}

function noteCreate(input) {
  const body = selected(input, ['body']);
  if (typeof body.body !== 'string' || !body.body.trim()) fail('invalid_note');
  body.body = body.body.trim();
  return body;
}

function taskFields(input, allowed) {
  const body = selected(input, allowed);
  if (Object.hasOwn(body, 'due_at') && body.due_at !== null &&
      (!/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/.test(body.due_at) ||
       !Number.isFinite(Date.parse(body.due_at)))) fail('invalid_due_time');
  return body;
}

/** getSession returns the existing shared Auth client's session, or null.
 * Invoke invalidate() on shared Auth sign-out/account change; clear rendered
 * Office data in onAccessLost. Never instantiate a second Auth provider here.
 */
export function createAffiliateApiTransport({
  origin = PRODUCTION_ORIGIN, getSession, fetchImpl = globalThis.fetch, onAccessLost = () => {}
}) {
  let canonical;
  try { canonical = new URL(origin); } catch { fail('invalid_origin'); }
  if (origin !== PRODUCTION_ORIGIN || canonical.protocol !== 'https:' || canonical.origin !== origin ||
      canonical.username || canonical.password) fail('invalid_origin');
  // A preview must use its own separately pinned build, never call production
  // merely because this production module was copied onto another host.
  if (globalThis.location?.origin && globalThis.location.origin !== origin) fail('build_origin_mismatch');
  if (typeof getSession !== 'function' || typeof fetchImpl !== 'function' ||
      typeof onAccessLost !== 'function') fail('missing_adapter');
  let epoch = 0;
  let subject = null;
  let disposed = false;
  const pending = new Set();

  function invalidate(reason = 'session_changed') {
    epoch += 1;
    subject = null;
    for (const controller of pending) controller.abort();
    pending.clear();
    onAccessLost(reason);
  }

  async function readSession() {
    let session;
    try { session = await getSession(); } catch { fail('session_unavailable'); }
    if (!identifier(session?.user?.id) || typeof session?.access_token !== 'string' ||
        session.access_token.length < 1 || /[\r\n]/.test(session.access_token)) {
      invalidate('sign_in_required');
      fail('sign_in_required', 401);
    }
    return session;
  }

  async function request(method, route, body, options = {}) {
    if (disposed) fail('transport_disposed');
    const session = await readSession();
    if (disposed) fail('transport_disposed');
    if (subject && subject !== session.user.id) invalidate('account_changed');
    subject = session.user.id;
    const requestEpoch = epoch;
    const headers = {Accept: 'application/json', Authorization: `Bearer ${session.access_token}`};
    if (method !== 'GET') {
      if (typeof options.idempotencyKey !== 'string' ||
          !/^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/.test(options.idempotencyKey)) fail('idempotency_key_required');
      headers['Idempotency-Key'] = options.idempotencyKey;
      headers['Content-Type'] = 'application/json';
    }
    const controller = new AbortController();
    pending.add(controller);
    try {
      const response = await fetchImpl(`${origin}/api/affiliate-office${route}`, {
        method, headers, ...(method === 'GET' ? {} : {body: JSON.stringify(body)}),
        credentials: 'same-origin', redirect: 'error', cache: 'no-store', signal: controller.signal
      });
      const fresh = await readSession();
      if (requestEpoch !== epoch || fresh.user.id !== session.user.id) {
        if (requestEpoch === epoch) invalidate('account_changed');
        fail('account_changed');
      }
      if (response.status === 401 || response.status === 403) {
        invalidate('access_denied');
        fail('access_denied', response.status);
      }
      if (!response.ok) fail(response.status === 409 ? 'write_conflict' : 'request_failed', response.status);
      const envelope = await response.json();
      // Recheck after JSON parsing too: a sign-out may happen while parsing.
      const finalSession = await readSession();
      if (requestEpoch !== epoch || finalSession.user.id !== session.user.id) {
        if (requestEpoch === epoch) invalidate('account_changed');
        fail('account_changed');
      }
      if (!object(envelope) || envelope.schema_version !== 1 ||
          envelope.subject_user_id !== session.user.id || !identifier(envelope.request_id) ||
          !Object.hasOwn(envelope, 'data')) fail('invalid_response');
      return envelope.data;
    } catch (error) {
      if (error instanceof AffiliateApiError) throw error;
      if (requestEpoch !== epoch) fail('account_changed');
      fail('request_unavailable');
    } finally { pending.delete(controller); }
  }

  function recordPath(collection, id) {
    if (!identifier(id)) fail('invalid_record_id');
    return `/${collection}/${encodeURIComponent(id)}`;
  }
  function listPath(collection, {cursor, limit = 50} = {}) {
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
        (cursor !== undefined && (typeof cursor !== 'string' || cursor.length > 1000))) fail('invalid_page');
    const query = new URLSearchParams({limit: String(limit)});
    if (cursor !== undefined) query.set('cursor', cursor);
    return `/${collection}?${query}`;
  }
  function assignedContactsPath(cursor) {
    if (cursor === undefined || cursor === null) return '/contacts';
    if (!object(cursor) || typeof cursor.before_at !== 'string' ||
        !Number.isFinite(Date.parse(cursor.before_at)) || !identifier(cursor.before_id)) fail('invalid_page');
    const query = new URLSearchParams({before_at: cursor.before_at, before_id: cursor.before_id});
    return '/contacts?' + query;
  }
  function issueLink(input, options) {
    const body = selected(input, ['destination_path']);
    const path = body.destination_path;
    if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//') ||
        /[\\\s#\u0000-\u001f\u007f]/.test(path)) fail('invalid_destination');
    const url = new URL(path, origin);
    if (url.origin !== origin || url.pathname.startsWith('/portal') ||
        url.searchParams.has('ref')) fail('invalid_destination');
    // Exact approved public destination list and personal code are server-owned.
    return request('POST', '/links', body, options);
  }

  return Object.freeze({
    readAccess: () => request('GET', '/session'),
    listContacts: cursor => request('GET', assignedContactsPath(cursor)),
    readContact: id => request('GET', recordPath('contacts', id)),
    createContact: (input, options) => request('POST', '/contacts', selected(input, contactFields), options),
    updateContact: (id, input, options) => request('PATCH', recordPath('contacts', id), contactUpdate(input), options),
    listNotes: (id, page) => request('GET', listPath(`${recordPath('contacts', id).slice(1)}/notes`, page)),
    createNote: (id, input, options) => request('POST', `${recordPath('contacts', id)}/notes`, noteCreate(input), options),
    listTasks: page => request('GET', listPath('tasks', page)),
    createTask: (input, options) => request('POST', '/tasks', taskFields(input, taskCreateFields), options),
    updateTask: (id, input, options) => request('PATCH', recordPath('tasks', id), taskFields(input, taskUpdateFields), options),
    readReferralProfile: () => request('GET', '/referral-profile'),
    issueLink,
    invalidate,
    dispose() { disposed = true; invalidate('disposed'); }
  });
}
