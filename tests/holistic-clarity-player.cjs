const assert = require("node:assert/strict");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");
const { render } = require("../member/courses/lesson/player.js");

test("Holistic Clarity keeps its video panel and strips legacy course destinations", () => {
  const dom = new JSDOM("<main></main>");
  try {
    const container = dom.window.document.querySelector("main");
    render(container, {
      course_title: "Holistic Clarity",
      lesson_title: "Welcome To Holistic Clarity",
      media_url: "https://revitalizedacademy.mn.co/posts/legacy",
      content_html: '<p>Approved writing <a href="https://revitalizedacademy.mn.co/posts/legacy">source</a></p>',
      resources: [
        { title: "Legacy", url: "https://www.mightynetworks.com/legacy" },
        { title: "Worksheet PDF", url: "https://revitalizedacademy.com/assets/worksheet.pdf" }
      ],
      questions: [{ id: "fixture", prompt: "Written question" }]
    }, { saveWork: async () => {} });

    assert.ok(container.querySelector(".rva-course-video-status"));
    assert.equal(container.querySelector(".rva-course-without-video"), null);
    assert.equal(container.querySelector("iframe"), null);
    assert.deepEqual([...container.querySelectorAll("a")].map(link => link.href), [
      "https://revitalizedacademy.com/assets/worksheet.pdf"
    ]);
    const teaching = container.querySelector(".rva-course-teaching");
    assert.match(teaching.textContent, /Approved writing source/);
    assert.match(teaching.textContent, /Written question/);
    assert.match(teaching.textContent, /Personal notes/);
    assert.equal(teaching.querySelector(".rva-course-attachments h4").textContent, "Lesson attachments");
    assert.equal(teaching.querySelector(".rva-course-attachments a").textContent, "Worksheet PDF");
  } finally {
    dom.window.close();
  }
});
