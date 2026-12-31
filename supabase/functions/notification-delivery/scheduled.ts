import {assertNotification, edgeEnvironment} from '../_shared/environment.ts';

type Job = {id:string; lease_id:string; recipient:string; subject:string; body:string};
type Dispatcher = {
  claim(ticket:string):Promise<Job[] | null>;
  finish(id:string, lease:string, message:string | null):Promise<boolean>;
  fetcher?:typeof fetch;
};

export async function scheduledDelivery(payload:unknown, deps:Dispatcher):Promise<Response> {
  const reply = (status:number) => new Response(null, {status, headers:{'Cache-Control':'no-store'}});
  if (!payload || typeof payload !== 'object' || Object.keys(payload).length !== 2 ||
      !('action' in payload) || payload.action !== 'scheduled' ||
      !('ticket' in payload) || typeof payload.ticket !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(payload.ticket)) {
    return reply(403);
  }
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('REVITALIZED_EMAIL_FROM');
  if (Deno.env.get('RVA_NOTIFICATION_SCHEDULE_ENABLED') !== 'true' || !key || !from) return reply(503);
  try {
    edgeEnvironment();
    const jobs = await deps.claim(payload.ticket);
    if (!jobs) return reply(403);
    // A failed network call or uncertain acknowledgment leaves a lease.
    // Subsequent scheduler ticks retry the same provider key, never a new job.
    const results = await Promise.allSettled(jobs.map(async job => {
      assertNotification({...job, channel:'email'});
      const result = await (deps.fetcher || fetch)('https://api.resend.com/emails', {
        method:'POST', signal:AbortSignal.timeout(12_000),
        headers:{
          'Content-Type':'application/json', Authorization:'Bearer ' + key,
          'Idempotency-Key':'revitalized-notification-' + job.id,
        },
        body:JSON.stringify({from, to:[job.recipient], subject:job.subject || 'ReVitalized Academy', text:job.body}),
      });
      if (result.status >= 500 || [408,409,429].includes(result.status)) return false;
      const message = result.ok ? (await result.json()).id : null;
      if (result.ok && (typeof message !== 'string' || !message.trim())) return false;
      return await deps.finish(job.id, job.lease_id, message) && result.ok;
    }));
    return reply(results.every(r => r.status === 'fulfilled' && r.value) ? 204 : 502);
  } catch {
    return reply(503);
  }
}
