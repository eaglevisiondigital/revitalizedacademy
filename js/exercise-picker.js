(() => {
  'use strict';

  const fields = 'id,name,methodology_id,category,equipment,tags,exercise_provider,primary_muscle_group,movement_type';
  const pageSize = 500;

  async function pages(query) {
    const rows = [];
    for (;;) {
      const { data, error } = await query().order('name').order('id').range(rows.length, rows.length + pageSize - 1);
      if (error) throw error;
      rows.push(...data);
      if (data.length < pageSize) return rows;
    }
  }

  // A shared exercise can go into any workout. Keep custom exercises in
  // their own methodology when staff build a template.
  async function load(db, methodologyId) {
    const rows = await pages(() => db.from('exercise_catalog').select(fields).eq('status', 'published'));
    if (methodologyId) {
      return rows.filter(row => row.methodology_id === methodologyId || row.tags?.includes('rva:library'));
    }

    // Each methodology can have its own copy of a standard movement. Use
    // the first ID in the stable sort for identical copies in personal logs.
    const seen = new Set();
    return rows.filter(row => {
      if (!Array.isArray(row.tags) || !row.tags.some(tag => /^log:(weight|duration|reps)$/.test(tag))) return true;
      const key = JSON.stringify([row.name, row.category, row.equipment, row.primary_muscle_group, row.movement_type, row.tags]);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function categories(rows) {
    return [...new Set(rows.map(row => row.category).filter(Boolean))].sort();
  }

  function words(value) {
    return String(value || '').toLowerCase().replace(/[-_]/g, ' ');
  }

  function filter(rows, query, category) {
    const parts = words(query).trim().split(/\s+/);
    const phrase = parts.join('');
    const exact = [], prefix = [], other = [];
    for (const row of rows) {
      if (category && category !== 'all' && row.category !== category) continue;
      const name = words(row.name).replace(/\s/g, '');
      if (name === phrase) exact.push(row);
      else if (name.startsWith(phrase)) prefix.push(row);
      else {
        const description = [row.name, row.category, row.movement_type, row.primary_muscle_group,
          ...(Array.isArray(row.equipment) ? row.equipment : [])].map(words).join(' ');
        if (parts.every(part => description.includes(part) || name.includes(part))) other.push(row);
      }
    }
    return [...exact, ...prefix, ...other];
  }

  // Earlier exercises have no tracking tag. The member can change this default.
  function metric(row) {
    const tagged = ['weight', 'duration', 'reps'].find(key => Array.isArray(row.tags) && row.tags.includes('log:' + key));
    if (tagged) return tagged;
    if (['walking', 'cardio', 'mobility', 'recovery'].includes(row.category)
        || /\b(plank|hold|wall sit)\b/.test(words(row.name))) return 'duration';
    const equipment = Array.isArray(row.equipment) ? row.equipment : [];
    if (/\b(dumbbells?|barbells?|kettlebells?|cables?|machine|weighted)\b/.test(words([row.name, ...equipment]))) {
      return 'weight';
    }
    return 'reps';
  }

  window.RVAExercisePicker = Object.freeze({ load, pages, filter, categories, metric });
})();
