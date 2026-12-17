// Read-only data from #391's clock test. No session, no writes.
function fixture() {
  window.calls = [];
  window.RVA_ENV = { supabaseUrl: location.origin, supabaseKey: 'fixture' };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'fixture' } } }), onAuthStateChange() {} },
    from: () => ({
      select() { return this; }, gte() { return this; },
      lte() { return { data: [{ action_date: '2026-12-15', habits_assigned: 1, habits_completed: 1 }] }; },
    }),
    async rpc(name, args) {
      calls.push([name, args]);
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: args?.p_time_zone }).format(new Date());
      const first = today === '2026-12-15';
      if (name === 'member_paid_access_allowed') return { data: true };
      if (name === 'get_my_client_dashboard') return { data: { first_name: 'Preview' } };
      if (name === 'get_my_habit_progress') return { data: {
        date: args.p_date, streak: 3, dashboard_level: '3',
        habits: [{ id: 'one', name: 'Morning walk', completed: first, target: 1 }],
      } };
      if (name === 'get_my_health_mission') {
        const data = {
          today, current_day: first ? 10 : 11, state: 'active',
          milestones: [10, 20, 30, 40].map((day, index) => ({
            day, status: index === Number(!first) ? 'active' : index === 0 ? 'elapsed' : 'upcoming',
            target: first ? 'Build a steady routine' : 'Keep the routine going',
            habits: ['Drink water', 'Walk outside', 'Stretch', 'Write a reflection'].map((title, id) =>
              ({ id: 'habit-' + id, title, done_today: first, completed_days: first ? 10 : 0, target_days: 10 })),
          })),
        };
        return { data };
      }
      if (name === 'get_my_client_nutrition_contact') return { data: 'member' };
      if (name === 'get_my_meal_templates') return { data: [] };
      if (name === 'get_my_client_nutrition') return { data: {
        day: { date: args.p_log_date, totals: first ? { protein_g: 68 } : {}, targets: [], items: [] },
        sources: { foods: [], recipes: [] }, trends: [], plan: null,
      } };
      return { data: null };
    },
  };
  window.supabase = { createClient: () => client };
}

fixture();
