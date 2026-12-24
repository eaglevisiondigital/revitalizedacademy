// Server only. The tokenization host also serves live merchants. Check the
// same credential before checkout, again before claim and on signed delivery.
// No key, field value or processor report is exposed to the browser.
import {SaxesParser} from 'saxes';
import scope from '../../../config/gift-card-preview.json' with {type: 'json'};
import {decimal, hash, PaymentError} from './payment-domain.mjs';
import {requireGiftPreview} from './gift-common.mjs';

const alias = 'https://deploy-preview-403--revitalizedacademy.netlify.app';
const queryUrl = 'https://secure.nmi.com/api/query.php';
const merchant = '1376550';
const cad = 'ccprocessora';
const commissioned = value => value === cad || value === '8548094';
const limit = 1024 * 1024;
const testMode = /^(true|1|enabled|yes|on)$/i;
const reference = /^gift-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const reject = () => {throw new PaymentError('provider_not_configured', 503);};
const uncertain = () => {throw new PaymentError('provider_response_uncertain', 503);};

export function isGift403(env) {
  return env.giftPreview === '403' || env.get('DEPLOY_PRIME_URL') === alias || env.get('RVA_PAYMENTS_ORIGIN') === alias;
}

// Parse only bounded, well-formed reports. Duplicate scalar values and nested
// lookalike nodes cannot supply missing merchant or transaction evidence.
async function report(fetcher, key, fields) {
  const response = await fetcher(queryUrl, {
    method: 'POST', body: new URLSearchParams({security_key: key, ...fields}),
    redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(6000),
  });
  if (response.status !== 200 || response.redirected || !response.body ||
      Number(response.headers.get('content-length')) > limit) reject();
  const parser = new SaxesParser();
  const root = {children: []}, stack = [root];
  parser.on('doctype', reject);
  parser.on('opentag', ({name, attributes}) => {
    if (stack.length > 32 || /^error(?:$|_)/i.test(name)) reject();
    const parent = stack.at(-1);
    const path = (parent.path ? parent.path + '/' : '') + name;
    if (Object.keys(attributes).some(k => /test.?mode/i.test(k)) ||
        (/test.?mode/i.test(name) && !['nm_response/test_mode_enabled',
          'nm_response/account_details/test_mode_enabled', 'nm_response/transaction/test_mode_enabled',
          'nm_response/transaction/test_mode'].includes(path)) ||
        (name === 'merchant_id' && !['nm_response/merchant_id','nm_response/merchant/merchant_id',
          'nm_response/account_details/merchant_id','nm_response/transaction/merchant_id'].includes(path)) ||
        (name === 'processor_id' && !['nm_response/transaction/processor_id',
          'nm_response/processors/processor/processor_id'].includes(path)) ||
        (name === 'transaction' && path !== 'nm_response/transaction') ||
        (name === 'action' && path !== 'nm_response/transaction/action')) reject();
    for (const tag of ['merchant','processor']) {
      if (Object.hasOwn(attributes, tag + '_id') && name !== tag) reject();
    }
    const node = {path, name, attributes, children: [], text: ''};
    parent.children.push(node);
    stack.push(node);
  });
  const collect = text => {if (stack.length > 1) stack.at(-1).text += text;};
  parser.on('text', collect);
  parser.on('cdata', collect);
  parser.on('closetag', () => { stack.pop(); });
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let bytes = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) reject();
      parser.write(decoder.decode(value, {stream: true}));
    }
    parser.write(decoder.decode()).close();
  } finally {
    await reader.cancel();
  }
  return one(root, 'nm_response');
}

function one(parent, name, optional = false) {
  const matches = parent?.children.filter(node => node.name === name) || [];
  if (matches.length > 1 || (!optional && matches.length === 0)) reject();
  return matches[0];
}
function field(parent, name) {
  const item = one(parent, name, true);
  if (item?.children.length) reject();
  return item?.text.trim();
}
function identity(...values) {
  const found = values.filter(v => v !== undefined);
  if (found.length > 1) reject();
  return found[0];
}
function accountEvidence(root, requireMerchant, sale) {
  const account = one(root, 'account_details', true);
  const who = one(root, 'merchant', !requireMerchant);
  const id = identity(field(sale, 'merchant_id'), field(root, 'merchant_id'), field(who, 'merchant_id'), field(who, 'id'),
    field(account, 'merchant_id'), who?.attributes.id, who?.attributes.merchant_id);
  const mode = identity(field(root, 'test_mode_enabled'), field(account, 'test_mode_enabled'));
  return {id, mode, account, who};
}
function checkAccount(root, profile) {
  const {id, mode, account, who} = accountEvidence(root, profile);
  const status = field(account, 'account_status');
  if ((id !== undefined && id !== merchant) ||
      (status !== undefined && !/^(active|test)$/i.test(status)) ||
      !testMode.test(mode)) reject();
  if (!profile) return;
  if (id !== merchant || !status || field(who, 'company') !== 'Champion Life Giving TEST') reject();
  const processors = one(root, 'processors').children.filter(p => p.name === 'processor');
  const expected = new Set([cad, 'ccprocessorb']);
  for (const p of processors) {
    const selector = identity(p.attributes.id, p.attributes.processor_id, field(p, 'id'), field(p, 'processor_id'));
    if (!expected.delete(selector)) reject();
    const currencies = one(p, 'currencies');
    const tokens = [currencies.text, ...currencies.children.flatMap(c =>
      [c.name, c.text, c.attributes.code, c.attributes.currency, c.attributes.id])].join(' ').toUpperCase().split(/[,\s]+/);
    if (!tokens.includes('CAD') || !tokens.includes('USD')) reject();
  }
  if (expected.size) reject();
}

export async function verifyGiftAccount(env, fetcher, currency) {
  try {
    const {origin} = requireGiftPreview(env);
    const key = env.get('RVA_NMI_SANDBOX_API_KEY');
    const token = env.get('RVA_NMI_SANDBOX_TOKENIZATION_KEY');
    const signature = env.get('RVA_NMI_SANDBOX_WEBHOOK_SIGNING_KEY');
    if (env.giftPreview !== '403' || origin !== alias || env.get('DEPLOY_PRIME_URL') !== alias ||
        env.get('RVA_NMI_SANDBOX_MERCHANT_ID') !== merchant || currency !== 'CAD' ||
        env.get('RVA_NMI_SANDBOX_CAD_PROCESSOR_ID') !== cad ||
        [key, token, signature].some(v => !v || v.trim() !== v) || new Set([key, token, signature]).size !== 3 ||
        hash(token) !== scope.testFieldsKeySha256) reject();
    checkAccount(await report(fetcher, key, {report_type: 'test_mode_status'}), false);
    checkAccount(await report(fetcher, key, {report_type: 'profile', processor_details: 'true'}), true);
    // Freeze exactly the checked credentials for this one checkout, not the
    // mutable ambient environment or any other preview's private binding.
    const bindings = {
      RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true',
      RVA_NMI_SANDBOX_API_KEY: key, RVA_NMI_SANDBOX_TOKENIZATION_KEY: token,
      RVA_NMI_SANDBOX_CAD_PROCESSOR_ID: cad, RVA_NMI_SANDBOX_MERCHANT_ID: merchant,
    };
    return {get: name => bindings[name]};
  } catch {reject();}
}

export async function verifyGiftSale(account, fetcher, event) {
  try {
    const {provider_transaction_id: tx, currency, reference: order, amount_cents: cents} = event;
    if (currency !== 'CAD' || event.provider_mode !== 'sandbox' || !reference.test(order) ||
        !/^[0-9]{1,40}$/.test(tx) || !/[1-9]/.test(tx) || cents < 1000 || cents > 100000) uncertain();
    const root = await report(fetcher, account.get('RVA_NMI_SANDBOX_API_KEY'), {transaction_id: tx});
    const sale = one(root, 'transaction');
    // A transaction report may omit account details. If supplied, check every
    // supported identity field just as strictly as the pre-sale profile.
    const {id, mode: accountMode} = accountEvidence(root, false, sale);
    const condition = field(sale, 'condition');
    if ((id !== undefined && id !== merchant) || field(sale, 'transaction_id') !== tx ||
        (field(sale, 'original_transaction_id') ?? tx) !== tx || field(sale, 'order_id') !== order ||
        field(sale, 'currency') !== currency || !commissioned(field(sale, 'processor_id')) ||
        !['pendingsettlement','complete'].includes(condition)) uncertain();
    for (const mode of [accountMode, field(sale, 'test_mode_enabled'), field(sale, 'test_mode')]) {
      if (mode !== undefined && !testMode.test(mode)) uncertain();
    }
    const actions = sale.children.filter(c => c.name === 'action');
    if (!actions.length || actions.length > 2 || (actions.length === 2 && condition !== 'complete')) uncertain();
    for (const [i, action] of actions.entries()) {
      if (field(action, 'action_type') !== (i ? 'settle' : 'sale') || field(action, 'success') !== '1' ||
          field(action, 'amount') !== decimal(cents) || (field(action, 'response_code') ?? '100') !== '100') uncertain();
    }
  } catch {uncertain();}
}

export async function verifyGiftEvent(env, fetcher, event, document) {
  if (!reference.test(event.reference) || event.currency !== 'CAD' || event.provider_mode !== 'sandbox' ||
      event.operation !== 'sale') reject();
  for (const item of [document, document?.event_body, document?.event_body?.action]) {
    if (!item || (item.merchant_id !== undefined && item.merchant_id !== merchant && item.merchant_id !== 1376550) ||
        (item.processor_id !== undefined && !commissioned(item.processor_id) && item.processor_id !== 8548094)) reject();
  }
  const account = await verifyGiftAccount(env, fetcher, event.currency);
  if (event.status === 'paid') await verifyGiftSale(account, fetcher, event);
}
