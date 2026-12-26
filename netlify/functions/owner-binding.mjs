import {createHash} from 'node:crypto';
import {SaxesParser} from 'saxes';

// Temporary production diagnostic. Retain until the owner confirms the binding.
export const config = {path: '/api/owner/payment-binding'};
const origin = 'https://revitalizedacademy.com';
const site = 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06';
const project = 'https://voalfpxiyznnqfcqcymd.supabase.co';
const query = 'https://secure.nmi.com/api/query.php';
const headers = {
  'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex', Vary: 'Authorization, Origin',
};
const empty = status => new Response(null, {status, headers});
const options = () => ({
  redirect: 'error', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(6000),
});

async function ownerSession(send, bearer, apikey, ownerPin) {
  if (!apikey || !/^Bearer [A-Za-z0-9_.-]{16,6000}$/.test(bearer ?? '')) return false;
  const auth = {Authorization: bearer, apikey};
  const user = await send(project + '/auth/v1/user', {...options(), headers: auth});
  if (user.status !== 200 || user.redirected) return false;
  const u = await user.json();
  if (u.is_anonymous !== false || u.deleted_at || !Number.isFinite(Date.parse(u.email_confirmed_at)) ||
      typeof u.id !== 'string' ||
      createHash('sha256').update('rva-owner-profile-v1:' + u.id).digest('hex') !== ownerPin) return false;

  // The existing Founder authorize branch checks the session, staff role and live grant.
  // Other reviewers can also hold grants, hence the independent subject pin above.
  const access = await send(project + '/rest/v1/rpc/roadmap_saved_case', {
    ...options(), method: 'POST', headers: {...auth, 'Content-Type': 'application/json'},
    body: JSON.stringify({p_action: 'authorize', p_report: null, p_payload: {}}),
  });
  return access.status === 200 && !access.redirected && (await access.json()).authorized === true;
}

const invalid = () => { throw new Error('Invalid profile'); };
const match = yes => yes ? 'match' : 'no-match';
// Keep empty ID fields distinct from malformed or conflicting evidence.
function numericId(text) {
  if (text !== '' && !/^[1-9][0-9]*$/.test(text)) invalid();
  return text;
}

// Only documented top-level profile sections and the legacy direct merchant field.
// Descendants describe the schema. They never become additional ID candidates.
const profileSections = new Set([
  'protected', 'is_gateway', 'merchant', 'gateway', 'merchant_defined_fields',
  'processors', 'merchant_favicon', 'account_details', 'merchant_id',
]);

function pageNames(key) {
  const paths = new Set();
  let remaining = 128 * 1024;
  function add(path) {
    if (path.length > 1024 || path.includes(key)) invalid();
    if (paths.has(path)) return;
    remaining -= path.length + 1;
    if (remaining < 0) invalid();
    paths.add(path);
  }
  function checked(name) {
    if (!/^[A-Za-z_:][A-Za-z0-9_.:-]*$/.test(name)) invalid();
    return name;
  }
  return {
    visit(stack, attributeNames) {
      if (stack.length > 1 && !profileSections.has(stack[1])) return;
      checked(stack.at(-1));
      const path = '/' + stack.join('/');
      add(path);
      for (const name of attributeNames) add(path + '/@' + checked(name));
    },
    sorted: () => [...paths].sort(),
  };
}

// SHA-256 of the exact legal name. The page never receives the pin or input.
const expectedCompany = '8bcd6262acd39891bc39248be0a0be8a0289ed90dd9841c399ae8efacbcc02b5';

async function matches(response, names, companyPin) {
  const limit = 512 * 1024;
  if (response.status !== 200 || response.redirected || !response.body ||
      Number(response.headers.get('content-length')) > limit) invalid();
  const xml = new SaxesParser();
  const stack = [], rows = [], merchants = [], sections = new Set();
  const companies = {merchantCompany: 'missing', gatewayCompany: 'missing'};
  const rowPath = 'nm_response/processors/processor';
  let scalar, value, size = 0;
  function record(name, text) {
    const row = rows.at(-1);
    if (name === 'merchant') return merchants.push(numericId(text));
    // NMI's processor @id can be a routing string rather than a numeric ID.
    // A bare numeric routing token alone does not establish the instance number.
    if (name === 'id' && /^[0-9]+$/.test(text)) {
      if (row.numericRoute !== undefined) invalid();
      row.numericRoute = numericId(text);
      return;
    }
    const numeric = name === 'processor_instance_id' || (name === 'processor_id' && /^[0-9]*$/.test(text));
    const field = numeric ? 'number' : 'alias';
    if (row[field] !== undefined) invalid();
    row[field] = numeric ? numericId(text) : text;
  }
  const fields = ['id', 'processor_id', 'processor_instance_id', 'alias', 'processor_alias', 'routing_alias'];
  xml.on('doctype', invalid);
  xml.on('opentag', ({name, attributes}) => {
    if (scalar || stack.length > 24 || /^error/i.test(name)) invalid();
    const parent = stack.join('/');
    stack.push(name);
    if (stack.length === 1 && name !== 'nm_response') invalid();
    names?.visit(stack, Object.keys(attributes));
    if (parent === 'nm_response' && (['merchant', 'account_details', 'processors'].includes(name) ||
        (names && name === 'gateway'))) {
      if (sections.has(name)) invalid();
      sections.add(name);
      if (name === 'merchant') {
        for (const k of ['id', 'merchant_id']) if (Object.hasOwn(attributes, k)) record('merchant', attributes[k].trim());
      }
    }
    if (stack.join('/') === rowPath) {
      rows.push({});
      for (const k of fields) if (Object.hasOwn(attributes, k)) record(k, attributes[k].trim());
    }
    if ((name === 'merchant_id' && ['nm_response', 'nm_response/account_details', 'nm_response/merchant'].includes(parent)) ||
        (parent === 'nm_response/merchant' && name === 'id')) scalar = 'merchant';
    if (parent === rowPath && fields.includes(name)) scalar = name;
    if (names && name === 'company') {
      if (parent === 'nm_response/merchant') scalar = 'merchantCompany';
      if (parent === 'nm_response/gateway') scalar = 'gatewayCompany';
    }
    value = '';
  });
  const collect = text => { if (scalar) value += text; };
  xml.on('text', collect);
  xml.on('cdata', collect);
  xml.on('closetag', () => {
    if (scalar && Object.hasOwn(companies, scalar)) {
      if (companies[scalar] !== 'missing') invalid();
      // Compare decoded XML text exactly, including case and whitespace.
      // An empty element is present, so it cannot count as missing.
      companies[scalar] = match(createHash('sha256').update(value).digest('hex') === companyPin);
      value = '';
    } else if (scalar) record(scalar, value.trim());
    scalar = null;
    stack.pop();
  });
  const decoder = new TextDecoder('utf-8', {fatal: true});
  for await (const bytes of response.body) {
    if ((size += bytes.length) > limit) invalid();
    xml.write(decoder.decode(bytes, {stream: true}));
  }
  xml.write(decoder.decode()).close();
  if (merchants.length > 1 || (!sections.has('merchant') && !sections.has('account_details') &&
      !merchants.length && !rows.length)) invalid();
  for (const row of rows) {
    if (row.numericRoute && row.alias) {
      if (row.number && row.number !== row.numericRoute) invalid();
      row.number = row.numericRoute;
    }
  }
  const byNumber = rows.filter(r => r.number === '8520429');
  const byAlias = rows.filter(r => r.alias === 'elavonemv');
  if (byNumber.length > 1 || byAlias.length > 1) invalid();
  // A different processor's number cannot disprove a number omitted on the
  // requested route. Without the alias, only a fully numbered list rules it out.
  const candidates = byAlias.length ? byAlias : rows;
  const canExcludeNumber = candidates.length > 0 && candidates.every(r => r.number);
  return {
    merchant: merchants[0] ? match(merchants[0] === '1373228') : 'missing',
    processor: byNumber.length ? 'match' : canExcludeNumber ? 'no-match' : 'missing',
    // A matching number and alias on separate rows never establish the binding.
    alias: match(byAlias.length === 1 && (!byNumber.length || byNumber[0] === byAlias[0]) &&
      (!byAlias[0].number || byAlias[0].number === '8520429')),
    ...(names ? companies : {}),
  };
}

// Only the page's in-process handler requests names. No request option or
// deploy setting can enable this on the standalone API.
export function createDiagnostic(ownerPin, get, send, forOwnerPage = false, companyPin = expectedCompany) {
  return async (request, context) => {
    try {
      if (context?.site?.id !== site || context?.deploy?.context !== 'production' ||
          context.deploy.published !== true || request.url !== origin + config.path ||
          request.headers.get('origin') !== origin || request.method !== 'POST' ||
          (request.body && !(await request.body.getReader().read()).done) ||
          get('RVA_PAYMENTS_ORIGIN') !== origin || get('RVA_PAYMENTS_SUPABASE_URL') !== project ||
          get('RVA_PAYMENT_GATEWAY') !== 'nmi' || get('RVA_PAYMENTS_MODE') !== 'live') return empty(404);
      if (!await ownerSession(send, request.headers.get('authorization'),
        get('RVA_PAYMENTS_SUPABASE_ANON_KEY'), ownerPin)) return empty(404);
      const key = get('RVA_NMI_LIVE_API_KEY');
      if (!key?.trim() || key !== key.trim()) return empty(503);
      const report = await send(query, {
        ...options(), method: 'POST',
        body: new URLSearchParams({security_key: key, report_type: 'profile', processor_details: 'true'}),
      });
      const names = forOwnerPage ? pageNames(key) : null;
      const outcomes = await matches(report, names, companyPin);
      if (names) outcomes.paths = names.sorted();
      return Response.json(outcomes, {headers});
    } catch {
      return empty(502);
    }
  };
}

const dependencies = [
  'b61b164c01f8d70cccfd225f8036c92af02c8934b362990790b0c57edd447869',
  name => Netlify.env.get(name), (url, init) => fetch(url, init),
];
export const ownerPageDiagnostic = createDiagnostic(...dependencies, true);
export default createDiagnostic(...dependencies);
