import {randomBytes} from 'node:crypto';

// Serve the form and its script together. Do not put recipient data, codes or
// checkout tokens into URLs, analytics, session storage or a link to sign in.
function giftClient() {
  'use strict';
  const byId=id=>document.getElementById(id);
  const message=text=>{byId('payment-status').textContent=text;};
  const money=cents=>'CA$'+(cents/100).toFixed(2);
  const box=byId('options');
  const error='Gift cards are unavailable for this account. Check your verified member sign-in.';
  const review='Your payment needs review. Please do not pay again. Contact ReVitalized Academy for help.';
  let client,activeUser;
  async function api(action,data) {
    const session=(await client.auth.getSession()).data.session;
    if (!session?.user?.id || (activeUser && session.user.id!==activeUser)) throw new Error();
    activeUser=session.user.id;
    const r=await fetch('/api/gifts/'+action,{method:'POST',cache:'no-store',redirect:'error',
      headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
      body:JSON.stringify(data)});
    if (!r.ok) throw new Error();
    return r.json();
  }
  for (const id of ['recipient','amount']) byId(id).oninput=()=>{byId('pay-consent').checked=false;};
  for (const id of ['invoice','code']) byId(id).oninput=()=>{byId('apply-consent').checked=false;};
  byId('buy').onsubmit=async ev=>{
    ev.preventDefault();
    const fieldset=byId('purchase');
    if (fieldset.disabled) return;
    const recipient=byId('recipient').value.trim();
    const raw=byId('amount').value;
    if (!/^\d{1,4}(?:\.\d{1,2})?$/.test(raw)) return message('Enter dollars and up to two decimal places.');
    const [whole,frac='']=raw.split('.');
    const cents=Number(whole)*100+Number(frac.padEnd(2,'0'));
    if (cents<1000 || cents>100000 || !byId('pay-consent').checked) return;
    fieldset.disabled=true;
    byId('code').value='';
    byId('use').hidden=true;
    message('Opening secure card entry.');
    try {
      const nonce=crypto.randomUUID();
      const card=await api('form',{});
      const target=byId('fields');
      const summary='Pay '+money(cents)+' once for '+recipient;
      message(summary);
      let sent=false;
      await window.RVANmiCard.mount(target,card,{
        buttonLabel:'Pay '+money(cents),
        onError:()=>{if (!sent) message('Check your card details and try again.');},
        onToken:async token=>{
          if (sent) return;
          sent=true;
          target.hidden=true;
          box.hidden=true;
          message('Checking your payment. Please leave this page open.');
          try {
            const result=await api('buy',{recipient,cents,consent:true,nonce,token});
            message(result.status==='awaiting_verification' ?
              'We are verifying your payment. We will email your receipt and send the gift card after verification. Please do not pay again.' : review);
          } catch {message(review);}
        },
      });
    } catch {fieldset.disabled=false;message('Secure card entry is unavailable. Your payment has not started. Reload this page to use a gift card.');}
  };
  byId('redeem').onsubmit=async ev=>{
    ev.preventDefault();
    const invoice=byId('invoice');
    if (invoice.disabled || !invoice.value || !byId('apply-consent').checked) return;
    const code=byId('code').value.trim().toUpperCase();
    const cents=Number(invoice.selectedOptions[0].dataset.cents);
    byId('code').value='';
    invoice.disabled=true;
    try {
      const result=await api('redeem',{invoice:invoice.value,cents,code,consent:true});
      box.hidden=true;
      message('Applied '+money(result.applied_cents)+'. Your remaining gift balance is '+money(result.balance_cents)+'.');
    } catch {
      message('We could not confirm the redemption. Check your invoice status before trying again.');
    }
  };
  async function start() {
    try {
      const config=window.RVA_PUBLIC_CONFIG;
      client=window.supabase.createClient(config.supabaseUrl,config.supabaseKey);
      const {invoices}=await api('invoices',{});
      for (const item of invoices) {
        const opt=new Option(money(item.cents)+' · '+new Date(item.sent).toLocaleDateString('en-CA')+' · '+item.id.slice(-6),item.id);
        opt.dataset.cents=item.cents;
        byId('invoice').add(opt);
      }
      byId('redeem').hidden=!invoices.length;
      byId('empty').hidden=!!invoices.length;
      byId('signin').hidden=true;
      box.hidden=false;
      message('You are signed in. All amounts are in Canadian dollars.');
    } catch {message(error);}
  }
  start();
}

export function giftPage(headers, purchaseReady=false) {
  const nonce=randomBytes(18).toString('base64');
  return new Response(`<!doctype html><html lang="en-CA"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="referrer" content="no-referrer">
<title>Gift cards | ReVitalized Academy</title><link rel="stylesheet" href="/pay/payment.css">
<script src="/runtime-config.js"></script>
<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js"></script>
<script src="/pay/nmi-card.js"></script></head><body><main class="payment-page">
<a href="/"><img class="payment-logo" src="/assets/images/revitalized-logo-dark-approved.png" alt="ReVitalized Academy"></a>
<h1>Gift cards</h1><p role="status" id="payment-status">Checking your member account.</p>
<p id="signin"><a href="/member/onboarding/">Sign in</a> with your verified member account, then return here.</p>
<div id="options" hidden>
<div${purchaseReady?'':' hidden'}><h2>Send a gift card</h2>
<form id="buy"><fieldset id="purchase"${purchaseReady?'':' disabled'}><legend>One-time payment</legend>
<p>For Canadian members outside Québec. Use the recipient’s verified member email. They can apply the gift to one or more eligible invoices, up to the card balance.</p>
<label>Recipient email<input id="recipient" type="email" autocomplete="off" maxlength="254" required></label>
<label>Gift amount in Canadian dollars, $10 to $1,000<input id="amount" type="number" min="10" max="1000" step="0.01" required></label>
<label><input id="pay-consent" type="checkbox" required> I authorize this one-time purchase and delivery to the email above. My card will not be saved.</label>
<button type="submit">Continue to secure card entry</button></fieldset></form><div id="fields"></div></div>
${purchaseReady?'':'<p>New gift purchases are unavailable. You can still use your existing gift card.</p>'}
<section id="use"><h2>Use a gift card</h2><p id="empty">You have no eligible unpaid invoices.</p>
<form id="redeem" hidden><p>The balance must cover the entire invoice. Unused credit stays on your gift card.</p>
<label>Choose an invoice<select id="invoice" required><option value="">Select an invoice</option></select></label>
<label>Gift code<input id="code" autocomplete="off" maxlength="23" required></label>
<label><input type="checkbox" id="apply-consent" required> Apply my gift credit to the full amount of the selected invoice.</label>
<button type="submit">Apply gift credit</button></form></section></div></main>
<script nonce="${nonce}">(${giftClient.toString()})();</script></body></html>`,
    {headers:{...headers,'Content-Type':'text/html; charset=utf-8','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self' 'nonce-"+nonce+"' https://cdn.jsdelivr.net https://secure.nmi.com; style-src 'self' 'unsafe-inline'; frame-src https://secure.nmi.com; connect-src 'self' https://voalfpxiyznnqfcqcymd.supabase.co https://secure.nmi.com"}});
}
