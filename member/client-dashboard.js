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

  function greeting(data, appearance) {
    const firstName = typeof data.first_name === "string" ? data.first_name.trim() : "";
    const header = element("header", "dashboard-greeting");
    const copy = element("div", "dashboard-greeting-copy");
    const date = displayDate(data.date, dateLabel);
    const hour = new Date().getHours();
    const partOfDay = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
    const title = element("h1", null, "Welcome back!");
    if (firstName) {
      title.textContent = "Good " + partOfDay + ", ";
      title.append(element("span", "dashboard-greeting-name", firstName + "!"));
    }
    title.id = "client-dashboard-title";
    title.tabIndex = -1;
    copy.append(title);
    copy.append(element("p", "dashboard-encouragement", "You’ve got this!"));
    if (date) { date.className = "rva-client-visually-hidden"; copy.append(date); }
    header.append(copy);

    const boardPortrait = appearance.boardPortrait === true;
    const initial = Array.from(firstName)[0]?.toLocaleUpperCase();
    const avatar = element("span", "dashboard-avatar", boardPortrait ? "" : initial);
    avatar.classList.toggle("dashboard-avatar-approved", boardPortrait);
    avatar.setAttribute("aria-hidden", "true");
    header.append(avatar);
    return header;
  }

  function overview(data, habitPercent, appearance) {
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
    let caption = typeof data.health_score_caption === "string" && data.health_score_caption.trim()
      ? data.health_score_caption.trim()
      : appearance.boardPortrait === true && healthScore === 92 ? "Excellent" : "";
    if (healthScore === null) {
      caption = ringValue !== null ? "Completed" : Array.isArray(data.habits) ? "No habits due" : "Unavailable";
    }
    graphic.append(value);
    if (caption) graphic.append(element("span", "dashboard-score-caption", caption));
    ring.append(heading, graphic);

    const stats = element("div", "dashboard-stats");
    const streak = number(data.streak);
    const streakCard = element("div", "dashboard-stat dashboard-streak");
    streakCard.append(
      element("span", "dashboard-stat-label", "Streak"),
      element("strong", null, streak === 30 ? "30+" : streak === null ? "—" : numberLabel.format(streak))
    );
    if (streak !== null) streakCard.append(element("small", "dashboard-stat-unit", streak === 1 ? " day" : " days"));
    const level = typeof appearance.level === "string" ? appearance.level.trim() : "";
    const levelCard = element("div", "dashboard-stat dashboard-level");
    levelCard.classList.toggle("dashboard-level-gold", level.toLowerCase() === "gold");
    levelCard.append(element("span", "dashboard-stat-label", "Level"),
      element("strong", "dashboard-level-value", level || "Unassigned"));
    stats.append(streakCard, levelCard);
    summary.append(ring, stats);
    return summary;
  }

  function habitDescription(habit) {
    const value = number(habit.value);
    const target = number(habit.target);
    if (target === null || (value === null && !habit.unit)) return "";
    const goal = [value === null ? null : numberLabel.format(value), numberLabel.format(target)].filter(Boolean).join(" / ");
    return [goal, habit.unit].filter(Boolean).join(" ");
  }

  function habitSnapshot(habits, { checkIn, isCurrent, onComplete }) {
    const section = panel("client-dashboard-habits", "Today’s Journey");
    section.classList.add("dashboard-journey");
    const status = element("a", "dashboard-badge dashboard-progress-link", "View progress");
    status.href = "#progress";
    section.querySelector("h2").append(status);
    if (habits === null) {
      section.append(element("p", "dashboard-empty", "Today’s habits are unavailable."));
      return section;
    }
    if (!habits.length) {
      section.append(element("p", "dashboard-empty", "No habits are due today."));
      return section;
    }
    function updateCompletion() {
      const count = habits.filter((habit) => habit.completed).length;
      status.textContent = Math.round(count * 100 / habits.length) + "% Complete";
      status.setAttribute("aria-label", "View progress. " + count + " of " + habits.length + " habits complete.");
    }
    updateCompletion();
    const list = element("ul", "dashboard-list");
    const feedback = element("p", "dashboard-habit-feedback");
    feedback.setAttribute("role", "status");
    for (const habit of habits) {
      const item = element("li", "dashboard-list-row");
      const state = element("span", "dashboard-check" + (habit.completed ? " is-complete" : ""), habit.completed ? "✓" : "");
      state.setAttribute("aria-hidden", "true");
      const copy = element("span", "dashboard-list-copy", habit.name || "Habit");
      const target = number(habit.target);
      const description = element("small", null, habitDescription(habit));
      description.hidden = !description.textContent;
      copy.append(description);
      if (habit.completed || !habit.id || !target || !checkIn) {
        item.append(state, copy, element("span", "dashboard-list-status" + (habit.completed ? " is-complete" : ""), habit.completed ? "Done" : "Due"));
      } else {
        const name = habit.name || "habit";
        const button = element("button", "dashboard-habit-action", "Check in");
        button.type = "button";
        button.setAttribute("aria-label", "Check in for " + name);
        let key;
        button.addEventListener("click", async () => {
          if (button.disabled || !isCurrent()) return;
          button.disabled = true;
          feedback.textContent = "Saving check-in…";
          try {
            key ||= crypto.randomUUID();
            const snapshot = await checkIn(habit, key);
            if (!isCurrent() || !section.isConnected) return;
            const stored = snapshot?.habits.find((row) => row.id === habit.id);
            if (!stored?.completed) throw new Error("Missing dashboard check-in");
            Object.assign(habit, stored);
            description.textContent = habitDescription(habit);
            description.hidden = !description.textContent;
            state.classList.add("is-complete");
            state.textContent = "✓";
            button.textContent = "Done";
            button.setAttribute("aria-label", "Checked in for " + name);
            updateCompletion();
            feedback.textContent = name + " check-in saved.";
            onComplete(snapshot);
          } catch {
            if (!isCurrent() || !section.isConnected) return;
            button.disabled = false;
            feedback.textContent = "The check-in could not be confirmed. Please try again.";
          }
        });
        item.append(state, copy, button);
      }
      list.append(item);
    }
    section.append(list, feedback);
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

  function render(target, data, { checkIn, isCurrent = () => true, appearance = {} } = {}) {
    const habits = Array.isArray(data.habits) ? data.habits.map((habit) => ({ ...habit })) : null;
    const habitPercent = () => habits?.length
      ? Math.round(habits.filter((habit) => habit.completed).length * 100 / habits.length)
      : null;
    target.classList.add("rva-client-dashboard");
    target.setAttribute("aria-labelledby", "client-dashboard-title");

    const primary = element("div", "dashboard-main");
    let currentOverview = overview(data, habitPercent(), appearance);
    let streak = number(data.streak);
    primary.append(currentOverview, habitSnapshot(habits, {
      checkIn,
      isCurrent,
      onComplete(snapshot) {
        streak = Math.max(streak ?? 0, number(snapshot.streak) ?? 0);
        const updatedOverview = overview({ ...data, streak }, habitPercent(), appearance);
        currentOverview.replaceWith(updatedOverview);
        currentOverview = updatedOverview;
      },
    }));
    const columns = element("div", "dashboard-columns");
    columns.append(primary);
    if (appearance.showSecondary !== false) {
      const secondary = element("div", "dashboard-secondary");
      secondary.append(
        nextCoaching(data.next_coaching),
        messagesPanel(data.unread_messages, data.messages),
        courseSnapshot(data.course),
        nutritionSnapshot(data.nutrition)
      );
      columns.append(secondary);
    }
    target.replaceChildren(greeting(data, appearance), columns);
  }

  window.RVAClientDashboard = { render };
}());
