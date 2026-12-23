import {decimal} from './payment-domain.mjs';

// The #350 billing-mail.mjs layout and TEST envelope check, with a private
// code panel and a public balance link in place of the invoice button.
const logo = 'https://revitalizedacademy.com/assets/images/revitalized-logo-dark-approved-v69.png';
const start = '<!doctype html><html lang="en" dir="ltr"><head>';
const testLabel = 'TEST · ';
const brand = 'ReVitalized Academy';
const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const copy = value => escape(value).replace(/\r?\n/g, '<br>');
const sans = "Inter,Arial,sans-serif";

function layout({title, test, notice, total, caption, details, balance, code, note}) {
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
${code ? `<p style="margin:18px 0 4px;color:#465D51">Your private gift code</p>
<p style="margin:0 0 18px;padding:12px;background:#FCF5EE;border:1px solid #E4DCD2;border-radius:7px;color:#154734;font:bold 18px/26px monospace;overflow-wrap:anywhere">${escape(code)}</p>` : ''}
${note ? `<p style="margin:14px 0;text-align:left;border-left:3px solid #B18845;padding:8px 12px">${copy(note)}</p>` : ''}
${balance ? `<p style="margin:22px 0 6px"><a href="${escape(balance)}" style="display:inline-block;background:#154734;border:1px solid #154734;border-radius:7px;padding:13px 24px;font:bold 16px/21px ${sans};color:#FFFFFF;text-decoration:none">Check gift card balance</a></p>` : ''}
</td></tr>
<tr><td align="center" style="padding:19px 24px 22px;border-top:1px solid #E4DCD2;color:#42564B;font:14px/21px ${sans}">
${notice ? `<p style="margin:0 0 8px">${escape(notice)}</p>` : ''}
<strong style="color:#154734">${brand}</strong></td></tr>
</table></td></tr></table></body></html>`;
}

export function isTestBillingMail(message) {
  return typeof message?.subject === 'string' && message.subject.startsWith(testLabel) &&
    typeof message.html === 'string' && message.html.startsWith(start) &&
    message.html.includes('<img src="' + logo + '"') && message.html.includes('>TEST</div>') &&
    message.html.endsWith('</body></html>') && message.text === '';
}

function letter(title, fields, currency, cents) {
  if (!['CAD','USD'].includes(currency) || !Number.isSafeInteger(cents) || cents <= 0) {
    throw Error('Invalid gift amount');
  }
  const total = (currency === 'CAD' ? 'CA$' : 'US$') + decimal(cents);
  return {
    subject: testLabel + brand + ' ' + title.toLowerCase(),
    html: layout({...fields, title, total, test: true}),
    text: '',
  };
}

// Keep the code out of the subject, links, preheader, and purchaser's mail.
export function giftDelivery(card, code, origin) {
  if (card.status !== 'active' || !Number.isSafeInteger(card.balance_cents) ||
      card.balance_cents <= 0 || card.balance_cents > card.initial_amount_cents ||
      typeof code !== 'string' || !/^RVA-(?:[A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/.test(code) ||
      code.slice(-4) !== card.code_last4 ||
      !/^https:\/\/deploy-preview-[1-9][0-9]*--revitalizedacademy\.netlify\.app$/.test(origin)) {
    throw Error('Invalid gift delivery');
  }
  return letter('Virtual gift card', {
    caption: 'Available balance',
    details: [
      'Hello ' + card.recipient_name + ',',
      (card.purchaser_name || brand) + ' sent you a virtual gift card.',
      'Original value: ' + decimal(card.initial_amount_cents) + ' ' + card.currency,
      'Enter your code when you enroll or pay an invoice in ' + card.currency + '.',
    ],
    code, note: card.recipient_message, balance: origin + '/gift-card-balance.html',
    notice: 'Only for this TEST preview. Keep the code private. Anyone with it can use the gift. No expiry, fees or cash refunds.',
  }, card.currency, card.balance_cents);
}

// No free-form names, notes, provider fields or delivery credentials are
// copied into a receipt, even when untrusted fields contain a pasted code.
export function giftReceipt({id, currency, initial_amount_cents}) {
  if (typeof id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) {
    throw Error('Invalid gift reference');
  }
  return letter('Gift card receipt', {
    caption: 'Amount paid',
    details: ['Thank you for purchasing a virtual gift card.', 'Receipt reference: ' + id],
    notice: 'TEST receipt · No live funds were collected.',
  }, currency, initial_amount_cents);
}
