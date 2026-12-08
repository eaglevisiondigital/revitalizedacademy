const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const script = fs.readFileSync(path.join(__dirname, "../member/client-dashboard.js"), "utf8");

function loadDashboard(t, data, options) {
  const dom = new JSDOM('<section id="client-dashboard"></section>', {
    runScripts: "outside-only",
    url: "https://example.test/member/app/"
  });
  t.after(() => dom.window.close());
  dom.window.eval(script);
  const dashboard = dom.window.document.getElementById("client-dashboard");
  const render = (nextData) => dom.window.RVAClientDashboard.render(dashboard, nextData, options);
  render(data);
  return { dashboard, render };
}

const member = {
  first_name: "Isa",
  date: "2026-12-04",
  habits: [
    { name: "Drink water", completed: true, value: 8, target: 8, unit: "cups" },
    { name: "Take a walk", completed: false, value: 0, target: 1, unit: "walk" }
  ],
  nutrition: {
    planned: 2,
    completed: 1,
    meals: [
      { name: "Oats and berries", slot: "breakfast", completed: true },
      { name: "Lentil bowl", slot: "lunch", completed: false }
    ],
    logged_entries: 2,
    average_logged_adherence: 75
  },
  course: { title: "Foundations of Lasting Health", progress_percent: 68 },
  unread_messages: 2,
  messages: [{ id: "conversation-1", title: "Coaching chat", unread_count: 2, preview: "See you Friday." }],
  next_coaching: { date: "2026-12-05T16:00:00Z", coach_name: "Avery", format: "video_call" },
  health_score: 82,
  streak: 4
};

test("the dashboard presents current habits, nutrition, course, coaching and progress", (t) => {
  const { dashboard } = loadDashboard(t, member);
  assert.match(dashboard.querySelector("h1").textContent, /Isa!/);
  assert.equal(dashboard.querySelector(".dashboard-greeting time").dateTime, member.date);
  assert.equal(dashboard.querySelector(".dashboard-score-title").textContent, "Health score");
  assert.equal(dashboard.querySelector(".dashboard-score-value").textContent, "82");
  assert.match(dashboard.querySelector(".dashboard-streak").textContent, /4 days/);
  assert.equal(dashboard.querySelector(".dashboard-progress-link").hash, "#progress");

  const habits = dashboard.querySelector("#client-dashboard-habits");
  assert.equal(habits.querySelector(".dashboard-badge").textContent, "50% Complete");
  assert.match(habits.querySelector(".dashboard-badge").getAttribute("aria-label"), /1 of 2 habits complete/);
  assert.deepEqual([...habits.querySelectorAll(".dashboard-list-status")].map((item) => item.textContent), ["Done", "Due"]);
  assert.match(habits.querySelectorAll("li")[1].textContent, /Take a walk0 \/ 1 walk/);

  const nutrition = dashboard.querySelector("#client-nutrition");
  assert.match(nutrition.textContent, /1 of 2 meals/);
  assert.match(nutrition.textContent, /Oats and berries/);
  assert.match(nutrition.textContent, /Logged adherence75%/);

  assert.match(dashboard.querySelector("#client-course").textContent, /Foundations of Lasting Health/);
  assert.equal(dashboard.querySelector("#client-course progress").value, 68);
  assert.equal(dashboard.querySelector("#client-coaching time").dateTime, member.next_coaching.date);
  assert.match(dashboard.querySelector("#client-coaching").textContent, /With Avery · video call/);
});

test("the messages entry opens the existing own-conversation previews", (t) => {
  const { dashboard } = loadDashboard(t, member);
  const messages = dashboard.querySelector("details#client-messages");
  const entry = messages.querySelector("summary");
  assert.equal(messages.open, false);
  assert.match(entry.textContent, /Messages2 unread/);
  entry.click();
  assert.equal(messages.open, true);
  assert.match(messages.textContent, /Coaching chatSee you Friday\./);
});

test("the dashboard computes completion from real habits and labels a capped streak", (t) => {
  const { dashboard } = loadDashboard(t, { ...member, health_score: null, streak: 30 });
  assert.equal(dashboard.querySelector(".dashboard-score-title").textContent, "Habits today");
  assert.equal(dashboard.querySelector(".dashboard-score-value").textContent, "50%");
  assert.match(dashboard.querySelector(".dashboard-streak").textContent, /30\+ days/);
});

test("the level and approved portrait depend on the guarded appearance data", (t) => {
  const assigned = loadDashboard(t, member, { appearance: { level: "Gold", boardPortrait: true } }).dashboard;
  assert.equal(assigned.querySelector(".dashboard-level-value").textContent, "Gold");
  assert.ok(assigned.querySelector(".dashboard-avatar-approved"));
  const unassigned = loadDashboard(t, { ...member, health_score: 100 }).dashboard;
  assert.equal(unassigned.querySelector(".dashboard-level-value").textContent, "Unassigned");
  assert.equal(unassigned.querySelector(".dashboard-avatar").textContent, "I");
  assert.equal(unassigned.querySelector(".dashboard-avatar-approved"), null);
});

test("empty and missing member data do not invent results or appointments", (t) => {
  const { dashboard, render } = loadDashboard(t, {
    habits: [],
    nutrition: { planned: 0, completed: 0, meals: [], logged_entries: 0, average_logged_adherence: null },
    unread_messages: 0,
    messages: []
  });
  assert.equal(dashboard.querySelector(".dashboard-score-value").textContent, "—");
  assert.match(dashboard.querySelector("#client-dashboard-habits").textContent, /No habits are due today/);
  assert.match(dashboard.querySelector("#client-nutrition").textContent, /No meals are scheduled today/);
  assert.doesNotMatch(dashboard.querySelector("#client-nutrition").textContent, /0%/);
  assert.equal(dashboard.querySelector("#client-course progress"), null);
  assert.equal(dashboard.querySelector("#client-coaching time"), null);
  assert.match(dashboard.querySelector("#client-messages summary").textContent, /0 unread/);
  render({});
  assert.match(dashboard.querySelector("#client-dashboard-habits").textContent, /habits are unavailable/);
  assert.match(dashboard.querySelector("#client-nutrition").textContent, /nutrition is unavailable/);
  assert.match(dashboard.querySelector("#client-messages summary").textContent, /Unread unavailable/);
});

test("private text stays plain and rendering a different member clears the previous content", (t) => {
  const hostile = '<img src=x onerror="alert(1)">';
  const { dashboard, render } = loadDashboard(t, {
    ...member,
    first_name: hostile,
    messages: [{ title: hostile, preview: hostile }]
  });
  assert.equal(dashboard.querySelector("img"), null);
  assert.match(dashboard.querySelector("#client-messages li").textContent, /<img src=x/);
  dashboard.querySelector("#client-messages summary").click();
  render({ first_name: "Ren", habits: [], unread_messages: 0, messages: [] });
  assert.match(dashboard.querySelector("h1").textContent, /Ren!/);
  assert.equal(dashboard.querySelector("#client-messages").open, false);
  assert.doesNotMatch(dashboard.textContent, /<img src=x|Foundations of Lasting Health|Avery|Drink water/);
});
