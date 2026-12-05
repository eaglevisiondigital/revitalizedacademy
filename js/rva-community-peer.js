(() => {
  "use strict";

  function node(document, tag, text) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    return element;
  }

  function mount(root, { supabase, viewerId, safety, readOnly = false }) {
    const document = root.ownerDocument;
    const controls = node(document, "div");
    controls.className = "rva-community-peer";

    const peer = node(document, "section");
    const peerStatus = node(document, "p", "Loading peer messaging settings…");
    peerStatus.setAttribute("role", "status");
    const preference = node(document, "button", "Turn on peer messaging");
    preference.type = "button";
    const reloadPeers = node(document, "button", "Refresh peers");
    reloadPeers.type = "button";
    const peerActions = node(document, "div");
    peerActions.className = "rva-community-peer-actions";
    peerActions.append(preference, reloadPeers);
    const form = node(document, "form");
    const label = node(document, "label", "Member");
    const recipient = node(document, "select");
    recipient.required = true;
    label.append(recipient);
    const openPeer = node(document, "button", "Open conversation");
    openPeer.type = "submit";
    form.append(label, openPeer);
    peer.append(node(document, "h2", "Peer messaging"),
      node(document, "p", "Turn on peer messaging to find and be found by members who have also opted in."),
      peerActions, form, peerStatus);

    const household = node(document, "section");
    const openHousehold = node(document, "button", "Open my family space");
    openHousehold.type = "button";
    const householdStatus = node(document, "p");
    householdStatus.setAttribute("role", "status");
    household.append(node(document, "h2", "Family space"),
      node(document, "p", "Share messages with eligible members of your own household."),
      openHousehold, householdStatus);
    controls.append(peer, household);

    const threadRoot = node(document, "div");
    root.replaceChildren(controls, threadRoot);
    const threads = window.RVACommunityMessages.mount(threadRoot, {
      supabase, viewerId, conversationKinds: ["peer", "household"], showRecipients: false, safety, readOnly
    });

    let enabled = null;
    let termsAccepted = false;
    let operation = null;
    let destroyed = false;

    async function rpc(name, args) {
      const { data, error } = await supabase.rpc(name, args);
      if (error) throw error;
      return data;
    }

    function updateControls() {
      preference.textContent = enabled ? "Turn off peer messaging" : "Turn on peer messaging";
      preference.disabled = Boolean(operation) || enabled === null || (!enabled && !termsAccepted);
      reloadPeers.disabled = Boolean(operation);
      reloadPeers.hidden = enabled === false && termsAccepted;
      form.hidden = !enabled || !termsAccepted;
      recipient.disabled = Boolean(operation) || !enabled || !termsAccepted || recipient.options.length < 2;
      openPeer.disabled = recipient.disabled || !recipient.value;
      openHousehold.disabled = Boolean(operation);
    }

    function setRecipients(rows) {
      const placeholder = node(document, "option", "Choose a member");
      placeholder.value = "";
      recipient.replaceChildren(placeholder);
      for (const row of rows) {
        const option = node(document, "option", row.display_name || "Community member");
        option.value = row.user_id;
        recipient.append(option);
      }
    }

    async function loadPeers() {
      setRecipients([]);
      termsAccepted = false;
      const nextEnabled = await rpc("community_peer_opt_in");
      if (destroyed) return;
      enabled = nextEnabled === true;
      const terms = await window.RVACommunitySafety.getTerms(supabase);
      if (destroyed) return;
      termsAccepted = terms.accepted === true;

      if (!termsAccepted) {
        peerStatus.textContent = "Accept the current Community terms to contact peers.";
      } else if (!enabled) {
        peerStatus.textContent = "Peer messaging is off.";
      } else {
        const rows = await rpc("community_peer_recipients") || [];
        if (destroyed) return;
        setRecipients(rows);
        peerStatus.textContent = rows.length ? "Peer messaging is on." : "No opted-in members are available yet.";
      }
    }

    function run(task, status, failureMessage) {
      if (destroyed || operation) return operation;
      operation = Promise.resolve().then(task).catch(() => {
        if (!destroyed) status.textContent = failureMessage;
      }).finally(() => {
        operation = null;
        if (!destroyed) updateControls();
      });
      updateControls();
      return operation;
    }

    async function load() {
      const [peerResult] = await Promise.allSettled([loadPeers(), threads.refresh()]);
      if (peerResult.status === "rejected") throw peerResult.reason;
    }

    function refresh() {
      if (destroyed) return Promise.resolve();
      if (operation) return operation.then(refresh);
      return run(load, peerStatus, "Peer messaging settings could not be loaded.");
    }

    preference.addEventListener("click", () => {
      if (preference.disabled) return;
      run(async () => {
        const result = await rpc("community_set_peer_opt_in", { p_enabled: !enabled });
        if (destroyed) return;
        enabled = result === true;
        await load();
      }, peerStatus, "Peer messaging settings could not be updated. Refresh to check your preference.");
    });
    reloadPeers.addEventListener("click", refresh);

    recipient.addEventListener("change", updateControls);
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (openPeer.disabled || !recipient.selectedOptions[0]?.value) return;
      const id = recipient.value;
      run(async () => {
        const conversation = await rpc("community_open_peer", { p_recipient_id: id });
        if (destroyed) return;
        if (!conversation) throw new Error("A conversation was not returned.");
        await threads.openConversation(conversation);
        if (!destroyed) peerStatus.textContent = "Peer messaging is on.";
      }, peerStatus, "This peer conversation is unavailable. Refresh peers to see who is available.");
    });

    openHousehold.addEventListener("click", () => {
      if (openHousehold.disabled) return;
      householdStatus.textContent = "Opening your family space…";
      run(async () => {
        const conversation = await rpc("community_open_household");
        if (destroyed) return;
        if (!conversation) throw new Error("A conversation was not returned.");
        await threads.openConversation(conversation);
        if (!destroyed) householdStatus.textContent = "";
      }, householdStatus, "A family space is unavailable for your account.");
    });

    run(loadPeers, peerStatus, "Peer messaging settings could not be loaded.");
    return {
      refresh,
      destroy() {
        destroyed = true;
        threads.destroy();
        root.replaceChildren();
      }
    };
  }

  window.RVACommunityPeer = Object.freeze({ mount });
})();
