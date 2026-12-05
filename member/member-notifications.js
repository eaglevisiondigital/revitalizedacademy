(() => {
  "use strict";

  const pageSize = 20;
  const notificationFields = "id,title,body,status,created_at";
  const preferenceFields = [
    ["in_app_messages", "In-app messages", true],
    ["email_messages", "Email messages", false],
    ["sms_messages", "SMS messages", false],
    ["email_coaching_reminders", "Email coaching reminders", true],
    ["sms_coaching_reminders", "SMS coaching reminders", false],
    ["email_program_updates", "Email program updates", true],
    ["sms_program_updates", "SMS program updates", false],
    ["email_billing_alerts", "Email billing alerts", true],
    ["sms_billing_alerts", "SMS billing alerts", false],
    ["quiet_hours_enabled", "Quiet hours", false]
  ];

  function ownNotifications(client, userId, fields, options) {
    if (!userId) throw new Error("A signed-in member is required.");
    return client.from("member_notifications").select(fields, options).eq("user_id", userId);
  }

  async function getUnreadCount(client, userId) {
    const { count, error } = await ownNotifications(client, userId, "id", { count: "exact", head: true }).eq("status", "unread");
    if (error || typeof count !== "number") throw new Error("Unread count unavailable.");
    return count;
  }

  function mount({ root, client, userId, onUnreadCountChange }) {
    const panel = root.ownerDocument.createElement("div");
    panel.className = "rva-notification-inbox";
    panel.innerHTML = `
      <div class="rva-notification-toolbar">
        <div class="rva-notification-filters" role="group" aria-label="Filter notifications">
          <button type="button" data-notice-filter="all" aria-pressed="true">All</button>
          <button type="button" data-notice-filter="unread" aria-pressed="false">Unread</button>
        </div>
        <span data-notice-count aria-live="polite"></span>
        <button type="button" class="rva-notification-mark-all" disabled>Mark all as read</button>
      </div>
      <p class="rva-notification-status" data-notice-status role="status"></p>
      <div class="rva-notification-content">
        <ul class="rva-notification-list" aria-label="Your notifications"></ul>
        <div class="rva-notification-pages" role="group" aria-label="Notification pages" hidden>
          <button type="button" data-notice-prev>Previous</button>
          <button type="button" data-notice-next>Next</button>
        </div>
        <details class="rva-notification-settings">
          <summary>Notification preferences</summary>
          <p class="rva-notification-status" data-preference-status role="status"></p>
          <button type="button" data-preference-retry hidden>Retry</button>
          <form hidden>
            <fieldset>
              <legend>Delivery preferences</legend>
              <div class="rva-notification-options" data-delivery-options></div>
            </fieldset>
            <fieldset>
              <legend>Quiet hours</legend>
              <div data-quiet-option></div>
              <div class="rva-notification-options" data-quiet-hours hidden>
                <label>Start <input name="quiet_hours_start" type="time" step="1"></label>
                <label>End <input name="quiet_hours_end" type="time" step="1"></label>
                <label>Time zone <input name="time_zone" type="text" placeholder="America/Chicago" autocomplete="off"></label>
              </div>
            </fieldset>
            <button type="submit">Save preferences</button>
          </form>
        </details>
      </div>`;

    const find = (selector) => panel.querySelector(selector);
    const create = (tag) => root.ownerDocument.createElement(tag);
    const filters = panel.querySelectorAll("[data-notice-filter]");
    const markAll = find(".rva-notification-mark-all");
    const countText = find("[data-notice-count]");
    const status = find("[data-notice-status]");
    const list = find(".rva-notification-list");
    const pages = find(".rva-notification-pages");
    const previous = find("[data-notice-prev]");
    const next = find("[data-notice-next]");
    const settings = find(".rva-notification-settings");
    const preferenceStatus = find("[data-preference-status]");
    const retryPreferences = find("[data-preference-retry]");
    const form = settings.querySelector("form");
    const savePreferences = form.querySelector("button");
    const quietHours = find("[data-quiet-hours]");

    for (const [key, text] of preferenceFields) {
      const label = create("label");
      const input = create("input");
      input.type = "checkbox";
      input.name = key;
      label.append(input, text);
      const target = key === "quiet_hours_enabled" ? "[data-quiet-option]" : "[data-delivery-options]";
      find(target).append(label);
    }

    let active = false;
    let request = 0;
    let preferenceRequest = 0;
    let preferencesLoaded = false;
    let preferencesBusy = false;
    let page = 0;
    let unreadOnly = false;
    let unreadCount = null;
    let visibleRows = 0;

    function updateNoticeStatus(message, isError = false) {
      status.textContent = message;
      status.classList.toggle("is-error", isError);
    }

    function setBusy(busy) {
      list.setAttribute("aria-busy", String(busy));
      filters.forEach((button) => { button.disabled = busy; });
      markAll.disabled = busy || !unreadCount;
      previous.disabled = busy || page === 0;
      next.disabled = busy || !next.dataset.hasNext;
      list.querySelectorAll("button").forEach((button) => { button.disabled = busy; });
    }

    function render(rows) {
      visibleRows = rows.length;
      list.replaceChildren();
      for (const row of rows) {
        const item = create("li");
        const isUnread = row.status === "unread";
        item.className = "rva-notification-row";
        item.classList.toggle("is-unread", isUnread);
        const icon = create("span");
        icon.className = "rva-notification-icon";
        icon.setAttribute("aria-hidden", "true");
        const copy = create("div");
        copy.className = "rva-notification-copy";
        const title = create("h3");
        title.textContent = row.title;
        copy.append(title);
        if (row.body) {
          const body = create("p");
          body.textContent = row.body;
          copy.append(body);
        }
        const date = new Date(row.created_at);
        if (row.created_at && !Number.isNaN(date.getTime())) {
          const time = create("time");
          time.dateTime = row.created_at;
          time.textContent = date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
          copy.append(time);
        }
        const actions = create("div");
        actions.className = "rva-notification-actions";
        const state = create("span");
        state.textContent = isUnread ? "Unread" : "Read";
        actions.append(state);
        if (isUnread) {
          const read = create("button");
          read.type = "button";
          read.textContent = "Mark as read";
          read.setAttribute("aria-label", `Mark ${row.title} as read`);
          read.addEventListener("click", () => markRead(row.id));
          actions.append(read);
        }
        item.append(icon, copy, actions);
        list.append(item);
      }
    }

    async function refresh(successMessage = "") {
      if (!active) return;
      const current = ++request;
      setBusy(true);
      updateNoticeStatus("Loading notifications…");
      try {
        const start = page * pageSize;
        const notifications = ownNotifications(client, userId, notificationFields);
        const filtered = unreadOnly ? notifications.eq("status", "unread") : notifications.neq("status", "dismissed");
        const [results, count] = await Promise.all([
          filtered.order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + pageSize),
          getUnreadCount(client, userId)
        ]);
        if (current !== request) return;
        if (results.error) throw new Error("Notifications unavailable");

        unreadCount = count;
        countText.textContent = `${unreadCount} unread`;
        onUnreadCountChange?.(unreadCount);
        const rows = results.data || [];
        if (!rows.length && page > 0) {
          page = 0;
          return refresh(successMessage);
        }

        next.dataset.hasNext = rows.length > pageSize ? "true" : "";
        pages.hidden = page === 0 && !next.dataset.hasNext;
        render(rows.slice(0, pageSize));
        const emptyMessage = unreadOnly ? "You have no unread notifications." : "You have no notifications yet.";
        updateNoticeStatus(rows.length ? successMessage : emptyMessage);
      } catch {
        if (current !== request) return;
        unreadCount = null;
        countText.textContent = "";
        onUnreadCountChange?.(null);
        pages.hidden = true;
        render([]);
        updateNoticeStatus("Notifications could not be loaded. Select a filter to try again.", true);
      } finally {
        if (current === request) setBusy(false);
      }
    }

    async function markRead(id) {
      if (!active) return;
      const current = ++request;
      setBusy(true);
      updateNoticeStatus("Updating notifications…");
      try {
        const result = id
          ? await client.rpc("update_my_notification", { p_notification_id: id, p_action: "read" })
          : await client.rpc("mark_all_my_notifications_read");
        if (current !== request) return;
        if (result.error || (id && result.data !== true)) throw new Error("Update unavailable");
        if (!id) page = 0;
        else if (unreadOnly && visibleRows === 1) page = Math.max(0, page - 1);
        await refresh(id ? "Notification marked as read." : "All notifications marked as read.");
      } catch {
        if (current !== request) return;
        updateNoticeStatus("Could not mark notifications as read. Try again.", true);
        setBusy(false);
      }
    }

    function updateQuietHours() {
      const enabled = form.elements.quiet_hours_enabled.checked;
      quietHours.hidden = !enabled;
      quietHours.querySelectorAll("input").forEach((input) => { input.required = enabled; });
    }

    async function loadPreferences() {
      if (!active || preferencesLoaded || preferencesBusy) return;
      const current = ++preferenceRequest;
      preferencesBusy = true;
      retryPreferences.hidden = true;
      preferenceStatus.textContent = "Loading preferences…";
      const fields = [...preferenceFields.map(([key]) => key), "quiet_hours_start", "quiet_hours_end", "time_zone"];
      try {
        const { data, error } = await client.from("my_notification_preferences").select(fields.join(",")).maybeSingle();
        if (current !== preferenceRequest) return;
        if (error) throw error;
        if (!data) {
          const access = await client.rpc("member_paid_access_allowed");
          if (current !== preferenceRequest) return;
          if (access.error) throw access.error;
          if (access.data !== true) {
            preferencesLoaded = true;
            preferenceStatus.textContent = "Notification preferences are not yet available for your account.";
            return;
          }
        }
        for (const [key, , fallback] of preferenceFields) form.elements[key].checked = data?.[key] ?? fallback;
        form.elements.quiet_hours_start.value = data?.quiet_hours_start || "";
        form.elements.quiet_hours_end.value = data?.quiet_hours_end || "";
        form.elements.time_zone.value = data?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone || "";
        updateQuietHours();
        form.hidden = false;
        preferencesLoaded = true;
        preferenceStatus.textContent = "";
      } catch {
        if (current !== preferenceRequest) return;
        retryPreferences.hidden = false;
        preferenceStatus.textContent = "Preferences could not be loaded.";
      } finally {
        if (current === preferenceRequest) preferencesBusy = false;
      }
    }

    form.elements.quiet_hours_enabled.addEventListener("change", updateQuietHours);
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!active || preferencesBusy || !form.reportValidity()) return;
      const current = ++preferenceRequest;
      const values = Object.fromEntries(preferenceFields.map(([key]) => [key, form.elements[key].checked]));
      if (values.quiet_hours_enabled) {
        values.quiet_hours_start = form.elements.quiet_hours_start.value;
        values.quiet_hours_end = form.elements.quiet_hours_end.value;
        values.time_zone = form.elements.time_zone.value.trim();
      }
      preferencesBusy = true;
      savePreferences.disabled = true;
      preferenceStatus.textContent = "Saving preferences…";
      try {
        const { error } = await client.rpc("update_my_notification_preferences", { p_preferences: values });
        if (current !== preferenceRequest) return;
        if (error) throw error;
        preferenceStatus.textContent = "Notification preferences saved.";
      } catch {
        if (current !== preferenceRequest) return;
        preferenceStatus.textContent = "Preferences could not be saved. Check your settings and try again.";
      } finally {
        if (current === preferenceRequest) {
          preferencesBusy = false;
          savePreferences.disabled = false;
        }
      }
    });

    for (const button of filters) {
      button.addEventListener("click", () => {
        if (!active) return;
        unreadOnly = button.dataset.noticeFilter === "unread";
        filters.forEach((filter) => filter.setAttribute("aria-pressed", String(filter === button)));
        page = 0;
        refresh();
      });
    }
    markAll.addEventListener("click", () => markRead());
    previous.addEventListener("click", () => { if (active && page > 0) { page -= 1; refresh(); } });
    next.addEventListener("click", () => { if (active && next.dataset.hasNext) { page += 1; refresh(); } });
    retryPreferences.addEventListener("click", loadPreferences);
    settings.addEventListener("toggle", () => { if (settings.open) loadPreferences(); });

    return {
      load() {
        if (!active) root.replaceChildren(panel);
        active = true;
        return refresh();
      },
      clear() {
        active = false;
        request += 1;
        preferenceRequest += 1;
        preferencesLoaded = false;
        preferencesBusy = false;
        page = 0;
        unreadOnly = false;
        unreadCount = null;
        countText.textContent = "";
        updateNoticeStatus("");
        render([]);
        next.dataset.hasNext = "";
        pages.hidden = true;
        filters.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.noticeFilter === "all")));
        form.reset();
        savePreferences.disabled = false;
        form.hidden = true;
        retryPreferences.hidden = true;
        settings.open = false;
        preferenceStatus.textContent = "";
        panel.remove();
      }
    };
  }

  window.RVAMemberNotifications = { mount, getUnreadCount };
})();
