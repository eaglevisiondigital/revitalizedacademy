(() => {
  'use strict';

  function formatExercise({ name, sets, reps, weight_lb, duration_seconds }) {
    const amount = duration_seconds ? duration_seconds + ' sec' : reps + (reps === 1 ? ' rep' : ' reps');
    return name + ' · ' + sets + (sets === 1 ? ' set of ' : ' sets of ') + amount +
      (weight_lb ? ' at ' + weight_lb + ' lb' : '');
  }

  function element(tag, text, className) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text) el.textContent = text;
    return el;
  }

  function renderRanks(target, { ranks, achievements }) {
    const section = element('section', '', 'fitness-awards');
    section.setAttribute('aria-label', 'Badges and ranks');
    section.append(element('h2', 'My badges'));
    const badges = element('ul', '', 'fitness-medals');
    for (const badge of achievements) {
      const item = element('li');
      const icon = element('span', '★', 'fitness-medal');
      icon.setAttribute('aria-hidden', 'true');
      const copy = element('div');
      copy.append(element('strong', badge.title), element('small', badge.description));
      item.append(icon, copy);
      badges.append(item);
    }
    section.append(achievements.length ? badges : element('p', 'Log a workout or activity to earn your first medal.'));

    // PROVISIONAL. Engineering chose these thresholds for testing.
    // Do not release them until the founders confirm or replace them.
    section.append(element('h3', 'Fitness ranks'),
      element('p', 'Provisional ranks for testing only. Bronze starts at 1 session, Silver at 5 and Gold at 10. Each exercise counts once per workout. Use the same workout name to build its rank.'));
    for (const [kind, heading] of [['workout', 'Workouts'], ['exercise', 'Exercises']]) {
      const entries = ranks.filter(row => row.kind === kind);
      if (!entries.length) continue;
      const list = element('ul', '', 'fitness-ranks');
      section.append(element('h4', heading), list);
      for (const { name, tier, sessions } of entries) {
        const item = element('li');
        const copy = element('div');
        copy.append(element('strong', name), element('small', sessions === 1 ? '1 session' : sessions + ' sessions'));
        const chip = element('span', tier, 'fitness-tier');
        chip.dataset.tier = tier;
        item.append(copy, chip);
        list.append(item);
      }
    }
    if (!ranks.length) section.append(element('p', 'Complete a workout to see your ranks here.'));
    target.replaceChildren(section);
  }

  function create(client, isCurrent = () => true) {
    async function request(run) {
      if (!isCurrent()) throw Error('Member view changed');
      const data = await run();
      if (!isCurrent()) throw Error('Member view changed');
      return data;
    }

    function rpc(name, args) {
      return request(async () => {
        const { data, error } = await client.rpc(name, args);
        if (error) throw error;
        return data;
      });
    }

    async function mountRanks(target) {
      const status = element('p', 'Loading badges and ranks…');
      status.setAttribute('role', 'status');
      target.replaceChildren(status);
      try {
        const result = await rpc('get_my_fitness_ranks');
        if (isCurrent() && target.contains(status)) renderRanks(target, result);
      } catch (error) {
        if (!isCurrent() || !target.contains(status)) return;
        if (error?.code === '42501') {
          target.replaceChildren();
          return;
        }
        status.textContent = 'Your badges and ranks could not load. ';
        const retry = element('button', 'Try again');
        retry.type = 'button';
        retry.addEventListener('click', () => mountRanks(target));
        status.append(retry);
      }
    }

    return {
      library: () => request(() => window.RVAExercisePicker.load(client)),
      savedExercises: () => rpc('get_my_saved_exercises'),
      addExercise: item => rpc('save_my_exercise', { p_item: item }),
      history: (offset = 0) => rpc('get_my_fitness_log', { p_offset: offset }),
      save: entry => rpc('record_my_fitness', {
        p_entry: entry, p_time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      }),
      mountRanks,
    };
  }

  window.RVAFitness = Object.freeze({ create, formatExercise });
})();
