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

  function nativeRecording(value) {
    try {
      const url = new URL(value);
      if (url.protocol === "https:" && !url.username && !url.password && /\.(?:mp4|webm)$/i.test(url.pathname)) {
        return url.href;
      }
    } catch {
      return null;
    }
    return null;
  }

  const cueLabels = {
    transcript: "Transcript",
    coach_note: "Coach note",
    client_note: "My note",
    coach_highlight: "Coach highlight"
  };

  function timeLabel(ms) {
    const seconds = Math.floor(ms / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const remainder = String(seconds % 60).padStart(2, "0");
    return hours ? hours + ":" + String(minutes).padStart(2, "0") + ":" + remainder : minutes + ":" + remainder;
  }

  function cueList(document, cues, onSelect, showLesson, onRemove) {
    const list = element(document, "ul", null, "rva-recording-cues");
    for (const cue of cues) {
      const row = element(document, "li");
      const open = element(document, "button", null, "rva-recording-cue");
      open.type = "button";
      const label = [cueLabels[cue.category], showLesson && cue.course_title, showLesson && cue.lesson_title]
        .filter(Boolean).join(" · ");
      open.append(
        element(document, "time", timeLabel(cue.start_ms)),
        element(document, "span", label, "rva-recording-cue-label"),
        element(document, "span", cue.body, "rva-recording-cue-body")
      );
      open.addEventListener("click", () => onSelect(cue, open));
      row.append(open);
      if (onRemove && cue.category === "client_note") {
        const remove = element(document, "button", "Remove note", "rva-recording-remove");
        remove.type = "button";
        remove.setAttribute("aria-label", "Remove my note at " + timeLabel(cue.start_ms));
        remove.addEventListener("click", () => onRemove(cue, remove));
        row.append(remove);
      }
      list.append(row);
    }
    return list;
  }

  function recordingSearch(document, options) {
    const section = element(document, "section", null, "rva-recording-search");
    const form = element(document, "form", null, "rva-recording-search-form");
    form.setAttribute("role", "search");
    const label = element(document, "label", options.label);
    const input = element(document, "input");
    input.type = "search";
    input.maxLength = 120;
    label.append(input);
    const submit = element(document, "button", "Search");
    const status = element(document, "p");
    status.setAttribute("role", "status");
    const results = element(document, "div");
    form.append(label, submit);
    section.append(form, status, results);
    let sequence = 0;

    async function load() {
      const version = ++sequence;
      const query = input.value.trim();
      results.replaceChildren();
      status.textContent = query ? "Searching recordings…" : "";
      if (!query) {
        options.onClear?.();
        return;
      }
      try {
        const cues = await options.search(query);
        if (version !== sequence || !options.current()) return;
        status.textContent = cues.length ? (cues.length === 60 ? "First 60 matches" :
          cues.length + (cues.length === 1 ? " match" : " matches")) : "No matches.";
        results.append(cueList(document, cues, options.select, options.showLesson, options.remove));
      } catch {
        if (version === sequence && options.current()) status.textContent = "Search is unavailable. Try again.";
      }
    }
    form.addEventListener("submit", event => {
      event.preventDefault();
      void load();
    });
    input.addEventListener("input", () => {
      ++sequence;
      results.replaceChildren();
      status.textContent = "";
      options.onClear?.();
    });
    return { section, input, refresh: load, querying: () => Boolean(input.value.trim()) };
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

  function trackPlayback(media, native, initialSeconds, targetMs, save, report) {
    let player, timer, pendingMs = targetMs;
    let disposed = false, providerReady = false;
    let played = false;
    let lastQueued = initialSeconds;
    const position = () => {
      const seconds = native ? (media.readyState >= 1 ? media.currentTime : undefined) : player?.getCurrentTime?.();
      return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : null;
    };

    async function checkpoint() {
      if (!played || !save) return;
      const currentMs = position();
      if (currentMs === null) return;
      const seconds = Math.floor(currentMs / 1000);
      if (seconds === lastQueued) return;
      const previous = lastQueued;
      lastQueued = seconds;
      try {
        await save(seconds);
        if (!disposed) report("");
      } catch {
        if (lastQueued === seconds) lastQueued = previous;
        if (!disposed) report("Video position could not be saved.");
      }
    }

    function started() {
      played = true;
      root.clearInterval(timer);
      timer = root.setInterval(checkpoint, 5000);
    }

    function stopped() {
      root.clearInterval(timer);
      void checkpoint();
    }

    function seek(ms) {
      if (disposed) return;
      pendingMs = ms;
      if (native) {
        if (media.readyState >= 1) {
          media.currentTime = Number.isFinite(media.duration) ? Math.min(media.duration, ms / 1000) : ms / 1000;
          pendingMs = null;
        }
      } else if (providerReady && player?.seekTo) {
        player.seekTo(ms / 1000, true);
        pendingMs = null;
      } else if (!player) {
        // Keep the hit usable even when the YouTube scripting API cannot initialize.
        const start = Math.floor(ms / 1000);
        const url = new URL(media.src);
        url.searchParams.set("start", start);
        if (media.src !== url.href) media.src = url.href;
      }
    }

    const ready = () => { if (pendingMs !== null && pendingMs !== undefined) seek(pendingMs); };
    if (native) {
      if (pendingMs == null && initialSeconds > 0) pendingMs = initialSeconds * 1000;
      media.addEventListener("loadedmetadata", ready);
      media.addEventListener("play", started);
      media.addEventListener("pause", stopped);
      media.addEventListener("ended", stopped);
      ready();
    } else {
      youtubeAPI().then(api => {
        if (disposed) return;
        player = new api.Player(media, {
          events: {
            onReady(event) {
              if (disposed) return;
              player = event.target || player;
              providerReady = true;
              ready();
            },
            onStateChange(event) {
              if (disposed) return;
              if (event.data === api.PlayerState.PLAYING) started();
              if (event.data === api.PlayerState.PAUSED || event.data === api.PlayerState.ENDED) stopped();
            }
          }
        });
      }).catch(() => {
        if (!disposed && save) report("Video position tracking is unavailable.");
      });
    }

    return {
      position,
      seek,
      stop(savePosition) {
        if (savePosition) void checkpoint();
        disposed = true;
        root.clearInterval(timer);
        if (native) {
          media.removeEventListener("loadedmetadata", ready);
          media.removeEventListener("play", started);
          media.removeEventListener("pause", stopped);
          media.removeEventListener("ended", stopped);
          media.pause();
        }
        player?.destroy?.();
      }
    };
  }

  function renderRecordingTimeline(document, playback, actions) {
    const make = (tag, text, className) => element(document, tag, text, className);
    const section = make("section", null, "rva-recording-timeline");
    const status = make("p");
    status.setAttribute("role", "status");
    const timeline = make("div");
    const entries = make("div", null, "rva-recording-entries");
    const more = make("button", "Load more");
    more.type = "button";
    more.hidden = true;
    let offset = 0;
    let loadVersion = 0;

    const select = cue => playback.seek(cue.start_ms);
    const search = recordingSearch(document, {
      label: "Search this recording",
      current: actions.current,
      search: actions.search,
      select,
      onClear: () => { timeline.hidden = false; },
      remove
    });
    search.section.querySelector("form").addEventListener("submit", () => { timeline.hidden = search.querying(); });

    async function load(append = false) {
      const version = ++loadVersion;
      if (!append) {
        offset = 0;
        entries.replaceChildren();
      }
      const loadingOffset = offset;
      more.disabled = true;
      try {
        const cues = await actions.load(loadingOffset);
        if (version !== loadVersion || !actions.current()) return;
        entries.append(cueList(document, cues, select, false, remove));
        offset += cues.length;
        more.hidden = cues.length < 100;
        status.textContent = offset ? "" : "No timestamps have been added yet.";
      } catch {
        if (version !== loadVersion || !actions.current()) return;
        status.textContent = "The recording timeline could not be loaded.";
        more.hidden = false;
        more.textContent = "Try again";
        return;
      } finally {
        if (version === loadVersion) more.disabled = false;
      }
      more.textContent = "Load more";
    }

    async function refresh() {
      await load();
      if (search.querying()) await search.refresh();
    }

    async function remove(cue, control) {
      control.disabled = true;
      try {
        await actions.remove(cue.id);
        if (!actions.current()) return;
        await refresh();
        if (!actions.current()) return;
        noteStatus.textContent = "Note removed.";
        note.focus();
      } catch {
        if (actions.current()) noteStatus.textContent = "Note could not be removed. Try again.";
      } finally {
        control.disabled = false;
      }
    }

    const form = make("form", null, "rva-recording-note");
    const label = make("label", "Private note");
    const note = make("textarea");
    note.maxLength = 4000;
    note.required = true;
    label.append(note);
    const save = make("button", "Save note at current time");
    const noteStatus = make("p");
    noteStatus.setAttribute("role", "status");
    form.append(label, save, noteStatus);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const ms = playback.position();
      if (ms === null) {
        noteStatus.textContent = "Wait for the recording to load, then try again.";
        return;
      }
      if (!note.value.trim()) return;
      save.disabled = true;
      try {
        await actions.add(ms, note.value.trim());
        if (!actions.current()) return;
        note.value = "";
        await refresh();
        if (actions.current()) noteStatus.textContent = "Note saved at " + timeLabel(ms) + ".";
      } catch {
        if (actions.current()) noteStatus.textContent = "Note could not be saved. Try again.";
      } finally {
        save.disabled = false;
      }
    });
    more.addEventListener("click", () => void load(true));
    timeline.append(status, entries, more);
    section.append(make("h4", "Recording timeline"), search.section, timeline, form);
    void load();
    return section;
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
    const native = nativeRecording(lesson.media_url);
    let player;
    if (embed) {
      const url = new URL(embed);
      const start = actions.targetMs == null ? lesson.playback_seconds : Math.floor(actions.targetMs / 1000);
      if (start > 0) url.searchParams.set("start", start);
      if (actions.savePlayback || actions.timeline) {
        url.searchParams.set("enablejsapi", "1");
        url.searchParams.set("origin", root.location.origin);
      }
      player = make("iframe");
      player.src = url.href;
      player.title = lesson.lesson_title || "Lesson video";
      player.allow = "encrypted-media; picture-in-picture; fullscreen";
      player.allowFullscreen = true;
      player.referrerPolicy = "strict-origin-when-cross-origin";
      media.append(player, playbackStatus);
    } else if (native) {
      player = make("video");
      player.src = native;
      player.controls = true;
      player.preload = "metadata";
      player.playsInline = true;
      player.setAttribute("aria-label", lesson.lesson_title || "Lesson video");
      media.append(player, playbackStatus);
    } else {
      const recording = httpsLink(document, lesson.media_url, "Open recording");
      media.append(make("p", recording ? "Recording available separately" : "Written lesson"));
      if (recording) media.append(recording);
    }

    if (!player) shell.classList.add("rva-course-without-video");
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
      const form = make("form", null, "rva-course-lesson-work");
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
    const playback = player && (actions.savePlayback || actions.timeline) &&
      trackPlayback(player, Boolean(native), lesson.playback_seconds || 0, actions.targetMs,
        actions.savePlayback, message => { playbackStatus.textContent = message; });
    if (playback && actions.timeline) lessonTitle.after(renderRecordingTimeline(document, playback, actions.timeline));
    return savePosition => { if (playback) playback.stop(savePosition); };
  }

  function mount({ root: container, client, isCurrent, userId, usesPageHeader, search: openSearch }) {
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
      (selected || (courseButton?.isConnected ? courseButton : view === "library" ? library : myCourses)).focus();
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
        body.append(make("span", percent + "% complete", "rva-course-progress-copy"), meter);
      } else if (course.estimated_minutes > 0) {
        body.append(make("span", course.estimated_minutes + " min", "rva-course-progress-copy"));
      }
      const label = courseAction(course);
      const control = button(label, () => selectCourse(course, control));
      control.setAttribute("aria-label", label + ": " + course.title);
      control.dataset.enrollmentId = course.enrollment_id;
      const shell = root.RVAClientShell;
      if (!featured && shell) {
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

    async function selectCourse(course, control, hit) {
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
        if (hit) {
          const lesson = detail.lessons?.find(row => row.lesson_id === hit.lesson_id);
          if (lesson && (youtubeEmbed(lesson.media_url) || nativeRecording(lesson.media_url))) {
            await selectLesson(lesson, hit.start_ms);
          } else {
            status(overview, "This recording is no longer available.");
          }
          return;
        }
        showOverview();
      } catch {
        if (current(version)) {
          status(overview, "Lessons could not be loaded.");
          overview.append(button("Try again", () => selectCourse(course, control, hit)));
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

    async function selectLesson(lesson, targetMs) {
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

      const scope = { p_enrollment_id: key.enrollment_id, p_lesson_id: key.lesson_id };
      stopPlayback = render(player, { ...lesson, ...state }, {
        targetMs,
        stateUnavailable: !stateReady,
        saveWork: stateReady ? (notes, answers) => save({ notes, answers }) : undefined,
        savePlayback: stateReady ? playback_seconds => save({ playback_seconds }) : undefined,
        timeline: {
          current: () => current(version),
          load: offset => result(client.rpc("get_my_class_recording_timeline", { ...scope, p_offset: offset })),
          search: query => result(client.rpc("search_my_class_recordings", { ...scope, p_query: query })),
          add: (ms, body) => result(client.rpc("add_class_recording_note", {
            ...scope, p_category: "client_note", p_start_ms: ms, p_body: body
          })),
          remove: cueId => result(client.rpc("remove_class_recording_note", { ...scope, p_cue_id: cueId }))
        },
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

    const recordings = recordingSearch(document, {
      label: "Search class recordings",
      showLesson: true,
      current: active,
      search: query => result(client.rpc("search_my_class_recordings", { p_query: query })),
      select(hit, control) {
        const course = courses.find(row => row.enrollment_id === hit.enrollment_id);
        if (course) void selectCourse(course, control, hit);
      }
    });
    recordings.section.hidden = true;
    listing.before(recordings.section);

    async function load() {
      const version = ++request;
      listingReady = false;
      recordings.section.hidden = true;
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
        recordings.section.hidden = !courses.length || (usesPageHeader && !openSearch);
        if (openSearch && courses.length) recordings.input.focus();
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
