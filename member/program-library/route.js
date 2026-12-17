(() => {
  'use strict';

  const access = document.getElementById('client-section-access');
  const status = document.getElementById('client-section-status');
  const workspace = document.getElementById('client-section-workspace');
  const content = document.getElementById('client-section-content');
  const environment = window.RVA_ENV;
  if (!environment || !window.supabase) {
    status.textContent = 'Account configuration is unavailable. Reload the page to try again.';
    return;
  }

  const client = window.supabase.createClient(environment.supabaseUrl, environment.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });

  let revision = 0;
  let identity = null;

  function lock(message) {
    identity = null;
    content.replaceChildren();
    workspace.hidden = true;
    access.hidden = false;
    status.textContent = message;
  }

  async function read(name, args) {
    const result = await client.rpc(name, args);
    if (result.error) throw result.error;
    return result.data;
  }

  async function courseCatalog() {
    try {
      const catalog = await read('get_my_course_catalog');
      if (!Array.isArray(catalog?.enrolled)) throw Error('Courses unavailable');
      return catalog;
    } catch (error) {
      if (error?.code !== 'PGRST202') throw error;
      return { enrolled: await read('get_my_migration_courses'), available: [] };
    }
  }

  function loadView() {
    const today = new Date();
    const date = window.RVALocalDay?.current().date || [today.getFullYear(), today.getMonth() + 1, today.getDate()]
      .map(part => String(part).padStart(2, '0')).join('-');
    return Promise.allSettled([
      courseCatalog(),
      read('get_my_client_workouts', { p_date: date }),
    ]);
  }

  function node(tag, text, className) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (className) element.className = className;
    return element;
  }

  function titled(item) {
    return typeof item?.title === 'string' && item.title.trim();
  }

  function percent(course) {
    return Math.min(100, Math.max(0, Number(course.progress_percent) || 0));
  }

  function inProgress(course) {
    return course.status === 'active' && percent(course) < 100 &&
      (course.last_lesson_id || percent(course) > 0);
  }

  async function lessonsFor(course) {
    const detail = await read('get_my_migration_course', { p_enrollment_id: course.enrollment_id });
    if (!Array.isArray(detail?.lessons)) throw Error('Course unavailable');
    return detail.lessons.filter(lesson => lesson?.lesson_id && lesson.lesson_title);
  }

  function lessonUrl(course, lesson) {
    const params = new URLSearchParams({ enrollment: course.enrollment_id, lesson: lesson.lesson_id });
    return '/member/courses/lesson/?' + params;
  }

  function nextLesson(course, lessons) {
    const pending = lessons.filter(lesson => lesson.progress_status !== 'completed');
    return pending.find(lesson => lesson.lesson_id === course.last_lesson_id) ||
      pending.find(lesson => lesson.progress_status === 'in_progress') || pending[0];
  }

  function nextWorkout(plans, fitness) {
    if (!plans.length || !Array.isArray(fitness.workouts)) return null;
    // Match the activity shown by the Workouts page's For You view. A new
    // assignment alone isn't evidence the member has started that plan.
    const assigned = fitness.workouts.filter(row => row?.status === 'assigned');
    const next = assigned.find(row => row.scheduled_date >= fitness.today) || assigned[0];
    const plan = plans.find(item => item.id && item.id === next?.plan_id);
    if (!plan || !fitness.workouts.some(row => row?.plan_id === plan.id && row.status === 'completed')) return null;
    return { plan, next };
  }

  function renderResume(course, lessons, workout) {
    if (!course && !workout) return;
    const section = content.querySelector('#library-resume');
    const action = section.querySelector('a');
    const next = section.querySelector('.resume-next');
    const progress = section.querySelector('.resume-progress');
    content.querySelector('.library-eyebrow').textContent = 'Continue where you left off';
    section.querySelector('.library-type').textContent = course ? 'Course' : 'Workouts';
    section.querySelector('h3').textContent = course ? course.title : workout.plan.title;
    if (course) {
      const lesson = nextLesson(course, lessons);
      next.textContent = lesson ? lesson.lesson_title : 'Open My Courses to review your lessons.';
      progress.querySelector('progress').value = percent(course);
      progress.querySelector('span').textContent = percent(course) + '% complete';
      action.href = lesson ? lessonUrl(course, lesson) : '/member/courses/?view=mine';
      action.textContent = lesson ? 'Continue course' : 'Open My Courses';
    } else {
      next.textContent = workout.next.title;
      progress.hidden = true;
      action.href = '/member/workouts/';
      action.textContent = 'Open workouts';
    }
    section.hidden = false;
  }

  function courseCard(course, knownLessons, isCurrent) {
    const card = node('details');
    const summary = node('summary');
    const state = course.status === 'completed' || percent(course) === 100 ? 'Completed'
      : inProgress(course) ? percent(course) + '% complete' : 'Not started';
    summary.append(node('span', 'Course · ' + state, 'library-type'), node('strong', course.title),
      node('span', 'View lessons', 'library-link'));
    const body = node('div', '', 'library-lessons');
    card.append(summary, body);
    // Only fetch the rest of the library when the member opens a course.
    card.addEventListener('toggle', async () => {
      if (!card.open || !isCurrent() || body.querySelector('ul')) return;
      body.textContent = 'Loading lessons…';
      try {
        const lessons = knownLessons || await lessonsFor(course);
        if (!isCurrent()) return;
        if (!lessons.length) {
          body.textContent = 'There are no published lessons yet.';
          return;
        }
        const list = node('ul');
        for (const lesson of lessons) {
          const item = node('li');
          const link = node('a', lesson.lesson_title);
          link.href = lessonUrl(course, lesson);
          const state = lesson.progress_status === 'completed' ? 'Completed'
            : lesson.progress_status === 'in_progress' ? 'In progress' : 'Not started';
          link.append(node('span', state));
          item.append(link);
          list.append(item);
        }
        body.replaceChildren(list);
      } catch {
        if (isCurrent()) body.textContent = 'Lessons could not be loaded. Reopen this course to retry.';
      }
    });
    return card;
  }

  const dayLabel = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

  function workoutCard(plan, fitness) {
    const card = node('a');
    card.href = '/member/workouts/';
    card.append(node('span', 'Workouts · Assigned plan', 'library-type'), node('strong', plan.title));
    // This is already a civil date returned for the signed-in member's
    // device. Format it without applying a second time-zone conversion.
    const day = Date.parse(fitness.today + 'T00:00:00Z');
    if (plan.id && Number.isFinite(day) && Array.isArray(fitness.workouts)) {
      const scheduled = fitness.workouts.filter(row => row?.plan_id === plan.id &&
        row.scheduled_date === fitness.today && titled(row));
      const activity = scheduled.map(row => row.title + (row.status === 'completed' ? ' (complete)' : '')).join(', ');
      const line = node('time', dayLabel.format(day) + ' · ' + (activity || 'No workout scheduled'));
      line.dateTime = fitness.today;
      card.append(line);
    }
    card.append(node('span', 'Open workouts', 'library-link'));
    return card;
  }

  async function renderView([courseResponse, fitnessResponse], isCurrent) {
    const catalog = courseResponse.value;
    const offered = Array.isArray(catalog?.available) ? catalog.available.filter(titled) : [];
    const courses = Array.isArray(catalog?.enrolled) ? catalog.enrolled.filter(course =>
      titled(course) && course.enrollment_id && ['active', 'completed'].includes(course.status)) : null;
    const fitness = fitnessResponse.value;
    const plans = fitness?.available === true && Array.isArray(fitness.plans) ? fitness.plans.filter(titled) : null;

    // Follow My Courses: highest progress first, keeping catalog order for ties.
    const current = courses?.filter(inProgress).sort((a, b) => percent(b) - percent(a))[0];
    const lessons = current ? await lessonsFor(current).catch(() => null) : null;
    if (!isCurrent()) return;
    // An account change clears content in lock(). Keep the current member's
    // browse controls through the automatic midnight refresh.
    const selected = content.querySelector('.library-tools button[aria-pressed="true"]')?.value;
    const search = content.querySelector('input[type="search"]')?.value || '';
    content.replaceChildren(document.getElementById('library-view').content.cloneNode(true));
    renderResume(current, lessons || [], nextWorkout(plans || [], fitness));

    const filters = content.querySelectorAll('.library-tools button');
    const input = content.querySelector('input[type="search"]');
    const status = content.querySelector('.library-status');
    const list = content.querySelector('.library-list');
    const cards = [];
    function add(type, row, card) {
      const item = node('li', '', 'program-library-section');
      item.append(card);
      list.append(item);
      cards.push({ type, title: row.title.toLocaleLowerCase(), item });
    }
    for (const course of courses || []) {
      add('course', course, courseCard(course, course === current ? lessons : null, isCurrent));
    }
    for (const course of offered) {
      const card = node('a');
      card.href = '/member/courses/?view=library';
      card.append(node('span', 'Course · Ready to start', 'library-type'), node('strong', course.title),
        node('span', 'Enroll in Learn', 'library-link'));
      add('course', course, card);
    }
    for (const plan of plans || []) add('workout', plan, workoutCard(plan, fitness));

    let type = selected || 'all';
    input.value = search;
    function filter() {
      const query = input.value.trim().toLocaleLowerCase();
      let count = 0;
      for (const card of cards) {
        card.item.hidden = (type !== 'all' && card.type !== type) || !card.title.includes(query);
        if (!card.item.hidden) count++;
      }
      const messages = [];
      if (type !== 'workout' && !courses?.length && !offered.length) {
        messages.push(courses ? 'No courses are available to your account.' : 'Courses could not be loaded.');
      }
      if (type !== 'course' && !plans?.length) {
        messages.push(fitness?.available === false ? 'Your current access does not include Workouts.'
          : plans ? 'No fitness plans are assigned to your account.' : 'Fitness plans could not be loaded.');
      }
      if (!count && query && cards.some(card => type === 'all' || card.type === type)) {
        messages.unshift('No programs match your search.');
      }
      status.textContent = messages.join(' ');
    }
    for (const button of filters) {
      button.setAttribute('aria-pressed', String(button.value === type));
      button.addEventListener('click', () => {
        type = button.value;
        for (const other of filters) other.setAttribute('aria-pressed', String(button === other));
        filter();
      });
    }
    input.addEventListener('input', filter);
    filter();
  }

  window.addEventListener('rva:local-day', () => {
    void authorize();
  });

  async function authorize() {
    const run = ++revision;
    const isCurrent = () => run === revision;
    try {
      const { data, error } = await client.auth.getUser();
      if (!isCurrent()) return;
      const userId = data?.user?.id;
      if (!userId) {
        if (error && error.name !== 'AuthSessionMissingError' && ![400, 401, 403].includes(error.status)) {
          throw error;
        }
        lock('Sign in through your account to continue.');
        return;
      }
      if (identity !== userId) lock('Checking your account access…');
      const allowed = await read('member_paid_access_allowed');
      if (!isCurrent()) return;
      if (allowed !== true) {
        lock('Your account will show the remaining steps for member access.');
        return;
      }
      const view = await loadView();
      if (!isCurrent()) return;
      await renderView(view, isCurrent);
      if (!isCurrent()) return;
      identity = userId;
      access.hidden = true;
      workspace.hidden = false;
    } catch {
      if (isCurrent()) lock('This page could not be loaded. Reload the page to try again.');
    }
  }

  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      revision += 1;
      lock('You are signed out.');
    } else if (event !== 'INITIAL_SESSION' && session?.user?.id && session.user.id !== identity) {
      revision += 1;
      lock('Checking your account access…');
      setTimeout(authorize, 0);
    }
  });
  window.addEventListener('pagehide', event => {
    if (!event.persisted) return;
    revision += 1;
    lock('Checking your account access…');
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void authorize(); });
  void authorize();
})();
