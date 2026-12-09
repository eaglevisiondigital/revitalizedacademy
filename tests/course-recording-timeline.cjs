const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = fs.readFileSync('member/course-workspace.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const lesson = {
  module_id: 'module', module_title: 'Class recordings', lesson_id: 'lesson', lesson_title: 'Balance session',
  media_url: 'https://youtu.be/G2g3MhR7z2w', progress_status: 'in_progress'
};
const course = { course_id: 'course', enrollment_id: 'enrollment', title: 'Balance class', lessons: [lesson] };
const cues = [
  { id: 'transcript', category: 'transcript', start_ms: 1000, end_ms: 2000, body: 'Balance introduction' },
  { id: 'coach', category: 'coach_note', start_ms: 3250, body: 'Balance coaching note' },
  { id: 'highlight', category: 'coach_highlight', start_ms: 6750, body: 'Balance highlight <script>invalid</script>' }
];

function submit(w, form) {
  form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
}

test('search finds all recording text and seeks the same locked player; private notes survive reopen', async () => {
  const dom = new JSDOM('<main></main>', { runScripts: 'outside-only', url: 'https://stage.example/member/app/#courses' });
  const w = dom.window;
  const d = w.document;
  const seek = [];
  const searchCalls = [];
  let notes = [];
  let time = 0;
  w.YT = {
    Player: class {
      constructor(frame, { events }) {
        w.queueMicrotask(() => events.onReady({ target: this }));
      }
      getCurrentTime() { return time; }
      seekTo(seconds) { seek.push(seconds); time = seconds; }
      destroy() {}
    }
  };
  w.eval(source);
  const client = {
    async rpc(name, args) {
      switch (name) {
        case 'get_my_migration_courses': return { data: [course] };
        case 'get_my_migration_course':
          assert.equal(args.p_enrollment_id, 'enrollment');
          return { data: course };
        case 'get_my_class_recording_timeline':
          assert.equal(args.p_lesson_id, 'lesson');
          return { data: [...cues, ...notes] };
        case 'search_my_class_recordings':
          searchCalls.push({ ...args });
          return { data: [...cues, ...notes].filter(cue => cue.body.toLowerCase().includes(args.p_query.toLowerCase()))
            .map(cue => ({ ...cue, enrollment_id: 'enrollment', lesson_id: 'lesson', lesson_title: lesson.lesson_title, course_title: course.title })) };
        case 'add_class_recording_note':
          assert.equal(args.p_category, 'client_note');
          assert.equal(args.p_enrollment_id, 'enrollment');
          notes.push({ id: 'note', category: 'client_note', start_ms: args.p_start_ms, body: args.p_body });
          return { data: 'note' };
        case 'remove_class_recording_note':
          notes = notes.filter(note => note.id !== args.p_cue_id);
          return { data: true };
        default: throw new Error(name);
      }
    },
    from(name) {
      assert.equal(name, 'member_lesson_workspace');
      return { select() { return this; }, eq() { return this; }, async maybeSingle() { return { data: { playback_seconds: 12 } }; } };
    }
  };
  const dispose = w.RvaClientCourses.mount({
    root: d.querySelector('main'), client, userId: 'client', isCurrent: () => true, usesPageHeader: true, search: true
  });
  try {
    await tick();
    const global = d.querySelector('.rva-client-courses > .rva-recording-search');
    assert.equal(global.hidden, false);
    global.querySelector('input').value = 'highlight';
    submit(w, global.querySelector('form'));
    await tick();
    assert.equal(global.querySelector('time').textContent, '0:06');
    assert.match(global.textContent, /Balance session/);
    assert.equal(global.querySelector('script'), null);
    global.querySelector('.rva-recording-cue').click();
    await tick();
    const frame = d.querySelector('.rva-course-player iframe');
    assert.ok(frame);
    assert.equal(new URL(frame.src).searchParams.get('start'), '6');
    assert.deepEqual(seek, [6.75]);
    assert.equal(d.querySelector('.rva-course-overview').hidden, true);

    const timeline = d.querySelector('.rva-recording-timeline');
    assert.equal(timeline.parentElement.className, 'rva-course-teaching');
    assert.equal(frame.closest('.rva-course-workspace'), timeline.closest('.rva-course-workspace'));
    assert.equal(timeline.querySelectorAll('.rva-recording-cue').length, 3);

    const local = timeline.querySelector('form[role="search"]');
    local.querySelector('input').value = 'coaching';
    submit(w, local);
    await tick();
    timeline.querySelector('.rva-recording-search .rva-recording-cue').click();
    assert.strictEqual(d.querySelector('iframe'), frame);
    assert.deepEqual(seek, [6.75, 3.25]);
    assert.deepEqual(searchCalls, [
      { p_query: 'highlight' },
      { p_query: 'coaching', p_lesson_id: 'lesson', p_enrollment_id: 'enrollment' }
    ]);

    const noteForm = timeline.querySelector('.rva-recording-note');
    noteForm.querySelector('textarea').value = 'Private balance reminder';
    submit(w, noteForm);
    await tick();
    assert.deepEqual(notes, [{ id: 'note', category: 'client_note', start_ms: 3250, body: 'Private balance reminder' }]);
    assert.match(noteForm.textContent, /Note saved at 0:03/);

    [...d.querySelectorAll('button')].find(button => button.textContent === 'Close course').click();
    global.querySelector('input').value = 'private';
    submit(w, global.querySelector('form'));
    await tick();
    assert.match(global.textContent, /Private balance reminder/);
    global.querySelector('.rva-recording-cue').click();
    await tick();
    const reopened = d.querySelector('.rva-recording-timeline');
    assert.match(reopened.textContent, /Private balance reminder/);
    reopened.querySelector('.rva-recording-remove').click();
    await tick();
    assert.doesNotMatch(reopened.textContent, /Private balance reminder/);
    assert.equal(notes.length, 0);
  } finally {
    dispose();
    w.close();
  }
});
