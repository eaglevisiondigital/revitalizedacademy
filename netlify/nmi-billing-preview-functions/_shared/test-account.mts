import {SaxesParser} from 'saxes';

// Server-only check for the dedicated #350 TEST credential. The public fields
// host can also serve live merchants. Verify both reports before a new sale.
const queryUrl = 'https://secure.nmi.com/api/query.php';
const expected = ['ccprocessora', 'ccprocessorb'];
const maxBytes = 1024 * 1024;
type Report = 'test_mode_status' | 'profile';

function invalid(): never {
  throw Error('Unverified TEST account');
}

async function readReport(key: string, type: Report, transport: typeof fetch, trace: number[]) {
  const body = new URLSearchParams({security_key: key, report_type: type});
  if (type === 'profile') body.set('processor_details', 'true');
  const response = await transport(queryUrl, {
    method: 'POST', body, redirect: 'error', credentials: 'omit',
    cache: 'no-store', signal: AbortSignal.timeout(6000),
  });
  if (response.status !== 200 || response.redirected || !response.body ||
      Number(response.headers.get('content-length')) > maxBytes) {trace.push(1);invalid();}

  const parser = new SaxesParser();
  const tags: string[] = [];
  const routes = new Set<string>();
  let mode = false, company = false, merchant = false, processors = false;
  let account = false, active = false, merchantId = false;
  let processor: {id?: string; currencies: Set<string>} | undefined;
  let text = '';
  const checkMerchant = (value: string) => {
    if (merchantId || value.trim() !== '1376550') {trace.push(2);invalid();}
    merchantId = true;
  };
  const checkProcessor = (value: string) => {
    if (!processor || processor.id !== undefined) {trace.push(3);invalid();}
    processor.id = value.trim();
  };
  const collectCurrency = (value: string) => {
    for (const code of value.trim().toUpperCase().split(/[,\s]+/)) {
      if (code === 'CAD' || code === 'USD') processor?.currencies.add(code);
    }
  };
  const item = 'nm_response/processors/processor';
  const modeTag = /^(?:test_mode_enabled|test_mode|test_mode_status|is_test_mode|test_mode_active|testmode|testmode_status)$/i;
  let scalar = false;
  parser.on('doctype', invalid);
  parser.on('opentag', ({name, attributes}) => {
    if (scalar || /^error(?:$|_)/i.test(name) || tags.length > 32) {trace.push(4);invalid();}
    tags.push(name);
    text = '';
    const path = tags.join('/');
    if (tags.length === 1 && name !== 'nm_response') {trace.push(5);invalid();}
    if (modeTag.test(name) && path !== 'nm_response/test_mode_enabled' &&
        path !== 'nm_response/account_details/test_mode_enabled') {trace.push(6);invalid();}
    if (Object.keys(attributes).some(k => modeTag.test(k))) {trace.push(7);invalid();}
    if (path === 'nm_response/merchant') {
      if (merchant) {trace.push(8);invalid();}
      merchant = true;
      if (attributes.id !== undefined) checkMerchant(attributes.id);
      if (attributes.merchant_id !== undefined) checkMerchant(attributes.merchant_id);
    }
    if (path === 'nm_response/account_details') {
      if (account) {trace.push(9);invalid();}
      account = true;
    }
    if (path === 'nm_response/processors') {
      if (processors) {trace.push(10);invalid();}
      processors = true;
    }
    if (path === item) {
      processor = {currencies: new Set()};
      if (attributes.id !== undefined) checkProcessor(attributes.id);
      if (attributes.processor_id !== undefined) checkProcessor(attributes.processor_id);
    }
    if (path.startsWith(item + '/currencies/')) {
      collectCurrency(name);
      for (const key of ['code', 'currency', 'id']) {
        if (attributes[key] !== undefined) collectCurrency(attributes[key]);
      }
    }
    scalar = modeTag.test(name) || name === 'merchant_id' ||
      ['nm_response/merchant/id', 'nm_response/merchant/company', 'nm_response/account_details/account_status',
        item + '/id', item + '/processor_id'].includes(path);
  });
  const collect = (v: string) => { if (scalar || tags.includes('currencies')) text += v; };
  parser.on('text', collect);
  parser.on('cdata', collect);
  parser.on('closetag', ({name}) => {
    const path = tags.join('/');
    const value = text.trim();
    if (name === 'test_mode_enabled') {
      if (mode || !/^(true|1|enabled|yes|on)$/i.test(value)) {trace.push(11);invalid();}
      mode = true;
    }
    if (path === 'nm_response/account_details/account_status') {
      if (active || !/^active$/i.test(value)) {trace.push(12);invalid();}
      active = true;
    }
    if (path === 'nm_response/merchant/company') {
      if (company || value !== 'Champion Life Giving TEST') {trace.push(13);invalid();}
      company = true;
    }
    if (name === 'merchant_id' || path === 'nm_response/merchant/id') checkMerchant(value);
    if (path === item + '/id' || path === item + '/processor_id') checkProcessor(value);
    if (path === item + '/currencies' || path.startsWith(item + '/currencies/')) collectCurrency(value);
    if (path === item) {
      const id = processor?.id;
      if (processor && id && expected.includes(id)) {
        if (routes.has(id) || processor.currencies.size !== 2) {trace.push(14);invalid();}
        routes.add(id);
      }
      processor = undefined;
    }
    scalar = false;
    text = '';
    tags.pop();
  });
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let size = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const {value, done} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {trace.push(15);invalid();}
      parser.write(decoder.decode(value, {stream: true}));
    }
    parser.write(decoder.decode()).close();
  } finally {
    await reader.cancel();
  }
  trace.push(100+Number(mode),200+Number(company),300+routes.size);return mode && (type === 'test_mode_status' || (company && routes.size === expected.length));
}

export async function verifyTestAccount(securityKey: string, transport: typeof fetch, trace:number[]=[]): Promise<boolean> {
  try {
    if (!securityKey || securityKey.trim() !== securityKey) return false;
    return await readReport(securityKey, 'test_mode_status', transport,trace) &&
      await readReport(securityKey, 'profile', transport,trace);
  } catch {
    // No raw errors, credentials, merchant details or response payloads leave this boundary.
    return false;
  }
}
