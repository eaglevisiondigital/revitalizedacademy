const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { setImmediate: settled } = require("node:timers/promises");
const { test } = require("node:test");
const { JSDOM } = require("jsdom");

const source = fs.readFileSync(path.join(__dirname, "../js/rva-community-peer.js"), "utf8");

async function fixture(t, { enabled = false, accepted = true } = {}) {
  const dom = new JSDOM("<main></main>", { runScripts: "outside-only" });
  t.after(() => dom.window.close());
  const { window } = dom;
  const root = window.document.querySelector("main");
  const state = { enabled, accepted, openPeerError: false };
  const calls = [];
  const opened = [];
  let threadRefreshes = 0;
  const rows = [{ user_id: "peer-1", display_name: "<img src=bad>" }];
  const supabase = {
    async rpc(name, args) {
      calls.push([name, args]);
      switch (name) {
        case "community_peer_opt_in": return { data: state.enabled };
        case "community_set_peer_opt_in":
          state.enabled = args.p_enabled;
          return { data: state.enabled };
        case "community_peer_recipients": return { data: rows };
        case "community_open_peer":
          return state.openPeerError ? { error: new Error("not available") } : { data: "thread-peer" };
        case "community_open_household": return { data: "thread-family" };
        default: assert.fail(`Unexpected RPC ${name}`);
      }
    }
  };
  window.RVACommunitySafety = {
    async getTerms(client) {
      assert.equal(client, supabase);
      return { accepted: state.accepted };
    }
  };
  window.RVACommunityMessages = {
    mount(_root, options) {
      assert.deepEqual(Array.from(options.conversationKinds), ["peer", "household"]);
      assert.equal(options.showRecipients, false);
      assert.equal(options.viewerId, "viewer-1");
      assert.equal(options.supabase, supabase);
      return {
        async refresh() { threadRefreshes++; },
        async openConversation(id) { opened.push(id); },
        destroy() {}
      };
    }
  };
  window.eval(source);
  const controller = window.RVACommunityPeer.mount(root, { supabase, viewerId: "viewer-1" });
  t.after(() => controller.destroy());
  await settled();

  return {
    state, calls, opened, controller, root,
    refreshCount: () => threadRefreshes,
    button(text) { return [...root.querySelectorAll("button")].find(button => button.textContent === text); },
    async selectPeer() {
      const select = root.querySelector("select");
      select.value = rows[0].user_id;
      select.dispatchEvent(new window.Event("change", { bubbles: true }));
      const form = root.querySelector("form");
      form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true }));
      await settled();
    }
  };
}

test("peer messaging defaults off and own-household open sends no target identifier", async t => {
  const ui = await fixture(t);
  assert.deepEqual(ui.calls, [["community_peer_opt_in", undefined]]);
  assert.equal(ui.root.querySelector("form").hidden, true);
  assert.equal(ui.button("Open conversation").disabled, true);
  ui.button("Open my family space").click();
  await settled();
  assert.deepEqual(ui.calls.at(-1), ["community_open_household", undefined]);
  assert.deepEqual(ui.opened, ["thread-family"]);
});

test("explicit opt-in loads the peer directory and opens only the selected member", async t => {
  const ui = await fixture(t);
  ui.button("Turn on peer messaging").click();
  await settled();
  assert.equal(ui.calls[1][0], "community_set_peer_opt_in");
  assert.equal(ui.calls[1][1].p_enabled, true);
  assert.equal(ui.calls[3][0], "community_peer_recipients");
  assert.equal(ui.root.querySelector("select option:last-child").textContent, "<img src=bad>");
  assert.equal(ui.root.querySelector("img"), null);
  assert.equal(ui.button("Open conversation").disabled, true);
  await ui.selectPeer();
  assert.equal(ui.calls.at(-1)[0], "community_open_peer");
  assert.equal(ui.calls.at(-1)[1].p_recipient_id, "peer-1");
  assert.deepEqual(ui.opened, ["thread-peer"]);
});

test("current terms are required for peer calls and family remains available", async t => {
  const ui = await fixture(t, { accepted: false });
  assert.equal(ui.button("Turn on peer messaging").disabled, true);
  assert.equal(ui.button("Open my family space").disabled, false);
  assert.match(ui.root.textContent, /Accept the current Community terms/);
  assert.equal(ui.calls.length, 1);
  ui.state.accepted = true;
  await ui.controller.refresh();
  assert.equal(ui.button("Turn on peer messaging").disabled, false);
});

test("opt-out still works after terms change and refreshes the shared thread list", async t => {
  const ui = await fixture(t, { enabled: true });
  assert.equal(ui.root.querySelector("form").hidden, false);
  ui.state.accepted = false;
  await ui.controller.refresh();
  assert.equal(ui.root.querySelector("form").hidden, true);
  const before = ui.refreshCount();
  ui.button("Turn off peer messaging").click();
  await settled();
  const [, args] = ui.calls.find(([name]) => name === "community_set_peer_opt_in");
  assert.equal(args.p_enabled, false);
  assert.equal(ui.root.querySelector("select").options.length, 1);
  assert.equal(ui.refreshCount(), before + 1);
});

test("unavailable peer RPC does not open a thread", async t => {
  const ui = await fixture(t, { enabled: true });
  ui.state.openPeerError = true;
  await ui.selectPeer();
  assert.match(ui.root.textContent, /This peer conversation is unavailable/);
  assert.deepEqual(ui.opened, []);
});
