import { createAffiliateApiTransport, PRODUCTION_ORIGIN } from './affiliate-api-transport.mjs';

export const DESTINATIONS = Object.freeze({
  '/': { name: 'ReVitalized Academy', key: 'website' },
  '/health-hope-live': { name: 'Health & Hope Live', key: 'health-hope-live' },
  '/consult.html': { name: 'Free Vitality Roadmap', key: 'vitality-roadmap' }
});
export const STAGES = Object.freeze({
  new: 'New', needs_follow_up: 'Needs follow-up', contacted: 'Contacted',
  consultation_scheduled: 'Consultation scheduled', consultation_completed: 'Consultation completed',
  nurture: 'Nurture', not_ready: 'Not ready', closed: 'Closed'
});
export const PRIORITIES = Object.freeze({ low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' });
const capabilities = ['contacts', 'tasks', 'personal_links'];
const referral = /^RVA-[A-F0-9]{10}$/;
const id = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const projections = {
  contact: ['id', 'first_name', 'last_name', 'email', 'phone', 'lifecycle_stage',
    'follow_up_status', 'next_follow_up_at', 'created_at', 'updated_at', 'first_source', 'last_source', 'source_surface'],
  note: ['id', 'contact_id', 'body', 'created_at'],
  task: ['id', 'contact_id', 'title', 'due_at', 'priority', 'status', 'created_at', 'completed_at']
};

function reject(code = 'invalid_response') {
  throw Object.assign(new Error(code), { code });
}

function project(value, type) {
  if (!object(value) || !id.test(value.id || '')) reject();
  const row = {};
  for (const name of projections[type]) {
    const field = value[name];
    if ((field !== null && field !== undefined && typeof field !== 'string') ||
        (typeof field === 'string' && field.length > 4000)) reject();
    row[name] = field ?? null;
  }
  return row;
}

function assignment(value) {
  if (value === null) return null;
  if (!object(value) || !id.test(value.assignee_id || '') ||
      typeof value.display_name !== 'string' || value.display_name.length > 4000) reject();
  return { display_name: value.display_name };
}

function assignedContact(value) {
  const row = project(value, 'contact');
  if (typeof value.legacy_access !== 'boolean') reject();
  return { ...row, advocate: assignment(value.advocate), coach: assignment(value.coach), legacy_access: value.legacy_access };
}

function assignedContactsPage(value) {
  if (!object(value) || !Array.isArray(value.items) || value.items.length > 50) reject();
  const cursor = value.next;
  if (cursor !== null && (!object(cursor) || typeof cursor.before_at !== 'string' ||
      !Number.isFinite(Date.parse(cursor.before_at)) || !id.test(cursor.before_id || ''))) reject();
  return { items: value.items.map(row => assignedContact(row)), next: cursor };
}

function page(value, type, contactId) {
  if (!object(value) || !Array.isArray(value.items) || value.items.length > 50 ||
      (value.next_cursor !== null && !id.test(value.next_cursor || ''))) reject();
  const items = value.items.map(row => {
    const projected = project(row, type);
    if (contactId && projected.contact_id !== contactId) reject();
    return projected;
  });
  return { items, next: value.next_cursor };
}

function referralCode(value) {
  if (!object(value) || !referral.test(value.referral_code || '')) reject();
  return value.referral_code;
}

function pngDataUrl(value) {
  const prefix = 'data:image/png;base64,';
  if (typeof value !== 'string' || value.length > 65_536 || !value.startsWith(prefix)) return null;
  const encoded = value.slice(prefix.length);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded) || encoded.length % 4) return null;
  const binary = atob(encoded);
  if (!binary.startsWith('\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR') || binary.length < 45 || btoa(binary) !== encoded) return null;
  const header = new DataView(Uint8Array.from(binary.slice(16, 24), char => char.charCodeAt(0)).buffer);
  const width = header.getUint32(0);
  if (width < 21 || width > 1024 || width !== header.getUint32(4)) return null;
  return value;
}

function acceptedLink(value, path, code) {
  if (!object(value) || value.destination_path !== path || value.referral_code !== code ||
      typeof value.url !== 'string' || !Object.hasOwn(DESTINATIONS, path)) reject();
  const expected = new URL('/r/' + code, PRODUCTION_ORIGIN);
  expected.searchParams.set('to', DESTINATIONS[path].key);
  if (value.url !== expected.href) reject('unverified_link');
  return { url: value.url, qrPng: pngDataUrl(value.qr_png) };
}

export function createLiveAffiliateOperations({ getSession, fetchImpl, onAccessLost, makeKey }) {
  const api = createAffiliateApiTransport({ getSession, fetchImpl, onAccessLost });
  const pending = new Map();
  let code = null, disposed = false;

  async function verifyAccess() {
    const result = await api.readAccess();
    if (result?.access === 'setup_required' && Object.keys(result).length === 1 && code === null) return null;
    if (result?.access !== 'limited' || !Array.isArray(result.capabilities) ||
        !capabilities.every(capability => result.capabilities.includes(capability))) {
      api.invalidate('access_denied');
      reject('access_denied');
    }
    const verified = referralCode(result.profile);
    if (code && code !== verified) {
      api.invalidate('referral_identity_changed');
      reject('referral_identity_changed');
    }
    code = verified;
    return code;
  }

  async function write(slot, input, operation) {
    const fingerprint = JSON.stringify(input);
    const entry = pending.get(slot) || { fingerprint, key: makeKey(), active: false };
    if (entry.fingerprint !== fingerprint) reject('unconfirmed_write');
    if (entry.active) reject('write_in_progress');
    entry.active = true;
    pending.set(slot, entry);
    try {
      const result = await operation(input, { idempotencyKey: entry.key });
      pending.delete(slot);
      return result;
    } catch (error) {
      // A network or server failure can leave the write outcome unknown.
      // Keep the same key for any explicitly repeated identical request.
      if (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status)) pending.delete(slot);
      throw error;
    } finally { entry.active = false; }
  }

  async function readProfile() {
    const profile = await api.readReferralProfile();
    if (profile?.status !== 'active' || referralCode(profile) !== code) {
      api.invalidate('referral_identity_changed');
      reject('referral_identity_changed');
    }
    return code;
  }

  return Object.freeze({
    verifyAccess,
    listContacts: async cursor => assignedContactsPage(await api.listContacts(cursor)),
    async readContact(contactId) {
      const { items } = assignedContactsPage(await api.readContact(contactId));
      if (items.length !== 1 || items[0].id !== contactId) reject();
      return items[0];
    },
    async listNotes(contactId, cursor) {
      const value = await api.listNotes(contactId, { cursor });
      if (!object(value)) reject();
      return page({ items: value.items, next_cursor: value.next }, 'note', contactId);
    },
    listTasks: async cursor => page(await api.listTasks({ cursor }), 'task'),
    createContact: fields => write('create-contact', fields, api.createContact),
    updateContact: (contactId, fields) => write('contact-' + contactId, fields,
      (body, options) => api.updateContact(contactId, body, options)),
    createNote: (contactId, fields) => write('note-' + contactId, fields,
      (body, options) => api.createNote(contactId, body, options)),
    createTask: fields => write('create-task', fields, api.createTask),
    updateTask: (taskId, fields) => write('task-' + taskId, fields,
      (body, options) => api.updateTask(taskId, body, options)),
    readProfile,
    async issueLink(path) {
      if (!Object.hasOwn(DESTINATIONS, path)) reject('invalid_destination');
      const verified = await readProfile();
      const result = await write('link-' + path, { destination_path: path }, api.issueLink);
      return acceptedLink(result, path, verified);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      code = null;
      pending.clear();
      api.dispose();
    }
  });
}
