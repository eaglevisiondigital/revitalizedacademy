import {decimal} from './payment-domain.mjs';

// One server-side renderer for the billing worker, invoice sender and TEST checks.
// Only structured billing data enters the layout. Never interpret notes as HTML.
const logo = 'https://revitalizedacademy.com/assets/images/revitalized-logo-dark-approved-v69.png';
const start = '<!doctype html><html lang="en" dir="ltr"><head>';
const testLabel = 'TEST · ';
const brand = 'ReVitalized Academy';
const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const copy = value => escape(value).replace(/\r?\n/g, '<br>');
const sans = "Inter,Arial,sans-serif";

function layout({title, test, notice, total, caption, details, checkout}) {
  return `${start}<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${test ? testLabel : ''}${title} · ${brand}</title></head>
<body style="margin:0;background:#FCF5EE;font-family:${sans};color:#182920">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FCF5EE"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#FFFFFF" style="max-width:560px;border:1px solid #E4DCD2;border-radius:14px">
<tr><td bgcolor="#FFFFFF" align="center" style="padding:26px 20px;border-radius:14px 14px 0 0;border-bottom:3px solid #B18845">
<img src="${logo}" alt="${brand}" width="212" style="display:block;width:212px;max-width:100%;height:auto;border:0;color:#154734;font:bold 18px ${sans}"></td></tr>
<tr><td align="center" bgcolor="#154734" style="padding:26px 20px;color:#FFFFFF">
${test ? `<div style="font:bold 12px/18px ${sans};letter-spacing:2px;color:#FCF5EE;margin-bottom:6px">TEST</div>` : ''}
<h1 style="margin:0;font:normal 32px/39px Georgia,serif;color:#FFFFFF">${title}</h1></td></tr>
<tr><td align="center" style="padding:28px 24px 22px;font:16px/25px ${sans};color:#182920;overflow-wrap:anywhere">
${total ? `<div style="font:bold 12px/20px ${sans};letter-spacing:1.4px;color:#465D51;text-transform:uppercase">${caption}</div>
<p style="margin:5px 0 18px;font:bold 32px/40px ${sans};color:#154734">${total}</p>` : ''}
${details.map(line => `<p style="margin:6px 0">${copy(line)}</p>`).join('')}
${checkout ? `<p style="margin:22px 0 6px"><a href="${escape(checkout)}" style="display:inline-block;background:#154734;border:1px solid #154734;border-radius:7px;padding:13px 24px;font:bold 16px/21px ${sans};color:#FFFFFF;text-decoration:none">Open TEST checkout</a></p>` : ''}
</td></tr>
<tr><td align="center" style="padding:19px 24px 22px;border-top:1px solid #E4DCD2;color:#42564B;font:14px/21px ${sans}">
${notice ? `<p style="margin:0 0 8px">${escape(notice)}</p>` : ''}
<strong style="color:#154734">${brand}</strong></td></tr>
</table></td></tr></table></body></html>`;
}

export function billingMail(data) {
  const test = data?.mode === 'sandbox';
  if (!test && data?.mode !== 'live') throw Error('Missing billing mode');
  function letter(subject, fields) {
    return {subject: (test ? testLabel : '') + subject, html: layout({...fields, test})};
  }
  if (data.kind === 'check') {
    if (!test || typeof data.reference !== 'string' || !/^[a-z0-9]{8,32}$/i.test(data.reference)) throw Error('Invalid delivery check');
    return letter('Receipt delivery check ' + data.reference, {
      title: 'Receipt delivery check', details: ['This message checks that TEST receipts reach this inbox.', 'Check ' + data.reference],
      notice: 'No payment was made. No action is needed.',
    });
  }
  const {currency, cents} = data;
  if (!['CAD','USD'].includes(currency) || !(cents > 0)) throw Error('Invalid billing amount');
  const money = amount => (currency === 'CAD' ? 'CA$' : 'US$') + decimal(amount);
  const total = money(cents);
  if (data.kind === 'invoice') {
    if (!test || !/^https:\/\/deploy-preview-[0-9]+--revitalizedacademy\.netlify\.app\/pay\/[\w-]{43}$/.test(data.checkout)) {
      throw Error('Invalid TEST checkout');
    }
    return letter('Your ReVitalized Academy invoice', {
      title: 'Invoice', total, caption: 'Amount due', checkout: data.checkout,
      details: [...data.lines.map(line => line.description + ' — ' + money(line.amount_cents)),
        data.due && 'Due by ' + data.due, data.note].filter(Boolean),
      notice: 'TEST invoice · Use a test card only.',
    });
  }
  const notice = test ? 'TEST receipt · No live funds were collected.' : 'Thank you for your payment.';
  const paid = {total, caption: 'Payment received', notice};
  if (data.kind === 'membership') {
    if (!Number.isSafeInteger(data.cycle) || data.cycle < 1) throw Error('Invalid membership cycle');
    const title = data.cycle === 1 ? 'Membership payment receipt' : 'Membership renewal receipt';
    return letter(title, {...paid, title, details: ['Membership payment · Cycle ' + data.cycle]});
  }
  if (!['receipt','webinar','enrollment'].includes(data.kind) || typeof data.description !== 'string' ||
      !data.description.trim() || (data.copy && (!test || data.kind !== 'receipt'))) throw Error('Invalid receipt');
  const details = [data.description];
  if (data.kind === 'webinar') details.push('Your webinar registration is confirmed.');
  if (data.kind === 'enrollment') details.push('Your payment is recorded. We handle enrollment and account access separately.');
  if (data.copy) details.push('This is a copy of your receipt. No additional payment was made.');
  return letter('Your ReVitalized Academy payment receipt' + (data.copy ? ' (copy)' : ''),
    {...paid, title: 'Payment receipt', details});
}

export function isTestBillingMail(message) {
  return typeof message?.subject === 'string' && message.subject.startsWith(testLabel) &&
    typeof message.html === 'string' && message.html.startsWith(start) &&
    message.html.includes('<img src="' + logo + '"') && message.html.includes('>TEST</div>') &&
    message.html.endsWith('</body></html>') && message.text === '';
}

// Do not accept caller-supplied HTML, an unbranded fallback, or a second recipient.
// An empty text part opts out of automatic plain-text generation.
export async function sendBillingEmail(fetcher, bindings, id, email, data) {
  await dispatch(fetcher, bindings, id, email, billingMail(data));
}

// Only the isolated preview calls this helper. A payment receipt or a live
// message cannot be converted into a reversal by supplying a different kind.
export async function sendTestReversalEmail(fetcher, bindings, id, email, data) {
  const {operation, currency, cents, original_cents} = data;
  if (data.mode !== 'sandbox' || currency !== 'CAD' || !['refund', 'void'].includes(operation) ||
      !Number.isSafeInteger(cents) || cents <= 0 || !Number.isSafeInteger(original_cents) ||
      (operation === 'refund' ? cents !== 1 || original_cents <= 1 : cents !== original_cents))
    throw Error('Invalid TEST reversal');
  const refund = operation === 'refund';
  const title = refund ? 'Refund receipt' : 'Void confirmation';
  const html = layout({
    title, test: true, total: 'CA$' + decimal(cents),
    caption: refund ? 'Amount refunded' : 'Amount voided',
    details: refund ? ['We refunded CA$0.01 to your original TEST card.',
      'Your original payment was CA$' + decimal(original_cents) + '.',
      'The remaining payment is CA$' + decimal(original_cents - cents) + '.']
      : ['We voided your TEST payment before settlement.'],
    notice: 'No live funds moved. No action is needed.',
  });
  const result = await dispatch(fetcher, bindings, id, email, {subject: testLabel + title, html});
  const accepted = await result.json().catch(() => null);
  if (!accepted?.id || typeof accepted.id !== 'string') throw Error('Unconfirmed TEST email');
}

async function dispatch(fetcher, bindings, id, email, {subject, html}) {
  const result = await fetcher('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: {Authorization: 'Bearer ' + bindings.key, 'Content-Type': 'application/json', 'Idempotency-Key': id},
    body: JSON.stringify({from: bindings.from, to: [email], subject, html, text: ''}),
  });
  if (!result.ok) throw Error('Billing email unavailable');
  return result;
}
