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
  const academyCoursePhotos = new Map([
    ['holistic clarity', {
      published: '/member/courses/holistic-clarity-justyn-elle.png',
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
    image.src = source;
    image.alt = '';
    image.decoding = 'async';
    image.addEventListener('error', () => image.remove(), { once: true });
    return image;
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

  function articleDate(iso) {
    const time = element('time', new Date(iso).toLocaleDateString(undefined, { dateStyle: 'long' }));
    time.dateTime = iso;
    return time;
  }

  const pageSize = 10;
  async function showArticles(panel, client, current, id, offset = 0, size = pageSize) {
    const feed = '/member/courses/?view=articles';
    const back = element('a', '← All articles');
    back.href = feed;
    const loading = element('p', id ? 'Opening article…' : 'Loading articles…');
    loading.setAttribute('role', 'status');
    panel.append(loading);
    try {
      if (id) {
        if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) {
          panel.replaceChildren(back, element('p','This article is unavailable.'));
          return;
        }
        const article = await result(client.from('learning_articles')
          .select('title,description,body,published_at').eq('status','published').eq('id',id).maybeSingle());
        if (!current()) return;
        if (!article) {
          panel.replaceChildren(back, element('p','This article is unavailable.'));
          return;
        }
        const story = element('article', null, 'rva-article-story');
        story.append(articleDate(article.published_at), element('h2', article.title));
        if (article.description) story.append(element('p', article.description, 'rva-article-summary'));
        story.append(element('div', article.body, 'rva-article-text'));
        panel.replaceChildren(back, story);
        return;
      }

      const rows = await result(client.from('learning_articles')
        .select('id,title,description,published_at').eq('status','published')
        .order('published_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+size));
      if (!current()) return;
      if (!offset) panel.replaceChildren(element('h2','Latest articles'));
      else loading.remove();
      if (!offset && !rows.length) {
        status(panel,'No articles have been published yet.');
        return;
      }
      for (const article of rows.slice(0,size)) {
        const card = element('article', null, 'rva-article-card');
        const heading = element('h3');
        const link = element('a', article.title);
        link.href = feed+'&article='+encodeURIComponent(article.id);
        heading.append(link);
        card.append(articleDate(article.published_at), heading);
        if (article.description) card.append(element('p', article.description));
        card.append(chevron());
        panel.append(card);
      }
      if (rows.length>size) {
        const more = button('More articles', async () => {
          more.remove();
          const count = panel.querySelectorAll('h3 a').length;
          await showArticles(panel, client, current, null, offset+size);
          if (current()) (panel.querySelectorAll('h3 a')[count] || panel.querySelector('button'))?.focus();
        });
        panel.append(more);
      }
    } catch {
      if (!current()) return;
      if (!offset) panel.replaceChildren(loading);
      loading.textContent = 'Articles could not be loaded.';
      const again = button('Try again', () => {
        loading.remove();
        again.remove();
        void showArticles(panel, client, current, id, offset, size);
      });
      panel.append(again);
    }
  }

  async function showCoachContent(panel, client, current, offset = 0) {
    const loading = element('p', 'Loading posts and articles…');
    loading.setAttribute('role', 'status');
    panel.append(loading);
    try {
      const rows = await result(client.from('my_coach_content')
        .select('id,tagged_at,article_id,title,description,post_body')
        .order('tagged_at', {ascending:false}).order('id', {ascending:false})
        .range(offset, offset + pageSize));
      if (!current()) return;
      loading.remove();
      if (!rows.length && !offset) {
        panel.append(element('p', 'Your coach hasn’t tagged you in any posts or articles yet.'));
      }
      let first;
      for (const row of rows.slice(0, pageSize)) {
        const card = element('article', null, 'rva-article-card');
        const meta = element('div', row.article_id ? 'Article · ' : 'Post · ', 'coach-tag-info');
        meta.append(articleDate(row.tagged_at));
        card.append(meta);
        if (row.article_id) {
          const heading = element('h3');
          const link = element('a', row.title);
          link.href = '/member/courses/?view=articles&article=' + encodeURIComponent(row.article_id);
          heading.append(link);
          card.append(heading);
          if (row.description) card.append(element('p', row.description));
          card.append(chevron());
        } else {
          if (row.title) card.append(element('h3', row.title));
          card.append(element('div', row.post_body, 'coach-post-body'));
        }
        first ||= card;
        panel.append(card);
      }
      if (offset && first) {
        first.tabIndex = -1;
        first.focus();
      }
      if (rows.length > pageSize) {
        const more = button('More from your coach', () => {
          more.remove();
          void showCoachContent(panel, client, current, offset + pageSize);
        });
        panel.append(more);
      }
    } catch {
      if (!current()) return;
      loading.textContent = 'Could not load posts and articles from your coach.';
      const retry = button('Retry posts and articles', () => {
        loading.remove();
        retry.remove();
        void showCoachContent(panel, client, current, offset);
      });
      panel.append(retry);
    }
  }

  async function showResources(panel, client, current, detox = false) {
    status(panel, 'Loading resources…');
    try {
      const fields = 'title,description,resource_url,category';
      const assigned = await result(client.from('my_resources')
        .select(detox ? fields + ',tags' : fields).order('title'));
      if (!current()) return;
      const rows = detox ? assigned.filter(row =>
        [row.category, row.title, ...(Array.isArray(row.tags) ? row.tags : [])]
          .some(label => typeof label === 'string' && /\bdetox(?:ification)?\b/i.test(label))) : assigned;
      panel.replaceChildren(element('h2',detox ? 'Detox guides' : 'Your resources'));
      if (!rows.length) panel.append(element('p', detox ? 'You have no assigned detox guides.'
        : 'Guides and resources assigned to you will appear here.'));
      for (const row of rows) {
        const card = element('article', null, 'rva-article-card');
        if (row.category) card.append(element('small', row.category));
        card.append(element('h3',row.title));
        if (row.description) card.append(element('p',row.description));
        if (row.resource_url.startsWith('resource-file:')) {
          const download = button('Download file', async () => {
            download.disabled = true;
            try {
              const file = row.resource_url.slice('resource-file:'.length);
              const data = await result(client.storage.from('learning-resources')
                .createSignedUrl(file, 60, {download:true}));
              if (!current()) return;
              const link = element('a');
              link.href = data.signedUrl;
              link.rel = 'noreferrer';
              link.click();
              download.textContent = 'Download file';
            } catch { download.textContent = 'Retry download'; }
            finally { download.disabled = false; }
          });
          card.append(download);
        } else if (/^https?:\/\//i.test(row.resource_url)) {
          const link = element('a','Open resource');
          link.href = row.resource_url;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          card.append(link);
        } else card.append(element('p','Resource unavailable.'));
        panel.append(card);
      }
    } catch {
      if (!current()) return;
      status(panel,'Resources could not be loaded.');
      panel.append(button('Try again', () => showResources(panel,client,current,detox)));
    }
  }

  function mount(container, client, isCurrent, fullAccess) {
    const region = element('div', null, 'rva-client-courses');
    if (fullAccess && new URLSearchParams(location.search).get('view') === 'detox') {
      const log = element('a', 'Open bowel log');
      log.href = '/member/progress/?section=program&action=bowel';
      const guides = element('section', null, 'rva-article-feed rva-course-card');
      guides.setAttribute('aria-label', 'Detox guides');
      region.append(log, guides);
      container.replaceChildren(region);
      let run = 0;
      function refreshFeed() {
        const active = ++run;
        void showResources(guides, client, () => isCurrent() && active === run, true);
      }
      refreshFeed();
      return { refreshFeed, dispose() { run++; region.remove(); } };
    }
    const switcher = element('div', null, 'rva-course-switcher');
    switcher.setAttribute('role', 'group');
    switcher.setAttribute('aria-label', 'Learn view');
    const library = button('Library', () => showView('library'));
    const myCourses = button('My Courses', () => showView('mine'));
    switcher.append(library, myCourses);
    const articles = button('Articles', () => showView('articles'));
    const resources = button('Core Content', () => showView('resources'));
    if (fullAccess) switcher.append(articles, resources);
    const reading = element('section', null, 'rva-article-feed rva-course-card');
    reading.setAttribute('aria-label','Articles');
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
    region.append(switcher, listing, reading, dialog);
    container.replaceChildren(region);

    let courses = [];
    let thumbnails = new Map();
    const params = new URLSearchParams(location.search);
    let view = params.get('view') === 'mine' ? 'mine' : 'library';
    if (fullAccess && params.get('view')==='articles') view='articles';
    if (fullAccess && params.get('view')==='resources') view='resources';
    let articleRun = 0;
    let listingReady = false;
    let request = 0;
    let detailRun = 0;
    let courseButton;

    dialog.addEventListener('close', () => {
      detailRun += 1;
      overview.replaceChildren();
      courseButton?.focus();
    });

    function showView(value, articleId = null) {
      view = value;
      const run = ++articleRun;
      reading.hidden = view!=='articles' && view!=='resources';
      reading.setAttribute('aria-label',view==='resources'?'Core Content':'Articles');
      listing.hidden = !reading.hidden;
      reading.replaceChildren();
      articles.setAttribute('aria-pressed', String(view === 'articles'));
      resources.setAttribute('aria-pressed', String(view === 'resources'));
      library.setAttribute('aria-pressed', String(view === 'library'));
      myCourses.setAttribute('aria-pressed', String(view === 'mine'));
      if (fullAccess) {
        const url = new URL(location.href);
        url.searchParams.set('view',view);
        if (!articleId) url.searchParams.delete('article');
        history.replaceState(history.state,'',url);
      }
      if (view==='resources') {
        const current = () => isCurrent() && run === articleRun;
        const feed = element('section');
        feed.id = 'coach-content-feed';
        feed.append(element('h2', 'From your coach'));
        const guides = element('section');
        reading.append(feed, guides);
        void showCoachContent(feed, client, current);
        void showResources(guides, client, current);
      } else if (view==='articles') {
        if (!articleId) reading.append(element('h2','Latest articles'));
        void showArticles(reading, client, () => isCurrent() && run===articleRun, articleId);
      } else if (listingReady) renderListing();
      else if (!request) void load();
    }

    function showProgress(value) {
      progress.value = value;
      progressLabel.textContent = value + '% complete';
    }

    // The isolated staging schema exposes caller-scoped course views.
    // Require full membership, and never fall back on an access error.
    const stagingViews = fullAccess && window.RVA_ENV.environment==='staging' &&
      window.RVA_ENV.supabaseUrl==='https://bvooallokgfktssadsrv.supabase.co';
    async function readCourse(course) {
      if (!stagingViews) return result(client.rpc('get_my_migration_course', { p_enrollment_id: course.enrollment_id }));
      const lessons = await result(client.from('my_course_lessons')
        .select('lesson_id,lesson_title,module_id,module_title,progress_status')
        .eq('enrollment_id',course.enrollment_id).order('module_order').order('lesson_order'));
      return {...course,lessons};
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
        const detail = await readCourse(course);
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
          const link = element('a', lesson.lesson_title);
          const params = new URLSearchParams({ enrollment: course.enrollment_id, lesson: lesson.lesson_id });
          link.href = '/member/courses/lesson/?' + params;
          row.append(link, element('span', states[lesson.progress_status] || 'Not started'));
          modules.get(lesson.module_id).append(row);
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
        if (photoSource) entry.append(coursePhoto(photoSource, 'rva-course-featured-photo'));
        entry.append(body, featuredProgress, control);
      } else {
        if (hasStudyActivity(course)) body.append(element('span', percent + '%', 'rva-course-progress-copy'));
        else if (view === 'mine') body.append(element('span', '0% · Not started', 'rva-course-progress-copy'));
        else if (course.estimated_minutes > 0) body.append(element('span', course.estimated_minutes + ' min', 'rva-course-progress-copy'));
        control.replaceChildren(element('span', label, 'rva-client-visually-hidden'), chevron());
        control.classList.add('rva-course-chevron-control');
        if (photoSource) entry.append(coursePhoto(photoSource, 'rva-course-card-photo'));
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
        const data = stagingViews
          ? await result(client.from('my_courses').select('course_id,enrollment_id,title,description,status,progress_percent,last_lesson_id,estimated_minutes,thumbnail_url').in('status',['active','completed']))
          : await result(client.rpc('get_my_migration_courses'));
        if (!isCurrent() || version !== request) return;
        courses = data || [];
        const rows = stagingViews ? courses : courses.length ? await result(client.rpc('get_my_migration_course_thumbnails')).catch(() => []) : [];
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

    showView(view, params.get('article'));
    return {
      refreshFeed() {
        // A publisher may have changed the list while this tab was in the background.
        if (view === 'resources') return showView(view);
        if (view !== 'articles' || new URLSearchParams(location.search).get('article')) return;
        const run = ++articleRun;
        const count = reading.querySelectorAll('.rva-article-card').length;
        const size = pageSize * Math.max(1, Math.ceil(count / pageSize));
        void showArticles(reading, client, () => isCurrent() && run === articleRun, null, 0, size);
      },
      dispose() {
        if (dialog.open) dialog.close();
        region.remove();
      },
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
  let catalog;

  function clear(message) {
    mountRun += 1;
    userId = undefined;
    checkingUserId = undefined;
    accessMode = undefined;
    catalog?.dispose();
    catalog = undefined;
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
      if (userId === identity && accessMode === nextMode) {
        catalog.refreshFeed();
        return;
      }
      catalog?.dispose();
      if (sections.open) sections.close();
      userId = identity;
      accessMode = nextMode;
      const detox = fullAccess && new URLSearchParams(location.search).get('view') === 'detox';
      const heading = detox ? 'Detox' : 'Learn';
      workspace.querySelector('h1').textContent = heading;
      document.title = heading + ' | ReVitalized Academy';
      back.href = courseTrial ? '/member/' : '/member/app/';
      back.setAttribute('aria-label', courseTrial ? 'Back to your account' : 'Back to Home');
      sectionSearch.hidden = courseTrial;
      dock.hidden = courseTrial;
      accessPanel.hidden = true;
      workspace.hidden = false;
      const activeMount = ++mountRun;
      catalog = mount(byId('course-catalog'), client, () => mountRun === activeMount, fullAccess);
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
