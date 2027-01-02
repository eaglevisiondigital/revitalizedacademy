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
${checkout ? `<p style="margin:22px 0 6px"><a href="${escape(checkout)}" style="display:inline-block;background:#154734;border:1px solid #154734;border-radius:7px;padding:13px 24px;font:bold 16px/21px ${sans};color:#FFFFFF;text-decoration:none">${test ? 'Open TEST checkout' : 'Pay invoice'}</a></p>` : ''}
</td></tr>
<tr><td align="center" style="padding:19px 24px 22px;border-top:1px solid #E4DCD2;color:#42564B;font:14px/21px ${sans}">
${notice ? `<p style="margin:0 0 8px">${escape(notice)}</p>` : ''}
<strong style="color:#154734">${brand}</strong></td></tr>
</table></td></tr></table></body></html>`;
}

const liveCheckout = /^https:\/\/revitalizedacademy\.com\/pay\/[\w-]{43}$/;
const testCheckout = /^https:\/\/(?:beta\.revitalizedacademy\.com|revitalizedacademy-staging\.netlify\.app|(?:deploy-preview-[1-9]\d*|[a-f0-9]{24})--revitalizedacademy\.netlify\.app)\/pay\/[\w-]{43}$/;

// Only fixed customer-facing copy enters a notice. Staff notes, transaction
// references, account identifiers and unrestricted HTML stay out of email.
export function billingMail(data) {
  const test = data?.mode === 'sandbox';
  if (!test && data?.mode !== 'live') throw Error('Missing billing mode');

  function letter(title, fields) {
    return {
      subject: (test ? testLabel : '') + title + ' · ' + brand,
      html: layout({...fields, title, test}),
      text: '', // Opt out of automatic plain-text conversion.
    };
  }

  if (data.kind === 'check') {
    if (!test) throw Error('Delivery checks are TEST only');
    return letter('Receipt delivery check', {
      details: ['This message checks that TEST receipts reach this inbox.'],
      notice: 'No payment was made. No action is needed.',
    });
  }

  const {currency, cents} = data;
  if (!['CAD', 'USD'].includes(currency) || !Number.isSafeInteger(cents) || cents <= 0 || cents > 2_000_000_000) {
    throw Error('Invalid billing amount');
  }
  const total = (currency === 'CAD' ? 'CA$' : 'US$') + decimal(cents);
  if (data.kind === 'gift_delivery' || data.kind === 'gift_receipt') {
    const delivery = data.kind === 'gift_delivery';
    if (currency !== 'CAD' || cents < 1000 || cents > 100000 ||
        (delivery && (typeof data.code !== 'string' ||
          !/^RVA-(?:[A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/.test(data.code)))) {
      throw Error('Invalid gift notice');
    }
    return letter(delivery ? 'Your gift card' : 'Gift card purchase receipt', {
      total, caption: delivery ? 'Gift card value' : 'Payment received',
      details: delivery ? ['Your gift code', data.code,
        test ? 'Enter your code at checkout to apply gift credit to a Canadian dollar invoice or enrollment.'
          : 'Sign in with this email at https://revitalizedacademy.com/api/gifts/ and choose an unpaid Canadian dollar invoice. Your balance must cover the full invoice.']
        : ['We received your gift card payment. Please keep this receipt for your records.'],
      notice: test ? 'For TEST use only. No live funds moved.' :
        delivery ? 'Keep your gift code private.' : 'Thank you for your gift.',
    });
  }
  if (data.kind === 'invoice') {
    if (typeof data.checkout !== 'string' || !(test ? testCheckout : liveCheckout).test(data.checkout)) {
      throw Error('Invalid invoice link');
    }
    const quote = data.signingQuote;
    const details = ['Open your invoice to review the details before you pay.'];
    if (quote) {
      if (currency !== 'CAD' || !['CAD','USD'].includes(quote.currency) ||
          !/^\d{4}-\d{2}-\d{2}$/.test(quote.day) || typeof quote.rate !== 'number' ||
          (quote.currency === 'CAD' && quote.rate !== 1) || Math.round(quote.rate * 1000000) !== cents) {
        throw Error('Invalid signing invoice');
      }
      details.unshift('12-Month Intensive signing payment of ' + quote.currency + ' 10,000.00.',
        (quote.currency === 'USD' ? 'Rate of ' + quote.rate + ' CAD per USD. ' : '') +
        'This link expires at the end of ' + quote.day + ' in Toronto.');
    }
    return letter('Invoice', {
      total, caption: 'Amount due', checkout: data.checkout,
      details,
      notice: test ? 'Use a TEST card only.' : 'Keep this payment link private.',
    });
  }
  if (data.kind === 'refund' || data.kind === 'void') {
    const refund = data.kind === 'refund';
    return letter(refund ? 'Refund receipt' : 'Void confirmation', {
      total, caption: refund ? 'Amount refunded' : 'Amount voided',
      details: [refund ? 'We issued a refund to the original payment method.' : 'We voided your payment before settlement.'],
      notice: test ? 'No live funds moved.' : refund
        ? 'Your bank determines when the credit appears on your statement.'
        : 'Your bank may take a few days to release a pending hold.',
    });
  }
  const paid = {
    total, caption: 'Payment received',
    notice: test ? 'No live funds were collected.' : 'Thank you for your payment.',
  };
  switch (data.kind) {
    case 'invoice_paid':
      return letter('Invoice payment receipt', {...paid, details: ['We received your invoice payment. Please keep this receipt for your records.']});
    case 'membership':
      return letter('Membership payment receipt', {...paid, details: ['We received your membership payment.']});
    case 'renewal':
      return letter('Membership renewal receipt', {...paid, details: ['We received your renewal payment.']});
    case 'enrollment':
      return letter('Enrollment payment receipt', {...paid, details: ['We received your enrollment payment. Please keep this receipt for your records.']});
    case 'webinar':
      return letter('Payment receipt', {...paid, details: ['We received your webinar payment.']});
    case 'receipt':
      return letter('Payment receipt', {...paid, details: ['Please keep this receipt for your records.']});
    default:
      throw Error('Unknown billing notice');
  }
}

// Use the existing outbox/claim identifier for retry deduplication. Never
// accept caller-supplied bodies, recipient lists, redirects or a fallback.
export async function sendBillingEmail(fetcher, {from, key}, id, email, data) {
  if (!key || !from || !id || typeof email !== 'string' || email.length > 254 ||
      !/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(email)) {
    throw Error('Invalid billing delivery');
  }
  const message = billingMail(data);
  const result = await fetcher('https://api.resend.com/emails', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: {Authorization: 'Bearer ' + key, 'Content-Type': 'application/json', 'Idempotency-Key': id},
    body: JSON.stringify({from, to: [email], ...message}),
  });
  if (!result.ok) throw Error('Billing email unavailable');
  // A transport success without an acceptance ID is ambiguous. The caller
  // retries only with the original idempotency key and identical payload.
  const accepted = await result.json().catch(() => null);
  if (typeof accepted?.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(accepted.id) || accepted.error) {
    throw Error('Billing email acceptance unconfirmed');
  }
  return accepted.id;
}
