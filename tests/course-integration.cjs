const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const {fixture,tick} = require('./helpers/member-health-fixture.cjs');
for (const width of [390, 1440]) test('open, save and reopen at '+width, async () => {
  const course = {course_id:'course-a',title:'Fictional Course',status:'active',progress_percent:0};
  let progress = 'not_started';
  const lesson = {course_id:'course-a',module_id:'module-a',enrollment_id:'enrollment-a',lesson_id:'lesson-a',module_title:'Module',lesson_title:'Fictional Lesson',media_url:'https://youtu.be/G2g3MhR7z2w'};
  const f = fixture({core:true,overrides:{my_courses:{data:[course]},my_course_lessons:()=>({data:[{...lesson,progress_status:progress}]})}});
  try {
    Object.defineProperty(f.w, 'innerWidth', {value:width});
    f.w.eval(fs.readFileSync('member/course-workspace.js','utf8'));
    const from = f.client.from;
    f.client.from = function(name) {
      if (name === 'lesson_progress') return {upsert:async row => {
        assert.equal(row.contact_id,'contact-a'); assert.equal(row.lesson_id,'lesson-a'); progress=row.status; return {error:null};
      }};
      return from.call(this,name);
    };
    for(let i=0;i<8 && !f.d.querySelector('#rm-courses button');i++)await tick();
    f.d.querySelector('#rm-courses button').click();await tick();
    const action=()=>[...f.d.querySelectorAll('#rm-course-lessons button')].find(b=>/Open Lesson|Resume Lesson/.test(b.textContent));
    action().click();await tick();
    assert.match(f.d.querySelector('#rm-course-player iframe').src,/youtube-nocookie/);
    assert.equal(progress,'in_progress');
    f.d.querySelector('[data-course-close]').click();
    assert.equal(f.d.querySelector('#rm-course-player iframe'),null);
    f.d.querySelector('#rm-courses button').click();await tick();
    assert.equal(action().textContent,'Resume Lesson');
    action().click();await tick();
    assert.equal(f.d.querySelector('#rm-course-player').hidden,false);
  } finally {f.close();}
});
