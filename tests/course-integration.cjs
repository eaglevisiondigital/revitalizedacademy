const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { fixture, tick } = require('./helpers/member-health-fixture.cjs');
const workspace = fs.readFileSync('member/course-workspace.js', 'utf8');

for (const width of [390, 1440]) {
  test('authenticated course opens, saves and reopens at ' + width + 'px', async t => {
    const course = { course_id: 'course-a', title: 'Fictional Course', status: 'active', progress_percent: 37 };
    const lesson = {
      course_id: 'course-a', module_id: 'module-a', enrollment_id: 'enrollment-a', lesson_id: 'lesson-a',
      module_title: 'Module', lesson_title: 'Fictional Lesson', media_url: 'https://youtu.be/G2g3MhR7z2w'
    };
    let progress = 'not_started';
    let saved = null;
    let events, currentTime;
    let failSave = true;
    let waitForSave;
    const overrides = {
      my_app_bootstrap_v2: { data: { access: { courses_enabled: true } } },
      my_courses: { data: [course] },
      my_course_lessons: () => ({ data: [{ ...lesson, progress_status: progress }] }),
      learning_lessons: {
        data: { content_html: '<p>Lesson introduction</p><script>window.injected = true</script>',
          metadata: { questions: [{ id: 'reflection', prompt: 'What will you practice?' }] } }
      },
      learning_lesson_resources: { data: [{ title: 'Worksheet', resource_url: 'https://example.test/worksheet' }] },
      member_lesson_workspace: ({ filters, user }) => {
        assert.deepEqual(filters, [['user_id', user], ['enrollment_id', 'enrollment-a'], ['lesson_id', 'lesson-a']]);
        return { data: saved };
      }
    };
    function start() {
      const f = fixture({ core: true, overrides });
      Object.defineProperty(f.w, 'innerWidth', { value: width });
      f.w.YT = {
        PlayerState: { PLAYING: 1, PAUSED: 2, ENDED: 0 },
        Player: class {
          constructor(frame, options) { events = options.events; }
          getCurrentTime() { return currentTime; }
          destroy() {}
        }
      };
      f.w.eval(workspace);
      const from = f.client.from.bind(f.client);
      f.client.from = name => {
        const query = from(name);
        query.upsert = async (row, options) => {
          assert.equal(row.lesson_id, 'lesson-a');
          assert.equal(row.enrollment_id, 'enrollment-a');
          if (name === 'lesson_progress') {
            assert.equal(row.contact_id, 'contact-a');
            if (row.status === 'completed') {
              assert.equal(row.completion_percent, 100);
              course.progress_percent = 100;
            } else {
              assert.equal(options.ignoreDuplicates, true);
            }
            progress = row.status;
          } else {
            assert.equal(name, 'member_lesson_workspace');
            assert.equal(row.user_id, 'member-a');
            if (failSave && Object.hasOwn(row, 'notes')) return { error: { message: 'Synthetic write failure' } };
            if (waitForSave && Object.hasOwn(row, 'notes')) await waitForSave;
            saved = { ...saved, ...JSON.parse(JSON.stringify(row)) };
          }
          return { error: null };
        };
        return query;
      };
      return f;
    }

    async function openLesson(f, expectedAction) {
      for (let i = 0; i < 8 && !f.d.querySelector('#rm-courses button'); i++) await tick();
      f.d.querySelector('.rm210-sidebar-nav [data-member-screen="courses"]').click();
      f.d.querySelector('#rm-courses button').click();
      await tick();
      const action = [...f.d.querySelectorAll('#rm-course-lessons button')].find(button => button.textContent === expectedAction);
      assert.ok(action, expectedAction);
      action.click();
      await tick();
      const player = f.el('rm-course-player');
      assert.equal(player.hidden, false);
      assert.equal(f.el('rm-course-overview').hidden, true);
      assert.equal(f.el('rm-course-title').textContent, 'Fictional Course');
      assert.equal(f.el('rm-course-title').closest('[hidden]'), null);
      assert.equal(f.el('rm-course-progress').closest('[hidden]'), null);
      assert.equal(f.el('rm-course-progress').getAttribute('aria-valuenow'), '37');
      assert.equal(f.el('rm-course-progress').querySelector('i').style.width, '37%');
      assert.equal(f.el('rm-course-progress-label').textContent, '37% complete');
      assert.equal(player.querySelector('fieldset legend').textContent, 'Lesson Q&A');
      assert.match(player.querySelector('fieldset label').textContent, /What will you practice/);
      const iframe = player.querySelector('iframe');
      assert.match(iframe.src, /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
      return iframe;
    }

    const f = start();
    try {
      await openLesson(f, 'Open Lesson');
      assert.equal(progress, 'in_progress');
      assert.match(f.el('rm-course-player').textContent, /Lesson introduction/);
      assert.doesNotMatch(f.el('rm-course-player').textContent, /window.injected/);
      currentTime = 42.7;
      events.onStateChange({ data: 1 });
      events.onStateChange({ data: 2 });
      await tick();
      assert.equal(saved.playback_seconds, 42);

      const [answer, notes] = f.d.querySelectorAll('#rm-course-player textarea');
      answer.value = 'Practice a check-in.';
      notes.value = 'Schedule ten minutes.';
      const save = f.d.querySelector('#rm-course-player form button');
      save.click();
      await tick();
      assert.match(f.el('rm-course-player').textContent, /could not be saved/);
      assert.equal(saved.notes, undefined);
      failSave = false;
      save.click();
      await tick();
      assert.match(f.el('rm-course-player').textContent, /Lesson work saved/);
      currentTime = 47.2;
      events.onStateChange({ data: 1 });
      f.el('rm-course-back').click();
      await tick();
      assert.equal(f.el('rm-course-player').querySelector('iframe'), null);
      assert.equal(saved.playback_seconds, 47);

      await openLesson(f, 'Resume Lesson');
      f.d.querySelector('#rm-course-player form textarea').value = 'Updated reflection.';
      let finishSave;
      waitForSave = new Promise(resolve => { finishSave = resolve; });
      f.d.querySelector('#rm-course-player form button').click();
      f.el('rm-course-back').click();
      [...f.d.querySelectorAll('#rm-course-lessons button')]
        .find(button => button.textContent === 'Resume Lesson').click();
      await tick();
      const loading = f.el('rm-course-player').textContent;
      finishSave();
      await tick();
      assert.equal(loading, 'Loading lesson…');
      assert.equal(f.d.querySelector('#rm-course-player form textarea').value, 'Updated reflection.');
    } finally {
      f.close();
    }

    const reopened = start();
    try {
      const iframe = await openLesson(reopened, 'Resume Lesson');
      const [answer, notes] = reopened.d.querySelectorAll('#rm-course-player textarea');
      assert.equal(new URL(iframe.src).searchParams.get('start'), '47');
      assert.equal(answer.value, 'Updated reflection.');
      assert.equal(notes.value, 'Schedule ten minutes.');
      t.diagnostic('Course title, 37% progress bar and label, and Q&A remain visible in lesson view. Fresh member document restores the answer, personal notes, and video position (47s).');
      [...reopened.el('rm-course-player').querySelectorAll('button')]
        .find(button => button.textContent === 'Mark complete').click();
      await tick();
      assert.equal(progress, 'completed');
      assert.equal(reopened.el('rm-course-progress').getAttribute('aria-valuenow'), '100');
      assert.equal(reopened.el('rm-course-progress-label').textContent, '100% complete');
      t.diagnostic('Mark complete refreshes the course progress to 100%.');
    } finally {
      reopened.close();
    }
  });
}
