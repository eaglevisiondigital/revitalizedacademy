(() => {
  "use strict";

  function createOnDeviceNutritionTranscriber() {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (typeof Speech?.available !== "function") return null;
    const recognition = new Speech();
    if (!("processLocally" in recognition)) return null;
    recognition.lang = "en-US";
    recognition.processLocally = true;
    if (!recognition.processLocally) return null;
    return { recognition, available: () => Speech.available({ langs: [recognition.lang], processLocally: true }) };
  }

  function mount({ button, status, canUse, sources, onMatch }) {
    let capture;
    const speak = (message) => { status.textContent = message; };
    const normalize = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

    function lock() {
      button.disabled = !canUse() || !sources().size || capture?.stopping === true;
      button.textContent = capture ? (capture.recognition ? "Stop listening" : "Cancel voice capture") : "Log by voice";
    }
    function clear() {
      const previous = capture;
      capture = undefined;
      try { previous?.recognition?.abort(); } catch { /* Capture may have already ended. */ }
      speak("");
      lock();
    }
    async function toggle() {
      if (!canUse() || !sources().size || capture?.stopping) return;
      if (capture) {
        if (capture.recognition) {
          capture.stopping = true;
          try { capture.recognition.stop(); }
          catch { clear(); speak("Voice capture ended. You can still log manually."); }
        } else { clear(); speak("Voice capture canceled."); }
        lock();
        return;
      }

      const current = {};
      capture = current;
      speak("Checking on-device voice recognition…");
      lock();
      const finish = (message) => {
        if (capture !== current) return;
        capture = undefined;
        speak(message);
        lock();
      };
      const unavailable = "On-device voice recognition is unavailable on this browser. You can still log manually.";
      const permission = "Microphone access is blocked or unavailable. You can still log manually.";
      const noSpeech = "No speech was recognized. Try again or log manually.";
      try {
        const transcriber = createOnDeviceNutritionTranscriber();
        const available = transcriber && await transcriber.available();
        if (capture !== current) return;
        if (available !== "available") {
          finish(["downloadable", "downloading"].includes(available)
            ? "On-device voice logging requires the browser’s English (United States) language pack."
            : unavailable);
          return;
        }
        const { recognition } = transcriber;
        current.recognition = recognition;
        recognition.onstart = () => {
          if (capture === current && !current.stopping) speak("Listening. Say one food or recipe name.");
        };
        recognition.onresult = (event) => {
          if (capture !== current) return;
          const query = normalize(Array.from(event.results).filter(result => result.isFinal)
            .map(result => result[0].transcript).join(" "));
          if (!query) return;
          const matches = [...sources()].filter(([, { row }]) => {
            const name = row.name || row.title;
            return normalize(name) === query || (row.brand && normalize(`${row.brand} ${name}`) === query);
          });
          if (matches.length === 1) {
            onMatch(matches[0][0]);
            finish("Food selected. Review the serving and meal before adding it to your diary.");
          } else {
            finish(matches.length ? "More than one catalog entry matches. Choose it below."
              : "No food or recipe matched. Try the catalog name or log manually.");
          }
          recognition.abort();
        };
        recognition.onend = recognition.onnomatch = () => finish(noSpeech);
        recognition.onerror = ({ error }) => finish(error === "no-speech" ? noSpeech :
          ["not-allowed", "service-not-allowed", "audio-capture"].includes(error) ? permission : unavailable);
        speak("Waiting for microphone access…");
        recognition.start();
        lock();
      } catch (error) {
        finish(["NotAllowedError", "SecurityError"].includes(error.name) ? permission : unavailable);
      }
    }
    button.addEventListener("click", () => void toggle());
    lock();
    return { clear, lock };
  }
  window.RVAClientNutritionVoice = { mount };
})();
