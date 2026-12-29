(() => {
  'use strict';
  const el = id => document.getElementById('score-' + id);
  const { records, starting, delta, signed, number, date } = window.RVAHealthScore;
  const config = window.RVA_ENV;
  let generation = 0;

  function lock(message) {
    generation++;
    el('content').hidden = true;
    for (const key of ['latest','change','caption','chart','rows','note','breakdown','context']) el(key).replaceChildren();
    delete el('breakdown').dataset.movement;
    el('access').hidden = false;
    el('status').textContent = message;
  }

  function chart(rows) {
    if (rows.length < 2) return;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox','0 0 320 124');
    // The table gives the same readings in text, including same-day scores.
    svg.setAttribute('aria-hidden','true');
    function draw(tag, props, text) {
      const item = document.createElementNS(svg.namespaceURI, tag);
      for (const [name, value] of Object.entries(props)) item.setAttribute(name, String(value));
      if (text) item.textContent = text;
      svg.append(item);
    }
    const first = Date.parse(rows.at(-1).at), last = Date.parse(rows[0].at);
    const bottom = Math.max(0, rows.reduce((n, r) => Math.min(n, Math.floor(r.score / 10) * 10), 100) - 10);
    const top = Math.min(100, rows.reduce((n, r) => Math.max(n, Math.ceil(r.score / 10) * 10), 0) + 10);
    const y = n => 10 + (top - n) * 84 / (top - bottom);
    const x = (row, i) => 34 + 276 * (last === first ? 1 - i / (rows.length - 1) : (Date.parse(row.at) - first) / (last - first));
    for (const level of [top, (bottom+top)/2, bottom]) {
      draw('text',{x:0,y:y(level)+4},String(level));
      draw('line',{x1:30,y1:y(level),x2:314,y2:y(level),stroke:'#416455'});
    }
    draw('polyline',{points:rows.map((r,i)=>[x(r,i),y(r.score)].join(',')).join(' '),
      stroke:'#e3c37c','stroke-width':2.5,'stroke-linejoin':'round',fill:'none'});
    rows.forEach((r,i) => {
      if (rows.length <= 50 || !i || i === rows.length - 1) {
        draw('circle',{cx:x(r,i),cy:y(r.score),r:i ? 3 : 5,fill:i ? '#faf6e9' : '#e3c37c',stroke:'#123f30'});
      }
    });
    draw('text',{x:30,y:117},date(rows.at(-1).at));
    draw('text',{x:314,y:117,'text-anchor':'end'},date(rows[0].at));
    el('chart').append(svg);
  }

  function history(rows, fallback, review) {
    el('history').hidden = !rows.length;
    if (!rows.length) {
      el('latest').textContent = fallback ? number.format(fallback.score) : 'No score yet';
      el('caption').textContent = fallback?.label || 'Your first score will appear here when it’s ready.';
      return;
    }
    el('latest').textContent = number.format(rows[0].score);
    el('caption').textContent = 'Latest recorded score · ' + date(rows[0].at);
    if (rows.length > 1) {
      const n = delta(rows[0].score,rows[1].score);
      el('change').textContent = !n ? 'No change' : signed(n) + (Math.abs(n) === 1 ? ' point' : ' points');
    }
    chart(rows);
    el('note').textContent = (review ? 'This TEST account shows changes in the daily score. ' : 'Dates follow the score record in UTC. ') +
      'Each change compares two scores. The records don’t say what caused the change.';
    const fragment = document.createDocumentFragment();
    rows.forEach(({ score, at }, i) => {
      const row = document.createElement('tr');
      row.dataset.score = score;
      const day = document.createElement('th');
      day.scope = 'row';
      day.textContent = date(at);
      if ([rows[i-1],rows[i+1]].some(r => r && date(r.at) === day.textContent)) {
        day.textContent += ' · ' + new Date(at).toISOString().slice(11,16);
      }
      const value = document.createElement('td'), change = document.createElement('td');
      value.textContent = number.format(score);
      if (rows[i+1]) {
        const n = delta(score, rows[i+1].score);
        change.textContent = signed(n);
        change.className = n > 0 ? 'gain' : n < 0 ? 'loss' : '';
      } else change.textContent = 'First';
      row.append(day, value, change);
      fragment.append(row);
    });
    el('rows').append(fragment);
  }

  // The diary provides context only. Never convert marker counts into points
  // on the Health Score or run a second copy of the calculation in the browser.
  function context(diary, day) {
    const root = el('context');
    const note = document.createElement('p');
    note.textContent = 'Your Detox score tracks how often you log. It doesn’t add or subtract Health Score points.';
    root.append(note);
    if (diary?.date !== day || !Array.isArray(diary.counts) || diary.counts.some(row =>
      !row?.log_date || ![row.bowel,row.urine].every(n => Number.isSafeInteger(n) && n >= 0))) {
      const link = document.createElement('a');
      link.href = '/member/detox/?date=' + day + '#frequency';
      link.textContent = 'View Detox history';
      root.append(link);
      return;
    }
    const history = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'Detox logging over the last four weeks';
    history.append(summary);
    const ago = n => new Date(Date.parse(day) - n * 86400000).toISOString().slice(0,10);
    for (let offset = 0; offset < 28; offset += 7) {
      const first = ago(offset+6), last = ago(offset);
      const events = new Set();
      for (const row of diary.counts) {
        if (row.log_date < first || row.log_date > last) continue;
        for (const key of ['bowel','urine']) if (row[key] > 0) events.add(row.log_date + key);
      }
      const link = document.createElement('a');
      link.href = '/member/detox/?date=' + last + '#frequency';
      link.textContent = 'Week ending ' + date(last) + ' · ' + events.size + '/14';
      history.append(link);
    }
    root.append(history);
  }

  const unavailable = 'We couldn’t load your score history. Reload this page to try again.';
  if (!config || !window.supabase) return lock(unavailable);
  const client = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
    auth: { persistSession:true, autoRefreshToken:true, detectSessionInUrl:true }
  });

  async function load() {
    lock('Checking your account…');
    const run = generation;
    const active = () => generation === run;
    try {
      const auth = await client.auth.getUser();
      if (!active()) return;
      const id = auth.data?.user?.id;
      if (!id || auth.error) return lock('Sign in to view your Health Score.');
      const paid = await client.rpc('member_paid_access_allowed');
      if (!active()) return;
      if (paid.error) throw paid.error;
      let contact, review;
      if (paid.data === true) {
        const result = await client.from('my_member_dashboard').select('contact_id').eq('user_id',id).maybeSingle();
        if (!active()) return;
        if (result.error || !result.data?.contact_id) throw Error('Member unavailable');
        contact = result.data.contact_id;
      } else {
        review = await window.RVAScoreReview?.(client);
        if (!active()) return;
        if (!review) return lock('Your Health Score is available with an active membership.');
      }
      const day = window.RVALocalDay.current().date;
      el('status').textContent = 'Loading your scores…';
      const data = async (name,args) => {
        try {
          const result = await client.rpc(name,args);
          return result.error ? null : result.data;
        } catch { return null; }
      };
      const movements = config.paymentMode === 'synthetic' && ['local','staging'].includes(config.environment)
        ? data('get_my_wave2_score_movement') : null;
      const diary = data('get_my_detox_markers', {p_date:day});
      const rows = review ? await review.records(client,day,active) : await records(client,contact,day,active);
      if (!active()) return;
      const fallback = rows.length ? null : await starting(client);
      if (!active()) return;
      history(rows, fallback, review);
      el('access').hidden = true;
      el('content').hidden = false;
      el('breakdown').textContent = 'Checking for a score breakdown…';
      const [movement, markers] = await Promise.all([movements,diary]);
      if (!active()) return;
      if (movements) window.RVAHealthMovement.render(el('breakdown'), movement);
      else el('breakdown').replaceChildren();
      context(markers,day);
    } catch {
      if (active()) lock(unavailable);
    }
  }

  client.auth.onAuthStateChange(event => {
    if (event === 'SIGNED_OUT') lock('You are signed out.');
    if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
      lock('Checking your account…');
      setTimeout(load,0);
    }
  });
  window.addEventListener('pagehide', () => lock('Checking your account…'));
  window.addEventListener('pageshow', e => { if (e.persisted) void load(); });
  window.addEventListener('rva:local-day',load);
  void load();
})();
