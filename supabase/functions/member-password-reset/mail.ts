function htmlEscape(value: string) {
  return value.replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]!));
}

export async function sendReset(email: string, url: string, attemptId: string, send = fetch) {
  const key = Deno.env.get('RESEND_API_KEY');
  if (!key) throw Error('Mail unavailable');
  const response = await send('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(15000),
    headers: {
      Authorization: 'Bearer ' + key, 'Content-Type': 'application/json',
      'Idempotency-Key': 'member-recovery-' + attemptId,
    },
    body: JSON.stringify({
      from: Deno.env.get('REVITALIZED_EMAIL_FROM') || 'ReVitalized Academy <noreply@auth.revitalizedacademy.com>',
      to: [email],
      subject: 'Reset your ReVitalized Academy member password',
      text: 'Use the secure page to choose your new password:\n' + url + '\nIf you did not request this, ignore this email.',
      html: '<main style="font-family:Arial,sans-serif;color:#154734"><h1>Reset your ReVitalized Academy password</h1>' +
        '<p>Choose your new password on our secure page.</p>' +
        '<p><a style="display:inline-block;padding:14px;background:#154734;color:#fff" href="' +
        htmlEscape(url) + '">Change My Password</a></p>' +
        '<p>If you did not request this, you can ignore this email.</p></main>',
    }),
  });
  if (!response.ok || !(await response.json())?.id) throw Error('Mail unavailable');
}
