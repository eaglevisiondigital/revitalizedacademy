// Only the standalone navigation preview loads this in place of the SDK.
// All records are fictional. No credentials, network requests or saved changes.
(() => {
  'use strict';

  const id = n => '10000000-0000-4000-a000-' + String(n).padStart(12, '0');
  const user = { id: id(1), user_metadata: { rva_photo_prompt_dismissed_v1: true } };
  const member = { user_id: user.id, contact_id: id(2), membership_id: id(3), status: 'active', needs_onboarding_claim: false };
  const day = offset => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const course = { course_id: id(4), enrollment_id: id(5), title: 'Daily routines', status: 'active',
    description: 'Explore how other members make time for a walk.', progress_percent: 0 };
  const plan = { id: id(6), title: 'Morning movement' };
  const workout = { id: id(7), plan_id: plan.id, title: 'Morning walk', duration_minutes: 10,
    difficulty: 'beginner', status: 'assigned' };
  const group = { space_id: id(8), name: 'Walking group', space_type: 'community', membership_status: 'active',
    description: 'Find a walking partner or share a favorite route.', posting_mode: 'members' };
  const post = { space_id: group.space_id, space_name: group.name, created_at: new Date().toISOString(),
    reaction_count: 0, comment_count: 0 };
  const habits = [
    { id: id(9), name: 'Drink a glass of water', completed: true },
    { id: id(10), name: 'Walk after lunch', target: 10, unit: 'minutes', completed: false },
  ];
  const recipe = { id: id(11), title: 'Berry yogurt bowl', meal_type: 'breakfast',
    recipe_ingredients: [{ ingredient: 'Plain yogurt' }, { ingredient: 'Fresh berries' }],
    instructions: 'Spoon the yogurt into a bowl and top with berries.' };

  const reads = {
    member_paid_access_allowed: true,
    my_onboarding_context: { agreements: [] },
    get_my_client_dashboard: { first_name: 'Alex' },
    my_app_dashboard_summary: { recent_unread_notifications: 0 },
    get_my_member_profile_photo: null, get_my_member_intake_age: null, get_my_health_mission: null,
    get_my_habit_progress: ({ p_date }) => ({ date: p_date, habits, streak: 1, dashboard_level: '1' }),
    get_my_migration_courses: [course], get_my_migration_course_thumbnails: [],
    get_my_migration_course: { ...course, lessons: [] },
    get_my_client_workouts: ({ p_date }) => ({ available: true, today: p_date, week_start: p_date,
      plans: [plan], workouts: [{ ...workout, scheduled_date: p_date }] }),
    get_my_client_workout_detail: { exercises: [{ name: 'Walk', duration_seconds: 600 }] },
    get_my_client_nutrition_contact: member.contact_id,
    get_my_client_nutrition: ({ p_log_date }) => ({ day: { date: p_log_date, items: [], targets: [], totals: {} },
      sources: { foods: [], recipes: [recipe] }, trends: [], plan: null }),
    get_my_nutrition_library: { foods: [], recent: [] }, search_my_nutrition_foods: [], get_my_meal_templates: [],
    get_my_client_recipes: [recipe], get_my_client_recipe: recipe,
    get_my_client_progress: ({ p_end_date, p_days }) => {
      const date = offset => new Date(Date.parse(p_end_date) - offset * 86400000).toISOString().slice(0, 10);
      return { start_date: date(p_days - 1), end_date: p_end_date, weight: [],
        habits: [{ date: p_end_date, completed: 1, total: 2 }],
        nutrition: { planned: 0, completed: 0 } };
    },
    get_my_detox_markers: ({ p_date }) => ({ date: p_date, items: [], counts: [], checkin: null }),
    get_my_bowel_day: { items: [], count_7: 0, count_30: 0 },
    get_my_client_workout_progress: 0, get_my_intake_body_measurements: {}, get_my_progress_measurement_fields: [],
    get_my_weekly_progress_checkin: { version: 'rva-weekly-v2', period_start: day(-6), period_end: day(0),
      status: 'submitted', history: [] },
    get_my_community_group_cards: [], member_challenges: [],
    get_my_sample_energy_challenge: { sample: true, slug: '30-day-energy-challenge', title: '30 Day Energy Challenge',
      description: 'Follow the daily checklist and track your progress.', day_count: 30, day_number: 1 },
    my_member_events: [{ title: 'Morning movement', kind: 'class', starts_at: day(1) + 'T14:00:00Z',
      minutes: 30, can_join: false }],
    get_my_ai_coach_chat: { available: false, status: 'generation_unavailable',
      history: [{ question: 'How can I find my meal plan?', created_at: day(-1) }] },
    get_my_advisor_nutrition: { start_date: day(-7), end_date: day(-1), logged_days: 0, nutrients: [] },
    get_my_client_file_access: { can_read: true, can_upload: false },
    get_my_client_roadmap: {}, get_my_member_billing: { payments: [] },
    get_my_member_primary_coach: null, my_work_desk_tasks: [],
  };

  const tables = {
    client_access: [member], my_member_dashboard: [member], my_community_spaces: [group],
    my_community_feed: [{ ...post, post_id: id(12), post_type: 'discussion', author_name: 'Sam',
      body: 'Would anyone like to walk together on Saturday morning?' }],
    my_community_wins: [{ ...post, post_id: id(13), post_type: 'win', author_name: 'Jordan',
      body: 'I walked the whole loop around the lake today.' }],
    learning_articles: [{ id: id(14), title: 'A walk after lunch', status: 'published', published_at: day(-2),
      description: 'A sample story from the walking group.', body: 'Sam and Jordan meet by the library after lunch. On rainy days they walk inside the mall.' }],
    my_resources: [{ title: 'Walking group', resource_url: location.origin + '/member/community/?tab=groups' }],
    my_member_entitlements: [{ entitlement_key: 'family_profiles', status: 'active' }],
  };

  let session = { user };
  const listeners = new Set();
  const denied = { data: null, error: { message: 'This preview is read-only.' }, status: 403 };
  async function rpc(name, args = {}) {
    if (!session) return denied;
    if (name === 'member_health_questions' || name === 'review_member_profile') {
      if (args.op === 'summary') return { data: { profile_complete: true, items: {} } };
      if (args.op === 'read') return { data: { carried: {}, answers: {}, revision: 0 } };
      return denied;
    }
    if (!Object.hasOwn(reads, name)) return denied;
    const result = reads[name];
    return { data: typeof result === 'function' ? result(args) : result };
  }

  // Each view has at most one sample row. Other lists use their native empty state.
  function from(name) {
    let rows = tables[name] || [];
    const query = {
      eq(key, value) { rows = rows.filter(row => row[key] === value); return query; },
      maybeSingle() { return session ? { data: rows[0] || null } : denied; },
      then(resolve) { resolve(session ? { data: rows, count: rows.length } : denied); },
      insert: () => denied, update: () => denied, upsert: () => denied, delete: () => denied,
    };
    for (const method of ['select', 'order', 'limit', 'range', 'in', 'neq', 'is', 'not', 'gte', 'lte']) {
      query[method] = () => query;
    }
    return query;
  }

  const auth = {
    getUser: async () => ({ data: { user: session?.user } }),
    getSession: async () => ({ data: { session } }),
    onAuthStateChange(callback) {
      listeners.add(callback);
      queueMicrotask(() => callback('INITIAL_SESSION', session));
    },
    async signOut() {
      session = null;
      for (const callback of listeners) callback('SIGNED_OUT', null);
      return {};
    },
  };
  // Messages probes the Home page before enabling its member navigation.
  // Decline any other fetch locally, including uploads and provider searches.
  window.fetch = async (path, options) => {
    if (path === '/member/app/' && options?.method === 'HEAD') {
      return new Response(null, { headers: { 'Content-Type': 'text/html' } });
    }
    return new Response(null, { status: 403 });
  };
  window.RVA_ENV = { environment: 'local', supabaseUrl: 'https://sample.invalid', supabaseKey: 'sample' };
  window.supabase = { createClient: () => ({ auth, rpc, from }) };
})();
