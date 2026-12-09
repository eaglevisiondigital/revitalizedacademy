(function (root) {
  "use strict";

  function element(document, tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function httpsLink(document, value, title) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password) return null;
      const link = element(document, "a", title);
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      return link;
    } catch {
      return null;
    }
  }

  function youtubeEmbed(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
      let id;
      if (url.hostname === "youtu.be") id = url.pathname.slice(1);
      else if (["youtube.com", "www.youtube.com", "m.youtube.com", "www.youtube-nocookie.com"].includes(url.hostname)) {
        id = url.pathname === "/watch" ? url.searchParams.get("v") :
          url.pathname.match(/^\/(?:embed|shorts)\/([^/]+)$/)?.[1];
      }
      return /^[A-Za-z0-9_-]{11}$/.test(id || "") ?
        "https://www.youtube-nocookie.com/embed/" + id + "?playsinline=1" : null;
    } catch {
      return null;
    }
  }

  const textElements = new Set([
    "p", "div", "span", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li",
    "strong", "em", "b", "i", "blockquote", "br", "hr", "pre", "code",
    "table", "thead", "tbody", "tr", "th", "td"
  ]);
  const discardedElements = new Set(["script", "style", "iframe", "object", "svg", "math", "template"]);

  function renderWritten(document, html) {
    const source = document.createElement("template");
    source.innerHTML = html;
    const output = element(document, "div", null, "rva-course-written");

    function copy(parent, children) {
      for (const child of children) {
        if (child.nodeType === 3) {
          parent.append(document.createTextNode(child.data));
          continue;
        }
        if (child.nodeType !== 1 || discardedElements.has(child.localName)) continue;
        const tag = child.localName;
        const node = tag === "a" ? httpsLink(document, child.getAttribute("href")) :
          textElements.has(tag) ? element(document, tag) : null;
        copy(node || parent, child.childNodes);
        if (node) parent.append(node);
      }
    }

    copy(output, source.content.childNodes);
    return output;
  }

  let apiReady;
  function youtubeAPI() {
    if (root.YT?.Player) return Promise.resolve(root.YT);
    if (!apiReady) {
      apiReady = new Promise((resolve, reject) => {
        const script = root.document.createElement("script");
        const timeout = root.setTimeout(fail, 15000);
        function fail() {
          root.clearTimeout(timeout);
          script.remove();
          reject(new Error("YouTube player API unavailable"));
        }
        root.onYouTubeIframeAPIReady = () => {
          root.clearTimeout(timeout);
          resolve(root.YT);
        };
        script.src = "https://www.youtube.com/iframe_api";
        script.onerror = fail;
        root.document.head.append(script);
      }).catch(error => {
        apiReady = null;
        throw error;
      });
    }
    return apiReady;
  }

  function trackPlayback(frame, initialSeconds, save, report) {
    let player, timer;
    let disposed = false;
    let played = false;
    let lastQueued = initialSeconds;

    async function checkpoint() {
      if (!played) return;
      const position = Math.floor(player?.getCurrentTime());
      if (!Number.isFinite(position) || position < 0 || position === lastQueued) return;
      const previous = lastQueued;
      lastQueued = position;
      try {
        await save(position);
        if (!disposed) report("");
      } catch {
        if (lastQueued === position) lastQueued = previous;
        if (!disposed) report("Video position could not be saved.");
      }
    }

    youtubeAPI().then(api => {
      if (disposed) return;
      player = new api.Player(frame, {
        events: {
          onStateChange(event) {
            if (disposed) return;
            root.clearInterval(timer);
            if (event.data === api.PlayerState.PLAYING) {
              played = true;
              timer = root.setInterval(checkpoint, 5000);
            } else if (event.data === api.PlayerState.PAUSED || event.data === api.PlayerState.ENDED) {
              void checkpoint();
            }
          }
        }
      });
    }).catch(() => {
      if (!disposed) report("Video position tracking is unavailable.");
    });

    return (savePosition = false) => {
      if (savePosition) void checkpoint();
      disposed = true;
      root.clearInterval(timer);
      player?.destroy();
    };
  }

  function render(container, lesson, actions = {}) {
    const document = container.ownerDocument;
    const make = (tag, text, className) => element(document, tag, text, className);

    const shell = make("div", null, "rva-course-workspace");
    const media = make("aside", null, "rva-course-media");
    const body = make("article", null, "rva-course-teaching");
    const playbackStatus = make("div");
    playbackStatus.setAttribute("role", "status");
    const embed = youtubeEmbed(lesson.media_url);
    let frame;
    if (embed) {
      const url = new URL(embed);
      if (lesson.playback_seconds > 0) url.searchParams.set("start", lesson.playback_seconds);
      if (actions.savePlayback) {
        url.searchParams.set("enablejsapi", "1");
        url.searchParams.set("origin", root.location.origin);
      }
      frame = make("iframe");
      frame.src = url.href;
      frame.title = lesson.lesson_title || "Lesson video";
      frame.allow = "encrypted-media; picture-in-picture; fullscreen";
      frame.allowFullscreen = true;
      frame.referrerPolicy = "strict-origin-when-cross-origin";
      media.append(frame, playbackStatus);
    } else {
      const recording = httpsLink(document, lesson.media_url, "Open recording");
      media.append(make("p", recording ? "Recording available separately" : "Written lesson"));
      if (recording) media.append(recording);
    }

    if (!embed) shell.classList.add("rva-course-without-video");
    const lessonTitle = make("h3", lesson.lesson_title || "Lesson");
    body.append(lessonTitle);
    body.tabIndex = 0;
    body.setAttribute("aria-label", "Lesson content");
    if (lesson.lesson_description) body.append(make("p", lesson.lesson_description));
    if (lesson.content_html) body.append(renderWritten(document, lesson.content_html));
    if (lesson.written_content) body.append(make("div", lesson.written_content, "rva-course-plain-text"));
    for (const resource of lesson.resources || []) {
      const anchor = httpsLink(document, resource.url, resource.title || "Resource");
      if (anchor) body.append(anchor);
    }

    if (actions.saveWork) {
      const form = make("form");
      function field(parent, prompt, value) {
        const label = make("label", prompt);
        const textarea = make("textarea");
        textarea.value = typeof value === "string" ? value : "";
        textarea.maxLength = 10000;
        label.append(textarea);
        parent.append(label);
        return textarea;
      }
      const questions = lesson.questions || [];
      const answers = [];
      if (questions.length) {
        const questionGroup = make("fieldset");
        questionGroup.append(make("legend", "Lesson Q&A"));
        for (const question of questions) {
          answers.push([question.id, field(questionGroup, question.prompt, lesson.answers?.[question.id])]);
        }
        form.append(questionGroup);
      }
      const notes = field(form, "Personal notes", lesson.notes);
      const save = make("button", "Save lesson work");
      const status = make("p");
      status.setAttribute("role", "status");
      form.append(save, status);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        save.disabled = true;
        status.textContent = "Saving…";
        try {
          await actions.saveWork(notes.value, Object.fromEntries(answers.map(([id, input]) => [id, input.value])));
          status.textContent = "Lesson work saved.";
        } catch {
          status.textContent = "Lesson work could not be saved. Try again.";
        } finally {
          save.disabled = false;
        }
      });
      body.append(form);
    } else if (actions.stateUnavailable) {
      body.append(make("p", "Saved lesson work could not be loaded. Reopen this lesson to try again."));
    }

    if (actions.complete) {
      const button = make("button", "Mark complete");
      button.type = "button";
      const status = make("p");
      status.setAttribute("role", "status");
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await actions.complete();
          button.textContent = "Completed";
          status.textContent = "Lesson complete.";
        } catch {
          button.disabled = false;
          status.textContent = "Progress could not be saved. Try again.";
        }
      });
      body.append(button, status);
    }

    shell.append(media, body);
    container.replaceChildren(shell);
    const stop = frame && actions.savePlayback && trackPlayback(frame, lesson.playback_seconds || 0,
      actions.savePlayback, message => { playbackStatus.textContent = message; });
    return savePosition => { if (stop) stop(savePosition); };
  }

  function mount({ root: container, client, isCurrent, userId }) {
    const document = container.ownerDocument;
    const make = (tag, text, className) => element(document, tag, text, className);
    const button = (label, handler) => {
      const control = make("button", label);
      control.type = "button";
      control.addEventListener("click", handler);
      return control;
    };
    const region = make("div", null, "rva-client-courses");
    const switcher = make("div", null, "rva-course-switcher");
    switcher.setAttribute("role", "group");
    switcher.setAttribute("aria-label", "Course view");
    const library = button("Library", () => showView("library"));
    const myCourses = button("My Courses", () => showView("mine"));
    switcher.append(library, myCourses);
    const listing = make("div", null, "rva-course-list");
    const dialog = make("dialog", null, "rva-course-dialog");
    dialog.setAttribute("aria-labelledby", "rva-client-course-title");
    const header = make("header", null, "rva-course-header");
    const heading = make("h2");
    heading.id = "rva-client-course-title";
    const description = make("p");
    const progress = make("progress");
    progress.max = 100;
    progress.setAttribute("aria-label", "Course progress");
    const progressLabel = make("span");
    const content = make("div", null, "rva-course-content");
    const overview = make("div", null, "rva-course-overview");
    const player = make("div", null, "rva-course-player");
    const closed = button("Close course", closeCourse);
    const back = button("All lessons", showOverview);

    header.append(heading, closed, description, progress, progressLabel);
    content.append(overview, player);
    dialog.append(header, back, content);
    region.append(switcher, listing, dialog);
    container.replaceChildren(region);
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      closeCourse();
    });

    let disposed = false;
    let request = 0;
    let courses = [];
    let thumbnails = new Map();
    let listingReady = false;
    let view = "library";
    let openCourse;
    let courseButton;
    let lessonId;
    let stopPlayback;
    let writeTail = Promise.resolve();
    const active = () => !disposed && isCurrent();
    const current = version => active() && request === version;

    function status(target, message) {
      const text = make("p", message);
      text.setAttribute("role", "status");
      target.replaceChildren(text);
    }

    function showProgress(value) {
      progress.value = value;
      progressLabel.textContent = value + "% complete";
    }

    async function result(query) {
      const response = await query;
      if (response.error) throw response.error;
      return response.data;
    }

    function leaveLesson(savePosition) {
      ++request;
      stopPlayback?.(savePosition);
      stopPlayback = null;
      player.replaceChildren();
      player.hidden = true;
    }

    function closeCourse() {
      leaveLesson(active());
      openCourse = null;
      if (dialog.close) dialog.close();
      else dialog.removeAttribute("open");
      const enrollmentId = courseButton?.dataset.enrollmentId;
      renderListing();
      const selected = [...listing.querySelectorAll("button[data-enrollment-id]")]
        .find(control => control.dataset.enrollmentId === enrollmentId);
      (selected || (view === "library" ? library : myCourses)).focus();
      courseButton = null;
    }

    function courseAction(course) {
      if (course.status === "completed") return "Review course";
      return hasStudyActivity(course) ? "Continue course" : "Start course";
    }

    function hasStudyActivity(course) {
      return Boolean(course.last_lesson_id) || course.progress_percent > 0 || course.status === "completed";
    }

    function showView(value) {
      view = value;
      library.setAttribute("aria-pressed", String(view === "library"));
      myCourses.setAttribute("aria-pressed", String(view === "mine"));
      if (listingReady) renderListing();
    }

    function courseEntry(course, featured = false) {
      const entry = make("article", null, featured ? "rva-course-featured" : "rva-course-row");
      const body = make("div", null, "rva-course-entry-copy");
      body.append(make("h3", course.title));
      if (featured && course.description) body.append(make("p", course.description));
      const percent = course.progress_percent || 0;
      if (featured || hasStudyActivity(course)) {
        const meter = make("progress", null, "rva-course-list-progress");
        meter.max = 100;
        meter.value = percent;
        meter.setAttribute("aria-label", course.title + " progress");
        const progress = make("div", null, "rva-course-entry-progress");
        progress.append(make("span", percent + "% complete", "rva-course-progress-copy"), meter);
        body.append(progress);
      } else if (course.estimated_minutes > 0) {
        body.append(make("span", course.estimated_minutes + " min", "rva-course-progress-copy"));
      }
      const label = courseAction(course);
      const control = button(label, () => selectCourse(course, control));
      control.setAttribute("aria-label", label + ": " + course.title);
      control.dataset.enrollmentId = course.enrollment_id;
      const shell = root.RVAClientShell;
      if (featured) {
        control.classList.add("rva-course-featured-control");
      } else if (shell) {
        const actionText = make("span", label, "rva-client-visually-hidden");
        control.replaceChildren(actionText, shell.icon("chevron"));
        control.classList.add("rva-course-chevron-control");
        entry.append(shell.portrait(thumbnails.get(course.course_id) || course.cover_image_url));
      }
      entry.append(body, control);
      return entry;
    }

    function appendCourseRows(title, rows, showAll = false) {
      if (!rows.length) return;
      const group = make("section", null, "rva-course-card");
      const titleRow = make("header", null, "rva-course-card-header");
      titleRow.append(make("h2", title));
      if (showAll) {
        const all = button("See All", () => {
          showView("mine");
          myCourses.focus();
        });
        all.setAttribute("aria-label", "See all my courses");
        titleRow.append(all);
      }
      group.append(titleRow);
      for (const course of rows) group.append(courseEntry(course));
      listing.append(group);
    }

    function renderListing() {
      if (!listingReady) return;
      listing.replaceChildren();
      const started = courses.filter(hasStudyActivity);
      const inProgress = started.filter(course => course.status !== "completed");
      if (root.RVA_ENV?.environment === "staging") {
        const boardAssets = ["board-course-nutrition.png", "board-course-hormone.png", "board-course-mindset.png"];
        const boardRows = boardAssets.map(asset => inProgress.find(course =>
          thumbnails.get(course.course_id)?.endsWith("/" + asset)));
        const indices = inProgress.map((course, index) => boardRows.includes(course) ? index : -1)
          .filter(index => index >= 0);
        if (indices.length === boardRows.length) {
          indices.forEach((index, order) => { inProgress[index] = boardRows[order]; });
        }
      }
      if (view === "mine") {
        if (!started.length) {
          status(listing, "Courses you start will appear here.");
          return;
        }
        appendCourseRows("Continue Learning", inProgress);
        appendCourseRows("Completed", started.filter(course => course.status === "completed"));
        return;
      }
      if (!courses.length) {
        status(listing, "No courses are available for your account.");
        return;
      }
      const featured = inProgress[0] || courses[0];
      listing.append(courseEntry(featured, true));
      const continuing = inProgress.filter(course => course !== featured).slice(0, 3);
      appendCourseRows("Continue Learning", continuing, true);
      appendCourseRows("Available Courses", courses.filter(course => course !== featured && !continuing.includes(course)));
    }

    function showOverview() {
      leaveLesson(active());
      back.hidden = true;
      overview.hidden = false;
      overview.replaceChildren();
      if (!openCourse?.lessons?.length) {
        status(overview, "There are no published lessons in this course yet.");
        return;
      }

      const modules = new Map();
      let focusedLesson;
      for (const lesson of openCourse.lessons) {
        if (!modules.has(lesson.module_id)) {
          const section = make("section", null, "rva-course-module");
          section.append(make("h3", lesson.module_title));
          modules.set(lesson.module_id, section);
          overview.append(section);
        }
        const entry = make("div", null, "rva-course-lesson-row");
        const label = lesson.progress_status === "completed" ? "Review lesson" :
          lesson.progress_status === "in_progress" ? "Resume lesson" : "Open lesson";
        const action = button(label, () => selectLesson(lesson));
        action.setAttribute("aria-label", label + ": " + lesson.lesson_title);
        if (lesson.lesson_id === lessonId) focusedLesson = action;
        entry.append(make("strong", lesson.lesson_title), action);
        modules.get(lesson.module_id).append(entry);
      }
      (focusedLesson || overview.querySelector("button"))?.focus();
    }

    async function selectCourse(course, control) {
      leaveLesson(false);
      const version = request;
      courseButton = control;
      lessonId = course.last_lesson_id;
      heading.textContent = course.title;
      description.textContent = course.description || "";
      description.hidden = !course.description;
      showProgress(course.progress_percent || 0);
      overview.hidden = false;
      back.hidden = true;
      status(overview, "Loading lessons…");
      if (!dialog.open) {
        if (dialog.showModal) dialog.showModal();
        else dialog.setAttribute("open", "");
      }
      try {
        const detail = await result(client.rpc("get_my_migration_course", { p_enrollment_id: course.enrollment_id }));
        if (!current(version)) return;
        if (!detail) {
          courses = courses.filter(item => item.enrollment_id !== course.enrollment_id);
          status(overview, "This course is no longer available.");
          return;
        }
        openCourse = detail;
        showProgress(detail.progress_percent || 0);
        showOverview();
      } catch {
        if (current(version)) {
          status(overview, "Lessons could not be loaded.");
          overview.append(button("Try again", () => selectCourse(course, control)));
        }
      }
    }

    function recordProgress(course, lesson, complete) {
      return result(client.rpc("update_my_migration_lesson", {
        p_enrollment_id: course.enrollment_id,
        p_lesson_id: lesson.lesson_id,
        p_complete: complete
      }));
    }

    function refreshProgress(course, lesson, progressUpdate) {
      const latest = {
        progress_percent: progressUpdate.progress_percent,
        status: progressUpdate.course_status,
        last_lesson_id: lesson.lesson_id
      };
      Object.assign(course, latest);
      lesson.progress_status = progressUpdate.lesson_status;
      const card = courses.find(item => item.enrollment_id === course.enrollment_id);
      if (card) Object.assign(card, latest);
      showProgress(course.progress_percent || 0);
    }

    async function selectLesson(lesson) {
      leaveLesson(active());
      const version = request;
      const course = openCourse;
      lessonId = lesson.lesson_id;
      overview.hidden = true;
      player.hidden = false;
      back.hidden = false;
      status(player, "Loading lesson…");

      await writeTail;
      if (!current(version)) return;
      const id = userId || (await client.auth.getUser().catch(() => null))?.data?.user?.id;
      if (!current(version)) return;
      const key = { user_id: id, enrollment_id: course.enrollment_id, lesson_id: lesson.lesson_id };
      const [work, progressUpdate] = await Promise.allSettled([
        id && result(client.from("member_lesson_workspace")
          .select("notes,answers,playback_seconds")
          .eq("user_id", id).eq("enrollment_id", key.enrollment_id).eq("lesson_id", key.lesson_id).maybeSingle()),
        lesson.progress_status === "not_started" && recordProgress(course, lesson, false)
      ]);
      if (!current(version)) return;
      if (progressUpdate.status === "fulfilled" && progressUpdate.value) refreshProgress(course, lesson, progressUpdate.value);
      const stateReady = Boolean(id) && work.status === "fulfilled";
      const state = stateReady ? work.value : null;

      function save(values) {
        const pending = writeTail.then(() => {
          if (!active()) return;
          return result(client.from("member_lesson_workspace").upsert({ ...key, ...values }, {
            onConflict: "user_id,enrollment_id,lesson_id",
            defaultToNull: false
          }));
        });
        writeTail = pending.catch(() => {});
        return pending;
      }

      stopPlayback = render(player, { ...lesson, ...state }, {
        stateUnavailable: !stateReady,
        saveWork: stateReady ? (notes, answers) => save({ notes, answers }) : undefined,
        savePlayback: stateReady ? playback_seconds => save({ playback_seconds }) : undefined,
        complete: lesson.progress_status !== "completed" ? async () => {
          if (!current(version)) return;
          const updated = await recordProgress(course, lesson, true);
          if (current(version)) refreshProgress(course, lesson, updated);
        } : undefined
      });
      if (progressUpdate.status === "rejected") {
        const warning = make("p", "Lesson progress could not be started. Mark the lesson complete when you finish.");
        warning.setAttribute("role", "status");
        player.querySelector(".rva-course-teaching")?.prepend(warning);
      }
      player.querySelector(".rva-course-teaching")?.focus();
    }

    async function load() {
      const version = ++request;
      listingReady = false;
      status(listing, "Loading courses…");
      try {
        const data = await result(client.rpc("get_my_migration_courses"));
        if (!current(version)) return;
        courses = data || [];
        if (root.RVAClientShell && courses.length) {
          const rows = await result(client.rpc("get_my_migration_course_thumbnails")).catch(() => []);
          if (!current(version)) return;
          thumbnails = new Map(Array.isArray(rows) ? rows.map(row => [row.course_id, row.thumbnail_url]) : []);
        }
        listingReady = true;
        renderListing();
      } catch {
        if (current(version)) {
          status(listing, "Courses could not be loaded.");
          listing.append(button("Try again", load));
        }
      }
    }

    showView(view);
    void load();
    return () => {
      disposed = true;
      leaveLesson(false);
      if (dialog.open && dialog.close) dialog.close();
      region.remove();
    };
  }

  const api = { youtubeEmbed, render, mount };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RvaClientCourses = api;
})(typeof window === "object" ? window : globalThis);
