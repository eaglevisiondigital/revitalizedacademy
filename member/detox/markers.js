(() => {
  'use strict';
  const stool = ['Separate hard lumps','Lumpy sausage','Sausage with cracks','Smooth, soft sausage',
    'Soft, clear-cut blobs','Mushy, ragged pieces','Watery, no solids'];
  const times = ['Under 3 minutes','3 to 10 minutes','Over 10 minutes'];
  const stoolEase = ['😊 Very easy','🙂 Easy','😐 Neutral','🙁 Difficult','😢 Very difficult'];
  const colors = ['Crystal clear','Pale yellow','Deep yellow','Light orange','Brownish orange'];
  const urineEase = ['Relaxed','Rushed','Uncomfortable','Painful'];
  const local = () => window.RVALocalDay.current();
  function node(tag, text) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  // Diary dates are local calendar days. Use UTC only for date arithmetic
  // so crossing a daylight saving change still counts as exactly one day.
  const daysApart = (end, start) => (Date.parse(end) - Date.parse(start)) / 86400000;
  const shift = (day, delta) => new Date(Date.parse(day) + delta * 86400000).toISOString().slice(0,10);
  const shortDate = new Intl.DateTimeFormat(undefined, { month:'short', day:'numeric', timeZone:'UTC' });
  const shortMonth = new Intl.DateTimeFormat(undefined, { month:'short', year:'numeric', timeZone:'UTC' });
  const longDate = new Intl.DateTimeFormat(undefined, { dateStyle:'medium', timeZone:'UTC' });
  const periodLabel = (start,end) => start === end ? longDate.format(Date.parse(end))
    : longDate.format(Date.parse(start)) + ' to ' + longDate.format(Date.parse(end));

  function period(day, data, range) {
    const rows = [];
    if (range === 'Daily') {
      // Use the wall-clock time the member actually logged, just like the diary.
      for (const label of ['12–6 am', '6 am–noon', 'Noon–6 pm', '6 pm–12 am']) {
        rows.push({ label, bowel:0, urine:0 });
      }
      for (const item of data.items) rows[Math.floor(Number(item.log_time.slice(0,2)) / 6)][item.kind]++;
    } else {
      // Trailing seven days, thirty days or twelve calendar months through the selected day.
      const count = { Weekly:7, Monthly:5, Annual:12 }[range];
      let end = day;
      for (let i = 0; i < count; i++) {
        const start = range === 'Weekly' ? end : range === 'Monthly' ? shift(end,-5) : end.slice(0,7) + '-01';
        const label = range === 'Annual' ? shortMonth.format(Date.parse(start)) : start === end ?
          shortDate.format(Date.parse(end)) : shortDate.formatRange(Date.parse(start),Date.parse(end));
        rows.unshift({ label, start, end, bowel:0, urine:0 });
        end = shift(start, -1);
      }
    }
    const start = rows[0].start || day;
    let bowel = 0, urine = 0;
    for (const item of data.counts) {
      if (item.log_date < start || item.log_date > day) continue;
      bowel += item.bowel;
      urine += item.urine;
      if (range !== 'Daily') {
        const bucket = rows.find(row => row.end >= item.log_date);
        bucket.bowel += item.bowel;
        bucket.urine += item.urine;
      }
    }
    return { start, end:day, rows, bowel, urine };
  }

  function graph(root, rows) {
    const maximum = Math.max(1, ...rows.flatMap(row => [row.bowel,row.urine]));
    root.replaceChildren(...rows.map(row => {
      const line = node('li');
      line.append(node('span',row.label));
      for (const kind of ['bowel','urine']) {
        const amount = node('span');
        amount.className = 'count ' + kind;
        const name = node('span', kind === 'bowel' ? 'Bowel movements ' : 'Urinations ');
        name.className = 'visually-hidden';
        const bar = node('i');
        bar.style.width = (row[kind] / maximum * 100) + '%';
        const track = node('span');
        track.className = 'marker-track';
        track.append(bar);
        amount.append(track,name,String(row[kind]));
        line.append(amount);
      }
      return line;
    }));
  }

  function validDay(response, day) {
    const count = value => Number.isSafeInteger(value) && value >= 0;
    if (response?.date !== day || !Array.isArray(response.items) || !Array.isArray(response.counts)) return false;
    const dates = new Set();
    for (const row of response.counts) {
      if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.log_date) || row.log_date > day || dates.has(row.log_date) ||
          !count(row.bowel) || !count(row.urine)) return false;
      dates.add(row.log_date);
    }
    if (response.items.some(row => !row?.id || !['bowel','urine'].includes(row.kind) ||
        !/^(?:[0-1]\d|2[0-3]):[0-5]\d/.test(row.log_time))) return false;
    const selected = response.counts.find(row => row.log_date === day);
    return ['bowel','urine'].every(kind => (selected?.[kind] || 0) === response.items.filter(row => row.kind === kind).length);
  }

  const intakeFields = {
    health67:'Current supplements and herbs', health70:'Reactions to supplements',
    health71:'Daily water intake', health92:'Bowel consistency', health93:'Bowel movements per day', health94:'Time per movement',
    health95:'Pain or discomfort', health96:'Urgency or diarrhea', health97:'Bloating or heaviness',
    health98:'Urinations per day', health99:'Time before needing to urinate', health100:'Urine color, odor or bubbles',
    health101:'Body odor', health102:'Sensitivity to heat or activity', health103:'Clarity on waking',
    health104:'Menstrual cycle', health105:'Morning erections', health106:'Comfort breathing deeply',
    health107:'Past detox experience', health108:'What helped', health109:'What to avoid next time',
  };
  const roadmapFields = {
    water_intake_consistency:'Water intake', hydration_symptoms:'Hydration symptoms',
    bowel_movement_frequency:'Bowel frequency', bristol_stool_types:'Common stool types', colon_symptoms:'Colon symptoms',
    colon_follow_up:'Other bowel concerns', urinary_symptoms:'Urinary symptoms', pale_yellow_urine:'Pale yellow urine',
    liver_bile_symptoms:'Liver and bile', lymphatic_symptoms:'Lymphatic system', overnight_recovery_symptoms:'Overnight recovery',
    reproductive_female_symptoms:'Reproductive symptoms', reproductive_male_symptoms:'Reproductive symptoms', lungs_symptoms:'Lung symptoms',
  };
  function showIntake(box, data) {
    if (!data || (!data.answers && !data.carried && !data.roadmap)) throw Error();
    const list = node('dl');
    for (const [code, label] of Object.entries(intakeFields)) {
      const value = data.answers?.[code] ?? data.carried?.[code];
      if (value != null && value !== '') list.append(node('dt',label),node('dd',value));
    }
    for (const [code, label] of Object.entries(roadmapFields)) {
      const value = data.roadmap?.[code];
      if (Array.isArray(value) && value.length) list.append(node('dt','Roadmap · ' + label),node('dd',value.join(', ')));
    }
    box.replaceChildren(list.children.length ? list : node('p','No related intake answers yet.'));
  }

  function mount({ root, client, initialDate, isCurrent }) {
    const page = node('section');
    page.className = 'rvan-diary markers';
    page.innerHTML = `
      <section class="rvan-panel">
        <div class="marker-actions">
          <label>Diary date <input type="date" name="day" min="1900-01-01" required></label>
          <button type="button" data-marker="today">Today</button>
        </div>
        <p data-marker="status" role="status"></p>
        <button type="button" data-marker="refresh" hidden>Refresh entries</button>
        <div data-marker="add" hidden>
          <div class="marker-add">
            <button type="button" data-marker="bowel"><b aria-hidden="true">💩 +1</b>Bowel movement<span></span></button>
            <button type="button" data-marker="urine"><b aria-hidden="true">🚽 +1</b>Urination<span></span></button>
          </div>
          <nav class="marker-links" aria-label="Detox tools">
            <a href="#check-in">Drainage Markers Assessment</a>
            <a href="#frequency">History and score</a>
            <a href="#my-intake">Intake</a>
            <a href="/member/courses/?view=detox">Assigned guides</a>
          </nav>
        </div>
        <form data-marker="entry" autocomplete="off" hidden>
          <h2></h2>
          <label>Time <input type="time" name="time" required></label>
          <fieldset data-marker="stool">
            <label>Bristol stool type<select name="type" required></select></label>
            <label>Time to pass<select name="duration" required></select></label>
            <label>Ease <output for="ease"></output><input id="ease" name="bowelEase" type="range" min="1" max="5" value="3"></label>
            <small>Your assigned coach can see bowel movement times, stool types and notes.</small>
          </fieldset>
          <fieldset data-marker="urination">
            <label>Urine color <output for="color"></output><input id="color" name="color" type="range" min="1" max="5" value="2"></label>
            <label>Ease<select name="urineEase" required></select></label>
          </fieldset>
          <label>Notes (optional)<textarea name="note" maxlength="1000" rows="2"></textarea></label>
          <div class="marker-actions"><button type="submit" class="primary">Save entry</button>
            <button type="button" data-marker="cancel">Cancel</button></div>
        </form>
        <div data-marker="list"></div>
      </section>
      <section class="rvan-panel" data-marker="supplements" hidden>
        <div class="marker-actions"><h2>Supplements</h2><a data-marker="log-supplement">+ Log a supplement</a></div>
        <small>Use the amount you took. These entries also appear in your nutrition diary.</small>
        <div data-marker="supplement-list" role="status"></div>
      </section>
      <section class="rvan-panel" data-marker="frequency" id="frequency" tabindex="-1" hidden>
        <div class="score" data-marker="score" aria-live="polite" aria-atomic="true">
          <h2>Daily Detox score <strong><span data-marker="points"></span><span data-marker="target"></span></strong></h2>
          <div data-marker="score-date"></div>
          <div class="score-targets">
            <div data-marker="bowel-target"></div>
            <div data-marker="urine-target"></div>
          </div>
          <small>Each entry earns one point. Daily targets are 1 bowel movement per logged meal and 2 urinations per liter of your water goal. This score tracks your entries. It cannot measure how well your body clears waste.</small>
        </div>
        <div class="marker-actions">
          <h2>Frequency</h2>
          <select data-marker="range" aria-label="Frequency period">
            <option>Daily</option><option>Weekly</option><option>Monthly</option><option>Annual</option>
          </select>
        </div>
        <p data-marker="dates" aria-live="polite"></p>
        <div class="marker-key"><span data-marker="bowel-count"></span><span data-marker="urine-count"></span></div>
        <ol data-marker="chart" aria-label="Number of logged events"></ol>
        <small>Zero means you didn’t log an event.</small>
        <h3>Nutrition for the same period</h3>
        <p data-marker="meals" role="status"></p>
        <small>Compare the amounts you logged with the graph. A pattern can’t tell you whether a food caused a change.</small>
        <a data-marker="diary">See this day in Nutrition</a>
      </section>
      <section class="rvan-panel" data-marker="assessment" id="check-in" tabindex="-1" hidden>
        <div data-marker="result" tabindex="-1"></div>
        <p>This self-check is for coaching. It cannot diagnose a condition or confirm that a detox is safe.</p>
        <button type="button" class="primary" data-marker="start">Start assessment</button>
        <form data-marker="checkin" autocomplete="off" hidden></form>
      </section>
      <section class="rvan-panel" id="my-intake" tabindex="-1">
        <h2>My intake questionnaire</h2>
        <div data-marker="intake" role="status">Loading your answers…</div>
        <a href="/member/intake/">Review intake</a>
      </section>`;
    root.replaceChildren(page);
    const el = name => page.querySelector('[data-marker="' + name + '"]');
    const picker = page.querySelector('[name=day]');
    const entry = el('entry'), checkin = el('checkin');
    const fields = entry.elements;
    const today = () => local().date;
    picker.max = today();
    picker.value = initialDate || today();
    if (!picker.checkValidity()) picker.value = today();
    const initialSection = location.hash.slice(1);
    if (initialSection === 'frequency') el('range').value = 'Weekly';
    let day = picker.value, run = 0, data, busy = false, disposed = false;
    const current = token => !disposed && isCurrent() && token === run;
    const editing = () => !entry.hidden || !checkin.hidden;
    const ready = () => current(run) && data && !busy;
    const report = message => { el('status').textContent = message; };

    function lock() {
      picker.disabled = el('today').disabled = busy || editing();
      el('range').disabled = busy;
      el('add').hidden = !ready() || editing();
      el('start').hidden = !ready() || editing();
      el('list').hidden = editing();
      el('result').hidden = !checkin.hidden;
      el('supplements').hidden = !ready() || editing();
      entry.inert = checkin.inert = busy;
    }
    async function rpc(name, params) {
      const { data, error } = await client.rpc(name,params);
      if (error) throw error;
      return data;
    }

    async function loadIntake() {
      try {
        let profile;
        try { profile = await rpc('member_health_questions',{ op:'read' }); }
        catch (error) {
          if (error.code !== 'PGRST202') throw error;
          profile = await rpc('review_member_profile',{ op:'read' });
        }
        if (current(run)) showIntake(el('intake'),profile);
      } catch {
        if (current(run)) el('intake').textContent = 'Your intake answers could not be loaded.';
      }
    }
    let graphRun = 0, selectedDiary;
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    const nutrients = [
      ['water_g','mL water'], ['fiber_g','g fiber'], ['protein_g','g protein'], ['energy_kcal','kcal'],
    ];

    function amounts(rows, start, end) {
      const values = [];
      for (const [key, unit] of nutrients) {
        let total = 0, recorded = 0;
        for (const {date, totals} of rows) {
          if (date < start || date > end || !Number.isFinite(totals?.[key]) || totals[key] < 0) continue;
          total += totals[key];
          recorded++;
        }
        if (recorded) values.push(number.format(total) + ' ' + unit +
          (start === end ? '' : ' (' + recorded + (recorded === 1 ? ' day)' : ' days)')));
      }
      return values;
    }

    function supplements(diary) {
      const list = el('supplement-list');
      const entries = (diary.items || []).filter(row => row.meal_slot === 'supplement');
      list.replaceChildren(...entries.map(row => {
        const line = node('p');
        const serving = [row.serving_quantity,row.serving_unit].filter(Boolean).join(' ');
        line.append(node('strong',row.label || 'Supplement'),
          node('small', [row.quantity,serving].filter(Boolean).join(' × ')));
        return line;
      }));
      if (!entries.length) list.textContent = 'No supplements logged for this day.';
    }

    // Count the same meal groups as Nutrition, not servings or individual foods.
    function mealCount(items) {
      if (!Array.isArray(items)) return null;
      const groups = new Set();
      for (const item of items) {
        if (!item?.meal_slot) return null;
        if (['water','supplement'].includes(item.meal_slot)) continue;
        const label = item.note?.match(/^Meal · ([^\r\n]{1,36})(?:\n|$)/)?.[1];
        groups.add(label ? item.meal_slot + ':' + label : item.meal_slot);
      }
      return groups.size;
    }

    // The diary represents water in grams (1 g = 1 mL). Only show a
    // general reference when returned in place of an assigned target.
    function waterGoal(targets) {
      if (!Array.isArray(targets)) return null;
      const rows = targets.filter(row => row?.nutrient_key === 'water_g');
      const water = rows.find(row => row.source !== 'program_reference') || rows[0];
      if (!water || (water.unit && water.unit !== 'g')) return null;
      const grams = water.target ?? water.minimum;
      if (!Number.isFinite(grams) || grams <= 0) return null;
      const label = water.source === 'program_reference' ? 'general water reference' :
        water.target == null ? 'daily water minimum' : 'daily water goal';
      return {grams,label};
    }

    const formatGoal = new Intl.NumberFormat(undefined, { maximumFractionDigits: 9 });
    function scoreRow(kind, count, goal, text) {
      const title = node('div');
      const label = kind === 'bowel' ? 'Bowel movements' : 'Urinations';
      title.append(node('b',label),node('b',goal ? count + ' / ' + formatGoal.format(goal) : count));
      const box = el(kind + '-target');
      box.replaceChildren(title);
      if (goal) {
        const progress = node('progress');
        progress.max = goal;
        progress.value = Math.min(count, goal);
        progress.setAttribute('aria-label',label);
        progress.setAttribute('aria-valuetext',count + ' against a target of ' + formatGoal.format(goal));
        box.append(progress);
      }
      box.append(node('small',text));
    }

    // The score always follows the selected day. The graph range changes
    // historical totals only. Each entry earns a point even above target.
    function dailyScore(diary) {
      const bowel = data.items.filter(row => row.kind === 'bowel').length;
      const meals = mealCount(diary?.items);
      const water = waterGoal(diary?.targets);
      const urinations = water && water.grams / 500;
      el('target').textContent = meals != null && urinations ? ' / ' + formatGoal.format(meals + urinations)
        : data.items.length === 1 ? ' point' : ' points';
      scoreRow('bowel',bowel,meals,meals == null ? 'Meal count unavailable' :
        meals === 0 ? 'No meals logged' : meals + (meals === 1 ? ' meal logged' : ' meals logged'));
      scoreRow('urine',data.items.length - bowel,urinations,water ? formatGoal.format(water.grams / 1000) + ' L ' + water.label :
        Array.isArray(diary?.targets) ? 'No daily water goal set' : 'Water goal unavailable');
    }

    // The daily graph, score and supplement list share one diary read per refresh.
    async function loadDiary(token, date) {
      try {
        const {day:diary} = await rpc('get_my_client_nutrition', {p_log_date:date, p_time_zone:local().zone});
        if (!current(token)) return;
        if (diary?.date !== date) throw Error();
        supplements(diary);
        dailyScore(diary);
        return diary;
      } catch {
        if (!current(token)) return;
        dailyScore(null);
        el('supplement-list').textContent = 'Could not load supplements. Check your diary.';
      }
    }

    // Fetch each graph in one member-scoped read, even across leap years.
    // Only the current range and date can publish a response.
    async function loadMeals(view, token, graphToken) {
      const box = el('meals');
      const active = () => current(token) && graphToken === graphRun;
      box.textContent = 'Loading nutrition…';
      try {
        const {start, end} = view;
        let rows;
        if (start === end) {
          rows = [await selectedDiary];
        } else {
          rows = await rpc('get_my_detox_nutrition', {p_end_date:end, p_days:daysApart(end,start) + 1});
        }
        if (!active()) return;
        if (!Array.isArray(rows) || rows.some(row => !row?.date || row.date < start || row.date > end)) throw Error();
        const totals = amounts(rows, start, end);
        box.textContent = totals.length ? totals.join(' · ') : 'No water, fiber, protein or calories logged for this period.';
        for (const [i,row] of view.rows.entries()) {
          if (!row.start) continue;
          const values = amounts(rows, row.start, row.end);
          if (values.length) el('chart').children[i].append(node('small', values.join(' · ')));
        }
      } catch {
        if (active()) box.textContent = 'Nutrition totals are unavailable for this period. Try again or see the diary.';
      }
    }

    function item(row) {
      const token = run;
      const line = node('article');
      const details = node('div');
      const bowel = row.kind === 'bowel';
      const time = row.log_time.slice(0,5);
      const title = bowel ? 'Bowel movement' : 'Urination';
      const values = bowel ? [row.bristol_type && 'Bristol type ' + row.bristol_type,
        times[row.duration-1],stoolEase[row.ease-1]] : [colors[row.color-1],urineEase[row.ease-1]];
      details.append(node('strong',time + ' · ' + title),node('div',values.filter(Boolean).join(' · ')));
      if (row.note) details.append(node('small',row.note));
      const remove = node('button','Delete');
      remove.type = 'button';
      remove.setAttribute('aria-label','Delete ' + title.toLowerCase() + ' at ' + time);
      remove.onclick = () => {
        if (!current(token) || !ready() || editing() || !window.confirm('Delete this entry from ' + day + '?')) return;
        void write(bowel ? 'delete_my_bowel_entry' : 'delete_my_urination',{ p_id:row.id },'Entry deleted.');
      };
      line.append(details,remove);
      return line;
    }
    function renderGraph() {
      if (!ready()) return;
      const view = period(day, data, el('range').value);
      el('dates').textContent = periodLabel(view.start, view.end);
      el('bowel-count').textContent = 'Bowel movements · ' + view.bowel;
      el('urine-count').textContent = 'Urinations · ' + view.urine;
      graph(el('chart'),view.rows);
      void loadMeals(view, run, ++graphRun);
    }
    function close() {
      checkin.hidden = entry.hidden = true;
      checkin.replaceChildren();
      checkin.onsubmit = null;
      entry.reset();
      lock();
    }
    function reset() {
      data = selectedDiary = null;
      close();
      el('list').replaceChildren();
      el('meals').replaceChildren();
      el('supplement-list').textContent = 'Loading supplements…';
      el('chart').replaceChildren();
      for (const field of ['dates','points','target','score-date','bowel-target','urine-target','bowel-count','urine-count','result']) el(field).replaceChildren();
      el('assessment').hidden = el('frequency').hidden = true;
      el('refresh').hidden = true;
    }
    async function refresh(message) {
      const token = ++run;
      reset();
      report(message || 'Loading entries…');
      try {
        const response = await rpc('get_my_detox_markers',{p_date:day});
        if (!current(token)) return;
        if (!validDay(response,day)) throw Error();
        data = response;
        const bowelCount = data.items.filter(row => row.kind === 'bowel').length;
        el('bowel').querySelector('span').textContent = bowelCount + ' logged';
        el('urine').querySelector('span').textContent = (data.items.length-bowelCount) + ' logged';
        el('list').replaceChildren(...data.items.map(item));
        if (!data.items.length) el('list').append(node('p','No entries for this day.'));
        el('assessment').hidden = el('frequency').hidden = false;
        el('diary').href = '/member/nutrition/?date=' + day;
        el('log-supplement').href = el('diary').href + '&slot=supplement#food-search';
        el('points').textContent = data.items.length;
        el('score-date').textContent = longDate.format(Date.parse(day));
        el('bowel-target').textContent = 'Loading daily targets…';
        selectedDiary = loadDiary(token, day);
        el('start').textContent = data.checkin?.date === day ? 'Edit assessment' : 'Start assessment';
        window.RVADetoxCheckin.summary(el('result'),data.checkin);
        lock();
        renderGraph();
        report(message || '');
        if (message === 'Assessment saved.') el('result').focus();
        else if (token === 1 && ['check-in','frequency','my-intake'].includes(initialSection)) {
          page.querySelector('#' + initialSection).focus();
        }
      } catch {
        if (!current(token)) return;
        reset();
        report((message ? message + ' ' : '') + 'Unable to load your entries.');
        el('refresh').hidden = false;
      }
    }
    async function write(name,params,message) {
      if (!ready()) return;
      const token = run;
      busy = true;
      lock();
      report('Saving…');
      try {
        if (!await rpc(name,params)) throw Error();
      } catch {
        if (!current(token)) return;
        busy = false;
        reset();
        report('Change unconfirmed. Refresh entries to check before trying again.');
        el('refresh').hidden = false;
        el('refresh').focus();
        return;
      }
      if (!current(token)) return;
      busy = false;
      await refresh(message);
    }

    function populate(select, values) {
      select.add(new Option('Choose one',''));
      values.forEach((value,i) => select.add(new Option(value,String(i+1))));
    }
    populate(fields.type,stool.map((label,i) => 'Type ' + (i+1) + ' · ' + label));
    populate(fields.duration,times);
    populate(fields.urineEase,urineEase);
    function range(input, values) {
      const display = () => {
        const text = values[input.valueAsNumber-1];
        input.setAttribute('aria-valuetext',text);
        entry.querySelector('output[for="' + input.id + '"]').value = text;
      };
      input.oninput = display;
      display();
    }
    function open(kind) {
      if (!ready() || editing()) return;
      report('');
      const bowel = kind === 'bowel';
      entry.dataset.kind = kind;
      entry.querySelector('h2').textContent = bowel ? 'Bowel movement' : 'Urination';
      el('stool').hidden = el('stool').disabled = !bowel;
      el('urination').hidden = el('urination').disabled = bowel;
      fields.time.value = new Date().toTimeString().slice(0,5);
      range(fields.bowelEase,stoolEase);
      range(fields.color,colors);
      entry.hidden = false;
      lock();
      (bowel ? fields.type : fields.color).focus();
    }
    entry.onsubmit = event => {
      event.preventDefault();
      if (entry.hidden || !entry.checkValidity()) return;
      const bowel = entry.dataset.kind === 'bowel';
      void write('save_my_detox_marker',{
        p_date:day, p_time:fields.time.value, p_kind:entry.dataset.kind,
        p_bristol_type:bowel ? Number(fields.type.value) : null, p_duration:bowel ? Number(fields.duration.value) : null,
        p_color:bowel ? null : Number(fields.color.value), p_ease:Number((bowel ? fields.bowelEase : fields.urineEase).value),
        p_note:fields.note.value.trim() || null,
      },'Entry saved.');
    };
    el('cancel').onclick = () => {
      if (busy) return;
      close();
      el(entry.dataset.kind).focus();
    };
    el('bowel').onclick = () => open('bowel');
    el('urine').onclick = () => open('urine');
    el('range').onchange = renderGraph;
    el('refresh').onclick = () => { if (!busy) void refresh(); };
    el('start').onclick = () => {
      if (!ready() || editing()) return;
      report('');
      checkin.hidden = false;
      lock();
      window.RVADetoxCheckin.editor(checkin,data.checkin?.date === day ? data.checkin.answers : {},
        answers => write('save_my_detox_checkin',{p_date:day,p_answers:answers},'Assessment saved.'),() => {
          close();
          el('start').focus();
        });
    };
    function navigate(value) {
      if (busy || editing()) { picker.value = day; return; }
      picker.value = value;
      if (!picker.checkValidity()) { picker.value = day; return; }
      day = picker.value;
      void refresh();
    }
    picker.onchange = () => navigate(picker.value);
    el('today').onclick = () => navigate(today());
    function rollover(event) {
      picker.max = today();
      if (day !== event.detail?.previousDate) return;
      if (busy || editing()) report('A new day has started. Your entry will stay on ' + day + '.');
      else navigate(today());
    }
    window.addEventListener('rva:local-day',rollover);
    void refresh();
    void loadIntake();
    return () => {
      disposed = true;
      data = null;
      run++;
      window.removeEventListener('rva:local-day',rollover);
      page.remove();
    };
  }

  window.RVADetox = { mount };
})();
