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

  const recordingId = value => typeof value === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);

  // Only the short-lived URL from the authorized signer can open a Stream
  // recording. Never accept an unsigned iframe or a link passed in the lesson.
  function bunnyEmbed(id, signed) {
    if (!recordingId(id) || typeof signed !== "string") return null;
    try {
      const url = new URL(signed);
      const token = url.searchParams.get("token");
      const expires = url.searchParams.get("expires");
      if (url.origin !== "https://iframe.mediadelivery.net" || url.username || url.password ||
          url.pathname !== "/embed/838059/" + id.toLowerCase() ||
          !/^[a-f0-9]{64}$/.test(token || "") || !/^\d{10}$/.test(expires || "") ||
          Number(expires) <= Math.floor(Date.now() / 1000)) return null;
      url.hash = "";
      url.search = new URLSearchParams({ token, expires, autoplay: "false", preload: "true" });
      return url.href;
    } catch { return null; }
  }

  async function requestPlayback(window, client, enrollment, lesson, current) {
    if (window.RVA_ENV.projectRef !== "ferlxtisjxdvkjkgkqiy" ||
        window.RVA_ENV.paymentMode !== "synthetic") return null;
    const { data } = await client.auth.getSession();
    if (!current() || !data.session?.access_token) return null;
    const response = await window.fetch("/.netlify/functions/course-playback", {
      method: "POST", mode: "same-origin", redirect: "error", cache: "no-store",
      headers: { Authorization: "Bearer " + data.session.access_token, "Content-Type": "application/json" },
      body: JSON.stringify({ enrollment, lesson }),
      signal: AbortSignal.timeout(12000)
    });
    return current() && response.ok ? (await response.json()).url : null;
  }

  function trackPlayback(frame, bunny, initialSeconds, save, report) {
    const view = frame.ownerDocument.defaultView;
    let player, timer, timeout;
    let disposed = false;
    let playing = false;
    let lastSaved = initialSeconds;
    let position;
    let saving = false;
    let pending;

    // Coalesce frequent progress events. Keep a deliberate rewind and never
    // let an older request arrive after the more recent pause in this tab.
    async function checkpoint() {
      if (position == null) return;
      if (saving) { pending = position; return; }
      if (position === lastSaved) return;
      const next = position;
      saving = true;
      try {
        await save(next);
        lastSaved = next;
        if (!disposed) report("");
      } catch {
        if (!disposed) report("Video position could not be saved.");
      } finally {
        saving = false;
        if (!disposed && pending != null) {
          pending = undefined;
          void checkpoint();
        }
      }
    }

    function capture(seconds) {
      if (typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0 && seconds < 2147483647) {
        position = Math.floor(seconds);
      }
    }

    function flush() {
      if (player && playing) capture(player.getCurrentTime());
      void checkpoint();
    }

    function play() {
      playing = true;
      view.clearInterval(timer);
      timer = view.setInterval(flush, 5000);
    }

    function pause() {
      view.clearInterval(timer);
      flush();
      playing = false;
    }

    // Bunny's Embedly Player.js protocol. Restrict both directions to the
    // exact embedded frame and origin. Never accept commands from page URLs.
    const origin = new URL(frame.src).origin;
    function command(method, value) {
      frame.contentWindow.postMessage(JSON.stringify({
        context: "player.js", version: "0.0.11", method, value, listener: "lesson-" + method + "-" + value
      }), origin);
    }

    let ready = false;
    function receive(event) {
      if (disposed || event.origin !== origin || !frame.contentWindow || event.source !== frame.contentWindow) return;
      let data;
      try { data = typeof event.data === "string" ? JSON.parse(event.data) : event.data; }
      catch { return; }
      if (data?.context !== "player.js") return;
      if (data.event === "ready" && !ready) {
        ready = true;
        view.clearTimeout(timeout);
        report("");
        for (const name of ["play", "timeupdate", "pause", "ended", "error"]) command("addEventListener", name);
        if (initialSeconds > 0) command("setCurrentTime", initialSeconds);
      } else if (ready && data.event === "play") play();
      else if (playing && data.event === "timeupdate") capture(data.value?.seconds);
      else if (ready && (data.event === "pause" || data.event === "ended")) pause();
      else if (data.event === "error") report("The recording could not be played. Reload to try again.");
    }

    if (bunny) {
      view.addEventListener("message", receive);
      timeout = view.setTimeout(() => report("Video tracking unavailable. Reload to try again."), 15000);
    } else {
      youtubeAPI().then(api => {
        if (disposed) return;
        player = new api.Player(frame, {
          events: {
            onStateChange(event) {
              if (disposed) return;
              if (event.data === api.PlayerState.PLAYING) play();
              else if (event.data === api.PlayerState.PAUSED || event.data === api.PlayerState.ENDED) pause();
            }
          }
        });
      }).catch(() => {
        if (!disposed) report("Video position tracking is unavailable.");
      });
    }
    function visibility() {
      if (frame.ownerDocument.hidden) flush();
    }
    frame.ownerDocument.addEventListener("visibilitychange", visibility);
    return (savePosition = false) => {
      if (savePosition) flush();
      disposed = true;
      view.clearTimeout(timeout);
      view.clearInterval(timer);
      view.removeEventListener("message", receive);
      frame.ownerDocument.removeEventListener("visibilitychange", visibility);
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
    const bunny = bunnyEmbed(lesson.media_url, actions.signedPlayback);
    const embed = bunny || youtubeEmbed(lesson.media_url);
    const seconds = Number.isSafeInteger(lesson.playback_seconds) && lesson.playback_seconds > 0 ? lesson.playback_seconds : 0;
    let frame;
    if (embed) {
      const url = new URL(embed);
      if (seconds) url.searchParams.set(bunny ? "t" : "start", seconds);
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
      media.append(frame);
      if (seconds) {
        const time = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
        media.append(make("p", "Saved position " + time, "rva-course-position"));
      }
      media.append(playbackStatus);
    } else if (recordingId(lesson.media_url) || /(?:mediadelivery\.net|b-cdn\.net)/i.test(lesson.media_url)) {
      const warning = make("p", "The recording is temporarily unavailable. Reload the lesson to try again.");
      warning.setAttribute("role", "status");
      media.append(warning);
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
    const stop = frame && actions.savePlayback && trackPlayback(frame, bunny, seconds,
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
        const signedPlayback = recordingId(lesson.media_url)
          ? await requestPlayback(window, client, enrollmentId, lessonId, current).catch(() => null) : null;
        if (!current()) return;
        stopPlayback = render(player, lesson, {
          signedPlayback,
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
    window.addEventListener("pagehide", () => {
      stopPlayback?.(true);
      stopPlayback = undefined;
      clear("Checking your account access…");
    });
    window.addEventListener("pageshow", event => { if (event.persisted) void load(); });
    void load();
  }

  if (typeof module === "object" && module.exports) module.exports = { youtubeEmbed, bunnyEmbed, requestPlayback, render };
  else startPage(root);
})(typeof window === "object" ? window : globalThis);
