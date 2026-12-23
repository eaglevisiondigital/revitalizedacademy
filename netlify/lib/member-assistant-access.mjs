const testProject = "https://ferlxtisjxdvkjkgkqiy.supabase.co";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

// The assistant has no delegated or staff mode. All checks run as the same
// signed-in user, with no contact, question or other caller-supplied arguments.
export async function memberAssistantAccess(request, binding, fetcher = fetch) {
  const authorization = request.headers.get("authorization");
  if (!/^Bearer [A-Za-z0-9._-]{1,8192}$/.test(authorization ?? "")) return 401;
  if (binding?.supabaseUrl !== testProject ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(binding.supabaseKey ?? "")) return 503;

  const signal = AbortSignal.timeout(8000);
  const headers = { Authorization: authorization, apikey: binding.supabaseKey };
  const call = (path, init) => fetcher(testProject + path, {
    headers, redirect: "error", cache: "no-store", signal, ...init,
  });
  const rpc = name => call("/rest/v1/rpc/" + name, {
    method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: "{}",
  });

  try {
    const auth = await call("/auth/v1/user");
    if ([400, 401, 403].includes(auth.status)) return 401;
    if (!auth.ok) return 503;
    const user = await auth.json();
    if (!uuid.test(user?.id ?? "") || !user.email_confirmed_at || user.is_anonymous) return 401;

    const paid = await rpc("member_paid_access_allowed");
    if ([401, 403].includes(paid.status)) return paid.status;
    if (!paid.ok) return 503;
    if (await paid.json() !== true) return 403;

    // This read requires the Advisor entitlement. The two known states describe
    // the legacy chat's source and generator availability. V4 verifies its own
    // knowledge independently and never uses chat history as an answer source.
    const advisor = await rpc("get_my_ai_coach_chat");
    if ([401, 403].includes(advisor.status)) return advisor.status;
    if (!advisor.ok) return 503;
    const chat = await advisor.json();
    if (chat?.available !== false || !Array.isArray(chat.history) ||
        !["generation_unavailable", "knowledge_unavailable"].includes(chat.status)) return 503;
    return 200;
  } catch {
    return 503;
  }
}
