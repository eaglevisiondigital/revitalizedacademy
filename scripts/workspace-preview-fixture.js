/* Browser-only sample data for the workspace shell deploy preview. */
(() => {
  'use strict';

  const storageKey = 'rva-workspace-preview-owner';
  const launch = new URL(location.href);
  if (launch.searchParams.get('shell-preview') === '1') {
    sessionStorage.setItem(storageKey, 'active');
    launch.searchParams.delete('shell-preview');
    history.replaceState(null, '', launch);
  }

  const user = { id: 'preview-owner', user_metadata: {} };
  const staff = { user_id: user.id, role: 'owner', status: 'active', onboarding_status: 'complete', display_name: 'Sample Owner' };
  const accessToken = 'workspace-preview-synthetic';
  const session = () => sessionStorage.getItem(storageKey) ? { user, access_token: accessToken } : null;
  const result = data => ({ data, error: null });
  const permissions = ['referrals.manage', 'crm.view', 'crm.manage'].map(permission_key => ({ permission_key, allowed: true }));
  const rows = {
    staff_directory: [staff],
    my_staff_permissions_view: permissions,
    admin_dashboard_metrics: { total_contacts: 2 },
  };
  window.supabase = {
    createClient() {
      let listener;
      return {
        rpc: async name => result(name === 'get_my_staff_access' && session() ? [staff] : []),
        from(name) {
          const query = {};
          for (const method of ['select', 'eq', 'order', 'limit', 'single', 'maybeSingle']) query[method] = () => query;
          query.then = resolve => Promise.resolve(result(session() ? rows[name] ?? [] : [])).then(resolve);
          return query;
        },
        auth: {
          getSession: async () => result({ session: session() }),
          getUser: async () => result({ user: session()?.user ?? null }),
          onAuthStateChange(callback) {
            listener = callback;
            queueMicrotask(() => listener?.('INITIAL_SESSION', session()));
            return { data: { subscription: { unsubscribe() { listener = null; } } } };
          },
          signInWithPassword: async () => ({ error: { message: 'Use the sample session link to enter this preview.' } }),
          signOut: async () => {
            sessionStorage.removeItem(storageKey);
            listener?.('SIGNED_OUT', null);
            return result(null);
          },
        },
      };
    },
  };

  const thursday = new Date();
  thursday.setUTCDate(thursday.getUTCDate() + ((4 - thursday.getUTCDay() + 7) % 7 || 7));
  thursday.setUTCHours(23, 30, 0, 0);
  const week = 7 * 24 * 60 * 60 * 1000;
  function event(id, offset, status, registered, attended) {
    const starts_at = new Date(+thursday + offset * week).toISOString();
    return { id, revision: 1, regular_date: starts_at.slice(0, 10), starts_at, closes_at: starts_at,
      status, join_mode: 'manual', registered, attended };
  }
  const next = event('preview-upcoming', 0, 'published', 1, 0);
  const past = event('preview-past', -2, 'published', 1, 1);
  const draft = event('preview-draft', 1, 'draft', 0, 0);
  const people = [
    { contact_id: 'preview-guest', name: 'Sample Guest', email: 'sample-guest@example.invalid', registered: 1, attended: 0 },
    { contact_id: 'preview-attendee', name: 'Sample Attendee', email: 'sample-attendee@example.invalid', registered: 1, attended: 1 },
  ].map(person => ({ ...person, relationship_stage: 'registered_guest', can_progress: true }));
  const settings = { registration_enabled: false, zoom_enabled: false, notifications_enabled: false };
  const reviews = { identities: [{ id: 'preview-identity-review' }], attendance: [] };

  const eventResponses = {
    overview: ({ query = '' }) => ({
      can_manage: true, settings, sessions: [next, past, draft], review_count: 1,
      people: people.filter(person => (person.name + ' ' + person.email).toLowerCase().includes(query.toLowerCase())),
    }),
    history: ({ contact_id }) => {
      const person = people.find(row => row.contact_id === contact_id);
      if (!person) return [];
      const appointment = person.attended ? past : next;
      return [{
        registration_id: person.contact_id + '-registration', starts_at: appointment.starts_at,
        status: 'confirmed', registered_at: new Date(Date.parse(appointment.starts_at) - week).toISOString(),
        attendance_status: person.attended ? 'attended' : 'unreviewed',
        attended_at: person.attended ? past.starts_at : null, attendance_method: person.attended ? 'manual' : null,
        can_review_no_show: Boolean(person.attended), event_notifications: false, marketing_requested: false,
      }];
    },
    'privacy-overview': () => ({ can_manage_all: true, retention: { enabled: false, provider_ready: false }, sessions: [] }),
    'review-list': () => reviews,
  };
  const officeResponses = {
    session: { access: 'limited', profile: { referral_code: 'RVA-0123456789' }, capabilities: ['contacts', 'tasks', 'personal_links'] },
    contacts: { items: [], next_cursor: null },
    tasks: { items: [], next_cursor: null },
    links: { items: [], next_cursor: null },
    'referral-profile': { referral_code: 'RVA-0123456789' },
  };
  window.fetch = async (input, options) => {
    const request = new Request(input, options);
    const url = new URL(request.url);
    const blocked = () => Response.json({ error: 'preview_read_only' }, { status: 422 });
    if (url.origin !== location.origin || !session() || request.headers.get('Authorization') !== 'Bearer ' + accessToken) return blocked();
    if (request.method === 'POST' && url.pathname === '/api/health-hope-live/staff') {
      const { action, data } = await request.json();
      return Object.hasOwn(eventResponses, action) ? Response.json(eventResponses[action](data)) : blocked();
    }
    const route = url.pathname.match(/^\/api\/affiliate-office\/([a-z-]+)$/)?.[1];
    if (request.method === 'GET' && Object.hasOwn(officeResponses, route)) {
      return Response.json({ schema_version: 1, subject_user_id: user.id, request_id: 'workspace-preview', data: officeResponses[route] });
    }
    return blocked();
  };

  document.addEventListener('DOMContentLoaded', () => {
    const label = document.createElement('aside');
    label.style.cssText = 'padding:.35rem .7rem;text-align:center;font:600 12px system-ui;background:#f5e9c9;color:#20392c';
    label.append('Preview · Sample data · Read only');
    if (!session()) {
      const link = document.createElement('a');
      link.href = '/portal/?shell-preview=1';
      link.textContent = 'Open sample session';
      label.append(' · ', link);
    }
    document.body.prepend(label);
  });
})();
