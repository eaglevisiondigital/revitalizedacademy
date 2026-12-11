(() => {
  'use strict';

  const byId = id => document.getElementById(id);
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const button = (label, handler) => {
    const control = element('button', label);
    control.type = 'button';
    control.addEventListener('click', handler);
    return control;
  };
  const brandThumbnail = '/member/courses/academy-thumbnail.webp';
  const academyCoursePhotos = new Map([
    ['holistic clarity', {
      published: '/member/courses/holistic-clarity-justyn-elle.png',
      small: '/member/courses/holistic-clarity-thumbnail.webp',
      original: '/assets/images/justyn-elle-approved-untouched.png',
    }],
  ]);

  function chevron() {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('rva-client-chevron');
    const path = document.createElementNS(namespace, 'path');
    path.setAttribute('d', 'm9 6 6 6-6 6');
    svg.append(path);
    return svg;
  }

  function verifiedCoursePhoto(courseName, thumbnail) {
    const source = academyCoursePhotos.get(courseName);
    if (!source) return null;
    // Course metadata has no photography approval field. Only render a recorded source.
    if (thumbnail === source.original || thumbnail === location.origin + source.original) return source.original;
    return source.published;
  }

  function coursePhoto(source, className) {
    const image = element('img', null, className);
    const fallback = source || brandThumbnail;
    image.alt = '';
    image.decoding = 'async';
    image.src = fallback;
    image.addEventListener('error', () => {
      if (image.dataset.source === 'video') {
        image.dataset.source = 'course';
        image.src = fallback;
      } else if (image.getAttribute('src') !== brandThumbnail) {
        image.src = brandThumbnail;
      }
    });
    return image;
  }

  async function videoThumbnails(client, enrollment) {
    const { data } = await client.auth.getSession();
    if (!data.session?.access_token) return {};
    const response = await fetch('/.netlify/functions/course-playback', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + data.session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enrollment, purpose: 'thumbnails' }),
      cache: 'no-store'
    });
    return response.ok ? (await response.json()).images : {};
  }

  async function result(query) {
    const response = await query;
    if (response.error) throw response.error;
    return response.data;
  }

  function status(target, message) {
    const text = element('p', message);
    text.setAttribute('role', 'status');
    target.replaceChildren(text);
  }

  function progressValue(course) {
    return Math.max(0, Math.min(100, Number(course.progress_percent) || 0));
  }

  function hasStudyActivity(course) {
    return Boolean(course.last_lesson_id) || progressValue(course) > 0 || course.status === 'completed';
  }

  function mount(container, client, isCurrent) {
    const region = element('div', null, 'rva-client-courses');
    const switcher = element('div', null, 'rva-course-switcher');
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', 'Course view');
    const library = button('Library', () => showView('library'));
    const myCourses = button('My Courses', () => showView('mine'));
    switcher.append(library, myCourses);
    const listing = element('div', null, 'rva-course-list');
    const dialog = element('dialog', null, 'rva-course-dialog');
    dialog.setAttribute('aria-labelledby', 'rva-client-course-title');
    const header = element('header', null, 'rva-course-header');
    const title = element('h2');
    title.id = 'rva-client-course-title';
    const description = element('p');
    const progress = element('progress');
    progress.max = 100;
    progress.setAttribute('aria-label', 'Course progress');
    const progressLabel = element('span');
    const overview = element('div', null, 'rva-course-overview');
    header.append(title, button('Close course', () => dialog.close()), description, progress, progressLabel);
    dialog.append(header, overview);
    region.append(switcher, listing, dialog);
    container.replaceChildren(region);

    let courses = [];
    let thumbnails = new Map();
    let view = new URLSearchParams(location.search).get('view') === 'mine' ? 'mine' : 'library';
    let listingReady = false;
    let request = 0;
    let detailRun = 0;
    let courseButton;

    dialog.addEventListener('close', () => {
      detailRun += 1;
      overview.replaceChildren();
      courseButton?.focus();
    });

    function showView(value) {
      view = value;
      library.setAttribute('aria-pressed', String(view === 'library'));
      myCourses.setAttribute('aria-pressed', String(view === 'mine'));
      if (listingReady) renderListing();
    }

    function showProgress(value) {
      progress.value = value;
      progressLabel.textContent = value + '% complete';
    }

    async function selectCourse(course, control) {
      const version = ++detailRun;
      courseButton = control;
      title.textContent = course.title;
      description.textContent = course.description || '';
      description.hidden = !course.description;
      showProgress(progressValue(course));
      status(overview, 'Loading lessons…');
      if (!dialog.open) dialog.showModal();
      try {
        const detail = await result(client.rpc('get_my_migration_course', { p_enrollment_id: course.enrollment_id }));
        if (!isCurrent() || version !== detailRun || !dialog.open) return;
        if (!detail) {
          status(overview, 'This course is no longer available.');
          return;
        }
        showProgress(progressValue(detail));
        if (!detail.lessons?.length) {
          status(overview, 'There are no published lessons in this course yet.');
          return;
        }
        overview.replaceChildren();
        const modules = new Map();
        const videoImages = new Map();
        const photo = academyCoursePhotos.get(course.title.trim().toLowerCase())?.small;
        for (const lesson of detail.lessons) {
          if (!modules.has(lesson.module_id)) {
            const module = element('section', null, 'rva-course-module');
            const list = element('ul');
            module.append(element('h3', lesson.module_title), list);
            modules.set(lesson.module_id, list);
            overview.append(module);
          }
          const row = element('li', null, 'rva-course-lesson-row');
          const states = { completed: 'Completed', in_progress: 'In progress' };
          const link = element('a', null, 'rva-course-lesson-link');
          const image = coursePhoto(photo, 'rva-course-lesson-thumbnail');
          image.loading = 'lazy';
          link.append(image, element('span', lesson.lesson_title, 'rva-course-lesson-name'));
          if (lesson.bunny_video_id) videoImages.set(lesson.lesson_id, { image, id: lesson.bunny_video_id.toLowerCase() });
          const params = new URLSearchParams({ enrollment: course.enrollment_id, lesson: lesson.lesson_id });
          link.href = '/member/courses/lesson/?' + params;
          row.append(link, element('span', states[lesson.progress_status] || 'Not started', 'rva-course-lesson-state'));
          modules.get(lesson.module_id).append(row);
        }
        if (videoImages.size) {
          const signed = await videoThumbnails(client, course.enrollment_id).catch(() => ({}));
          if (!isCurrent() || version !== detailRun || !dialog.open) return;
          for (const [lessonId, { image, id }] of videoImages) {
            const source = signed?.[lessonId];
            const expected = 'https://vz-f19810ae-101.b-cdn.net/' + id + '/thumbnail.jpg?';
            if (typeof source !== 'string' || !source.startsWith(expected)) continue;
            image.referrerPolicy = 'strict-origin-when-cross-origin';
            image.loading = 'eager';
            image.dataset.source = 'video';
            image.src = source;
          }
        }
      } catch {
        if (isCurrent() && version === detailRun && dialog.open) {
          status(overview, 'Lessons could not be loaded.');
          overview.append(button('Try again', () => selectCourse(course, control)));
        }
      }
    }

    function courseEntry(course, featured = false) {
      const entry = element('article', null, featured ? 'rva-course-featured' : 'rva-course-row');
      const body = element('div', null, 'rva-course-entry-copy');
      const name = course.title.trim().toLowerCase();
      const photoSource = verifiedCoursePhoto(name, thumbnails.get(course.course_id));
      body.append(element('h3', course.title));
      const subtitle = name === 'holistic clarity' ? 'Start your transformation today.' : course.description;
      if (featured && subtitle) body.append(element('p', subtitle));
      const percent = progressValue(course);
      const label = 'Open course overview: ' + course.title;
      const control = button(label, () => selectCourse(course, control));
      control.setAttribute('aria-label', label);
      if (featured) {
        const meter = element('progress', null, 'rva-course-list-progress');
        meter.max = 100;
        meter.value = percent;
        meter.setAttribute('aria-label', course.title + ' progress');
        const featuredProgress = element('div', null, 'rva-course-entry-progress');
        featuredProgress.append(element('span', percent + '% Complete', 'rva-course-progress-copy'), meter);
        control.classList.add('rva-course-featured-control');
        entry.append(coursePhoto(photoSource, 'rva-course-featured-photo'));
        entry.append(body, featuredProgress, control);
      } else {
        if (hasStudyActivity(course)) body.append(element('span', percent + '%', 'rva-course-progress-copy'));
        else if (view === 'mine') body.append(element('span', '0% · Not started', 'rva-course-progress-copy'));
        else if (course.estimated_minutes > 0) body.append(element('span', course.estimated_minutes + ' min', 'rva-course-progress-copy'));
        control.replaceChildren(element('span', label, 'rva-client-visually-hidden'), chevron());
        control.classList.add('rva-course-chevron-control');
        entry.append(coursePhoto(photoSource, 'rva-course-card-photo'));
        entry.append(body, control);
      }
      return entry;
    }

    function appendCourseRows(heading, rows, railEmptyMessage = '') {
      if (!rows.length && !railEmptyMessage) return;
      const group = element('section', null, railEmptyMessage ? 'rva-course-card rva-course-continue' : 'rva-course-card');
      if (railEmptyMessage && rows.length === 3) group.classList.add('rva-course-continue-full');
      const titleRow = element('header', null, 'rva-course-card-header');
      titleRow.append(element('h2', heading));
      if (railEmptyMessage) {
        const all = button('See All', () => {
          showView('mine');
          myCourses.focus();
        });
        all.setAttribute('aria-label', 'See all my courses');
        titleRow.append(all);
      }
      group.append(titleRow);
      for (const course of rows) group.append(courseEntry(course));
      if (railEmptyMessage && !rows.length) group.append(element('p', railEmptyMessage, 'rva-course-rail-empty'));
      listing.append(group);
    }

    function renderListing() {
      listing.replaceChildren();
      if (!courses.length) {
        status(listing, 'No courses are available for your account.');
        return;
      }
      const started = courses.filter(hasStudyActivity);
      const inProgress = started.filter(course => course.status !== 'completed')
        .sort((first, second) => progressValue(second) - progressValue(first));
      if (view === 'mine') {
        appendCourseRows('Continue Learning', inProgress);
        appendCourseRows('Completed', started.filter(course => course.status === 'completed'));
        appendCourseRows('Available Courses', courses.filter(course => !hasStudyActivity(course)));
        return;
      }
      const featured = inProgress[0] || courses[0];
      listing.append(courseEntry(featured, true));
      const continuing = inProgress.filter(course => course !== featured).slice(0, 3);
      appendCourseRows('Continue Learning', continuing, inProgress.length
        ? 'No other courses are in progress.'
        : 'Courses appear here after you start them.');
      appendCourseRows('Available Courses', courses.filter(course => course !== featured && !continuing.includes(course)));
    }

    async function load() {
      const version = ++request;
      status(listing, 'Loading courses…');
      try {
        const data = await result(client.rpc('get_my_migration_courses'));
        if (!isCurrent() || version !== request) return;
        courses = data || [];
        const rows = courses.length ? await result(client.rpc('get_my_migration_course_thumbnails')).catch(() => []) : [];
        if (!isCurrent() || version !== request) return;
        thumbnails = new Map(rows.map(row => [row.course_id, row.thumbnail_url]));
        listingReady = true;
        renderListing();
      } catch {
        if (isCurrent() && version === request) {
          status(listing, 'Courses could not be loaded.');
          listing.append(button('Try again', load));
        }
      }
    }

    showView(view);
    void load();
    return () => {
      if (dialog.open) dialog.close();
      region.remove();
    };
  }

  const workspace = byId('course-workspace');
  const accessPanel = byId('course-access');
  const accessStatus = byId('course-access-status');
  if (!window.RVA_ENV || !window.supabase) {
    accessStatus.textContent = 'Course access is unavailable. Reload the page to try again.';
    return;
  }

  const client = window.supabase.createClient(window.RVA_ENV.supabaseUrl, window.RVA_ENV.supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const sections = byId('member-sections');
  const search = byId('section-search');
  const sectionSearch = byId('member-search');
  const back = workspace.querySelector('.rva-client-back');
  const dock = workspace.querySelector('[data-rva-dock]');
  let userId;
  let checkingUserId;
  let accessMode;
  let validateRun = 0;
  let mountRun = 0;
  let dispose;

  function clear(message) {
    mountRun += 1;
    userId = undefined;
    checkingUserId = undefined;
    accessMode = undefined;
    dispose?.();
    dispose = undefined;
    if (sections.open) sections.close();
    workspace.hidden = true;
    accessPanel.hidden = false;
    accessStatus.textContent = message;
  }

  async function authorize() {
    const run = ++validateRun;
    try {
      const auth = await client.auth.getUser();
      if (run !== validateRun) return;
      const identity = auth.data?.user?.id;
      if (!identity) {
        clear('Sign in through your account to view your courses.');
        return;
      }
      if (userId && userId !== identity) clear('Checking your account access…');
      checkingUserId = identity;
      const fullAccess = await result(client.rpc('member_paid_access_allowed')) === true;
      if (run !== validateRun) return;
      const courseTrial = !fullAccess && await result(client.rpc('member_course_trial_ready')).catch(() => false) === true;
      if (run !== validateRun) return;
      if (!fullAccess && !courseTrial) {
        clear('Course access is available after your membership is active.');
        return;
      }
      const nextMode = courseTrial ? 'course-trial' : 'full';
      if (userId === identity && accessMode === nextMode) return;
      dispose?.();
      if (sections.open) sections.close();
      userId = identity;
      accessMode = nextMode;
      back.href = courseTrial ? '/member/' : '/member/app/';
      back.setAttribute('aria-label', courseTrial ? 'Back to your account' : 'Back to Home');
      sectionSearch.hidden = courseTrial;
      dock.hidden = courseTrial;
      accessPanel.hidden = true;
      workspace.hidden = false;
      const activeMount = ++mountRun;
      dispose = mount(byId('course-catalog'), client, () => mountRun === activeMount);
    } catch {
      if (run === validateRun) clear('Course access could not be checked. Reload the page to try again.');
    }
  }

  sectionSearch.addEventListener('click', () => { sections.showModal(); search.focus(); });
  search.addEventListener('input', () => {
    let visible = false;
    for (const link of byId('section-links').children) {
      link.hidden = !link.textContent.toLowerCase().includes(search.value.trim().toLowerCase());
      visible ||= !link.hidden;
    }
    byId('section-empty').hidden = visible;
  });
  byId('course-sign-out').addEventListener('click', async () => {
    validateRun += 1;
    clear('Signing out…');
    try {
      await result(client.auth.signOut({ scope: 'local' }));
      location.replace('/member/');
    } catch {
      clear('Sign-out could not be completed. Close this tab and try again.');
    }
  });
  client.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      validateRun += 1;
      clear('You are signed out.');
    } else if ((checkingUserId || userId) && session?.user?.id && session.user.id !== (checkingUserId || userId)) {
      validateRun += 1;
      clear('Checking your account access…');
      setTimeout(authorize, 0);
    }
  });
  window.addEventListener('pagehide', event => {
    if (event.persisted) {
      validateRun += 1;
      clear('Checking your account access…');
    }
  });
  window.addEventListener('pageshow', event => { if (event.persisted) void authorize(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void authorize();
  });
  void authorize();
})();
