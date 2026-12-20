(() => {
  'use strict';

  const title = document.getElementById('lesson-title');
  const status = document.getElementById('lesson-status');
  const player = document.getElementById('lesson-player');
  const account = document.getElementById('account');
  const checking = 'Checking your account access…';
  const unavailable = 'Lesson unavailable';
  const params = new URLSearchParams(location.search);
  const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
  const enrollment = params.get('enrollment');
  const lesson = params.get('lesson');
  let generation = 0;
  let identity;
  let active = true;

  function clear(message) {
    generation++;
    identity = undefined;
    player.replaceChildren();
    title.textContent = 'Learn';
    status.textContent = message;
    account.hidden = false;
  }

  function approvedEmbed(value) {
    if (typeof value !== 'string' || !/^https:\/\/iframe\.mediadelivery\.net\/embed\/[1-9]\d*\/[\da-f-]{36}(?:\?[^#\s]*)?$/i.test(value)) return false;
    return uuid.test(new URL(value).pathname.split('/').pop());
  }

  if (!uuid.test(enrollment) || !uuid.test(lesson) ||
      params.getAll('enrollment').length !== 1 || params.getAll('lesson').length !== 1) {
    return clear(unavailable);
  }
  const env = window.RVA_ENV;
  if (env?.environment !== 'staging' || env.supabaseUrl !== 'https://bvooallokgfktssadsrv.supabase.co' ||
      !window.supabase?.createClient) {
    return clear('Course access is unavailable. Reload the page to try again.');
  }
  const client = window.supabase.createClient(env.supabaseUrl, env.supabaseKey, {
    auth: {persistSession:true, autoRefreshToken:true, detectSessionInUrl:false}
  });

  async function authorize() {
    if (!active) return;
    const current = ++generation;
    try {
      const auth = await client.auth.getUser();
      if (current !== generation) return;
      const user = auth.data?.user?.id;
      if (auth.error || !uuid.test(user)) return clear('Sign in through your account to view your courses.');
      if (identity && identity !== user) return clear(unavailable);
      identity = user;
      const access = await client.rpc('member_paid_access_allowed');
      if (current !== generation) return;
      if (access.error || access.data !== true) return clear('Course access is available after your membership is active.');
      const enrollmentAccess = await client.from('my_courses').select('enrollment_id,status')
        .eq('enrollment_id',enrollment).maybeSingle();
      if (current !== generation) return;
      if (enrollmentAccess.error || enrollmentAccess.data?.enrollment_id !== enrollment ||
          !['active','completed'].includes(enrollmentAccess.data.status)) return clear(unavailable);
      const {data:row, error} = await client.from('my_course_lessons')
        .select('user_id,enrollment_id,lesson_id,lesson_title,media_url')
        .eq('user_id',user).eq('enrollment_id',enrollment).eq('lesson_id',lesson).maybeSingle();
      if (current !== generation) return;
      if (error || row?.user_id !== user || row.enrollment_id !== enrollment ||
          row.lesson_id !== lesson || !approvedEmbed(row.media_url)) return clear(unavailable);
      title.textContent = row.lesson_title || 'Learn';
      status.textContent = '';
      account.hidden = true;
      if (player.firstElementChild?.src === row.media_url) return;
      const frame = document.createElement('iframe');
      frame.title = title.textContent;
      frame.referrerPolicy = 'strict-origin';
      frame.allow = 'fullscreen; picture-in-picture; encrypted-media';
      frame.allowFullscreen = true;
      frame.src = row.media_url;
      player.replaceChildren(frame);
    } catch {
      if (current === generation) clear(unavailable);
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') return clear('You are signed out.');
    if (identity && session?.user?.id !== identity) {
      clear(checking);
      setTimeout(authorize, 0);
    }
  });
  window.addEventListener('pagehide', () => { active = false; clear(checking); });
  window.addEventListener('pageshow', event => {
    if (event.persisted) { active = true; void authorize(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void authorize();
  });
  void authorize();
})();
