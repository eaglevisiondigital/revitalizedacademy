(() => {
  "use strict";

  const portal = window.RA_PORTAL;
  if (!portal) return;

  const client = portal.authClient;
  const el = (id) => document.getElementById(id);

  let contact = null;
  let summary = null;
  let step = null;
  let templates = [];
  let openActions = [];
  let journeyLink = null;
  let loadRevision = 0;
  let templateRevision = 0;
  let appointment = null;
  let activation = null;
  let report = null;
  function setStatus(message, type = "") {
    const target = el("action-center-status");
    target.textContent = message || "";
    target.className = "action-center-status" + (type ? " " + type : "");
  }

  function toDatetimeLocal(value) {
    const date = value ? new Date(value) : new Date(Date.now() + 24 * 60 * 60 * 1000);
    if (Number.isNaN(date.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) +
      "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
  }

  function fromDatetimeLocal(value) {
    return value ? new Date(value).toISOString() : null;
  }

  function cleanPhone(value) {
    return String(value || "").replace(/[^+\d]/g, "");
  }

  function closeModal() {
    el("journey-action-modal").classList.add("hidden");
    el("journey-action-modal").setAttribute("aria-hidden", "true");
  }

  function staffName(userId) {
    const person = portal.staffDirectory().find((row) => row.user_id === userId);
    return person?.display_name || "Unassigned";
  }

  function populateStaffSelect(select, selectedValue = "") {
    if (!select) return;
    select.replaceChildren();

    const unassigned = document.createElement("option");
    unassigned.value = "";
    unassigned.textContent = "Unassigned";
    select.append(unassigned);

    portal.staffDirectory().forEach((staff) => {
      const option = document.createElement("option");
      option.value = staff.user_id;
      option.textContent = staff.display_name + " · " + portal.titleCase(staff.role);
      option.selected = staff.user_id === selectedValue;
      select.append(option);
    });
  }

  function populateStaff() {
    populateStaffSelect(el("action-center-assignee"), portal.currentUserId() || "");
    populateStaffSelect(el("appointment-assignee"), appointment?.assigned_to || summary?.assigned_to || "");
  }

  function availableTypes() {
    const types = new Set(templates.map((template) => template.action_type));
    ["email","sms","call","task"].forEach((type) => types.add(type));
    if (step?.step_type === "coach_action") types.add("review");
    return [...types];
  }

  function populateTypes() {
    const select = el("action-center-type");
    const current = select.value;
    select.replaceChildren();

    const labels = {
      email: "Email",
      sms: "Text",
      call: "Call",
      task: "Task",
      review: "Review"
    };

    availableTypes().forEach((type) => {
      const option = document.createElement("option");
      option.value = type;
      option.textContent = labels[type] || portal.titleCase(type);
      select.append(option);
    });

    const preferred = templates[0]?.action_type || (step?.step_type === "coach_action" ? "review" : "email");
    select.value = availableTypes().includes(current) ? current : preferred;
  }

  function populateTemplates() {
    const select = el("action-center-template");
    const type = el("action-center-type").value;
    select.replaceChildren();

    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = "Custom / no template";
    select.append(blank);

    templates
      .filter((template) => template.action_type === type)
      .forEach((template) => {
        const option = document.createElement("option");
        option.value = template.id;
        option.textContent = template.name;
        select.append(option);
      });

    const matching = templates.filter((template) => template.action_type === type);
    if (matching.length) select.value = matching[0].id;
  }

  function clearJourneyLink() {
    ++templateRevision;
    journeyLink = null;
    el("action-center-link").value = "";
    el("action-center-link-box").classList.add("hidden");
  }

  function isLeadSend(type) {
    return report?.journey_lead_version != null && step?.step_key === "report_send" &&
      (type === "email" || type === "sms");
  }

  async function ensureJourneyLink(revision) {
    if (journeyLink || !summary?.journey_id || !contact?.id) return;

    const { data, error } = await client.functions.invoke("journey-link", {
      body: {
        action: "create_link",
        contact_id: contact.id,
        journey_id: summary.journey_id
      }
    });

    if (revision !== templateRevision) return;
    if (error || !data?.url) {
      throw new Error(error?.message || data?.error || "Could not create the secure journey link.");
    }
    if (report?.journey_lead_version != null) {
      const origin = window.RVA_ENV?.appOrigin;
      const base = origin + "/journey/?token=";
      if (!origin || !data.link_id || typeof data.url !== "string" ||
          !data.url.startsWith(base) || !/^[a-f0-9]{64}$/.test(data.url.slice(base.length))) {
        throw new Error("The secure Journey link is invalid. Reopen the Action Center.");
      }
    }
    journeyLink = {url: data.url, id: data.link_id};
    el("action-center-link").value = journeyLink.url;
    el("action-center-link-box").classList.remove("hidden");
  }

  function replaceTokens(value) {
    const appointmentTime = appointment?.scheduled_start
      ? new Date(appointment.scheduled_start).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })
      : "[appointment time]";
    const appointmentLink = appointment?.location_url || "";
    return String(value || "")
      .replaceAll("\\n", "\n")
      .replaceAll("{{first_name}}", contact?.first_name || "there")
      .replaceAll("{{next_step}}", step?.name || "your next ReVitalized step")
      .replaceAll("{{journey_link}}", journeyLink?.url || "[secure journey link]")
      .replaceAll("{{appointment_time}}", appointmentTime)
      .replaceAll("{{appointment_link_line}}", appointmentLink ? "Meeting link: " + appointmentLink : "")
      .replaceAll("{{appointment_link_short}}", appointmentLink ? "Meeting link: " + appointmentLink : "");
  }

  async function applySelectedTemplate() {
    const revision = ++templateRevision;
    const type = el("action-center-type").value;
    const template = templates.find((row) => row.id === el("action-center-template").value);
    const subject = template?.subject || "";
    let body = template?.body || "";
    const instructions = template?.instructions || "";

    if (isLeadSend(type) && report.status !== "approved") {
      el("action-center-assign").disabled = true;
      el("action-center-do-now").disabled = true;
      el("action-center-subject").value = "";
      el("action-center-body").value = "";
      setStatus(el("report-file-state").textContent);
      return;
    }
    const status = el("action-center-status");
    if (!status.classList.contains("success")) setStatus("");
    if (isLeadSend(type) && !body.includes("{{journey_link}}")) {
      body = (body.trim() || "Your next steps") + "\n{{journey_link}}";
    }
    if (!journeyLink && (subject + body + instructions).includes("{{journey_link}}")) {
      el("action-center-assign").disabled = true;
      el("action-center-do-now").disabled = true;
      setStatus("Preparing secure journey link...");
      try {
        await ensureJourneyLink(revision);
        if (revision !== templateRevision) return;
        setStatus("");
      } catch (error) {
        if (revision === templateRevision) setStatus(error.message, "error");
        return;
      }
    }

    el("action-center-assign").disabled = false;
    el("action-center-subject").value = replaceTokens(subject);
    el("action-center-body").value = replaceTokens(body);
    el("action-center-instructions").value = replaceTokens(instructions);

    el("action-center-subject-wrap").classList.toggle("hidden", type !== "email");
    el("action-center-body-wrap").classList.toggle("hidden", !["email","sms"].includes(type));
    el("action-center-instructions-wrap").classList.toggle("hidden", !["call","task","review"].includes(type));

    const doNow = el("action-center-do-now");
    doNow.textContent =
      type === "email" ? "Open Email Now" :
      type === "sms" ? "Open Text Now" :
      type === "call" ? "Call Now" :
      type === "review" ? "Assign to Me" :
      "Assign to Me";

    doNow.disabled =
      (type === "email" && !contact?.email) ||
      ((type === "sms" || type === "call") && !contact?.phone);
  }


  function setOperationalStatus(targetId, message, type = "") {
    const target = el(targetId);
    if (!target) return;
    target.textContent = message || "";
    target.className = "action-center-status" + (type ? " " + type : "");
  }

  function appointmentTypeForStep() {
    if (!step?.step_key) return null;
    if (step.step_key.startsWith("application_interview")) return "application_interview";
    if (step.step_key.startsWith("consultation")) return "consultation";
    return appointment?.appointment_type || null;
  }

  function safeReportFilename(name) {
    const cleaned = String(name || "vitality-report.pdf")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    return cleaned || "vitality-report.pdf";
  }

  async function ensureReportRecord() {
    if (report?.id) return report;

    const { data, error } = await client
      .from("vitality_reports")
      .insert({
        contact_id: contact.id,
        journey_id: summary.journey_id,
        status: "awaiting_review",
        created_by: portal.currentUserId()
      })
      .select("*")
      .single();

    if (error) throw error;
    report = data;
    return report;
  }

  async function uploadSelectedReportPdf() {
    const file = el("report-file").files?.[0];
    if (!file) return report;

    if (file.type && file.type !== "application/pdf") {
      throw new Error("Please choose a PDF report.");
    }

    const record = await ensureReportRecord();
    const path = contact.id + "/" + record.id + "/" + safeReportFilename(file.name);
    const previousPath = record.storage_path || null;

    setOperationalStatus("report-status-message", "Uploading report PDF...");

    const { error: uploadError } = await client.storage
      .from("vitality-reports")
      .upload(path, file, {
        contentType: "application/pdf",
        upsert: true,
        cacheControl: "3600"
      });

    if (uploadError) throw uploadError;

    const { data, error } = await client
      .from("vitality_reports")
      .update({
        storage_path: path,
        original_filename: file.name,
        content_type: "application/pdf",
        updated_at: new Date().toISOString()
      })
      .eq("id", record.id)
      .select("*")
      .single();

    if (error) throw error;

    report = data;

    if (previousPath && previousPath !== path) {
      await client.storage.from("vitality-reports").remove([previousPath]);
    }

    el("report-file").value = "";
    return report;
  }

  async function saveReportReview(statusOverride = null) {
    if (!contact?.id || !summary?.journey_id || !["report_review", "report_send"].includes(step?.step_key)) return null;

    try {
      const revision = loadRevision;
      const linked = report?.journey_lead_version != null;
      if (!linked) await uploadSelectedReportPdf();
      if (revision !== loadRevision) return null;
      const record = linked ? report : await ensureReportRecord();
      if (revision !== loadRevision) return null;
      const statusValue = statusOverride || el("report-status").value || record.status || "in_review";

      if (linked && (statusValue === "sent" || record.status === "sent")) {
        throw new Error("Complete the email or text action to mark this version sent.");
      }
      if (!linked && statusValue === "approved" && !record.storage_path) {
        throw new Error("Upload the final report PDF before approving it.");
      }

      const now = new Date().toISOString();
      const updates = {
        status: statusValue,
        coach_summary: el("report-coach-summary").value.trim() || null,
        client_message: el("report-client-message").value.trim() || null,
        reviewed_by: portal.currentUserId(),
        updated_at: now
      };

      if (statusValue === "approved" && !(linked && record.status === "approved")) {
        updates.approved_by = portal.currentUserId();
        updates.approved_at = report?.approved_at || now;
      }

      let update = client.from("vitality_reports").update(updates).eq("id", record.id);
      if (linked) update = update.eq("journey_lead_version", record.journey_lead_version);
      const { data, error } = await update.select("*").single();

      if (revision !== loadRevision) return null;
      if (linked && error?.code === "PGRST116") throw new Error("The report changed. Reopen it before approving.");
      if (error) throw error;
      report = data;

      await portal.logActivity(
        contact.id,
        statusValue === "approved" ? "vitality_report_approved" : "vitality_report_reviewed",
        statusValue === "approved" ? "Vitality report approved" : "Vitality report review saved",
        report.original_filename || portal.titleCase(statusValue),
        {
          report_id: report.id,
          journey_id: summary.journey_id,
          report_status: statusValue
        }
      );

      setOperationalStatus(
        "report-status-message",
        statusValue === "approved" ? "Report approved. Journey advanced to delivery." : "Report review saved.",
        "success"
      );

      await refreshOperationalJourney();
      return report;
    } catch (error) {
      setOperationalStatus("report-status-message", error.message || "Could not save the report.", "error");
      return null;
    }
  }

  async function previewReport() {
    if (report?.journey_lead_version != null) return;
    if (!report?.storage_path) {
      setOperationalStatus("report-status-message", "Upload the report PDF first.", "error");
      return;
    }

    const { data, error } = await client.storage
      .from("vitality-reports")
      .createSignedUrl(report.storage_path, 600);

    if (error || !data?.signedUrl) {
      setOperationalStatus("report-status-message", error?.message || "Could not open the report.", "error");
      return;
    }

    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  function renderReportOperational() {
    const panel = el("action-center-report");
    panel.classList.add("hidden");

    if (!["report_review","report_send"].includes(step?.step_key)) return;

    el("action-center-operational").classList.remove("hidden");
    panel.classList.remove("hidden");

    el("report-ops-state").textContent = portal.titleCase(report?.status || "awaiting_review");
    el("report-status").value = report?.status || (step.step_key === "report_send" ? "approved" : "awaiting_review");
    el("report-coach-summary").value = report?.coach_summary || "";
    el("report-client-message").value = report?.client_message || "";
    const linked = report?.journey_lead_version != null;
    const sent = el("report-status").querySelector('[value="sent"]');
    sent.hidden = sent.disabled = linked;
    el("report-file").disabled = linked;
    el("report-file").closest("label").classList.toggle("hidden", linked);
    el("report-preview").classList.toggle("hidden", linked);
    if (linked) el("report-file").value = "";
    el("report-file-state").textContent = linked
      ? "V4 next steps, version " + report.journey_lead_version + ". " +
        (report.status === "approved" ? "Send the secure Journey link by email or text." :
          report.status === "sent" ? "Sent by secure Journey link." : "Approve this version before sending the secure Journey link.")
      : report?.original_filename
      ? "Current PDF: " + report.original_filename
      : "No report PDF uploaded yet.";
    el("report-preview").disabled = linked || !report?.storage_path;
    el("report-save").disabled = linked && report.status === "sent";
    el("report-approve").disabled = (!linked && step.step_key !== "report_review") ||
      report?.status === "approved" || report?.status === "sent";
    setOperationalStatus("report-status-message", "");
  }

  function renderOperational() {
    const wrap = el("action-center-operational");
    const financialAuthorized =
      Boolean(portal.hasPermission?.("finance.view")) ||
      ["owner","admin","financial"].includes(portal.currentStaffRole?.() || "");
    const appointmentPanel = el("action-center-appointment");
    const activationPanel = el("action-center-activation");
    const reportPanel = el("action-center-report");

    wrap.classList.add("hidden");
    appointmentPanel.classList.add("hidden");
    activationPanel.classList.add("hidden");
    reportPanel.classList.add("hidden");

    const appointmentSteps = new Set([
      "application_interview_schedule","application_interview",
      "consultation_schedule","consultation"
    ]);

    if (appointmentSteps.has(step?.step_key)) {
      wrap.classList.remove("hidden");
      appointmentPanel.classList.remove("hidden");

      const type = appointmentTypeForStep();
      el("appointment-ops-title").textContent =
        type === "consultation" ? "ReVitalized consultation" : "Application interview";
      el("appointment-ops-state").textContent = portal.titleCase(appointment?.status || "requested");
      el("appointment-status").value = appointment?.status || (step.step_key.endsWith("_schedule") ? "requested" : "scheduled");
      el("appointment-start").value = appointment?.scheduled_start ? toDatetimeLocal(appointment.scheduled_start) : "";
      el("appointment-end").value = appointment?.scheduled_end ? toDatetimeLocal(appointment.scheduled_end) : "";
      el("appointment-time-zone").value = appointment?.time_zone || "";
      el("appointment-format").value = appointment?.format || "";
      el("appointment-location").value = appointment?.location_url || "";
      populateStaffSelect(el("appointment-assignee"), appointment?.assigned_to || summary?.assigned_to || "");

      portal.scheduling?.prepare("appointment", contact.id, appointment?.location_url || "", appointment?.id);
      const requested = Array.isArray(appointment?.requested_availability)
        ? appointment.requested_availability.filter(Boolean).join(" · ")
        : "";
      const notes = appointment?.client_notes || "";
      el("appointment-request-copy").textContent = [requested ? "Requested availability: " + requested : "", notes ? "Client note: " + notes : ""].filter(Boolean).join(" | ");
      setOperationalStatus("appointment-status-message", "");
    }

    if (["payment_agreement","backend_activation"].includes(step?.step_key) && financialAuthorized) {
      wrap.classList.remove("hidden");
      activationPanel.classList.remove("hidden");

      el("activation-program").value = activation?.program_code || "";
      const billing = el("activation-billing");
      billing.value = activation?.billing_choice || "";
      const tier = window.RVAFoundationsPricing?.tier(activation);
      billing.querySelector('[value="monthly"]').textContent = !tier ? "Monthly" :
        tier.months === 1 ? (tier.savedTerm ? "Monthly · See saved commitment" : "Monthly · 3-month minimum") : "Every " + tier.name + (tier.months === 3 ? " paid up front" : "");
      el("activation-commitment").value = activation?.commitment_months || "";
      el("activation-amount").value = activation?.amount_cents != null ? (Number(activation.amount_cents) / 100).toFixed(2) : "";
      el("activation-payment-status").value = activation?.payment_status || "pending";
      el("activation-agreement-status").value = activation?.agreement_status || "not_sent";
      el("activation-access-status").value = activation?.access_status || "pending";
      el("activation-currency").value = activation?.currency || "";
      el("activation-payment-url").value = activation?.payment_url || "";
      el("activation-agreement-url").value = activation?.agreement_url || "";
      el("activation-ops-state").textContent =
        step.step_key === "backend_activation"
          ? "Access " + portal.titleCase(activation?.access_status || "pending")
          : "Payment " + portal.titleCase(activation?.payment_status || "pending");

      setOperationalStatus("activation-status-message", "Use Program & Next Steps on this client record to manage enrollment.");
    }

    renderReportOperational();
  }

  async function refreshOperationalJourney() {
    if (!contact?.id) return;
    await portal.openContact(contact.id);
    await portal.loadDashboard();
    await new Promise((resolve) => window.setTimeout(resolve, 180));
    await loadActionData();
  }

  async function saveAppointment() {
    if (!contact?.id || !summary?.journey_id || !step?.id) return;

    const type = appointmentTypeForStep();
    if (!type) return;

    const statusValue = el("appointment-status").value;
    const start = fromDatetimeLocal(el("appointment-start").value);
    const end = fromDatetimeLocal(el("appointment-end").value);
    const assignedTo = el("appointment-assignee").value || null;

    if (["scheduled","completed"].includes(statusValue) && !start) {
      setOperationalStatus("appointment-status-message", "Choose the appointment date and time before confirming it.", "error");
      return;
    }

    let meeting;
    try {
      meeting = portal.scheduling.location("appointment");
    } catch (error) {
      setOperationalStatus("appointment-status-message", error.message, "error");
      return;
    }
    const payload = {
      contact_id: contact.id,
      journey_id: summary.journey_id,
      journey_step_id: appointment?.journey_step_id || step.id,
      appointment_type: type,
      status: statusValue,
      provider: appointment?.provider || "manual",
      provider_event_id: appointment?.provider_event_id || null,
      scheduled_start: start,
      scheduled_end: end,
      time_zone: el("appointment-time-zone").value.trim() || null,
      format: el("appointment-format").value || null,
      location_url: meeting,
      requested_availability: appointment?.requested_availability || [],
      client_notes: appointment?.client_notes || null,
      assigned_to: assignedTo,
      created_by: appointment?.created_by || portal.currentUserId(),
      updated_at: new Date().toISOString()
    };

    setOperationalStatus("appointment-status-message", "Saving appointment...");

    let result;
    if (appointment?.id) {
      result = await client.from("journey_appointments").update(payload).eq("id", appointment.id).select("*").single();
    } else {
      result = await client.from("journey_appointments").insert(payload).select("*").single();
    }

    if (result.error) {
      setOperationalStatus("appointment-status-message", result.error.message, "error");
      return;
    }

    appointment = result.data;

    if (assignedTo) {
      await Promise.all([
        client.from("contact_journeys").update({ assigned_to: assignedTo, updated_at: new Date().toISOString() }).eq("id", summary.journey_id),
        client.from("contacts").update({ assigned_to: assignedTo, updated_at: new Date().toISOString() }).eq("id", contact.id)
      ]);
    }

    await portal.logActivity(
      contact.id,
      "appointment_updated",
      statusValue === "scheduled" ? "Appointment confirmed" : "Appointment updated",
      type === "consultation" ? "ReVitalized consultation" : "Application interview",
      { appointment_id: appointment.id, status: statusValue, assigned_to: assignedTo, scheduled_start: start }
    );

    setOperationalStatus("appointment-status-message", "Appointment saved.", "success");
    await refreshOperationalJourney();
  }

  function openEnrollment() {
    const section = el("client-lifecycle-section");
    const choose = el("lifecycle-choose-program");
    if (!contact?.id || summary?.contact_id !== contact.id ||
        step?.journey_id !== summary.journey_id || el("contact-content").classList.contains("hidden")) {
      setOperationalStatus("activation-status-message", "The client record changed. Reopen the intended client before choosing a program.", "error");
      return;
    }
    if (!section || section.hidden || !choose || !portal.hasPermission?.("finance.manage")) {
      setOperationalStatus("activation-status-message", "Open Program & Next Steps on the client record with enrollment permission.", "error");
      return;
    }
    closeModal();
    if (!choose.disabled) choose.click();
    section.scrollIntoView({block: "start"});
  }

  function renderOpenActions() {
    const list = el("action-center-open-list");
    list.replaceChildren();

    const count = openActions.length;
    const badge = el("journey-action-count");
    badge.textContent = String(count);
    badge.classList.toggle("show", count > 0);

    if (!count) {
      const empty = document.createElement("div");
      empty.className = "drawer-empty";
      empty.textContent = "No assigned actions for this step yet.";
      list.append(empty);
      return;
    }

    openActions.forEach((action) => {
      const item = document.createElement("div");
      item.className = "action-center-open-item";

      const copy = document.createElement("div");
      const heading = document.createElement("strong");
      heading.textContent = portal.titleCase(action.action_type) + " · " + staffName(action.assigned_to);
      const meta = document.createElement("span");
      meta.textContent = [
        action.due_at ? "Due " + portal.formatDate(action.due_at, true) : "No due date",
        portal.titleCase(action.status)
      ].join(" · ");
      copy.append(heading, meta);

      const complete = document.createElement("button");
      complete.type = "button";
      complete.textContent = "Complete";
      complete.addEventListener("click", () => completeAction(action.id));

      item.append(copy, complete);
      list.append(item);
    });
  }

  function renderNoJourneyActionState(message = "No active journey is assigned to this person yet.") {
    summary = null;
    step = null;
    templates = [];
    openActions = [];
    clearJourneyLink();
    appointment = null;
    activation = null;
    report = null;

    el("action-center-step-name").textContent = "No active journey assigned";
    el("action-center-due").value = "";
    el("action-center-subject").value = "";
    el("action-center-body").value = "";
    el("action-center-instructions").value = "";
    el("action-center-operational").classList.add("hidden");

    ["action-center-type","action-center-assignee","action-center-template"].forEach((id) => {
      const select = el(id);
      select.replaceChildren();
      const option = document.createElement("option");
      option.value = "";
      option.textContent = id === "action-center-assignee" ? "No assignee available" : "No journey step available";
      select.append(option);
      select.disabled = true;
    });

    el("action-center-assign").disabled = true;
    el("action-center-do-now").disabled = true;
    renderOpenActions();
    setStatus(message);
  }

  async function loadActionData() {
    if (!contact?.id) return false;
    const revision = ++loadRevision;
    ++templateRevision;
    el("action-center-assign").disabled = true;
    el("action-center-do-now").disabled = true;
    el("action-center-type").disabled = true;
    el("action-center-template").disabled = true;

    const { data: journeySummary, error: summaryError } = await client
      .from("admin_contact_journey_summary")
      .select("*")
      .eq("contact_id", contact.id)
      .maybeSingle();

    if (revision !== loadRevision) return false;
    if (summaryError || !journeySummary?.journey_id || !journeySummary?.current_step_key) {
      renderNoJourneyActionState(
        summaryError?.message ||
        "No active journey is assigned yet. Assign or start a journey before taking a next-step action."
      );
      return false;
    }

    summary = journeySummary;

    const [stepResult, templateResult, actionResult, appointmentResult, activationResult, reportResult] = await Promise.all([
      client
        .from("contact_journey_steps")
        .select("*")
        .eq("journey_id", summary.journey_id)
        .eq("step_key", summary.current_step_key)
        .maybeSingle(),
      client
        .from("journey_action_templates")
        .select("*")
        .eq("step_key", summary.current_step_key)
        .eq("active", true)
        .order("priority"),
      client
        .from("journey_step_actions")
        .select("*")
        .eq("journey_id", summary.journey_id)
        .in("status", ["draft","assigned","in_progress"])
        .order("created_at", { ascending: false }),
      client
        .from("journey_appointments")
        .select("*")
        .eq("journey_id", summary.journey_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("journey_enrollment_activations")
        .select("program_code,program_name,billing_choice,commitment_months,amount_cents,currency,payment_status,agreement_status,access_status,payment_url,agreement_url")
        .eq("journey_id", summary.journey_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      client
        .from("vitality_reports")
        .select("*")
        .eq("journey_id", summary.journey_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    ]);

    if (revision !== loadRevision) return false;
    const loadError = stepResult.error || templateResult.error || actionResult.error || appointmentResult.error || activationResult.error || reportResult.error;
    if (loadError || !stepResult.data) {
      renderNoJourneyActionState(loadError?.message || "The current journey step could not be loaded.");
      return false;
    }

    const next = reportResult.data;
    if (next?.journey_lead_version != null && (next.contact_id !== contact.id ||
        summary.contact_id !== contact.id || next.journey_id !== summary.journey_id ||
        stepResult.data.journey_id !== summary.journey_id || !Number.isInteger(next.journey_lead_version) ||
        next.journey_lead_version < 1)) {
      renderNoJourneyActionState("The report does not match this Journey. Reopen the contact.");
      return false;
    }
    if (step?.id !== stepResult.data.id || report?.id !== next?.id || next?.status === "sent" ||
        report?.journey_lead_version !== next?.journey_lead_version || report?.status !== next?.status) {
      clearJourneyLink();
    }
    ["action-center-type","action-center-assignee","action-center-template"].forEach((id) => {
      el(id).disabled = false;
    });
    el("action-center-assign").disabled = false;
    step = stepResult.data;
    templates = templateResult.data || [];
    openActions = (actionResult.data || []).filter((action) => action.journey_step_id === step.id);
    appointment = appointmentResult.data || null;
    activation = activationResult.data || null;
    report = reportResult.data || null;

    el("action-center-step-name").textContent = step.name;
    el("action-center-due").value = toDatetimeLocal(step.due_at);
    populateStaff();
    populateTypes();
    populateTemplates();
    renderOpenActions();
    renderOperational();
    await applySelectedTemplate();
    return true;
  }

  async function openActionCenter() {
    if (!contact?.id) return;
    clearJourneyLink();
    step = null;
    appointment = null;
    activation = null;
    report = null;
    el("action-center-body").value = "";
    el("action-center-subject").value = "";
    el("action-center-operational").classList.add("hidden");
    setStatus("Loading next-step options...");
    el("journey-action-modal").classList.remove("hidden");
    el("journey-action-modal").setAttribute("aria-hidden", "false");

    await loadActionData();
  }

  async function saveAction(status, forceSelf = false) {
    if (!contact?.id || !summary?.journey_id || !step?.id) throw new Error("Reopen the contact before sending.");
    const revision = loadRevision;

    const actionType = el("action-center-type").value;
    const templateId = el("action-center-template").value || null;
    const assignedTo = forceSelf
      ? portal.currentUserId()
      : (el("action-center-assignee").value || null);

    const body = el("action-center-body").value.trim();
    let metadata = journeyLink && report?.journey_lead_version == null ? { journey_link: journeyLink.url } : {};
    if (isLeadSend(actionType)) {
      if (report.status !== "approved") throw new Error("Approve this version before sending.");
      const links = body.split(/\s+/).filter(word => /\/journey\/\?token=/i.test(word));
      if (!journeyLink?.id || links.length !== 1 || links[0] !== journeyLink.url) {
        throw new Error("Include the exact secure Journey link once in the message, with a space or line break on each side.");
      }
      metadata = { journey_link_id: journeyLink.id, report_id: report.id, version: report.journey_lead_version };
    }

    const payload = {
      contact_id: contact.id,
      journey_id: summary.journey_id,
      journey_step_id: step.id,
      action_type: actionType,
      status,
      assigned_to: assignedTo,
      due_at: forceSelf ? new Date().toISOString() : fromDatetimeLocal(el("action-center-due").value),
      template_id: templateId,
      subject: el("action-center-subject").value.trim() || null,
      body: body || null,
      instructions: el("action-center-instructions").value.trim() || null,
      created_by: portal.currentUserId(),
      metadata
    };

    const { data, error } = await client
      .from("journey_step_actions")
      .insert(payload)
      .select("*")
      .single();

    if (error) throw error;
    if (revision !== loadRevision) return null;

    if (assignedTo) {
      await Promise.all([
        client.from("contact_journey_steps").update({ assigned_to: assignedTo, updated_at: new Date().toISOString() }).eq("id", step.id),
        client.from("contact_journeys").update({ assigned_to: assignedTo, updated_at: new Date().toISOString() }).eq("id", summary.journey_id)
      ]);
    }

    if (revision !== loadRevision) return null;
    await portal.logActivity(
      contact.id,
      "journey_action_created",
      "Journey action " + (status === "in_progress" ? "started" : "assigned"),
      portal.titleCase(actionType) + " · " + step.name,
      {
        journey_id: summary.journey_id,
        journey_step_id: step.id,
        journey_action_id: data.id,
        assigned_to: assignedTo,
        action_type: actionType
      }
    );

    return revision === loadRevision ? data : null;
  }

  async function assignAction() {
    setStatus("Assigning action...");
    try {
      if (!await saveAction("assigned", false)) return;
      setStatus("Action assigned and added to the task queue.", "success");
      await loadActionData();
      await portal.loadDashboard();
    } catch (error) {
      setStatus(error.message || "Could not assign this action.", "error");
    }
  }

  async function doNow() {
    const actionType = el("action-center-type").value;
    setStatus("Preparing action...");

    try {
      const action = await saveAction("in_progress", true);
      if (!action) return;

      if (actionType === "email") {
        if (!contact?.email) throw new Error("This contact does not have an email address.");
        const subject = action.subject || "";
        const body = action.body || "";
        setStatus("Opening your email app. The action remains in your task queue until completed.", "success");
        window.location.href =
          "mailto:" + encodeURIComponent(contact.email) +
          "?subject=" + encodeURIComponent(subject) +
          "&body=" + encodeURIComponent(body);
      } else if (actionType === "sms") {
        setStatus("Opening the ReVitalized text composer.", "success");
        document.dispatchEvent(new CustomEvent("ra:open-text-composer", {
          detail: {
            body: action.body || "",
            step_key: step.step_key,
            journey_id: summary.journey_id,
            journey_action_id: action.id
          }
        }));
        closeModal();
      } else if (actionType === "call") {
        if (!contact?.phone) throw new Error("This contact does not have a phone number.");
        setStatus("Opening the phone action. The task remains open until you mark it complete.", "success");
        window.location.href = "tel:" + cleanPhone(contact.phone);
      } else {
        setStatus("Assigned to you and added to your task queue.", "success");
      }

      await loadActionData();
      await portal.loadDashboard();
    } catch (error) {
      setStatus(error.message || "Could not start this action.", "error");
    }
  }

  async function completeAction(actionId) {
    setStatus("Completing action...");

    const now = new Date().toISOString();
    const { error } = await client
      .from("journey_step_actions")
      .update({
        status: "completed",
        completed_by: portal.currentUserId(),
        completed_at: now,
        updated_at: now
      })
      .eq("id", actionId);

    if (error) {
      setStatus(error.message, "error");
      return;
    }

    await client
      .from("follow_up_tasks")
      .update({ status: "completed", completed_at: now })
      .eq("journey_action_id", actionId)
      .eq("status", "open");

    setStatus("Action completed.", "success");
    await loadActionData();
    await portal.loadDashboard();
  }

  document.addEventListener("ra:contact-opened", (event) => {
    ++loadRevision;
    contact = event.detail.contact;
    summary = null;
    step = null;
    templates = [];
    openActions = [];
    clearJourneyLink();
    appointment = null;
    activation = null;
    report = null;

    client
      .from("admin_contact_journey_summary")
      .select("journey_id,current_step_key")
      .eq("contact_id", event.detail.contactId)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!data?.journey_id || !data?.current_step_key) {
          el("journey-action-count").classList.remove("show");
          return;
        }

        const { data: currentStep } = await client
          .from("contact_journey_steps")
          .select("id")
          .eq("journey_id", data.journey_id)
          .eq("step_key", data.current_step_key)
          .maybeSingle();

        if (!currentStep?.id) return;

        const { count } = await client
          .from("journey_step_actions")
          .select("*", { count: "exact", head: true })
          .eq("journey_step_id", currentStep.id)
          .in("status", ["draft","assigned","in_progress"]);

        const badge = el("journey-action-count");
        badge.textContent = String(count || 0);
        badge.classList.toggle("show", Number(count || 0) > 0);
      });
  });

  document.addEventListener("ra:contact-closed", () => {
    ++loadRevision;
    clearJourneyLink();
    contact = null;
    closeModal();
  });

  document.addEventListener("ra:open-action-center", openActionCenter);

  el("journey-action-center").addEventListener("click", openActionCenter);
  document.querySelectorAll("[data-action-center-close]").forEach((node) => node.addEventListener("click", closeModal));

  el("action-center-type").addEventListener("change", async () => {
    populateTemplates();
    await applySelectedTemplate();
  });

  el("action-center-template").addEventListener("change", applySelectedTemplate);
  el("action-center-assign").addEventListener("click", assignAction);
  el("action-center-do-now").addEventListener("click", doNow);
  el("appointment-save").addEventListener("click", saveAppointment);
  // The legacy action is a shortcut only. Terms and receipts belong to the scoped enrollment workflow.
  // Keep this view of the saved terms. All edits go through the scoped catalog picker.
  for (const field of el("action-center-activation").querySelectorAll("input,select")) field.disabled = true;
  el("activation-amount").placeholder = "";
  el("activation-payment-status").querySelector('[value="paid"]').textContent = "Initial payment received";
  el("activation-save").textContent = "Open Client Enrollment";
  el("activation-save").addEventListener("click", openEnrollment);
  el("report-save").addEventListener("click", () => saveReportReview());
  el("report-approve").addEventListener("click", () => saveReportReview("approved"));
  el("report-preview").addEventListener("click", previewReport);
  el("report-file").addEventListener("change", () => {
    const file = el("report-file").files?.[0];
    if (file) el("report-file-state").textContent = "Selected PDF: " + file.name;
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !el("journey-action-modal").classList.contains("hidden")) {
      closeModal();
    }
  });
})();
