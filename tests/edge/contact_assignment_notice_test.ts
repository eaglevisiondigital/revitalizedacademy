import { deepStrictEqual as assertEquals } from "node:assert";
import {
  assignmentPreviewOrigin,
  deliverContactAssignment,
} from "../../supabase/functions/notification-delivery/contact-assignment.ts";

const assignmentId = "10000000-0000-0000-0000-000000000001";
const job = {
  id: "10000000-0000-0000-0000-000000000002",
  attempt_count: 2,
  recipient: "delivered+rva-assignment-advocate@resend.dev",
  subject: "New Health Advocate contact assignment",
  body: "Synthetic Contact was assigned to you.",
};

Deno.test("assignment delivery sends only the claimed job and records the provider receipt", async () => {
  const result = await deliverContactAssignment(assignmentId, {
    preview: true,
    claim: (id) => {
      assertEquals(id, assignmentId);
      return Promise.resolve({ status: "send", job });
    },
    send: (claimed) => {
      assertEquals(claimed, job);
      return Promise.resolve({ ok: true, provider_message_id: "synthetic-receipt" });
    },
    finish: (update) => {
      assertEquals(update, {
        p_job_id: job.id, p_attempt_count: job.attempt_count, p_status: "sent",
        p_provider_message_id: "synthetic-receipt", p_error: null,
      });
      return Promise.resolve({ status: "sent" });
    },
  });
  assertEquals(result, { status: 200, body: { status: "sent" } });
});

Deno.test("assignment delivery rejects malformed, unavailable, and duplicate claims without sending", async () => {
  for (const claimStatus of ["unavailable", "processing", "sent"] as const) {
    const deps = {
      preview: true,
      claim: () => Promise.resolve({ status: claimStatus }),
      send: () => { throw new Error("Duplicate send"); },
      finish: () => { throw new Error("Unexpected completion"); },
    };
    assertEquals((await deliverContactAssignment("bad-id", deps)).status, 400);
    assertEquals((await deliverContactAssignment(assignmentId, deps)).status, claimStatus === "unavailable" ? 404 : 200);
  }
});

Deno.test("preview refuses non-test recipients and a send without a receipt stays retryable", async () => {
  const badRecipient = await deliverContactAssignment(assignmentId, {
    preview: true,
    claim: () => Promise.resolve({ status: "send", job: { ...job, recipient: "someone@example.org" } }),
    send: () => { throw new Error("Unexpected external send"); },
    finish: (update) => {
      assertEquals(update.p_error, "preview_recipient_not_allowed");
      return Promise.resolve({ status: "blocked" });
    },
  });
  assertEquals(badRecipient.body, { status: "blocked" });
  const missingReceipt = await deliverContactAssignment(assignmentId, {
    preview: true,
    claim: () => Promise.resolve({ status: "send", job }),
    send: () => Promise.resolve({ ok: true }),
    finish: (update) => {
      assertEquals(update.p_status, "failed");
      assertEquals(update.p_provider_message_id, null);
      return Promise.resolve({ status: "failed" });
    },
  });
  assertEquals(missingReceipt.body, { status: "failed" });
});

Deno.test("assignment delivery fence permits only an isolated Netlify origin", () => {
  const origin = "https://rva-contact-assignment--revitalizedacademy.netlify.app";
  assertEquals(assignmentPreviewOrigin(origin, "https://abcdefghijklmnopqrst.supabase.co"), origin);
  assertEquals(assignmentPreviewOrigin(origin, "https://voalfpxiyznnqfcqcymd.supabase.co"), null);
  assertEquals(assignmentPreviewOrigin("https://revitalizedacademy.com", "https://abcdefghijklmnopqrst.supabase.co"), null);
});
