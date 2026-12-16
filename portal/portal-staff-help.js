(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  const get = (name) => document.getElementById("staff-help-" + name);
  const panel = get("panel");
  if (!portal || !panel) return;

  const categories = [
    "Payments and Billing", "Clients", "Courses and Content", "Nutrition and Recipes",
    "Workouts and Exercises", "Scheduling", "Messaging and Files", "Advocates and Staff", "Settings"
  ];
  const questionWords = new Set("a an are can could do does for from how i in is it me my of on please should the to what where which with would you".split(" "));
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
  const library = get("library");
  const view = get("view");
  const queryInput = get("search");
  const topicsButton = get("topics");
  const addButton = get("add");
  const retryButton = get("retry");
  const editor = get("editor");
  const title = get("article-title");
  const category = get("category");
  const availability = get("availability");
  const steps = get("steps");
  const note = get("note");
  const keywords = get("keywords");
  const status = get("status");
  const editorStatus = get("editor-status");
  const tasks = portal.createAuthenticatedTaskGuard();

  let articles = null;
  let canEdit = false;
  let query = "";
  let editing = null;
  let busy = false;
  let refreshOnCancel = false;
  let savedArticle = null;
  let active = inHelp();

  function node(tag, content, className) {
    const element = document.createElement(tag);
    if (content) element.textContent = content;
    if (className) element.className = className;
    return element;
  }

  function terms(value) {
    return (value.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").match(/[a-z0-9]+/g) || [])
      .filter((word) => !questionWords.has(word))
      .map((word) => word.length > 3 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word);
  }

  function rank(question) {
    const tokens = [...new Set(terms(question))];
    if (!tokens.length) return [];
    const phrase = tokens.join(" ");
    return articles.map((article) => {
      const name = terms(article.title);
      const tags = article.keywords.flatMap(terms);
      const body = terms([article.note, ...article.steps].join(" "));
      const weights = tokens.map((token) =>
        (name.includes(token) ? 12 : 0) + (tags.includes(token) ? 8 : 0) + (body.includes(token) ? 2 : 0)
      );
      const matches = weights.filter(Boolean).length;
      const titlePhrase = name.join(" ");
      const score = weights.reduce((sum, weight) => sum + weight, 0)
        + (titlePhrase === phrase ? 32 : 0) + (matches === tokens.length ? 24 : 0);
      return { article, matches, score };
    }).filter(({ matches }) => matches > 0)
      .sort((a, b) => b.matches - a.matches || b.score - a.score || a.article.title.localeCompare(b.article.title))
      .map(({ article }) => article);
  }

  function inHelp() {
    return document.body.dataset.raWorkspace === "help";
  }

  function articleSlug() {
    return location.hash.match(/^#help\/(.+)$/)?.[1];
  }

  function articleLink(article, includeCategory) {
    const link = node("a", article.title);
    link.href = "#help/" + article.slug;
    if (includeCategory) link.append(node("span", article.category, "staff-help-result-topic"));
    return link;
  }

  function heading(text) {
    const titleNode = node("h3", text);
    titleNode.tabIndex = -1;
    return titleNode;
  }

  function renderTopics() {
    const list = node("div", "", "staff-help-topics");
    for (const name of categories) {
      const group = node("section", "", "staff-help-topic");
      const groupTitle = node("h4", name);
      groupTitle.id = "staff-help-topic-" + categories.indexOf(name);
      group.setAttribute("aria-labelledby", groupTitle.id);
      group.append(groupTitle);
      const entries = articles.filter((article) => article.category === name)
        .sort((a, b) => a.title.localeCompare(b.title));
      if (entries.length) {
        const links = node("ul");
        for (const article of entries) {
          const item = node("li");
          item.append(articleLink(article, false));
          links.append(item);
        }
        group.append(links);
      } else {
        group.append(node("p", "No articles yet.", "panel-note"));
      }
      list.append(group);
    }
    view.append(heading("Browse by topic"), list);
  }

  function renderResults() {
    const results = rank(query);
    view.append(heading("Search results"));
    if (!results.length) {
      view.append(node("p", "No articles found. Try a different question or browse all topics.", "empty-state"));
      return;
    }
    const list = node("ol", "", "staff-help-results");
    for (const article of results) {
      const item = node("li");
      item.append(articleLink(article, true));
      list.append(item);
    }
    view.append(list);
  }

  function renderArticle(article) {
    const content = node("article", "", "staff-help-article");
    const updated = node("p", "Last updated ", "staff-help-updated");
    const time = node("time", dateFormat.format(new Date(article.lastUpdated)));
    time.dateTime = article.lastUpdated;
    updated.append(time);
    content.append(node("p", article.category, "section-kicker"), heading(article.title), updated);
    if (article.steps.length) {
      const list = node("ol");
      for (const step of article.steps) list.append(node("li", step));
      content.append(list);
    }
    if (article.note || article.availability === "unavailable") {
      const notice = node("div", "", "staff-help-note");
      if (article.availability === "unavailable") notice.append(node("strong", "Not available in the staff portal"));
      if (article.note) notice.append(node("p", article.note));
      content.append(notice);
    }
    if (article.slug === "edit-a-course-module" && article.availability === "available" &&
        portal.hasPermission?.("learning.manage") === true) {
      const session = portal.captureStaffSession();
      const courses = document.querySelector('[data-program-content="courses"]');
      const workspace = document.querySelector('button[data-workspace="content-library"]:not([data-target])');
      if (courses && workspace) {
        const open = node("button", "Open Courses", "primary-button compact");
        open.type = "button";
        open.addEventListener("click", () => {
          if (!portal.isStaffSessionCurrent(session) || portal.hasPermission("learning.manage") !== true) return;
          workspace.click();
          courses.click();
          courses.focus();
        });
        content.append(open);
      }
    }
    if (canEdit) {
      const edit = node("button", "Edit article", "secondary-button compact");
      edit.type = "button";
      edit.addEventListener("click", () => openEditor(article));
      content.append(edit);
    }
    view.append(content);
  }

  function render(focus = false) {
    if (!articles || !inHelp() || !portal.captureStaffSession()) return;
    const slug = articleSlug();
    const article = articles.find((entry) => entry.slug === slug);
    library.hidden = false;
    addButton.hidden = !canEdit;
    topicsButton.hidden = !slug && !query;
    view.replaceChildren();
    if (article) renderArticle(article);
    else if (slug) view.append(heading("Article unavailable"), node("p", "Choose another article from All topics."));
    else if (query) renderResults();
    else renderTopics();
    if (focus === true) view.querySelector("h3")?.focus({ preventScroll: true });
  }

  async function request(task, method, payload) {
    const { data, error } = await portal.authClient.auth.getSession();
    const session = data?.session;
    if (error || !session?.access_token || session.user?.id !== task.session.userId || !tasks.current(task)) {
      throw new Error("auth_required");
    }
    const headers = { Authorization: "Bearer " + session.access_token };
    if (payload) headers["Content-Type"] = "application/json";
    const response = await fetch("/api/staff-help", {
      method, headers, cache: "no-store", ...(payload ? { body: JSON.stringify(payload) } : {})
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "service_unavailable");
    return result;
  }

  async function load() {
    const task = tasks.begin();
    if (!task || !tasks.current(task)) return;
    retryButton.hidden = true;
    portal.showStatus(status, "Loading staff help…");
    try {
      const result = await request(task, "GET");
      if (!tasks.current(task)) return;
      articles = result.articles;
      canEdit = result.canEdit;
      panel.classList.remove("staff-help-paused");
      if (!canEdit || editor.hidden) {
        hideEditor();
        render();
      } else if (busy) {
        setSaving(false);
        portal.showStatus(editorStatus, "Review your changes and save again.");
      }
      portal.showStatus(status, "");
    } catch (error) {
      if (!tasks.current(task)) return;
      reset();
      retryButton.hidden = false;
      const message = error.message === "staff_access_required"
        ? "Staff help requires an active staff account."
        : "Staff help could not load. Try again.";
      portal.showStatus(status, message, "error");
    }
  }

  function navigate(slug) {
    const hash = slug ? "#help/" + slug : "#help";
    if (location.hash === hash) render(true);
    else location.hash = hash;
  }

  function showTopics() {
    query = "";
    queryInput.value = "";
    navigate();
  }

  function updateEditorFields() {
    const available = availability.value === "available";
    steps.closest("label").hidden = !available;
    steps.required = available;
    note.required = !available;
  }

  function openEditor(article) {
    const staff = portal.captureStaffSession();
    if (!canEdit || !portal.isStaffSessionCurrent(staff)) return;
    editing = article;
    refreshOnCancel = false;
    get("editor-title").textContent = article ? "Edit article" : "New article";
    title.value = article?.title || "";
    category.value = article?.category || categories[0];
    availability.value = article?.availability || "available";
    steps.value = article?.steps.join("\n") || "";
    note.value = article?.note || "";
    keywords.value = article?.keywords.join("\n") || "";
    updateEditorFields();
    portal.showStatus(status, "");
    portal.showStatus(editorStatus, "");
    library.hidden = true;
    addButton.hidden = true;
    editor.hidden = false;
    title.focus();
  }

  function hideEditor() {
    editor.hidden = true;
    editor.reset();
    editing = null;
    setSaving(false);
    refreshOnCancel = false;
  }

  function setSaving(saving) {
    busy = saving;
    for (const field of editor.elements) field.disabled = saving;
  }

  function lines(input) {
    return input.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  }

  function saveError(key) {
    const messages = {
      auth_required: "Sign in to save this article.",
      staff_access_required: "Staff access is required to save this article.",
      editor_access_required: "Your account no longer has permission to edit articles.",
      article_exists: "An article with this title already exists. Choose a different title.",
      article_not_found: "This article is no longer available.",
      article_conflict: "Someone saved a newer version. Copy your changes, then cancel and reopen the editor to see the latest version.",
      invalid_article: "Check the title, the steps and availability, and keep each keyword under 81 characters."
    };
    return messages[key] || "The article could not be saved. Try again.";
  }

  async function save(event) {
    event.preventDefault();
    if (!canEdit || busy) return;
    const task = tasks.begin();
    if (!task || !tasks.current(task)) return;
    const payload = {
      title: title.value.trim(), category: category.value, availability: availability.value,
      steps: availability.value === "available" ? lines(steps) : [], note: note.value.trim(), keywords: lines(keywords),
      ...(editing ? { slug: editing.slug, version: editing.version } : {})
    };
    if (!payload.title || (payload.availability === "available" && !payload.steps.length) ||
        (payload.availability === "unavailable" && !payload.note) || payload.steps.length > 30 ||
        payload.steps.some((step) => step.length > 1200) || payload.keywords.length > 40 ||
        payload.keywords.some((keyword) => keyword.length > 80)) {
      portal.showStatus(editorStatus, "Enter a title and the required steps or note. Use up to 30 steps and 40 keywords.", "error");
      return;
    }
    setSaving(true);
    portal.showStatus(editorStatus, "Saving article…");
    try {
      const { article } = await request(task, editing ? "PATCH" : "POST", payload);
      if (!tasks.current(task)) return;
      articles = [...articles.filter((entry) => entry.slug !== article.slug), article];
      if (editor.hidden) {
        render();
        return;
      }
      hideEditor();
      savedArticle = article.slug;
      navigate(article.slug);
      portal.showStatus(status, "Article saved.", "success");
    } catch (error) {
      if (!tasks.current(task)) return;
      refreshOnCancel = ["article_conflict", "article_not_found", "editor_access_required"].includes(error.message);
      portal.showStatus(editorStatus, saveError(error.message), "error");
    } finally {
      if (tasks.current(task)) setSaving(false);
    }
  }

  for (const name of categories) {
    const option = node("option", name);
    option.value = name;
    category.append(option);
  }

  get("search-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!articles) return;
    const value = queryInput.value.trim();
    if (!value) { showTopics(); return; }
    query = value;
    navigate();
  });
  topicsButton.addEventListener("click", showTopics);
  retryButton.addEventListener("click", load);
  addButton.addEventListener("click", () => openEditor(null));
  availability.addEventListener("change", updateEditorFields);
  editor.addEventListener("submit", save);
  get("cancel").addEventListener("click", () => {
    const reload = refreshOnCancel;
    hideEditor();
    if (reload) {
      library.hidden = true;
      void load();
    } else render(true);
  });

  function reset() {
    tasks.cancel();
    articles = null;
    canEdit = false;
    query = "";
    savedArticle = null;
    queryInput.value = "";
    view.replaceChildren();
    library.hidden = true;
    addButton.hidden = true;
    retryButton.hidden = true;
    hideEditor();
    panel.classList.remove("staff-help-paused");
    portal.showStatus(status, "");
  }

  document.addEventListener("ra:staff-access-reset", reset);
  document.addEventListener("ra:staff-access-refreshing", () => {
    tasks.cancel();
    panel.classList.add("staff-help-paused");
    if (inHelp()) portal.showStatus(status, "Rechecking staff access…");
  });
  document.addEventListener("ra:staff-access-unavailable", reset);
  document.addEventListener("ra:staff-access-refreshed", () => { if (inHelp()) void load(); });
  document.addEventListener("ra:staff-session-ready", () => { if (inHelp()) void load(); });
  document.addEventListener("ra:workspace-changed", () => {
    if (!inHelp()) {
      if (active) reset();
      active = false;
      return;
    }
    active = true;
    if (articleSlug() !== savedArticle) {
      savedArticle = null;
      portal.showStatus(status, "");
    }
    hideEditor();
    if (articles) render(true);
    else if (retryButton.hidden) void load();
  });
  panel.dataset.staffHelpReady = "true";
})();
