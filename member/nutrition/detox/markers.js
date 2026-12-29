(() => {
  'use strict';
  const stool = ['Separate hard lumps','Lumpy sausage','Sausage with cracks','Smooth, soft sausage',
    'Soft, clear-cut blobs','Mushy, ragged pieces','Watery, no solids'];
  const times = ['Under 3 minutes','3 to 10 minutes','Over 10 minutes'];
  const stoolEase = ['😊 Very easy','🙂 Easy','😐 Neutral','🙁 Difficult','😢 Very difficult'];
  const colors = ['Crystal clear','Pale yellow','Deep yellow','Light orange','Brownish orange'];
  const urineEase = ['Relaxed','Rushed','Uncomfortable','Painful'];
  const local = () => window.RVALocalDay.current();
  const key = date => window.RVALocalDay.current(date).date;
  function node(tag, text) {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  }

  // Work with local calendar boundaries even on 23- and 25-hour days.
  function groups(day, counts, range) {
    const dates = [];
    const length = { Daily:7, Weekly:5, Monthly:6, Annual:2 }[range];
    const label = date => date.toLocaleDateString(undefined,{month:'short',day:'numeric'});
    let until = day;
    for (let i = 0; i < length; i++) {
      const date = new Date(day + 'T12:00:00');
      if (range === 'Daily') date.setDate(date.getDate() - i);
      if (range === 'Weekly') date.setDate(date.getDate() - (date.getDay()+6)%7 - 7*i);
      if (range === 'Monthly') date.setMonth(date.getMonth() - i, 1);
      if (range === 'Annual') date.setFullYear(date.getFullYear() - i, 0, 1);
      const start = key(date);
      const name = range === 'Annual' ? String(date.getFullYear()) :
        range === 'Monthly' ? date.toLocaleDateString(undefined,{month:'short',year:'numeric'}) :
        range === 'Weekly' ? label(date) + ' to ' + label(new Date(until + 'T12:00:00')) : label(date);
      const bucket = { name, bowel:0, urine:0 };
      for (const entry of counts) {
        if (entry.log_date < start || entry.log_date > until) continue;
        bucket.bowel += entry.bowel;
        bucket.urine += entry.urine;
      }
      dates.unshift(bucket);
      date.setDate(date.getDate()-1);
      until = key(date);
    }
    return dates;
  }

  function graph(root, day, counts, range) {
    const rows = groups(day, counts, range);
    const maximum = Math.max(1, ...rows.flatMap(row => [row.bowel,row.urine]));
    root.replaceChildren(...rows.map(row => {
      const line = node('li');
      line.append(node('span',row.name));
      for (const kind of ['bowel','urine']) {
        const label = kind === 'bowel' ? 'Bowel movements' : 'Urinations';
        const amount = node('span', String(row[kind]));
        amount.setAttribute('aria-label',label + ' ' + row[kind]);
        const bar = node('i');
        bar.style.width = (row[kind] / maximum * 100) + '%';
        amount.prepend(bar);
        line.append(amount);
      }
      return line;
    }));
  }

  const intakeFields = {
    health92:'Bowel consistency', health93:'Bowel movements per day', health94:'Time per movement',
    health95:'Pain or discomfort', health96:'Urgency or diarrhea', health97:'Bloating or heaviness',
    health98:'Urinations per day', health99:'Time before needing to urinate', health100:'Urine color, odor or bubbles',
  };
  const roadmapFields = {
    bowel_movement_frequency:'Bowel frequency', bristol_stool_types:'Common stool types', colon_symptoms:'Colon symptoms',
    colon_follow_up:'Other bowel concerns', urinary_symptoms:'Urinary symptoms', pale_yellow_urine:'Pale yellow urine',
    liver_bile_symptoms:'Liver and bile', lymphatic_symptoms:'Lymphatic system', overnight_recovery_symptoms:'Overnight recovery',
    reproductive_female_symptoms:'Reproductive symptoms', reproductive_male_symptoms:'Reproductive symptoms', lungs_symptoms:'Lung symptoms',
  };
  function showIntake(box, data) {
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
          <label>Diary date <input type="date" name="day" min="0001-01-01" max="9999-12-31" required></label>
          <button type="button" data-marker="today">Today</button>
        </div>
        <p data-marker="status" role="status"></p>
        <button type="button" data-marker="refresh" hidden>Refresh entries</button>
        <div class="marker-add" data-marker="add" hidden>
          <button type="button" data-marker="bowel"><span>💩 +1</span>Bowel movement</button>
          <button type="button" data-marker="urine"><span>🚽 +1</span>Urination</button>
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
      <section class="rvan-panel" data-marker="frequency" hidden>
        <div class="marker-actions">
          <h2>Frequency</h2>
          <select data-marker="range" aria-label="Frequency period">
            <option>Daily</option><option>Weekly</option><option>Monthly</option><option>Annual</option>
          </select>
        </div>
        <p class="marker-key"><span>Bowel movements</span><span>Urinations</span></p>
        <ol data-marker="chart"></ol>
        <small>Entries through the selected date. Zero means no entries were logged.</small>
        <p data-marker="meals"></p>
        <a data-marker="diary">See this day in Nutrition</a>
      </section>
      <section class="rvan-panel" data-marker="assessment" hidden>
        <div data-marker="score"></div>
        <p>This self-check is for coaching. It cannot diagnose a condition or confirm that a detox is safe.</p>
        <button type="button" class="primary" data-marker="start">Start check-in</button>
        <form data-marker="checkin" autocomplete="off" hidden></form>
      </section>
      <details class="rvan-panel"><summary>My intake questionnaire</summary>
        <div data-marker="intake"></div><a href="/member/intake/">Review intake</a>
      </details>`;
    root.replaceChildren(page);
    const el = name => page.querySelector('[data-marker="' + name + '"]');
    const picker = page.querySelector('[name=day]');
    const entry = el('entry'), checkin = el('checkin');
    const fields = entry.elements;
    const today = () => local().date;
    picker.value = initialDate || today();
    if (!picker.checkValidity()) picker.value = today();
    let day = picker.value, run = 0, data, busy = false, disposed = false;
    const current = token => !disposed && isCurrent() && token === run;
    const editing = () => !entry.hidden || !checkin.hidden;
    const ready = () => current(run) && data && !busy;
    const report = message => { el('status').textContent = message; };

    function lock() {
      picker.disabled = el('today').disabled = busy || editing();
      el('add').hidden = !ready() || editing();
      el('start').hidden = !ready() || editing();
      el('list').hidden = editing();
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
    async function loadMeals(token) {
      const box = el('meals');
      try {
        const { day: diary } = await rpc('get_my_client_nutrition',{ p_log_date:day, p_time_zone:local().zone });
        if (!current(token)) return;
        if (diary.date !== day) throw Error();
        const values = [];
        const totals = diary.totals;
        if (Number.isFinite(totals?.water_g)) values.push(totals.water_g + ' mL water');
        if (Number.isFinite(totals?.fiber_g)) values.push(totals.fiber_g + ' g fiber');
        box.textContent = values.length ? 'Logged that day · ' + values.join(' · ') : 'No water or fiber recorded for this day.';
      } catch {
        if (current(token)) box.textContent = 'Nutrition totals are unavailable.';
      }
    }

    function item(row) {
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
        if (!ready() || editing() || !window.confirm('Delete this entry from ' + day + '?')) return;
        void write(bowel ? 'delete_my_bowel_entry' : 'delete_my_urination',{ p_id:row.id },'Entry deleted.');
      };
      line.append(details,remove);
      return line;
    }
    function renderGraph() {
      if (ready()) graph(el('chart'),day,data.counts,el('range').value);
    }
    function close() {
      checkin.hidden = entry.hidden = true;
      checkin.replaceChildren();
      checkin.onsubmit = null;
      entry.reset();
      lock();
    }
    function reset() {
      data = null;
      close();
      el('list').replaceChildren();
      el('meals').replaceChildren();
      el('chart').replaceChildren();
      el('score').replaceChildren();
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
        if (response?.date !== day || !Array.isArray(response.items) || !Array.isArray(response.counts)) throw Error();
        data = response;
        const bowelCount = data.items.filter(row => row.kind === 'bowel').length;
        el('bowel').querySelector('span').textContent = '💩 +1 · ' + bowelCount + ' logged';
        el('urine').querySelector('span').textContent = '🚽 +1 · ' + (data.items.length-bowelCount) + ' logged';
        el('list').replaceChildren(...data.items.map(item));
        if (!data.items.length) el('list').append(node('p','No entries for this day.'));
        el('assessment').hidden = el('frequency').hidden = false;
        el('diary').href = '/member/nutrition/?date=' + day;
        el('start').textContent = data.checkin?.date === day ? 'Edit check-in' : 'Start check-in';
        window.RVADetoxCheckin.summary(el('score'),data.checkin);
        lock();
        renderGraph();
        report(message || '');
        void loadMeals(token);
      } catch {
        if (!current(token)) return;
        reset();
        report((message ? message + ' ' : '') + 'Unable to load your entries.');
        el('refresh').hidden = false;
      }
    }
    async function write(name,params,message) {
      if (!ready()) return;
      busy = true;
      lock();
      report('Saving…');
      try {
        if (!await rpc(name,params)) throw Error();
      } catch {
        if (!current(run)) return;
        busy = false;
        reset();
        report('Change unconfirmed. Refresh entries to check before trying again.');
        el('refresh').hidden = false;
        el('refresh').focus();
        return;
      }
      if (!current(run)) return;
      busy = false;
      await refresh(message);
    }

    function populate(select, values) {
      select.add(new Option('Choose one',''));
      values.forEach((value,i) => select.add(new Option(value,String(i+1))));
    }
    populate(fields.type,stool.map((label,i) => (i+1) + ' · ' + label));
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
    el('cancel').onclick = close;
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
        answers => write('save_my_detox_checkin',{p_date:day,p_answers:answers},'Check-in saved.'),close);
    };
    function navigate(value) {
      if (busy || editing()) return;
      picker.value = value;
      if (!picker.checkValidity()) { picker.value = day; return; }
      day = picker.value;
      void refresh();
    }
    picker.onchange = () => navigate(picker.value);
    el('today').onclick = () => navigate(today());
    function rollover(event) {
      if (day !== event.detail?.previousDate) return;
      if (busy || editing()) report('A new day has started. Your entry will stay on ' + day + '.');
      else navigate(today());
    }
    window.addEventListener('rva:local-day',rollover);
    void refresh();
    void loadIntake();
    return () => {
      disposed = true;
      run++;
      window.removeEventListener('rva:local-day',rollover);
      page.remove();
    };
  }

  window.RVADetox = { mount };
})();
