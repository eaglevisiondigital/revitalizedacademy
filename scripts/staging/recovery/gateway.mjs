// Server only. The preview wrapper checks the deployment, caller and one-time DB
// claim. This boundary accepts only that claim's reference and credential pair.
// Based on #350's test-account, test-identity and managed-renewal guards.
import crypto from 'node:crypto';
import {SaxesParser} from 'saxes';
import {decimal} from '../../../netlify/functions/_shared/payment-domain.mjs';
import {nmiRequiresReview, validNmiToken} from '../../../netlify/functions/_shared/nmi.mjs';

const merchant = '1376550';
const fieldsDigest = '1962c5b797e05905c926e89a87067750f71ce597bff9cf7646ca3e29fbf6febe';
const processor = 'ccprocessora';
const instances = new Map([[processor, '8548094'], ['ccprocessorb', '8548095']]);
const queryUrl = 'https://secure.nmi.com/api/query.php';
const transactUrl = 'https://secure.nmi.com/api/transact.php';
const validProcessor = value => [processor, '8548094'].includes(value);
const validTransaction = value => typeof value === 'string' && /^[1-9]\d{0,39}$/.test(value);
const validVault = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) && !/^0+$/.test(value);
const validReference = value => typeof value === 'string' &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value) && /[1-9a-f]/.test(value);
const enabled = value => /^(true|1|enabled|yes|on)$/i.test(value);
const modeTag = /^(?:test_mode_enabled|test_mode|test_mode_status|is_test_mode|test_mode_active|testmode|testmode_status)$/i;

function check(ok) {
  if (!ok) throw Error('Unverified TEST operation');
}

// No transport, no credential return. Reuse the exact transaction checks.
export function sandboxReadiness(env) {
  if(env.get('RVA_BILLING_NMI_SANDBOX_APPROVED')!=='true') return 403;
  if([env.get('RVA_BILLING_NMI_SANDBOX_MERCHANT_ID'),env.get('RVA_NMI_SANDBOX_MERCHANT_ID')].some(id=>id!==merchant)) return 409;
  if(env.get('RVA_RECOVERY456_CAD_SELECTOR')!==processor) return 412;
  try { bindings(env); return 200; } catch { return 503; }
}

function bindings(env) {
  const get = name => env.get(name);
  // The shared API role and #350's private role are never read here.
  const key = get('RVA_RECOVERY456_TEST_API_KEY');
  const fields = get('RVA_BILLING_NMI_SANDBOX_TOKENIZATION_KEY');
  const signing = get('RVA_RECOVERY456_TEST_WEBHOOK_SIGNING_KEY');
  check(get('CONTEXT') === 'deploy-preview' &&
    get('RVA_PAYMENTS_MODE') === 'sandbox' && get('RVA_PAYMENT_GATEWAY') === 'nmi' &&
    get('RVA_PAYMENTS_ENABLED') === 'true' &&
    get('RVA_BILLING_NMI_SANDBOX_APPROVED') === 'true' &&
    get('RVA_BILLING_NMI_SANDBOX_MERCHANT_ID') === merchant &&
    get('RVA_NMI_SANDBOX_MERCHANT_ID') === merchant &&
    get('RVA_RECOVERY456_CAD_SELECTOR')===processor &&
    [key, fields, signing].every(v => typeof v === 'string' && v.length > 0 && !/\s/.test(v)) &&
    new Set([key, fields, signing]).size === 3 &&
    get('RVA_NMI_SANDBOX_TOKENIZATION_KEY') === fields && crypto.hash('sha256', fields) === fieldsDigest);
  return {key, fields, signing};
}

// Limit both the declared and decoded size. No raw transport or parser error
// passes through the exported gateway, including errors that echo a form.
async function post(transport, url, key, params) {
  const response = await transport(url, {
    method: 'POST', body: new URLSearchParams({security_key: key, ...params}),
    redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(6000),
  });
  const max = url === queryUrl ? 1024 * 1024 : 16384;
  const mime = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  const types = url === queryUrl ? ['text/plain', 'text/xml', 'application/xml'] :
    ['text/plain', 'application/x-www-form-urlencoded'];
  const length = response.headers.get('content-length');
  check(response.status === 200 && !response.redirected && (!response.url || response.url === url) &&
    types.includes(mime) && response.body &&
    (length === null || (/^\d+$/.test(length) && Number(length) <= max)));
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let body = '', size = 0;
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      check(size <= max);
      body += decoder.decode(value, {stream: true});
    }
    return body + decoder.decode();
  } finally {
    await reader.cancel();
  }
}

// Read exact direct-child paths. Never combine two transactions, two actions or
// two customers into a match. Nested substitutes for identity fields also fail.
function report(xml, type) {
  const parser = new SaxesParser();
  const root = {children: []};
  const stack = [root];
  const modes = [], merchants = [];
  let count = 0;
  parser.on('doctype', () => check(false));
  parser.on('opentag', ({name, attributes}) => {
    check(++count < 12000 && stack.length <= 32 && !/^error(?:$|_)/i.test(name));
    const parent = stack.at(-1);
    if (stack.length === 1) check(name === 'nm_response');
    const node = {name, attributes, text: '', children: []};
    if (modeTag.test(name)) {
      check(type === 'transaction'
        ? ['test_mode', 'test_mode_enabled'].includes(name) && parent.name === 'transaction'
        : name === 'test_mode_enabled' &&
          (stack.length === 2 || (stack.length === 3 && parent.name === 'account_details')));
      modes.push(node);
    }
    for (const attr of Object.keys(attributes)) {
      check(!modeTag.test(attr));
      if (['processor_id','processor_instance_id','instance_id'].includes(attr))
        check(type === 'profile' && name === 'processor');
      if (['customer_vault_id','initial_transaction_id','transaction_id','original_transaction_id'].includes(attr))
        check(type === 'vault' && name === 'customer' && attr === 'customer_vault_id');
      if (attr === 'merchant_id' || (attr === 'id' && name === 'merchant')) merchants.push(attributes[attr]);
    }
    if (name === 'merchant_id' || (name === 'id' && parent.name === 'merchant')) merchants.push(node);
    if (name === 'processor') check(type === 'profile' && stack.length === 3 && parent.name === 'processors');
    if (['processor_instance_id','instance_id'].includes(name))
      check(type === 'profile' && parent.name === 'processor');
    if (type === 'profile' && name === 'processor_id') check(parent.name === 'processor');
    if (name === 'account_status') check(stack.length === 3 && parent.name === 'account_details');
    if (name === 'transaction') check(type === 'transaction' && stack.length === 2);
    if (type === 'transaction') {
      if (['action', 'transaction_id', 'order_id', 'currency', 'processor_id', 'condition',
        'original_transaction_id', 'initial_transaction_id', 'customer_vault_id'].includes(name)) {
        check(parent.name === 'transaction');
      }
      if (['action_type', 'response_code', 'success'].includes(name)) check(parent.name === 'action');
    }
    if (type === 'vault') {
      if (name === 'customer') check(parent.name === 'customer_vault' && stack.length === 3);
      if (['customer_vault_id','initial_transaction_id'].includes(name)) check(parent.name === 'customer');
    }
    parent.children.push(node);
    stack.push(node);
  });
  const collect = text => { if (stack.length > 1) stack.at(-1).text += text; };
  parser.on('text', collect);
  parser.on('cdata', collect);
  parser.on('closetag', () => stack.pop());
  parser.write(xml).close();
  check(merchants.length <= 1 && merchants.every(v => (typeof v === 'string' ? v : scalar(v)) === merchant));
  check(modes.length <= 1 && modes.every(node => enabled(scalar(node))));
  const response = child(root, 'nm_response');
  if (type === 'profile' || type === 'status') {
    check(modes.length === 1);
    const details = child(response, 'account_details', true);
    const status = details && field(details, 'account_status');
    check(status === undefined || /^(active|test)$/i.test(status));
  }
  return response;
}

function child(parent, name, optional = false) {
  const matches = parent.children.filter(v => v.name === name);
  check(matches.length === 1 || (optional && !matches.length));
  return matches[0];
}
function scalar(node) {
  check(!node.children.length);
  return node.text.trim();
}
function field(parent, name) {
  const node = child(parent, name, true);
  return node && scalar(node);
}
function identifier(node, name) {
  const ids = [node.attributes.id, node.attributes[name], field(node, 'id'), field(node, name)]
    .filter(v => v !== undefined);
  check(ids.length === 1);
  return ids[0];
}

function verifyProfile(xml) {
  const profile = report(xml, 'profile');
  check(field(child(profile, 'merchant'), 'company') === 'Champion Life Giving TEST');
  // A profile may omit numeric identifiers. Independent operator attestation
  // is required for the role-to-account mapping even when both are present.
  const seen = new Set();
  for (const route of child(profile, 'processors').children.filter(n => n.name === 'processor')) {
    const aliases = [], numbers = [];
    for (const name of ['id', 'processor_id', 'alias', 'processor_alias', 'routing_alias',
      'processor_instance_id', 'instance_id']) {
      for (const value of [route.attributes[name], field(route, name)]) {
        if (value === undefined) continue;
        const numeric = ['processor_instance_id', 'instance_id'].includes(name) ||
          (['id', 'processor_id'].includes(name) && /^\d+$/.test(value));
        (numeric ? numbers : aliases).push(value);
      }
    }
    const [id] = aliases;
    check(aliases.length === 1 && instances.has(id) && !seen.has(id) &&
      numbers.length <= 1 && numbers.every(v => v === instances.get(id)));
    const currencies = child(route, 'currencies');
    const codes = new Set(currencies.text.trim().toUpperCase().split(/[,\s]+/).filter(Boolean));
    for (const node of currencies.children) {
      const values = [node.name === 'currency' ? null : node.name, scalar(node), node.attributes.code,
        node.attributes.currency, node.attributes.id].filter(Boolean).map(v => v.trim().toUpperCase());
      check(new Set(values).size === 1 && /^[A-Z]{3}$/.test(values[0]));
      codes.add(values[0]);
    }
    check(codes.has('CAD') && codes.has('USD'));
    seen.add(id);
  }
  check(seen.size === 2);
}

// Only explicit issuer declines can advance the retry clock. NMI's bank
// guidance permits retry for insufficient funds and 'retry in a few days'.
// Never infer a retry from free text, generic declines or gateway errors.
const soft = new Set(['202', '264']);
const hard = new Set(['200', '201', '203', '204', '220', '221', '222', '223', '224', '225', '226', '240', '260', '263']);
const stop = new Set(['250', '251', '252', '253', '261', '262']);
export function disposition(code, text, advice) {
  check(!nmiRequiresReview(code, text) &&
    !/\b(timeout|timed out|communication error|unknown|duplicate|approved|success|successful|accepted|partial)\b/i.test(text));
  check(soft.has(code) || hard.has(code) || stop.has(code));
  if (stop.has(code) || /\b(stop|revok\w*|cancel\w*|lost|stolen|fraud\w*|pick[ -]?up|do not (?:re)?(?:try|submit|attempt)|never retry)\b/i.test(text)) {
    return 'stop';
  }
  // Unmapped issuer-specific advice can impose stricter timing or a stop.
  if (advice.some(v => v && !/^0+$/.test(v))) return 'stop';
  if (hard.has(code) || /\b(expir\w*|invalid|update|do not honou?r|not permitted)\b/i.test(text)) return 'hard';
  return 'soft';
}
const adviceFields = ['merchant_advice_code', 'advice_code', 'network_advice_code', 'issuer_advice_code'];
const decline = (status, code, transactionId) => ({status, code: 'nmi_' + code, transactionId});
function verifyApproval(code, text, advice) {
  check(code === '100' && !nmiRequiresReview(code, text) &&
    !/declin|denied|fail|error|unknown|timeout|timed out|duplicate|partial|cancel|revers|void|refund/i.test(text) &&
    advice.every(v => !v || /^0+$/.test(v)));
}

function parseReply(body, request) {
  check(!/[\u0000-\u001f\u007f]|%(?![a-f0-9]{2})/i.test(body));
  const form = new URLSearchParams(body);
  for (const name of form.keys()) {
    check(form.getAll(name).length === 1 && name === name.toLowerCase());
    if (modeTag.test(name)) check(enabled(form.get(name)));
  }
  const code = form.get('response_code');
  const transactionId = form.get('transactionid');
  const vaultId = form.get('customer_vault_id');
  const approved = form.get('response') === '1' && code === '100';
  const text = ['responsetext', 'response_text', 'processor_response_text'].map(k => form.get(k)).join(' ');
  check((approved || form.get('response') === '2') && form.get('type') === request.type &&
    validTransaction(transactionId) && transactionId !== request.initial_transaction_id &&
    !nmiRequiresReview(code, text));
  for (const [name, expected] of Object.entries({
    orderid: request.orderid, order_id: request.orderid, currency: 'CAD', merchant_id: merchant,
    initial_transaction_id: request.type === 'validate' ? transactionId : request.initial_transaction_id,
    processor_instance_id: instances.get(processor),
  })) check(!form.has(name) || form.get(name) === expected);
  check(!form.has('processor_id') || validProcessor(form.get('processor_id')));
  check(!form.has('original_transaction_id') || form.get('original_transaction_id') === transactionId ||
    form.get('original_transaction_id') === request.initial_transaction_id);
  check(!form.has('amount') || form.get('amount') === (request.amount ?? '0.00'));
  check(!form.get('partial_payment_balance') || /^0(?:\.0+)?$/.test(form.get('partial_payment_balance')));
  if (request.type === 'sale') check(vaultId === null || vaultId === request.customer_vault_id);
  if (!approved) return decline(disposition(code, text, adviceFields.map(k => form.get(k))), code, transactionId);
  verifyApproval(code, text, adviceFields.map(k => form.get(k)));
  if (request.type === 'validate') check(validVault(vaultId));
  return {status: 'approved', transactionId, vaultId};
}

function readTransaction(xml, expected) {
  const {reference, amountCents, initialTransactionId, transactionId, vaultId} = expected;
  const validate = amountCents === 0;
  const tx = child(report(xml, 'transaction'), 'transaction');
  const original = field(tx, 'original_transaction_id');
  const initial = field(tx, 'initial_transaction_id');
  const returnedVault = field(tx, 'customer_vault_id');
  const condition = field(tx, 'condition');
  const amount = decimal(amountCents);
  check(field(tx, 'transaction_id') === transactionId && field(tx, 'order_id') === reference &&
    field(tx, 'currency') === 'CAD' && validProcessor(field(tx, 'processor_id')) &&
    [undefined, 'cc'].includes(field(tx, 'transaction_type')) &&
    [undefined, transactionId, initialTransactionId].includes(original));
  if (validate) {
    check((initial === undefined || initial === transactionId) &&
      (returnedVault === undefined || returnedVault === vaultId));
  } else {
    // Applies equally to approvals and declines. An order number or an
    // original_transaction_id alone cannot prove use of a replacement card.
    check(initial === initialTransactionId && returnedVault === vaultId);
  }
  const actions = tx.children.filter(v => v.name === 'action');
  check(actions.length === 1 || (!validate && actions.length === 2 && condition === 'complete'));
  const [action, settlement] = actions;
  check(field(action, 'action_type') === (validate ? 'validate' : 'sale') && field(action, 'amount') === amount);
  const code = field(action, 'response_code');
  const responseText = row => [field(row, 'response_text'), field(row, 'processor_response_text')].join(' ');
  const text = responseText(action);
  const advice = adviceFields.flatMap(k => [field(action, k), field(tx, k)]);
  if (field(action, 'success') === '0') {
    check(!settlement && ['failed', 'declined'].includes(condition));
    return decline(disposition(code, text, advice), code, transactionId);
  }
  check(field(action, 'success') === '1');
  verifyApproval(code, text, advice);
  if (validate) {
    check(condition === 'complete');
    return {status: 'validated', card: tx, linked: returnedVault === vaultId, transactionId};
  }
  check(['complete', 'pendingsettlement'].includes(condition));
  if (settlement) {
    check(field(settlement, 'action_type') === 'settle' &&
      field(settlement, 'amount') === amount && field(settlement, 'success') === '1');
    verifyApproval(field(settlement, 'response_code'), responseText(settlement), adviceFields.map(k => field(settlement, k)));
  }
  return {status: 'paid', transactionId};
}

const brands = new Map([['visa', 'Visa'], ['mastercard', 'Mastercard'], ['amex', 'American Express'],
  ['americanexpress', 'American Express'], ['discover', 'Discover'], ['jcb', 'JCB'], ['dinersclub', 'Diners Club']]);
function maskedCard(node) {
  const number = field(node, 'cc_number');
  const type = field(node, 'cc_type');
  const expiry = field(node, 'cc_exp');
  const card = {};
  if (number) {
    const match = /^\d{0,8}[xX*]{2,15}(\d{4})$/.exec(number);
    check(match);
    card.last4 = match[1];
  }
  if (type) {
    card.brand = brands.get(type.toLowerCase().replace(/[ -]/g, ''));
    check(card.brand);
  }
  if (expiry) {
    const match = /^(0[1-9]|1[0-2])\/?(?:20)?(\d\d)$/.exec(expiry);
    check(match);
    card.expiryMonth = Number(match[1]);
    card.expiryYear = 2000 + Number(match[2]);
    check(Date.UTC(card.expiryYear, card.expiryMonth, 1) > Date.now());
  }
  return card;
}
const complete = card => Boolean(card.brand && card.last4 && card.expiryMonth && card.expiryYear);

async function validatedCard(query, proof, vaultId) {
  const card = maskedCard(proof.card);
  if (proof.linked && complete(card)) return card;
  // Some Query reports omit card metadata. Only the exact new vault may
  // supplement those fields. Do not substitute any client-provided values.
  const xml = await query('vault', {report_type: 'customer_vault', customer_vault_id: vaultId}, vaultId);
  const customer = child(child(report(xml, 'vault'), 'customer_vault'), 'customer');
  check(identifier(customer, 'customer_vault_id') === vaultId);
  const initial = field(customer, 'initial_transaction_id');
  // A card at the requested address alone cannot tie it to this validation.
  check(initial === proof.transactionId || (initial === undefined && proof.linked));
  const details = maskedCard(customer);
  check(complete(details) && Object.entries(card).every(([name, value]) => details[name] === value));
  return details;
}

function claim(data, names) {
  check(data && typeof data === 'object' && !Array.isArray(data) &&
    Object.keys(data).length === names.length && names.every(key => Object.hasOwn(data, key)));
  const copy = {...data};
  check(validReference(copy.reference));
  return copy;
}
function renewal(data) {
  const item = claim(data, ['reference', 'amountCents', 'vaultId', 'initialTransactionId']);
  check(item.amountCents === 9900 && validVault(item.vaultId) && validTransaction(item.initialTransactionId));
  return item;
}

// The enclosing server owns the expiring operation grant and its durable
// claim. Each provider boundary must reauthorize the same claim before I/O.
export function testGateway(env, transport = fetch, authorize) {
  let used = false;
  async function preflight(reference = null) {
    // No instance can be reused for a second preflight, even on failure.
    check(!used);
    used = true;
    try {
      check(typeof authorize === 'function' && typeof transport === 'function');
      const initial = bindings(env);
      async function guarded(step, lookupId, proceed) {
        try {
          check(await authorize(step, reference, lookupId) === true);
          const current = bindings(env);
          check(current.key === initial.key && current.fields === initial.fields &&
            current.signing === initial.signing);
        } catch {
          throw Error('Unverified TEST operation');
        }
        return proceed();
      }
      const query = (step, params, lookupId = null) =>
        guarded(step, lookupId, () => post(transport, queryUrl, initial.key, params));
      report(await query('test_mode_status', {report_type: 'test_mode_status'}), 'status');
      verifyProfile(await query('profile', {report_type: 'profile', processor_details: 'true'}));
      return {
        query,
        fields: () => guarded('fields', null, () => ({
          gateway: 'nmi', mode: 'sandbox', tokenizationKey: initial.fields,
        })),
        write: form => guarded(form.type, null, () => post(transport, transactUrl, initial.key, form)),
      };
    } catch {
      throw Error('TEST account unavailable');
    }
  }

  async function submit(input, request) {
    const {write, query} = await preflight(input.reference);
    const validating = request.type === 'validate';
    const form = {
      payment: 'creditcard', test_mode: 'enabled', processor_id: processor,
      orderid: input.reference, currency: 'CAD', ...request,
    };
    try {
      const result = parseReply(await write(form), form);
      const {transactionId} = result;
      const proof = readTransaction(await query('transaction', {transaction_id: transactionId}, transactionId), {
        ...input, transactionId, ...(validating && {amountCents: 0, vaultId: result.vaultId}),
      });
      if (result.status !== 'approved') {
        check(result.code === proof.code);
        const dispositions = [result.status, proof.status];
        const status = dispositions.includes('stop') ? 'stop' : dispositions.includes('hard') ? 'hard' : 'soft';
        return {...result, status, queryVerified: true, linked: !validating};
      }
      if (!validating) {
        check(proof.status === 'paid');
        return {...proof, queryVerified: true, linked: true};
      }
      check(proof.status === 'validated');
      const card = await validatedCard(query, proof, result.vaultId);
      return {status: 'validated', vaultId: result.vaultId, initialTransactionId: transactionId,
        ...card, queryVerified: true, linked: true};
    } catch {
      return {status: 'unknown'};
    }
  }

  return Object.freeze({
    async identity() {
      await preflight();
      return {verified: true};
    },
    async cardForm() {
      return (await preflight()).fields();
    },
    async validate(data) {
      const item = claim(data, ['reference', 'paymentToken']);
      check(validNmiToken(item.paymentToken) && /[a-z]/i.test(item.paymentToken));
      return submit(item, {
        type: 'validate', payment_token: item.paymentToken, customer_vault: 'add_customer',
        initiated_by: 'customer', stored_credential_indicator: 'stored', billing_method: 'initial_recurring',
      });
    },
    async renew(data) {
      const item = renewal(data);
      return submit(item, {
        type: 'sale', amount: decimal(item.amountCents), customer_vault_id: item.vaultId,
        initial_transaction_id: item.initialTransactionId, initiated_by: 'merchant',
        stored_credential_indicator: 'used', billing_method: 'recurring',
      });
    },
  });
}
