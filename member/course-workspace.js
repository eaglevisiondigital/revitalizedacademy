(function (root) {
  "use strict";

  function youtubeEmbed(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:") return null;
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
      const position = Math.floor(player.getCurrentTime());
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
    const make = (tag, text, classes) => {
      const node = document.createElement(tag);
      if (text != null) node.textContent = text;
      if (classes) node.className = classes;
      return node;
    };
    const link = (value, title) => {
      try {
        const url = new URL(value);
        if (url.protocol !== "https:") return null;
        const anchor = make("a", title);
        anchor.href = url.href;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        return anchor;
      } catch {
        return null;
      }
    };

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
      media.append(make("p", lesson.media_url ? "Recording available separately" : "Written lesson"));
      const recording = link(lesson.media_url, "Open recording");
      if (recording) media.append(recording);
    }

    body.append(make("h2", lesson.lesson_title || "Lesson"));
    if (lesson.lesson_description) body.append(make("p", lesson.lesson_description));
    if (lesson.written_content) body.append(make("div", lesson.written_content, "rva-course-written"));
    for (const resource of lesson.resources || []) {
      const anchor = link(resource.url, resource.title || "Resource");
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
      button.addEventListener("click", actions.complete);
      body.append(button);
    }

    shell.append(media, body);
    container.replaceChildren(shell);
    const stop = frame && actions.savePlayback && trackPlayback(frame, lesson.playback_seconds || 0,
      actions.savePlayback, message => { playbackStatus.textContent = message; });
    return savePosition => { if (stop) stop(savePosition); };
  }

  const api = { youtubeEmbed, render };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RVACourseWorkspace = api;
})(typeof window === "object" ? window : globalThis);
