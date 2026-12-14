import {isJoinToken} from './hhl-email-join.mjs';

export class EventError extends Error {
  constructor(code, status = 503, retryable = false) {super(code); this.code = code; this.status = status; this.retryable = retryable;}
}
export const validJoinUrl = value => typeof value === 'string' && value.length <= 2048 && /^https:\/\/([a-z0-9-]+\.)?zoom\.us\/j\/[0-9]+(?:\?[^\s]*)?$/.test(value);
export function emailForJob(job, origin, invitation) {
  const when = new Intl.DateTimeFormat('en-US', {timeZone: 'America/New_York', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'}).format(new Date(job.starts_at));
  if (job.kind !== 'cancellation' && !validJoinUrl(job.join_url)) throw new EventError('joining_info_requires_review');
  const subject = job.kind === 'cancellation' ? 'Health & Hope Live — session canceled' : job.kind === 'update' ? 'Health & Hope Live — your session has changed' : job.kind === 'reminder' ? 'Your Health & Hope Live session starts soon' : 'Your Health & Hope Live registration is confirmed';
  if (job.kind !== 'cancellation' && (!isJoinToken(invitation?.token) || !origin)) throw new EventError('invitation_unavailable');
  const speaker = [invitation?.guest_name && 'With ' + invitation.guest_name, invitation?.guest_topic].filter(Boolean).join(' · ');
  const joining = `Check in and join Zoom from this private link:\n${origin}/api/health-hope-live/join#${invitation?.token}\n\nCheck-in opens 30 minutes before your session. Please do not share the link.`;
  const text = job.kind === 'cancellation' ? `ReVitalized Academy\n\nYour Health & Hope Live session scheduled for ${when} has been canceled.\n\nYou can choose another free session at https://revitalizedacademy.com/health-hope-live.\n\nJustyn & Elle Oliver` : `ReVitalized Academy\n\nHealth & Hope Live\n${when}\n30 minutes · Free · Zoom${speaker ? '\n' + speaker : ''}\n\n${joining}\n\nJustyn & Elle Oliver`;
  return {subject, text};
}
