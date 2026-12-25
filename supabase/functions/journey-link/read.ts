// Both the Edge route and isolated preview use this exact GET implementation.
// Account mutations and privileged POST actions stay in the Edge entry point.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2.57.4";
import { readLeadReport } from "./lead.ts";

export function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToHex(new Uint8Array(digest));
}


function answerValue(answer: unknown) {
  if (answer === null || answer === undefined) return "";
  if (typeof answer === "string" || typeof answer === "number" || typeof answer === "boolean") return String(answer);
  return answer;
}

function planCode(program: string) {
  const p = program.toLowerCase();
  if (p.includes("holistic foundations")) return "holistic-foundations";
  if (p.includes("cohort")) return "vitality-accelerator-cohort";
  if (p.includes("vitality accelerator")) return "vitality-accelerator";
  if (p.includes("6-month") || p.includes("6 month")) return "total-wellness-6";
  if (p.includes("12-month") || p.includes("12 month")) return "total-wellness-12";
  return "";
}

function safeAction(stepKey: string | null, appointment: any, activation: any, rawToken: string) {
  switch (stepKey) {
    case "vitality_assessment":
      return { type: "link", label: "Continue Your Vitality Assessment", url: "/consult.html" };
    case "longevity_vsl":
      return { type: "link", label: "Watch the Longevity Matrix", url: "/vitality-next.html" };
    case "application_interview_schedule":
      return appointment?.status === "scheduled"
        ? { type: "scheduled", label: "Application Interview Scheduled" }
        : { type: "schedule_request", label: "Request Your Application Interview" };
    case "application_interview":
      return appointment?.status === "scheduled"
        ? { type: "scheduled", label: "Application Interview Scheduled" }
        : {
            type: "waiting",
            label: "Application Interview",
            note: "The ReVitalized team is preparing your application interview."
          };
    case "consultation_schedule":
      return appointment?.status === "scheduled"
        ? { type: "scheduled", label: "Consultation Scheduled" }
        : { type: "schedule_request", label: "Request Your Consultation" };
    case "consultation":
      return appointment?.status === "scheduled"
        ? { type: "scheduled", label: "Consultation Scheduled" }
        : {
            type: "waiting",
            label: "ReVitalized Consultation",
            note: "The ReVitalized team is preparing your consultation."
          };
    case "plan_selection":
      return { type: "link", label: "Review ReVitalized Programs", url: "/plans.html" };
    case "payment_agreement":
      return (activation?.payment_url || activation?.agreement_url)
        ? {
            type: "enrollment",
            label: "Complete Your Enrollment",
            payment_url: activation?.payment_url || null,
            agreement_url: activation?.agreement_url || null,
            payment_status: activation?.payment_status || "pending",
            agreement_status: activation?.agreement_status || "not_sent"
          }
        : {
            type: "waiting",
            label: "Your Enrollment Link Is Being Prepared",
            note: "The ReVitalized team is preparing the correct plan, agreement and payment path."
          };
    case "onboarding_health_questionnaire":
      return {
        type: "link",
        label: "Complete Your New Client Health Questionnaire",
        url: "/health-profile.html?journey_token=" + encodeURIComponent(rawToken),
        note: "This secure questionnaire is part of your new-client onboarding and saves as you go."
      };
    case "report_review":
      return {
        type: "waiting",
        label: "Your Vitality Report Is Being Reviewed",
        note: "A ReVitalized coach is reviewing the information you submitted."
      };
    case "report_send":
      return {
        type: "waiting",
        label: "Your Vitality Report Is Being Prepared",
        note: "Your approved report is being prepared for delivery."
      };
    case "outbound_call":
      return {
        type: "waiting",
        label: "Personal Coach Follow-Up",
        note: "A member of the ReVitalized team will personally follow up with you."
      };
    case "preconsultation_doc":
      return {
        type: "waiting",
        label: "Consultation Preparation",
        note: "ReVitalized will send the information you need before your consultation."
      };
    case "backend_activation":
      return {
        type: "waiting",
        label: "Member Access Is Being Activated",
        note: "Your ReVitalized member access is being prepared."
      };
    case "coach_setup":
      return {
        type: "waiting",
        label: "Coach Setup & First Session",
        note: "Your coach is preparing your first-session priorities and next steps."
      };
    default:
      return {
        type: "waiting",
        label: "Your Next Step Is Being Prepared",
        note: "ReVitalized will guide you through the next part of your journey."
      };
  }
}

export async function accessLink(admin: SupabaseClient, rawToken: string) {
  if (!/^[a-f0-9]{64}$/i.test(rawToken)) return null;
  const hash = await sha256Hex(rawToken);
  const { data, error } = await admin
    .from("journey_access_links")
    .select("id,contact_id,journey_id,active,expires_at,use_count")
    .eq("token_hash", hash)
    .eq("active", true)
    .maybeSingle();
  if (error) throw error;
  if (!data?.id || !data.contact_id || !data.journey_id || data.active !== true ||
      !(Date.parse(data.expires_at) > Date.now())) return null;
  return { ...data, hash };
}

export async function journeyGet(
  req: Request, admin: SupabaseClient, environment: { appOrigin: string; onboardingUrl: string },
  headers: Record<string, string> = {},
) {
  function json(data: unknown, status = 200) {
    return Response.json(data, { status, headers: { ...headers, "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" } });
  }

  async function buildSnapshot(link: any, rawToken: string) {
    async function safeEnrollmentContext() {
      const { data: workflow, error: workflowError } = await admin
        .from("workflow_records")
        .select("id")
        .eq("contact_id", link.contact_id)
        .eq("workflow_type", "enrollment")
        .neq("status", "abandoned")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (workflowError) throw workflowError;

      const answerMap: Record<string, unknown> = {};
      if (workflow?.id) {
        const { data: rows, error } = await admin
          .from("workflow_answers")
          .select("question_key,answer")
          .eq("workflow_id", workflow.id);
        if (error) throw error;
        for (const row of rows || []) answerMap[row.question_key] = answerValue(row.answer);
      }

      return answerMap;
    }
    const [
      contactResult,
      journeyResult,
      stepsResult,
      definitionResult,
      appointmentResult,
      activationResult,
      report,
      memberAccessResult
    ] = await Promise.all([
      admin.from("contacts").select("first_name,last_name,email,phone").eq("id", link.contact_id).single(),
      admin.from("contact_journeys").select("id,contact_id,journey_key,status,current_step_key,progress_percent")
        .eq("id", link.journey_id).eq("contact_id", link.contact_id).single(),
      admin.from("contact_journey_steps")
        .select("step_key,step_order,name,step_type,required,status,due_at,completed_at")
        .eq("journey_id", link.journey_id)
        .order("step_order"),
      admin.from("journey_definitions").select("name").eq(
        "journey_key",
        (await admin.from("contact_journeys").select("journey_key").eq("id", link.journey_id).single()).data?.journey_key || ""
      ).maybeSingle(),
      admin.from("journey_appointments")
        .select("appointment_type,status,scheduled_start,scheduled_end,time_zone,format,location_url")
        .eq("journey_id", link.journey_id)
        .in("status", ["requested","scheduled"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      admin.from("journey_enrollment_activations")
        .select("program_name,payment_status,agreement_status,access_status,payment_url,agreement_url")
        .eq("journey_id", link.journey_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      readLeadReport(admin, link.hash, link),
      admin.from("client_access")
        .select("status,user_id,membership_id,ready_at,activated_at")
        .eq("contact_id", link.contact_id)
        .maybeSingle()
    ]);

    if (contactResult.error || journeyResult.error || stepsResult.error) {
      throw contactResult.error || journeyResult.error || stepsResult.error;
    }

    const journey = journeyResult.data;
    if (!journey || journey.id !== link.journey_id || journey.contact_id !== link.contact_id) {
      throw new Error("Invalid Journey");
    }
    const steps = stepsResult.data || [];
    const appointment = appointmentResult.data || null;
    const activation = activationResult.data || null;
    const memberAccess = memberAccessResult.data || null;
    const enrollmentAnswers = await safeEnrollmentContext();
    const programInterest = String(enrollmentAnswers.program_interest || "");
    const fullName = [contactResult.data?.first_name, contactResult.data?.last_name].filter(Boolean).join(" ").trim();

    return {
      first_name: contactResult.data?.first_name || null,
      client_context: {
        full_name: fullName,
        first_name: contactResult.data?.first_name || "",
        last_name: contactResult.data?.last_name || "",
        email: contactResult.data?.email || "",
        phone: contactResult.data?.phone || "",
        enrollment_for: String(enrollmentAnswers.enrollment_for || "self"),
        completed_by_name: String(enrollmentAnswers.completed_by_name || ""),
        age: String(enrollmentAnswers.age || ""),
        gender: String(enrollmentAnswers.sex || ""),
        program_interest: programInterest,
        selected_plan_code: planCode(programInterest),
        start_timeline: String(enrollmentAnswers.start_timeline || "")
      },
      journey_name: definitionResult.data?.name || journey.journey_key,
      journey_status: journey.status,
      current_step_key: journey.current_step_key,
      current_step_name: steps.find((s: any) => s.step_key === journey.current_step_key)?.name || "Journey complete",
      progress_percent: journey.progress_percent,
      steps: steps.map((s: any) => ({
        name: s.name,
        step_order: s.step_order,
        status: s.status,
        required: s.required
      })),
      appointment,
      activation: activation ? {
        program_name: activation.program_name,
        payment_status: activation.payment_status,
        agreement_status: activation.agreement_status,
        access_status: activation.access_status
      } : null,
      report: Date.parse(link.expires_at) > Date.now() ? report : null,
      member_access: memberAccess ? {
        status: memberAccess.status,
        has_user: Boolean(memberAccess.user_id),
        ready_at: memberAccess.ready_at || null,
        activated_at: memberAccess.activated_at || null,
        activation_url: !memberAccess.user_id && memberAccess.status === "ready"
          ? (environment.onboardingUrl+"#enroll=") + encodeURIComponent(rawToken)
          : null,
        dashboard_url: memberAccess.user_id && memberAccess.status === "active"
          ? (environment.appOrigin+"/member/")
          : null
      } : null,
      action: safeAction(journey.current_step_key, appointment, activation, rawToken)
    };
  }

  try {
    const url = new URL(req.url);
    const tokens = url.searchParams.getAll("token");
    const rawToken = tokens.length === 1 ? tokens[0].trim() : "";
    const link = await accessLink(admin, rawToken);
    if (!link) return json({ error: "This journey link is invalid or expired." }, 404);

    const snapshot = await buildSnapshot(link, rawToken);

    await admin.from("journey_access_links").update({
      last_used_at: new Date().toISOString(),
      use_count: Number(link.use_count || 0) + 1
    }).eq("id", link.id);

    const day = new Date().toISOString().slice(0, 10);
    await admin.from("journey_events").upsert({
      contact_id: link.contact_id,
      journey_id: link.journey_id,
      event_type: "journey_link_opened",
      source: "client_journey_page",
      metadata: { link_id: link.id },
      dedupe_key: "journey_link_opened:" + link.id + ":" + day
    }, { onConflict: "dedupe_key", ignoreDuplicates: true });

    return json({ ok: true, ...snapshot });
  } catch {
    return json({ error: "Unable to open this journey right now." }, 500);
  }
}
