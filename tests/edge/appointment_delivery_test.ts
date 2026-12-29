function check(ok: unknown) {
  if (!ok) throw Error("Unexpected notification delivery");
}

// Exercise the real dispatcher and SDK, replacing only the transport and Deno server.
Deno.test("claim before sending, respect a corrected address and never dispatch cancelled or disallowed copies", async () => {
  const serve = Deno.serve, env = Deno.env.get, originalFetch = globalThis.fetch;
  const vars: Record<string, string> = {
    SUPABASE_URL: "https://abcdefghijklmnopqrst.supabase.co", RVA_ENVIRONMENT: "staging",
    RVA_PAYMENT_MODE: "synthetic", RVA_APP_ORIGIN: "https://preview.example.invalid",
    RVA_SYNTHETIC_EMAIL_ALLOWLIST: "primary@example.invalid,corrected@example.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "fixture", RESEND_API_KEY: "fixture",
  };
  const job = { id: "primary", recipient: "primary@example.invalid", attempt_count: 0, channel: "email",
    subject: "Appointment", body: "Your appointment is scheduled." };
  const copy = { ...job, id: "partner", appointment_copy_of: job.id, recipient: "old@example.invalid" };
  const sends: string[] = [];
  const keys = new Set<string | null>();
  let run!: (req: Request) => Promise<Response>;
  try {
    Deno.env.get = key => vars[key];
    Deno.serve = ((fn: typeof run) => { run = fn; }) as unknown as typeof Deno.serve;
    globalThis.fetch = async (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      if (url.origin === "https://api.resend.com") {
        const { to, text } = await req.json();
        check(to.length === 1 && text === job.body);
        sends.push(to[0]);
        keys.add(req.headers.get("idempotency-key"));
        return Response.json({ id: "synthetic" });
      }
      check(url.origin === vars.SUPABASE_URL);
      if (url.pathname === "/auth/v1/user") return Response.json({ id: "owner" });
      if (url.pathname === "/rest/v1/staff_access") {
        return Response.json({ status: "active", role: "owner", onboarding_status: "complete" });
      }
      check(url.pathname === "/rest/v1/notification_delivery_jobs");
      if (req.method === "GET") {
        return Response.json([job, copy, { ...copy, id: "cancelled" }, { ...copy, id: "unapproved" }]);
      }
      const patch = await req.json();
      const id = url.searchParams.get("id")?.slice(3);
      if (patch.status !== "processing") return new Response(null, { status: 204 });
      check(url.searchParams.get("status") === "eq.queued" && url.searchParams.get("client_agreement_id") === "is.null"
        && url.searchParams.get("signer_invitation_id") === "is.null");
      if (id === "cancelled") return Response.json({details: "The result contains 0 rows"}, { status: 406 });
      return Response.json(id === job.id ? job : id === copy.id
        ? { ...copy, recipient: "corrected@example.invalid" } : { ...copy, id });
    };
    await import("../../supabase/functions/notification-delivery/index.ts");
    const response = await run(new Request(vars.SUPABASE_URL, {
      method: "POST", headers: { authorization: "Bearer test" }, body: JSON.stringify({ action: "process" })
    }));
    const result = await response.json();
    check(result.sent === 2 && result.failed === 1 && result.processed === 3);
    check(sends.join() === vars.RVA_SYNTHETIC_EMAIL_ALLOWLIST && keys.size === 2);
  } finally {
    Deno.serve = serve;
    Deno.env.get = env;
    globalThis.fetch = originalFetch;
  }
});
