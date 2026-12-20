(() => {
  "use strict";

  const JOURNEY_FUNCTION = (window.RVA_ENV.edgeBaseUrl + "/journey-link");
  const PROFILE_FUNCTION = (window.RVA_ENV.edgeBaseUrl + "/health-profile-intake");
  const API_KEY = window.RVA_ENV.supabaseKey;
  const token = (new URLSearchParams(window.location.search).get("journey_token") || "").trim();

  function loadEngine() {
    const script = document.createElement("script");
    script.src = "js/health-profile91-engine.js?v=questions-20261220";
    script.defer = true;
    document.body.appendChild(script);
  }

  async function getJson(url) {
    const response = await fetch(url, {
      headers: { apikey: API_KEY },
      cache: "no-store",
      referrerPolicy: "no-referrer"
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to load onboarding.");
    return data;
  }

  async function postJson(payload) {
    const response = await fetch(PROFILE_FUNCTION, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: API_KEY
      },
      body: JSON.stringify({ token, ...payload }),
      cache: "no-store",
      referrerPolicy: "no-referrer"
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to save onboarding.");
    return data;
  }

  if (!token) {
    sessionStorage.removeItem("ra_enrollment_context_v2");
    window.RA_HEALTH_PROFILE_JOURNEY = {
      loadError: "This New Client Enrollment Health Questionnaire opens from your secure ReVitalized Journey link after the enrollment requirements are complete."
    };
    loadEngine();
    return;
  }

  if (!/^[a-f0-9]{64}$/i.test(token)) {
    sessionStorage.removeItem("ra_enrollment_context_v2");
    window.RA_HEALTH_PROFILE_JOURNEY = {
      loadError: "This onboarding link is incomplete or invalid."
    };
    loadEngine();
    return;
  }

  Promise.all([
    getJson(JOURNEY_FUNCTION + "?token=" + encodeURIComponent(token)),
    getJson(PROFILE_FUNCTION + "?token=" + encodeURIComponent(token))
  ]).then(([journey, profile]) => {
    const context = journey.client_context || profile.context || null;

    if (context) {
      context.enrollment_session_id = context.enrollment_session_id || "";
      sessionStorage.setItem("ra_enrollment_context_v2", JSON.stringify(context));
    }

    const saved = profile.saved_answers || {};
    const workflow = profile.workflow || {};
    const currentStep = String(workflow.current_step || "");
    // Numeric steps came from the previous Discovery-first order. The engine
    // resumes those drafts from their answers, not from a changed page number.
    const resumeKey = currentStep.match(/^section_((?:basic|diagnostic|discovery)_\w+)$/)?.[1];

    window.RA_HEALTH_PROFILE_JOURNEY = {
      token,
      journeyUrl: "/journey/?token=" + encodeURIComponent(token),
      savedAnswers: saved,
      resumeKey,
      completed: Boolean(profile.completed),
      canEdit: profile.can_edit !== false,
      async saveProgress({ answers, sectionKey, completionPercent }) {
        return postJson({
          mode: "save",
          answers,
          current_step: "section_" + sectionKey,
          completion_percent: completionPercent
        });
      },
      async complete({ answers }) {
        return postJson({
          mode: "complete",
          answers,
          current_step: "complete",
          completion_percent: 100
        });
      }
    };

    loadEngine();
  }).catch((error) => {
    sessionStorage.removeItem("ra_enrollment_context_v2");
    window.RA_HEALTH_PROFILE_JOURNEY = { loadError: error.message };
    loadEngine();
  });
})();