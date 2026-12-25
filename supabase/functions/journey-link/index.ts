import { accessLink, bytesToHex, sha256Hex, journeyGet } from "./read.ts";
import { allowedOrigins, edgeEnvironment, configurationError } from "../_shared/environment.ts";
import { callerClient, assertStaffAction } from "../_shared/authorization.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.4";

const journeyBase = () => edgeEnvironment().appOrigin + "/journey/?token=";

function cors(origin: string | null) {
  const safe = origin && allowedOrigins.has(origin) ? origin : edgeEnvironment().appOrigin;
  return {
    "Access-Control-Allow-Origin": safe,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin"
  };
}

function json(origin: string | null, data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...cors(origin),
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

function createToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

Deno.serve(async (req: Request) => {
  const configError=configurationError();if(configError)return configError;
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors(origin) });
  if (!["GET","POST"].includes(req.method)) return json(origin, { error: "Method not allowed" }, 405);
  if (origin && !allowedOrigins.has(origin)) return json(origin, { error: "Origin not allowed" }, 403);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
  const secretKey = secretKeys.default || Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !secretKey) return json(origin, { error: "Service configuration unavailable" }, 500);

  const admin = createClient(supabaseUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  async function authenticatedUser() {
    const authHeader = req.headers.get("authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return null;
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return null;
    return data.user;
  }

  async function staffUser() {
    const user = await authenticatedUser();
    if (!user) return null;

    const { data: staff, error: staffError } = await admin
      .from("staff_access")
      .select("user_id,role,display_name,status,onboarding_status")
      .eq("user_id", user.id)
      .maybeSingle();

    if (staffError || !staff || staff.status!=="active" || (staff.role==="coach" && !["complete","waived"].includes(staff.onboarding_status))) return null;
    return { user, staff };
  }

  if (req.method === "GET") return journeyGet(req, admin, edgeEnvironment(), cors(origin));

  try {
    const body = await req.json();
    const action = String(body.action || "");


    if (action === "create_self_link") {
      const user = await authenticatedUser();
      if (!user) return json(origin, { error: "Member authentication required." }, 401);

      const { data: access, error: accessError } = await admin
        .from("client_access")
        .select("contact_id,status")
        .eq("user_id", user.id)
        .maybeSingle();

      if (accessError) throw accessError;
      if (!access || access.status !== "active") {
        return json(origin, { error: "Active ReVitalized member access is required." }, 403);
      }

      const { data: journey, error: journeyError } = await admin
        .from("contact_journeys")
        .select("id,contact_id,status")
        .eq("contact_id", access.contact_id)
        .in("status", ["active","paused","nurture"])
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (journeyError) throw journeyError;
      if (!journey) return json(origin, { error: "No active ReVitalized journey is available." }, 404);

      const rawToken = createToken();
      const tokenHash = await sha256Hex(rawToken);

      const { data: link, error: linkError } = await admin
        .from("journey_access_links")
        .insert({
          contact_id: access.contact_id,
          journey_id: journey.id,
          token_hash: tokenHash,
          active: true,
          expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
          created_by: user.id
        })
        .select("id,expires_at")
        .single();

      if (linkError) throw linkError;

      return json(origin, {
        ok: true,
        link_id: link.id,
        url: journeyBase() + rawToken,
        expires_at: link.expires_at
      });
    }

    if (action === "create_link") {
      const staff = await staffUser();
      if (!staff) return json(origin, { error: "Staff authentication required." }, 401);

      const contactId = String(body.contact_id || "");
      const journeyId = String(body.journey_id || "");
      await assertStaffAction(callerClient(supabaseUrl,secretKey,(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"")),"crm.manage",contactId);

      const { data: journey, error: journeyError } = await admin
        .from("contact_journeys")
        .select("id,contact_id,status")
        .eq("id", journeyId)
        .eq("contact_id", contactId)
        .maybeSingle();

      if (journeyError) throw journeyError;
      if (!journey) return json(origin, { error: "Journey not found." }, 404);

      const rawToken = createToken();
      const tokenHash = await sha256Hex(rawToken);

      const { data: link, error: linkError } = await admin
        .from("journey_access_links")
        .insert({
          contact_id: contactId,
          journey_id: journeyId,
          token_hash: tokenHash,
          active: true,
          expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
          created_by: staff.user.id
        })
        .select("id,expires_at")
        .single();

      if (linkError) throw linkError;

      return json(origin, {
        ok: true,
        link_id: link.id,
        url: journeyBase() + rawToken,
        expires_at: link.expires_at
      });
    }

    if (action === "request_appointment") {
      const rawToken = String(body.token || "").trim();
      const link = await accessLink(admin, rawToken);
      if (!link) return json(origin, { error: "This journey link is invalid or expired." }, 404);

      const { data: journey, error: journeyError } = await admin
        .from("contact_journeys")
        .select("id,current_step_key")
        .eq("id", link.journey_id)
        .single();
      if (journeyError) throw journeyError;

      let appointmentType: string | null = null;
      let stepKey: string | null = null;

      if (journey.current_step_key === "application_interview_schedule") {
        appointmentType = "application_interview";
        stepKey = "application_interview_schedule";
      } else if (journey.current_step_key === "consultation_schedule") {
        appointmentType = "consultation";
        stepKey = "consultation_schedule";
      }

      if (!appointmentType || !stepKey) {
        return json(origin, { error: "Scheduling is not the current journey step." }, 409);
      }

      const { data: step, error: stepError } = await admin
        .from("contact_journey_steps")
        .select("id")
        .eq("journey_id", link.journey_id)
        .eq("step_key", stepKey)
        .single();
      if (stepError) throw stepError;

      const requestedAvailability = Array.isArray(body.preferred_times)
        ? body.preferred_times.map((v: unknown) => String(v).slice(0, 200)).slice(0, 6)
        : [];

      const { data: appointment, error: appointmentError } = await admin
        .from("journey_appointments")
        .insert({
          contact_id: link.contact_id,
          journey_id: link.journey_id,
          journey_step_id: step.id,
          appointment_type: appointmentType,
          status: "requested",
          time_zone: String(body.time_zone || "").slice(0, 100) || null,
          requested_availability: requestedAvailability,
          client_notes: String(body.notes || "").slice(0, 2000) || null
        })
        .select("id")
        .single();
      if (appointmentError) throw appointmentError;

      await admin.from("journey_events").insert({
        contact_id: link.contact_id,
        journey_id: link.journey_id,
        step_id: step.id,
        event_type: "appointment_requested",
        source: "client_journey_page",
        metadata: {
          appointment_id: appointment.id,
          appointment_type: appointmentType
        },
        dedupe_key: "appointment_requested:" + appointment.id
      });

      await admin.from("follow_up_tasks").insert({
        contact_id: link.contact_id,
        title: appointmentType === "consultation"
          ? "Schedule requested ReVitalized consultation"
          : "Schedule requested application interview",
        due_at: new Date().toISOString(),
        status: "open",
        priority: "high",
        task_type: "scheduling",
        journey_id: link.journey_id,
        journey_step_id: step.id,
        instructions: "Review the client's requested availability and confirm the appointment."
      });

      return json(origin, { ok: true, appointment_id: appointment.id });
    }

    return json(origin, { error: "Invalid action." }, 400);
  } catch (error) {
    console.error(error);
    return json(origin, { error: "Unable to complete this request." }, 500);
  }
});