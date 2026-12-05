(function () {
  "use strict";

  const dateLabel = new Intl.DateTimeFormat(undefined, {
    weekday: "long", month: "long", day: "numeric", timeZone: "UTC"
  });
  const appointmentLabel = new Intl.DateTimeFormat(undefined, {
    weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
  });
  const numberLabel = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function number(value) {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }

  function percentage(value) {
    const amount = number(value);
    return amount === null ? null : Math.min(100, Math.round(amount));
  }

  function displayDate(value, formatter) {
    if (!value) return null;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return null;
    const time = element("time", null, formatter.format(date));
    time.dateTime = value;
    return time;
  }

  function panel(id, heading) {
    const section = element("section", "dashboard-panel");
    section.id = id;
    const title = element("h2", "dashboard-title", heading);
    title.id = id + "-title";
    section.setAttribute("aria-labelledby", title.id);
    section.append(title);
    return section;
  }

  function greeting(data) {
    const firstName = typeof data.first_name === "string" ? data.first_name.trim() : "";
    const header = element("header", "dashboard-greeting");
    const copy = element("div", "dashboard-greeting-copy");
    const date = displayDate(data.date, dateLabel);
    const hour = new Date().getHours();
    const partOfDay = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
    if (date) copy.append(date);
    const title = element("h1", null, firstName ? "Good " + partOfDay + ", " + firstName + "!" : "Welcome back!");
    title.id = "client-dashboard-title";
    copy.append(title);
    header.append(copy);

    if (firstName) {
      const avatar = element("span", "dashboard-avatar", Array.from(firstName)[0].toLocaleUpperCase());
      avatar.setAttribute("aria-hidden", "true");
      header.append(avatar);
    }
    return header;
  }

  function overview(data, habitPercent) {
    const summary = element("div", "dashboard-overview");
    const ring = element("section", "dashboard-score");
    const healthScore = percentage(data.health_score);
    const title = healthScore === null ? "Habits today" : "Health score";
    const ringValue = healthScore ?? habitPercent;
    const heading = element("h2", "dashboard-score-title", title);
    heading.id = "client-overview-title";
    ring.setAttribute("aria-labelledby", heading.id);
    const graphic = element("div", "dashboard-score-ring");
    graphic.style.setProperty("--dashboard-score", (ringValue ?? 0) * 2.7 + "deg");
    const display = ringValue === null ? "—" : String(ringValue) + (healthScore === null ? "%" : "");
    const value = element("strong", "dashboard-score-value", display);
    let caption = "Out of 100";
    if (healthScore === null) {
      caption = ringValue !== null ? "Completed" : Array.isArray(data.habits) ? "No habits due" : "Unavailable";
    }
    graphic.append(value, element("span", "dashboard-score-caption", caption));
    ring.append(heading, graphic);

    const shortcuts = element("div", "dashboard-shortcuts");
    const streak = number(data.streak);
    if (streak !== null) {
      const streakCard = element("div", "dashboard-shortcut dashboard-streak");
      const label = element("span", "dashboard-shortcut-label", "Habit streak");
      const duration = streak === 30 ? "30+ days" : numberLabel.format(streak) + (streak === 1 ? " day" : " days");
      const days = element("strong", null, duration);
      streakCard.append(label, days);
      shortcuts.append(streakCard);
    }
    for (const [href, label, text] of [
      ["#progress", "Your journey", "View progress"],
      ["#roadmap", "Vitality", "View roadmap"]
    ]) {
      const link = element("a", "dashboard-shortcut dashboard-progress-link");
      link.href = href;
      const arrow = element("span", "dashboard-shortcut-arrow");
      arrow.setAttribute("aria-hidden", "true");
      link.append(
        element("span", "dashboard-shortcut-label", label),
        element("strong", null, text),
        arrow
      );
      shortcuts.append(link);
    }
    summary.append(ring, shortcuts);
    return summary;
  }

  function habitSnapshot(habits, completeCount) {
    const section = panel("client-habits", "Today’s habits");
    if (habits === null) {
      section.append(element("p", "dashboard-empty", "Today’s habits are unavailable."));
      return section;
    }
    if (!habits.length) {
      section.append(element("p", "dashboard-empty", "No habits are due today."));
      return section;
    }
    const status = element("span", "dashboard-badge", completeCount + " of " + habits.length + " complete");
    section.querySelector("h2").append(status);
    const list = element("ul", "dashboard-list");
    for (const habit of habits) {
      const item = element("li", "dashboard-list-row");
      const state = element("span", "dashboard-check" + (habit.completed ? " is-complete" : ""), habit.completed ? "✓" : "");
      state.setAttribute("aria-hidden", "true");
      const copy = element("span", "dashboard-list-copy", habit.name || "Habit");
      const value = number(habit.value);
      const target = number(habit.target);
      if (target !== null && (value !== null || habit.unit)) {
        const goal = [value === null ? null : numberLabel.format(value), numberLabel.format(target)].filter(Boolean).join(" / ");
        const description = [goal, habit.unit].filter(Boolean).join(" ");
        copy.append(element("small", null, description));
      }
      item.append(state, copy, element("span", "dashboard-list-status", habit.completed ? "Done" : "Due"));
      list.append(item);
    }
    section.append(list);
    return section;
  }

  function nutritionSnapshot(nutrition) {
    const section = panel("client-nutrition", "Today’s nutrition");
    if (!nutrition) {
      section.append(element("p", "dashboard-empty", "Today’s nutrition is unavailable."));
      return section;
    }
    const stats = element("dl", "dashboard-nutrition-stats");
    const trackedTotals = [
      ["Entries logged", number(nutrition.logged_entries), ""],
      ["Logged adherence", percentage(nutrition.average_logged_adherence), "%"]
    ];
    for (const [label, value, unit] of trackedTotals) {
      if (value === null) continue;
      const tile = element("div", "dashboard-nutrition-stat");
      tile.append(element("dt", null, label), element("dd", null, numberLabel.format(value) + unit));
      stats.append(tile);
    }
    if (stats.childElementCount) section.append(stats);

    const planned = number(nutrition.planned);
    const done = number(nutrition.completed);
    const meals = Array.isArray(nutrition.meals) ? nutrition.meals : [];
    if (planned && done !== null) {
      section.querySelector("h2").append(element("span", "dashboard-badge", done + " of " + planned + " meals"));
    }
    if (!meals.length && !planned) {
      section.append(element("p", "dashboard-empty", "No meals are scheduled today."));
      return section;
    }

    const list = element("ul", "dashboard-list");
    for (const meal of meals) {
      const item = element("li", "dashboard-list-row dashboard-meal-row");
      const copy = element("span", "dashboard-list-copy", meal.name || "Meal");
      if (meal.slot) copy.append(element("small", null, meal.slot.replace(/[_-]/g, " ")));
      item.append(copy, element("span", "dashboard-list-status", meal.completed ? "Done" : "Planned"));
      list.append(item);
    }
    if (list.childElementCount) section.append(list);
    return section;
  }

  function courseSnapshot(course) {
    const section = panel("client-course", "Current course");
    if (!course?.title) {
      section.append(element("p", "dashboard-empty", "Your course will appear here when it’s assigned."));
      return section;
    }
    const content = element("div", "dashboard-course");
    content.append(element("h3", null, course.title));
    const value = percentage(course.progress_percent);
    if (value !== null) {
      const progress = element("progress", "dashboard-course-progress");
      progress.max = 100;
      progress.value = value;
      progress.setAttribute("aria-label", "Course progress");
      content.append(element("p", null, value + "% complete"), progress);
    } else {
      content.append(element("p", null, "Course progress unavailable"));
    }
    section.append(content);
    return section;
  }

  function nextCoaching(coaching) {
    const section = panel("client-coaching", "Next coaching");
    if (!coaching) {
      section.append(element("p", "dashboard-empty", "No upcoming coaching session is scheduled."));
      return section;
    }
    const row = element("div", "dashboard-coaching");
    const mark = element("span", "dashboard-coaching-icon", "◷");
    mark.setAttribute("aria-hidden", "true");
    const copy = element("div", "dashboard-coaching-copy");
    const when = displayDate(coaching.date, appointmentLabel);
    copy.append(when || element("strong", null, "Time being confirmed"));
    const details = [
      coaching.coach_name ? "With " + coaching.coach_name : null,
      coaching.format?.replace(/[_-]/g, " ")
    ].filter(Boolean);
    if (details.length) copy.append(element("small", null, details.join(" · ")));
    row.append(mark, copy);
    section.append(row);
    return section;
  }

  function messagesPanel(unread, messages) {
    const details = element("details", "dashboard-panel dashboard-messages");
    details.id = "client-messages";
    const entry = element("summary", "dashboard-message-entry");
    const symbol = element("span", "dashboard-message-icon");
    symbol.setAttribute("aria-hidden", "true");
    const label = element("span", "dashboard-title", "Messages");
    const count = number(unread);
    const status = count === null ? "Unread unavailable" : count + " unread";
    const chevron = element("span", "dashboard-message-chevron");
    chevron.setAttribute("aria-hidden", "true");
    entry.append(symbol, label, element("span", "dashboard-badge", status), chevron);
    details.append(entry);

    if (!Array.isArray(messages) || !messages.length) {
      const empty = Array.isArray(messages) ? "No conversations yet." : "Messages are unavailable.";
      details.append(element("p", "dashboard-empty", empty));
      return details;
    }
    const list = element("ul", "dashboard-list dashboard-conversations");
    for (const message of messages) {
      const row = element("li", "dashboard-list-row");
      const copy = element("span", "dashboard-list-copy", message.title || "Coaching conversation");
      if (message.preview) copy.append(element("small", null, message.preview));
      row.append(copy);
      if (number(message.unread_count) > 0) {
        row.append(element("span", "dashboard-badge", message.unread_count + " unread"));
      }
      list.append(row);
    }
    details.append(list);
    return details;
  }

  function render(target, data) {
    const habits = Array.isArray(data.habits) ? data.habits : null;
    const completeCount = habits?.filter((habit) => habit.completed).length ?? 0;
    const habitPercent = habits?.length ? Math.round(completeCount * 100 / habits.length) : null;
    target.classList.add("rva-client-dashboard");
    target.setAttribute("aria-labelledby", "client-dashboard-title");

    const primary = element("div", "dashboard-main");
    primary.append(overview(data, habitPercent), habitSnapshot(habits, completeCount));
    const secondary = element("div", "dashboard-secondary");
    secondary.append(
      nutritionSnapshot(data.nutrition),
      courseSnapshot(data.course),
      nextCoaching(data.next_coaching),
      messagesPanel(data.unread_messages, data.messages)
    );
    const columns = element("div", "dashboard-columns");
    columns.append(primary, secondary);
    target.replaceChildren(greeting(data), columns);
  }

  window.RVAClientDashboard = { render };
}());
