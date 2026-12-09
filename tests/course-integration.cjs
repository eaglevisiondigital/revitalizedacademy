const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const workspace = fs.readFileSync('member/course-workspace.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));

test('course restores written lessons, work and video state, then saves completion', async () => {
  const course = { course_id: 'course-a', enrollment_id: 'enrollment-a', title: 'Fictional Course',
    status: 'active', progress_percent: 37 };
  const lesson = {
    module_id: 'module-a', lesson_id: 'lesson-a', module_title: 'Module', lesson_title: 'Fictional Lesson',
    media_url: 'https://youtu.be/G2g3MhR7z2w', progress_status: 'not_started',
    content_html: '<p>Lesson <strong>introduction</strong></p><script>window.injected = true</script>' +
      '<a href="javascript:alert(1)" onclick="alert(1)">unsafe link</a>',
    questions: [{ id: 'reflection', prompt: 'What will you practice?' }],
    resources: [{ title: 'Worksheet', url: 'https://example.test/worksheet' }]
  };
  let saved = null;
  let events;
  let currentTime;
  let failSave = true;
  let waitForSave;
  const root = () => new JSDOM('<div id="courses"></div>', {
    runScripts: 'outside-only', url: 'https://fixture.invalid/member/'
  });

  function start() {
    const dom = root();
    const w = dom.window;
    const d = w.document;
    w.YT = {
      PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 },
      Player: class {
        constructor(frame, options) { events = options.events; }
        getCurrentTime() { return currentTime; }
        destroy() {}
      }
    };
    w.eval(workspace);
    const client = {
      async rpc(name, args) {
        if (name === 'get_my_migration_courses') return { data: [{ ...course }] };
        assert.equal(args.p_enrollment_id, 'enrollment-a');
        if (name === 'get_my_migration_course') return { data: { ...course, lessons: [{ ...lesson }] } };
        assert.equal(name, 'update_my_migration_lesson');
        assert.equal(args.p_lesson_id, 'lesson-a');
        lesson.progress_status = args.p_complete ? 'completed' : 'in_progress';
        course.last_lesson_id = lesson.lesson_id;
        if (args.p_complete) {
          course.progress_percent = 100;
          course.status = 'completed';
        }
        return { data: {
          progress_percent: course.progress_percent, course_status: course.status, lesson_status: lesson.progress_status
        } };
      },
      from(name) {
        assert.equal(name, 'member_lesson_workspace');
        const filters = [];
        return {
          select() { return this; },
          eq(...args) { filters.push(args); return this; },
          async maybeSingle() {
            assert.deepEqual(filters, [['user_id', 'member-a'], ['enrollment_id', 'enrollment-a'], ['lesson_id', 'lesson-a']]);
            return { data: saved };
          },
          async upsert(row, options) {
            assert.deepEqual({ user_id: row.user_id, enrollment_id: row.enrollment_id, lesson_id: row.lesson_id },
              { user_id: 'member-a', enrollment_id: 'enrollment-a', lesson_id: 'lesson-a' });
            assert.equal(options.defaultToNull, false);
            if (failSave && Object.hasOwn(row, 'notes')) return { error: { message: 'Synthetic write failure' } };
            if (waitForSave && Object.hasOwn(row, 'notes')) await waitForSave;
            saved = { ...saved, ...JSON.parse(JSON.stringify(row)) };
            return { error: null };
          }
        };
      }
    };
    const dispose = w.RvaClientCourses.mount({
      root: d.getElementById('courses'), client, isCurrent: () => true, userId: 'member-a'
    });
    return { d, w, dispose, close: () => { dispose(); w.close(); } };
  }

  function action(f, label) {
    const selected = [...f.d.querySelectorAll('button')].find(el => el.textContent === label);
    assert.ok(selected, label);
    return selected;
  }

  async function openLesson(f, courseAction, lessonAction) {
    await tick();
    action(f, courseAction).click();
    await tick();
    action(f, lessonAction).click();
    await tick();
    const player = f.d.querySelector('.rva-course-player');
    assert.equal(player.hidden, false);
    assert.equal(f.d.querySelector('.rva-course-overview').hidden, true);
    assert.equal(f.d.querySelector('.rva-course-header h2').textContent, 'Fictional Course');
    assert.equal(f.d.querySelector('.rva-course-header progress').value, 37);
    assert.match(f.d.querySelector('.rva-course-header').textContent, /37% complete/);
    assert.equal(player.querySelector('fieldset legend').textContent, 'Lesson Q&A');
    assert.match(player.querySelector('fieldset label').textContent, /What will you practice/);
    assert.equal(player.querySelector('.rva-course-written strong').textContent, 'introduction');
    assert.doesNotMatch(player.textContent, /window.injected/);
    assert.equal(player.querySelector('.rva-course-written a'), null);
    assert.equal(player.querySelector('a').href, 'https://example.test/worksheet');
    const iframe = player.querySelector('iframe');
    assert.match(iframe.src, /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
    return iframe;
  }

  const f = start();
  try {
    await openLesson(f, 'Continue course', 'Open lesson');
    assert.equal(lesson.progress_status, 'in_progress');
    currentTime = 42.7;
    events.onStateChange({ data: 1 });
    events.onStateChange({ data: 2 });
    await tick();
    assert.equal(saved.playback_seconds, 42);

    const [answer, notes] = f.d.querySelectorAll('.rva-course-lesson-work textarea');
    answer.value = 'Practice a check-in.';
    notes.value = 'Schedule ten minutes.';
    const save = action(f, 'Save lesson work');
    save.click();
    await tick();
    assert.match(f.d.querySelector('.rva-course-player').textContent, /could not be saved/);
    assert.equal(saved.notes, undefined);
    failSave = false;
    save.click();
    await tick();
    assert.match(f.d.querySelector('.rva-course-player').textContent, /Lesson work saved/);
    currentTime = 47.2;
    events.onStateChange({ data: 1 });
    action(f, 'Close course').click();
    await tick();
    assert.equal(f.d.querySelector('.rva-course-player iframe'), null);
    assert.equal(saved.playback_seconds, 47);

    await openLesson(f, 'Continue course', 'Resume lesson');
    f.d.querySelector('.rva-course-lesson-work textarea').value = 'Updated reflection.';
    let finishSave;
    waitForSave = new Promise(resolve => { finishSave = resolve; });
    action(f, 'Save lesson work').click();
    action(f, 'All lessons').click();
    action(f, 'Resume lesson').click();
    await tick();
    const loading = f.d.querySelector('.rva-course-player').textContent;
    finishSave();
    await tick();
    assert.equal(loading, 'Loading lesson…');
    assert.equal(f.d.querySelector('.rva-course-lesson-work textarea').value, 'Updated reflection.');
  } finally {
    f.close();
  }

  const reopened = start();
  try {
    const iframe = await openLesson(reopened, 'Continue course', 'Resume lesson');
    const [answer, notes] = reopened.d.querySelectorAll('.rva-course-lesson-work textarea');
    assert.equal(new URL(iframe.src).searchParams.get('start'), '47');
    assert.equal(answer.value, 'Updated reflection.');
    assert.equal(notes.value, 'Schedule ten minutes.');

    action(reopened, 'Mark complete').click();
    await tick();
    assert.equal(lesson.progress_status, 'completed');
    assert.equal(reopened.d.querySelector('.rva-course-header progress').value, 100);
    assert.match(reopened.d.querySelector('.rva-course-header').textContent, /100% complete/);
    action(reopened, 'Close course').click();
    assert.ok(action(reopened, 'Review course'));
  } finally {
    reopened.close();
  }
});

test('a retired member surface drops a pending course response', async () => {
  const dom = new JSDOM('<div id="courses"></div>', { runScripts: 'outside-only' });
  const { window: w } = dom;
  const container = w.document.getElementById('courses');
  w.eval(workspace);
  let send;
  const response = new Promise(resolve => { send = resolve; });
  const dispose = w.RvaClientCourses.mount({
    root: container, client: { rpc: () => response }, isCurrent: () => true
  });
  dispose();
  send({ data: [{ enrollment_id: 'example', title: 'Private course' }] });
  await tick();
  assert.equal(container.textContent, '');
  w.close();
});

test('Library and My Courses switch between eligible courses and study activity', async () => {
  const dom = new JSDOM('<div id="courses"></div>', { runScripts: 'outside-only' });
  const { window: w } = dom;
  const container = w.document.getElementById('courses');
  w.eval(workspace);
  const client = {
    async rpc(name) {
      assert.equal(name, 'get_my_migration_courses');
      return { data: [
        { title: 'New assignment', enrollment_id: 'new', status: 'active', progress_percent: 0 },
        { title: 'Started assignment', enrollment_id: 'started', status: 'active', last_lesson_id: 'lesson-a', progress_percent: 0 },
        { title: 'Finished assignment', enrollment_id: 'finished', status: 'completed', progress_percent: 100 },
      ] };
    },
  };
  const dispose = w.RvaClientCourses.mount({ root: container, client, isCurrent: () => true });
  try {
    await tick();
    const [library, mine] = container.querySelectorAll('.rva-course-switcher button');
    const list = container.querySelector('.rva-course-list');
    assert.equal(library.getAttribute('aria-pressed'), 'true');
    assert.match(list.textContent, /New assignment/);
    mine.click();
    assert.equal(mine.getAttribute('aria-pressed'), 'true');
    assert.equal(library.getAttribute('aria-pressed'), 'false');
    assert.match(list.textContent, /Continue LearningStarted assignment/);
    assert.match(list.textContent, /CompletedFinished assignment/);
    assert.doesNotMatch(list.textContent, /New assignment/);
    library.click();
    assert.match(list.textContent, /New assignment/);
  } finally {
    dispose();
    w.close();
  }
});
