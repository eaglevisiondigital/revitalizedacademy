export type ContactAssignmentJob = {
  id: string;
  attempt_count: number;
  recipient: string;
  subject: string;
  body: string;
};

type Claim = { status: "send"; job: ContactAssignmentJob } |
  { status: "sent" | "processing" | "unavailable" };

export type DeliveryResult = {
  ok: boolean;
  blocked?: boolean;
  reason?: string;
  provider_message_id?: string | null;
};

type Finish = {
  p_job_id: string;
  p_attempt_count: number;
  p_status: "sent" | "failed" | "blocked";
  p_provider_message_id: string | null;
  p_error: string | null;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const netlifyPreview = /^https:\/\/(?:rva-contact-assignment(?:-[a-z0-9]+)*|deploy-preview-[1-9]\d*)--revitalizedacademy\.netlify\.app$/;
const projectUrl = /^https:\/\/([a-z]{20})\.supabase\.co\/?$/;
const reservedProjects = new Set(["voalfpxiyznnqfcqcymd", "ferlxtisjxdvkjkgkqiy", "bvooallokgfktssadsrv"]);
const testRecipient = /^delivered\+rva-assignment-[a-z0-9-]+@resend\.dev$/i;

export function assignmentPreviewOrigin(origin: string | undefined, url: string | undefined) {
  const project = projectUrl.exec(url || "")?.[1];
  return project && !reservedProjects.has(project) && origin && netlifyPreview.test(origin) &&
      !origin.startsWith("https://deploy-preview-277--")
    ? origin : null;
}

export async function deliverContactAssignment(
  assignmentId: unknown,
  deps: {
    preview: boolean;
    claim: (assignmentId: string) => Promise<Claim>;
    send: (job: ContactAssignmentJob) => Promise<DeliveryResult>;
    finish: (update: Finish) => Promise<{ status: string }>;
  },
) {
  if (typeof assignmentId !== "string" || !uuid.test(assignmentId)) {
    return { status: 400, body: { error: "Invalid contact assignment." } };
  }
  const claim = await deps.claim(assignmentId);
  if (claim.status === "unavailable") {
    return { status: 404, body: { error: "Assignment notice is unavailable." } };
  }
  if (claim.status !== "send") return { status: 200, body: { status: claim.status } };

  const job = claim.job;
  let result: DeliveryResult;
  try {
    result = deps.preview && !testRecipient.test(job.recipient)
      ? { ok: false, blocked: true, reason: "preview_recipient_not_allowed" }
      : await deps.send(job);
  } catch {
    result = { ok: false };
  }
  const providerId = result.ok ? result.provider_message_id || null : null;
  const status = providerId ? "sent" : result.blocked ? "blocked" : "failed";
  const saved = await deps.finish({
    p_job_id: job.id,
    p_attempt_count: job.attempt_count,
    p_status: status,
    p_provider_message_id: providerId,
    p_error: status === "blocked" ? result.reason || "provider_not_configured" :
      status === "failed" ? "delivery_failed" : null,
  });
  return { status: 200, body: { status: saved.status === status ? status : "processing" } };
}
