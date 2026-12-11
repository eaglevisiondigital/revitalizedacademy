(function (root) {
  "use strict";

  function element(document, tag, text, className) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function httpsLink(document, value, title, blockLegacy = false) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.username || url.password) return null;
      if (blockLegacy && /(?:^|\.)(?:mn\.co|mightynetworks\.(?:com|net)|mightybell\.com)\.?$/i.test(url.hostname)) return null;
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

  function renderWritten(document, html, blockLegacy) {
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
        const node = tag === "a" ? httpsLink(document, child.getAttribute("href"), null, blockLegacy) :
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

  let bunnyAPI;
  function loadBunnyAPI() {
    if (root.playerjs?.Player) return Promise.resolve(root.playerjs);
    if (!bunnyAPI) {
      bunnyAPI = new Promise((resolve, reject) => {
        const script = root.document.createElement("script");
        const timeout = root.setTimeout(fail, 12000);
        function fail() {
          root.clearTimeout(timeout);
          script.remove();
          reject(new Error("Bunny player API unavailable"));
        }
        script.src = "https://assets.mediadelivery.net/playerjs/playerjs-latest.min.js";
        script.onload = () => {
          if (!root.playerjs?.Player) return fail();
          root.clearTimeout(timeout);
          resolve(root.playerjs);
        };
        script.onerror = fail;
        root.document.head.append(script);
      }).catch(error => {
        bunnyAPI = null;
        throw error;
      });
    }
    return bunnyAPI;
  }

  function trackBunny(frame, initialSeconds, save, report) {
    let active = true;
    let player;
    let readyTimeout;
    let played = false;
    let position = initialSeconds;
    let saved = initialSeconds;
    let pending = false;
    let lastWrite = 0;

    async function checkpoint() {
      if (!active || !played || !save || pending || position === saved) return;
      const snapshot = position;
      pending = true;
      lastWrite = Date.now();
      try {
        await save(snapshot);
        saved = snapshot;
        if (active) report("");
      } catch {
        if (active) report("Video position could not be saved.");
      } finally {
        pending = false;
        if (active && saved === snapshot && !playedSincePause && position !== saved) void checkpoint();
      }
    }

    let playedSincePause = false;
    const onPlay = () => { playedSincePause = played = true; };
    const onPause = () => {
      playedSincePause = false;
      void checkpoint();
    };
    const onTime = event => {
      const seconds = Math.floor(event?.seconds);
      if (!active || !playedSincePause || !Number.isFinite(seconds) || seconds < 0) return;
      position = seconds;
      if (Date.now() - lastWrite >= 5000) void checkpoint();
    };
    function onReady() {
      if (!active) return;
      root.clearTimeout(readyTimeout);
      report("");
      if (initialSeconds > 0) player.setCurrentTime(initialSeconds);
      player.on("play", onPlay);
      player.on("pause", onPause);
      player.on("ended", onPause);
      player.on("timeupdate", onTime);
    }

    loadBunnyAPI().then(api => {
      if (!active) return;
      readyTimeout = root.setTimeout(() => report("Video could not load. Reload the lesson to try again."), 15000);
      player = new api.Player(frame);
      player.on("ready", onReady);
    }).catch(() => {
      if (active) report("Video resume is unavailable.");
    });

    return () => {
      active = false;
      root.clearTimeout(readyTimeout);
      if (!player) return;
      player.off("ready", onReady);
      player.off("play", onPlay);
      player.off("pause", onPause);
      player.off("ended", onPause);
      player.off("timeupdate", onTime);
    };
  }

  function usesBunny(value) {
    if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value || "")) return true;
    try {
      return ["iframe.mediadelivery.net", "vz-f19810ae-101.b-cdn.net"].includes(new URL(value).hostname);
    } catch {
      return false;
    }
  }

  function render(container, lesson, actions = {}) {
    const document = container.ownerDocument;
    const make = (tag, text, className) => element(document, tag, text, className);

    const shell = make("div", null, "rva-course-workspace");
    const media = make("aside", null, "rva-course-media");
    const body = make("article", null, "rva-course-teaching");
    const playbackStatus = make("div");
    playbackStatus.setAttribute("role", "status");
    const bunny = usesBunny(lesson.media_url);
    const holistic = lesson.course_title?.trim().toLowerCase() === "holistic clarity";
    const embed = bunny ? lesson.signed_embed : !holistic && youtubeEmbed(lesson.media_url);
    let frame;
    if (embed) {
      const url = new URL(embed);
      if (!bunny && lesson.playback_seconds > 0) url.searchParams.set("start", lesson.playback_seconds);
      if (!bunny && actions.savePlayback) {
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
    } else if (holistic) {
      media.append(make("p", bunny ? "Video is temporarily unavailable. Reload the lesson to try again." :
        "Video is not available for this lesson yet.", "rva-course-video-status"));
    } else {
      const recording = !bunny && httpsLink(document, lesson.media_url, "Open recording");
      media.append(make("p", bunny ? "Video is temporarily unavailable. Reload the lesson to try again." :
        recording ? "Recording available separately" : "Written lesson"));
      if (recording) media.append(recording);
    }

    if (!embed && !holistic) shell.classList.add("rva-course-without-video");
    const lessonTitle = make("h3", lesson.lesson_title || "Lesson");
    body.append(lessonTitle);
    body.tabIndex = 0;
    body.setAttribute("aria-label", "Lesson content");
    if (lesson.lesson_description) body.append(make("p", lesson.lesson_description));
    if (lesson.content_html) body.append(renderWritten(document, lesson.content_html, holistic));
    if (lesson.written_content) body.append(make("div", lesson.written_content, "rva-course-plain-text"));
    const attachments = make("ul", null, "rva-course-attachment-list");
    for (const resource of lesson.resources || []) {
      const anchor = httpsLink(document, resource.url, resource.title || "Resource", holistic);
      if (!anchor) continue;
      const item = make("li");
      item.append(anchor);
      attachments.append(item);
    }
    if (attachments.childElementCount) {
      const section = make("section", null, "rva-course-attachments");
      const heading = make("h4", "Lesson attachments");
      section.append(heading, attachments);
      body.append(section);
    }

    if (actions.saveWork) {
      const form = make("form", null, "rva-course-lesson-work");
      function field(parent, prompt, value) {
        const label = make("label", null, "rva-course-work-field");
        label.append(make("span", prompt));
        const textarea = make("textarea");
        textarea.value = typeof value === "string" ? value : "";
        textarea.maxLength = 10000;
        label.append(textarea);
        parent.append(label);
        return textarea;
      }
      const questions = lesson.questions || [];
      const answers = [];
      const questionGroup = make("fieldset", null, "rva-course-questions");
      questionGroup.append(make("legend", "Lesson Q&A"));
      if (!questions.length) questionGroup.append(make("p", "No questions for this lesson."));
      for (const question of questions) {
        answers.push([question.id, field(questionGroup, question.prompt, lesson.answers?.[question.id])]);
      }
      form.append(questionGroup);
      const notes = field(form, "Personal notes", lesson.notes);
      const save = make("button", "Save lesson work");
      const status = make("p", null, "rva-course-work-status");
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
      const button = make("button", "Mark complete", "rva-course-complete");
      button.type = "button";
      const status = make("p", null, "rva-course-work-status");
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
    const tracker = bunny ? trackBunny : trackPlayback;
    const stop = frame && actions.savePlayback && tracker(frame, lesson.playback_seconds || 0,
      actions.savePlayback, message => { playbackStatus.textContent = message; });
    return savePosition => { if (stop) stop(savePosition); };
  }

  function startPage(window) {
    const document = window.document;
    const byId = id => document.getElementById(id);
    const gate = byId("lesson-access");
    const status = byId("lesson-access-status");
    const workspace = byId("lesson-workspace");
    const player = byId("lesson-player");
    const dock = document.querySelector("[data-rva-dock]");
    const courseLink = workspace.querySelector(".rva-lesson-header a");
    const params = new URL(window.location.href).searchParams;
    const enrollmentId = params.get("enrollment");
    const lessonId = params.get("lesson");
    const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    if (!uuid.test(enrollmentId || "") || !uuid.test(lessonId || "")) {
      status.textContent = "Choose an available lesson from Courses.";
      const link = gate.querySelector("a");
      link.href = "/member/courses/";
      link.textContent = "Back to Courses";
      return;
    }
    if (!window.RVA_ENV || !window.supabase) {
      status.textContent = "Account access is unavailable. Please try again later.";
      return;
    }

    const client = window.supabase.createClient(window.RVA_ENV.supabaseUrl, window.RVA_ENV.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const lessonParams = { p_enrollment_id: enrollmentId, p_lesson_id: lessonId };
    let revision = 0;
    let userId;
    let stopPlayback;

    function clear(message) {
      ++revision;
      userId = undefined;
      stopPlayback?.();
      stopPlayback = undefined;
      workspace.hidden = true;
      dock.hidden = true;
      gate.hidden = false;
      player.replaceChildren();
      byId("lesson-course-title").textContent = "";
      byId("lesson-module-title").textContent = "";
      byId("lesson-progress").value = 0;
      byId("lesson-progress-label").textContent = "";
      status.textContent = message;
      document.title = "Lesson | ReVitalized Academy";
    }

    function showProgress(value) {
      const percent = Math.max(0, Math.min(100, Number(value) || 0));
      byId("lesson-progress").value = percent;
      byId("lesson-progress-label").textContent = `${percent}% complete`;
    }

    async function read(operation, payload) {
      const { data, error } = await client.rpc(operation, { ...lessonParams, ...payload });
      if (error) throw error;
      return data;
    }

    async function fetchSignedEmbed() {
      const { data } = await client.auth.getSession();
      if (!data.session?.access_token) return null;
      const response = await window.fetch("/.netlify/functions/course-playback", {
        method: "POST",
        headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
        body: JSON.stringify({ enrollment: enrollmentId, lesson: lessonId }),
        cache: "no-store"
      });
      if (!response.ok) return null;
      const url = new URL((await response.json()).url);
      if (url.origin !== "https://iframe.mediadelivery.net" || !url.pathname.startsWith("/embed/838059/")) return null;
      return url.href;
    }

    async function load() {
      clear("Checking your account access…");
      const run = revision;
      const current = () => run === revision;
      try {
        const auth = await client.auth.getUser();
        if (!current()) return;
        if (!auth.data?.user) {
          status.textContent = "Sign in to open this course lesson.";
          return;
        }
        userId = auth.data.user.id;
        const [lesson, fullAccess] = await Promise.all([
          read("get_my_member_course_lesson"),
          Promise.resolve(client.rpc("member_paid_access_allowed")).catch(() => ({ data: false }))
        ]);
        if (!current()) return;
        if (!lesson) {
          status.textContent = "This lesson is unavailable for your account.";
          return;
        }

        byId("lesson-course-title").textContent = lesson.course_title;
        byId("lesson-module-title").textContent = lesson.module_title;
        showProgress(lesson.progress_percent);
        document.title = `${lesson.lesson_title} | ReVitalized Academy`;
        function mutate(operation, payload) {
          if (!current()) throw new Error("Lesson access has changed");
          return read(operation, payload);
        }
        const recordProgress = complete => mutate("record_my_member_course_lesson_progress", { p_complete: complete });
        let progressWarning = false;
        if (lesson.progress_status === "not_started") {
          try {
            const record = await recordProgress(false);
            if (current()) showProgress(record.progress_percent);
          } catch {
            progressWarning = true;
          }
        }
        if (!current()) return;
        const signedEmbed = usesBunny(lesson.media_url) ? await fetchSignedEmbed().catch(() => null) : null;
        if (!current()) return;
        stopPlayback = render(player, { ...lesson, signed_embed: signedEmbed }, {
          saveWork: (notes, answers) => mutate("save_my_member_course_lesson_work", { p_notes: notes, p_answers: answers }),
          savePlayback: seconds => mutate("save_my_member_course_lesson_work", { p_playback_seconds: seconds }),
          complete: lesson.progress_status === "completed" ? undefined : async () => {
            const record = await recordProgress(true);
            if (current()) showProgress(record.progress_percent);
          }
        });
        gate.hidden = true;
        const memberNavigation = fullAccess?.data === true && !fullAccess.error;
        courseLink.href = memberNavigation ? "/member/courses/" : "/member/courses/?view=mine";
        dock.hidden = !memberNavigation;
        workspace.hidden = false;

        if (progressWarning) {
          const warning = element(document, "p", "Lesson progress could not be started. Mark the lesson complete when you finish.");
          warning.setAttribute("role", "status");
          player.querySelector(".rva-course-teaching")?.prepend(warning);
        }
      } catch {
        if (current()) clear("This lesson could not be opened. Reload the page to try again.");
      }
    }

    client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") clear("Sign in to open this course lesson.");
      else if (userId && session?.user?.id && session.user.id !== userId) {
        clear("Checking your account access…");
        window.setTimeout(load, 0);
      }
    });
    window.addEventListener("pagehide", () => clear("Checking your account access…"));
    window.addEventListener("pageshow", event => { if (event.persisted) void load(); });
    void load();
  }

  if (typeof module === "object" && module.exports) module.exports = { youtubeEmbed, render };
  else startPage(root);
})(typeof window === "object" ? window : globalThis);
