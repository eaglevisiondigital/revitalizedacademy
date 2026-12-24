// Independent, read-only live NMI verification. The fields in a webhook or
// browser payload can never stand in for a fresh merchant and sale lookup.
import {SaxesParser} from 'saxes';
import {cents, PaymentError} from './payment-domain.mjs';
import {requireEnrollmentNmi} from './payment-gateway.mjs';

const queryUrl = 'https://secure.nmi.com/api/query.php';
const limit = 1024 * 1024;
const reject = () => {throw new PaymentError('gift_verification_unavailable', 503);};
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
// A routing name by itself never proves which numeric instance will process
// funds. Require both on one row. Missing, repeated or split proofs fail closed.
export const giftMerchant = '1373228';
function matchesProcessor(row, expected) {
  const fields = name => identity(row.attributes[name],field(row,name));
  const id = fields('id');
  const instance = fields('processor_instance_id');
  const reference = fields('processor_id');
  const numeric = value => /^[1-9][0-9]{0,19}$/.test(value);
  const number = identity(instance, numeric(id) ? id : undefined, numeric(reference) ? reference : undefined);
  const alias = identity(fields('alias'),fields('processor_alias'),fields('routing_alias'),
    numeric(id) ? undefined : id, numeric(reference) ? undefined : reference);
  if (number === expected || alias === 'elavonemv') {
    if (number !== expected || alias !== 'elavonemv') reject();
    return true;
  }
  return false;
}
const off = value => /^(false|0|disabled|no|off)$/i.test(value);
export async function giftAccount(env, fetcher) {
  if (requireEnrollmentNmi(env, 'CAD') !== 'live') reject();
  const key = env.get('RVA_NMI_LIVE_API_KEY');
  const merchant = env.get('RVA_NMI_LIVE_MERCHANT_ID');
  const processor = env.get('RVA_NMI_LIVE_CAD_PROCESSOR_ID');
  if (merchant !== giftMerchant) reject();
  const mode = await report(fetcher, key, {report_type: 'test_mode_status'});
  if (!off(field(mode,'test_mode_enabled')) || (field(mode,'merchant_id') ?? merchant) !== merchant) reject();
  const profile = await report(fetcher, key, {report_type:'profile',processor_details:'true'});
  const account = one(profile,'account_details');
  const who = one(profile,'merchant',true);
  if (!off(identity(field(profile,'test_mode_enabled'),field(account,'test_mode_enabled'))) ||
      !/^active$/i.test(field(account,'account_status')) ||
      identity(field(profile,'merchant_id'),field(account,'merchant_id'),field(who,'merchant_id'),
        field(who,'id'),who?.attributes.id,who?.attributes.merchant_id) !== merchant) reject();
  const matches = one(profile,'processors').children.filter(p => p.name === 'processor' &&
    matchesProcessor(p,processor));
  if (matches.length !== 1) reject();
  const currencies = one(matches[0],'currencies');
  const tokens = [currencies.text, ...currencies.children.flatMap(c =>
    [c.name,c.text,c.attributes.code,c.attributes.currency,c.attributes.id])].join(' ').toUpperCase().split(/[,\s]+/);
  if (!tokens.includes('CAD') || !/^active$/i.test(field(matches[0],'status') ?? '')) reject();
  return {merchant,processor};
}

export async function giftQuery(env, fetcher, id, operation='sale', original=null) {
  if (!/^[1-9][0-9]{0,39}$/.test(id)) reject();
  const {merchant, processor} = await giftAccount(env,fetcher);
  const root = await report(fetcher,env.get('RVA_NMI_LIVE_API_KEY'),{transaction_id:id});
  const tx = one(root,'transaction');
  if ((identity(field(root,'merchant_id'),field(tx,'merchant_id')) ?? merchant) !== merchant ||
      field(tx,'processor_id') !== processor || field(tx,'currency') !== 'CAD' || field(tx,'transaction_id') !== id) reject();
  for (const mode of [field(root,'test_mode_enabled'),field(tx,'test_mode_enabled'),field(tx,'test_mode')]) {
    if (mode !== undefined && !off(mode)) reject();
  }
  const actions = tx.children.filter(node => node.name === 'action');
  const condition = field(tx,'condition');
  const settled = condition === 'complete';
  const linked = identity(field(tx,'original_transaction_id'),field(tx,'parent_transaction_id'));
  let expected;
  let originalId;
  if (operation==='void') {
    // NMI reports a void against the original transaction. An isolated void
    // action, an already settled sale or a second sale cannot satisfy this.
    if (id!==original || (linked ?? original)!==original ||
        !['voided','canceled','cancelled'].includes(condition)) reject();
    expected=['sale','void'];
    originalId=original;
  } else {
    if (!['sale','refund'].includes(operation) || !['pendingsettlement','complete'].includes(condition)) reject();
    if (operation==='refund' && (!original || id===original || linked!==original)) reject();
    if (operation==='sale' && (linked ?? id)!==id) reject();
    expected=settled?[operation,'settle']:[operation];
    originalId=linked ?? id;
  }
  if (actions.length!==expected.length) reject();
  const amountOf=a=>{
    const raw=field(a,'amount');
    if (!raw) reject();
    return cents(operation==='refund'?raw.replace(/^-/,''):raw);
  };
  const amount=amountOf(actions[0]);
  for (const [i,a] of actions.entries()) {
    if (field(a,'action_type')!==expected[i] || field(a,'success')!=='1' ||
        amountOf(a)!==amount || (field(a,'response_code') ?? '100')!=='100') reject();
  }
  return {checked_at_ms:Date.now(), test_mode:false, merchant_id:merchant, processor_id:processor,
    transaction_id:id, original_transaction_id:originalId, order_id:field(tx,'order_id'),
    amount_cents:amount, currency:'CAD', operation, success:true, condition, settled};
}
