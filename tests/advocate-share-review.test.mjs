import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { crc32, deflateSync } from 'node:zlib';
import { JSDOM } from 'jsdom';
import { connectLiveAffiliateOffice } from '../portal/affiliate-office/live-office.mjs';
import { drawReferralQR } from '../portal/affiliate-office/referral-qr.mjs';

const origin = 'https://revitalizedacademy.com';
const code = 'RVA-0123456789';
const other = 'RVA-9876543210';
const assets = [
  ['/', 'website', '/assets/social-share/website.png'],
  ['/health-hope-live', 'health-hope-live', '/member/share-graphics/health-hope-live-real-photo.png'],
  ['/consult.html', 'vitality-roadmap', '/assets/social-share/vitality-roadmap.png'],
];
const personalURL = (ref, key) => origin + '/r/' + ref + '?to=' + key;

// JSDOM has no canvas renderer. Provide just the two bitmap operations the
// real QR encoder uses, with unfiltered 8-bit grayscale PNG scanlines.
function installCanvas(win) {
  function chunk(type, data) {
    const name = Buffer.from(type);
    const size = Buffer.alloc(4), checksum = Buffer.alloc(4);
    size.writeUInt32BE(data.length);
    checksum.writeUInt32BE(crc32(data, crc32(name)));
    return Buffer.concat([size, name, data, checksum]);
  }
  const pixels = new WeakMap();
  win.HTMLCanvasElement.prototype.getContext = function (type) {
    assert.equal(type, '2d');
    const stride = this.width + 1;
    const rows = Buffer.alloc(stride * this.height);
    pixels.set(this, rows);
    return {
      fillRect(x, y, width, height) {
        for (let row = y; row < y + height; row++) {
          const start = row * stride + 1 + x;
          rows.fill(this.fillStyle === '#ffffff' ? 255 : 0, start, start + width);
        }
      },
    };
  };
  win.HTMLCanvasElement.prototype.toDataURL = function (mime) {
    assert.equal(mime, 'image/png');
    const header = Buffer.alloc(13);
    header.writeUInt32BE(this.width);
    header.writeUInt32BE(this.height, 4);
    header[8] = 8;
    const png = Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
      chunk('IDAT', deflateSync(pixels.get(this))), chunk('IEND', Buffer.alloc(0)),
    ]);
    return 'data:image/png;base64,' + png.toString('base64');
  };
}

async function office(t, page, {ref = code, wrongDestination = null, contactCount, marked = []} = {}) {
  const {window: win} = new JSDOM('<main id="office"></main>', {
    url: origin + '/portal/?workspace=affiliate#' + page, pretendToBeVisual: true,
  });
  const doc = win.document;
  const host = doc.querySelector('#office');
  const user = 'advocate-' + ref;
  const contacts = contactCount === undefined
    ? [{id: 'contact-1', first_name: 'Taylor', last_name: 'Testgarden'}]
    : Array.from({length: contactCount}, (_, i) => ({
        id: 'contact-' + (i + 1), first_name: 'Example', last_name: String(i + 1),
        email: 'lead' + (i + 1) + '@example.invalid', phone: '55501' + String(i + 1).padStart(3, '0'),
        follow_up_status: i % 2 ? 'contacted' : 'new', is_test_account: marked.includes(i+1)
      }));
  const requests = [], lost = [], downloads = [];
  const profile = {display_name: 'Riley <Owner>', referral_code: ref, status: 'active'};
  const network = t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'));
  installCanvas(win);
  host.addEventListener('click', event => {
    const anchor = event.target.closest('a[download]');
    if (anchor) {
      event.preventDefault();
      downloads.push({name: anchor.download, href: anchor.href});
    }
  });
  const connection = connectLiveAffiliateOffice({
    doc, win, host,
    getSession: async () => ({user: {id: user}, access_token: 'synthetic-advocate'}),
    onAccessLost: reason => lost.push(reason),
    fetchImpl: async (url, request) => {
      const endpoint = new URL(url);
      const route = request.method + ' ' + endpoint.pathname;
      const body = request.body && JSON.parse(request.body);
      requests.push({route, body});
      assert.equal(endpoint.origin, origin);
      assert.equal(request.headers.Authorization, 'Bearer synthetic-advocate');
      const reply = data => Response.json({
        schema_version: 1, subject_user_id: user, request_id: 'test-' + requests.length, data,
      });
      switch (route) {
        case 'GET /api/affiliate-office/session':
          return reply({access: 'limited', profile, capabilities: ['contacts', 'tasks', 'personal_links']});
        case 'GET /api/affiliate-office/referral-profile':
          return reply(profile);
        case 'POST /api/affiliate-office/links': {
          const [path, key] = assets.find(([path]) => path === body.destination_path);
          // A normal advocate receives a link only. The server supplies no PNG.
          return reply({destination_path: path, referral_code: ref,
            url: personalURL(path === wrongDestination ? other : ref, key)});
        }
        case 'GET /api/affiliate-office/tasks':
          return reply({items: Array.from({length: 6}, (_, n) => ({
            id: 'task-' + n, contact_id: 'contact-1', priority: 'normal',
            title: 'Task ' + n, status: 'open', due_at: '2024-01-02T14:00:00Z'
          })), next_cursor: null});
        case 'PATCH /api/affiliate-office/tasks/task-5':
          return reply({id:'task-5'});
        case 'GET /api/affiliate-office/contacts': {
          const cursor = endpoint.searchParams.get('cursor');
          const from = cursor ? contacts.findIndex(row => row.id === cursor) + 1 : 0;
          const limit = Number(endpoint.searchParams.get('limit'));
          const items = contacts.slice(from, from + limit);
          return reply({items, next_cursor: from + limit < contacts.length ? items.at(-1).id : null});
        }
        case 'GET /api/affiliate-office/contacts/contact-1': return reply(contacts[0]);
        case 'GET /api/affiliate-office/contacts/contact-1/notes': return reply({items: [], next_cursor: null});
        case 'POST /api/affiliate-office/contacts':
          contacts.push({id: 'contact-2', ...body});
          return reply({id: 'contact-2'});
        default: assert.fail('Unexpected Office request ' + route);
      }
    },
  });
  t.after(() => {
    connection.dispose();
    win.close();
    assert.equal(network.mock.callCount(), 0);
  });
  await connection.ready;
  await settle();
  const find = selector => host.querySelector(selector);
  const all = selector => [...host.querySelectorAll(selector)];
  const click = async selector => { find(selector).click(); await settle(); };
  return {doc, host, profile, requests, lost, downloads, find, all, click};
}

test('a limited advocate receives a distinct local QR per personal URL and can download all three QRs and graphics', async t => {
  const {doc, requests, downloads, find, all, click} = await office(t, 'share-center');
  assert.equal(find('.role-pill').textContent, 'Advocate');
  assert.equal(all('.affiliate-issued-url').length, 3);
  assert.equal(all('.affiliate-qr img').length, 3);
  assert.equal(all('.affiliate-share-image img').length, 3);
  assert.deepEqual(requests.filter(r => r.route.endsWith('/links')).map(r => r.body),
    assets.map(([path]) => ({destination_path: path})));
  const rendered = new Set();
  for (const [path, key, image] of assets) {
    const button = `[data-affiliate-action="download-qr"][data-value="${path}"]`;
    const panel = find(button).closest('section');
    const expected = personalURL(code, key);
    assert.equal(panel.querySelector('input[readonly]').value, expected);
    const canvas = doc.createElement('canvas');
    drawReferralQR(expected, canvas);
    const png = panel.querySelector('.affiliate-qr img').src;
    assert.equal(png, canvas.toDataURL('image/png'), key);
    rendered.add(png);
    await click(button);
    assert.deepEqual(downloads.at(-1), {name: 'rva-' + key + '-qr.png', href: png});
    assert.equal(panel.querySelector('.affiliate-share-image img').src, origin + image);
    const bytes = readFileSync(new URL('..' + image, import.meta.url));
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    await click(`[data-affiliate-action="download-image"][data-value="${path}"]`);
    assert.deepEqual(downloads.at(-1), {name: 'rva-' + key + '-share.png', href: origin + image});
  }
  assert.equal(rendered.size, 3);
  assert.equal(downloads.length, 6);
  await click('.office-nav [data-page="qr-link-tools"]');
  assert.deepEqual(all('.affiliate-issued-url').map(node => node.value), assets.map(([,key]) => personalURL(code, key)));
  assert.deepEqual(new Set(all('.affiliate-qr img').map(node => node.src)), rendered);
  assert.equal(all('.affiliate-share-image, [data-affiliate-action="download-image"]').length, 0);
  assert.equal(all('[data-affiliate-action="copy-link"]').length, 3);
  assert.equal(all('[data-affiliate-action="download-qr"]').length, 3);
  await click('[data-affiliate-action="download-qr"][data-value="/"]');
  assert.deepEqual(downloads.at(-1), downloads[0]);
  await click('.office-nav [data-page="share-center"]');
  assert.equal(all('.affiliate-share-image img').length, 3);
  assert.equal(requests.filter(r => r.route.endsWith('/links')).length, 3);
});

test('a second advocate can start directly in QR tools with only their own links', async t => {
  const {host, all, click, downloads} = await office(t, 'qr-link-tools', {ref: other});
  assert.deepEqual(all('.affiliate-issued-url').map(input => input.value),
    assets.map(([, key]) => personalURL(other, key)));
  assert.equal(all('.affiliate-qr img').length, 3);
  assert.equal(all('.affiliate-share-image, [data-affiliate-action="download-image"]').length, 0);
  assert.ok(!host.innerHTML.includes(code));
  await click('[data-affiliate-action="download-qr"][data-value="/consult.html"]');
  assert.equal(downloads[0].name, 'rva-vitality-roadmap-qr.png');
  assert.equal(downloads[0].href, all('.affiliate-qr img')[2].src);
});

test('a referral URL containing a different advocate’s code never becomes a QR or download', async t => {
  const {host, all, find} = await office(t, 'share-center', {wrongDestination: '/consult.html'});
  assert.equal(all('.affiliate-qr img').length, 2);
  assert.equal(all('.affiliate-share-image img').length, 2);
  assert.ok(find('[data-affiliate-action="issue-link"][data-value="/consult.html"]'));
  assert.equal(find('[data-affiliate-action^="download-"][data-value="/consult.html"]'), null);
  assert.ok(!host.innerHTML.includes(other));
});

for (const kind of ['qr', 'image']) {
  test('the advocate identity is rechecked before downloading a cached ' + (kind === 'qr' ? 'QR code' : 'image'), async t => {
    const {host, profile, lost, downloads, click} = await office(t, 'share-center', {ref: other});
    profile.referral_code = code;
    await click(`[data-affiliate-action="download-${kind}"]`);
    assert.deepEqual(downloads, []);
    assert.deepEqual(lost, ['referral_identity_changed']);
    assert.equal(host.textContent, '');
  });
}

test('Referrals puts all four Add Contacts fields before the existing list and shows saved contacts', async t => {
  const {find, all, requests} = await office(t, 'referrals');
  assert.equal(find('#page-title').textContent, 'Referrals');
  assert.deepEqual(all('#page-content h2').map(h => h.textContent.trim()), ['Add Contacts', 'My contacts']);
  const form = find('[data-affiliate-form="create-contact"]');
  const list = find('.affiliate-list');
  assert.ok(find('#page-title').compareDocumentPosition(form) & form.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(form.compareDocumentPosition(list) & form.DOCUMENT_POSITION_FOLLOWING);
  assert.match(list.textContent, /Taylor Testgarden/);
  const fields = {first_name: 'River', last_name: 'Testgarden', email: 'river@example.invalid', phone: '5550100'};
  assert.deepEqual([...form.querySelectorAll('input')].map(input => input.name), Object.keys(fields));
  for (const [key, value] of Object.entries(fields)) form.elements.namedItem(key).value = value;
  form.requestSubmit();
  await settle();
  assert.deepEqual(requests.find(r => r.route === 'POST /api/affiliate-office/contacts').body, fields);
  assert.equal(find('[data-affiliate-status]').textContent, 'Saved.');
  assert.match(find('.affiliate-list').textContent, /River Testgarden/);
});

for (const page of ['referrals', 'dashboard']) {
  test(page + ' keeps the 25-contact page boundaries across server batches', async t => {
    const {find, all, click, doc, requests} = await office(t, page, {contactCount: 63});
    const root = '[data-office-results="contacts"]';
    const status = () => find(root + ' [role="status"]');
    const ids = () => all(root + ' [data-affiliate-action="open-contact"]').map(b => b.dataset.value);
    const step = name => click(root + ' [data-affiliate-action="' + name + '"]');
    const change = (name, value) => {
      const field = find('[data-office-list="contacts"] [name="' + name + '"]');
      field.value = value;
      field.dispatchEvent(new doc.defaultView.Event('input', {bubbles: true}));
    };
    assert.match(status().textContent, /^1–25 of 50 contacts · Searching loaded records/);
    const first = ids();
    await step('next-page');
    assert.match(status().textContent, /^26–50 of 50 contacts/);
    assert.equal(doc.activeElement, status());
    const second = ids();
    await step('more-contacts');
    assert.equal(status().textContent, '26–50 of 63 contacts');
    await step('next-page');
    assert.equal(status().textContent, '51–63 of 63 contacts');
    assert.deepEqual([...first, ...second, ...ids()], Array.from({length: 63}, (_, i) => 'contact-' + (i + 1)));
    await step('previous-page');
    assert.deepEqual(ids(), second);
    change('status', 'contacted');
    assert.equal(status().textContent, '1–25 of 31 contacts');
    await step('next-page');
    assert.deepEqual(ids(), [52, 54, 56, 58, 60, 62].map(n => 'contact-' + n));
    change('query', 'LEAD60@');
    assert.deepEqual(ids(), ['contact-60']);
    change('query', '55501061');
    assert.equal(status().textContent, 'No contacts to display.');
    change('status', 'all');
    assert.deepEqual(ids(), ['contact-61']);
    change('query', '');
    assert.deepEqual(ids(), first);
    assert.equal(requests.filter(r => r.route.endsWith('/contacts')).length, 2);
  });
}

test('all 16 contacts fit on a single Referrals page', async t => {
  const {find, all} = await office(t, 'referrals', {contactCount: 16});
  assert.equal(find('[data-office-results="contacts"] [role="status"]').textContent, '1–16 of 16 contacts');
  assert.equal(all('[data-office-results="contacts"] li').length, 16);
  assert.equal(find('[data-affiliate-action="next-page"]'), null);
});

for (const page of ['dashboard', 'referrals']) {
  test(page + ' shows test badges without counting marked contacts as leads', async t => {
    const {doc,find,all,click} = await office(t,page,{contactCount:27,marked:[1,27]});
    const root = '[data-office-results="contacts"] ';
    const summary = () => find(root + '[role="status"]').textContent;
    assert.equal(summary(), '25 contacts · 2 test accounts · Page 1 of 2');
    assert.equal(all(root + 'li').length,25);
    assert.equal(find(root + 'li:first-child .affiliate-test-badge').textContent,'Test account');
    assert.equal(find(root + 'li:nth-child(2) .affiliate-test-badge'),null);
    if (page === 'dashboard') {
      assert.match(find('option[value="contact-1"]').textContent,/\(Test account\)$/);
      assert.equal(find('[data-office-results="tasks"] .affiliate-test-badge').textContent,'Test account');
    }
    await click(root + '[data-affiliate-action="next-page"]');
    assert.equal(summary(),'25 contacts · 2 test accounts · Page 2 of 2');
    assert.equal(all(root + 'li').length,2);
    assert.equal(find(root + 'li:last-child .affiliate-test-badge').textContent,'Test account');
    const field = find('[data-office-list="contacts"] [name="query"]');
    field.value='lead1@example.invalid';
    field.dispatchEvent(new doc.defaultView.Event('input',{bubbles:true}));
    assert.equal(summary(),'0 contacts · 1 test account · Page 1 of 1');
    assert.equal(all(root + 'li').length,1);
    await click(root + '[data-affiliate-action="open-contact"]');
    assert.equal(find('[data-affiliate-form="update-contact"]').closest('section')
      .querySelector('.affiliate-test-badge').textContent,'Test account');
  });
}

test('Content Library previews approved graphics without issuing links and verifies access on download', async t => {
  const {all, requests, downloads, click} = await office(t, 'content-library');
  assert.deepEqual(all('.affiliate-share-image img').map(image => image.getAttribute('src')), assets.map(a => a[2]));
  assert.deepEqual(all('.affiliate-share-image a').map(link => link.getAttribute('href')), assets.map(a => a[2]));
  assert.equal(requests.some(request => request.route.endsWith('/links')), false);
  for (const [path, key, image] of assets) {
    assert.ok(readFileSync('.' + image).length > 1024);
    await click(`[data-affiliate-action="download-image"][data-value="${path}"]`);
    assert.equal(requests.at(-1).route, 'GET /api/affiliate-office/referral-profile');
    assert.deepEqual(downloads.at(-1), {name: 'rva-' + key + '-share.png', href: origin + image});
  }
});

test('advocate name, task paging, search, status changes and referral filtering stay in the live office', async t => {
  const {doc, requests, find, all, click} = await office(t, 'dashboard');
  assert.equal(find('.topbar-name').textContent, 'Riley <Owner>');
  assert.match(find('.hero-copy').textContent, /Riley <Owner>/);
  assert.equal(all('[data-office-results="tasks"] li').length, 5);
  await click('[data-affiliate-action="next-page"]');
  assert.equal(all('[data-office-results="tasks"] li').length, 1);
  await click('[data-affiliate-action="complete-task"]');
  assert.deepEqual(requests.at(-1), {route:'PATCH /api/affiliate-office/tasks/task-5', body:{status:'completed'}});
  const change = (kind, name, value) => {
    const field = find('[data-office-list="' + kind + '"] [name="' + name + '"]');
    field.value = value;
    field.dispatchEvent(new doc.defaultView.Event('input', {bubbles:true}));
  };
  change('tasks', 'status', 'completed');
  assert.match(find('[data-office-results="tasks"]').textContent, /Task 5/);
  await click('[data-affiliate-action="reopen-task"]');
  assert.equal(requests.at(-1).body.status, 'open');
  assert.equal(all('[data-office-results="tasks"] li').length, 0);
  change('tasks', 'status', 'overdue');
  change('tasks', 'query', 'task 3');
  assert.equal(all('[data-office-results="tasks"] li').length, 1);
  change('contacts', 'query', 'missing');
  assert.equal(all('[data-office-results="contacts"] li').length, 0);
  change('contacts', 'query', 'taylor');
  assert.equal(all('[data-office-results="contacts"] li').length, 1);
});

test('397 TEST Office persists scoped tasks and notes and rejects other users and cross-origin writes', async t => {
  const base='https://deploy-preview-397--revitalizedacademy.netlify.app';
  const project='https://ferlxtisjxdvkjkgkqiy.supabase.co';
  const context={deploy:{context:'deploy-preview'},site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'}};
  const account={id:'68141214-0000-4000-8000-000000000005',email:'test-justyn-advocate-'+'a'.repeat(18)+'@example.invalid',
    email_confirmed_at:'2026-12-01',user_metadata:{full_name:'Riley Test'}};
  t.mock.method(globalThis,'fetch',async url=>{
    assert.equal(url,project+'/auth/v1/user');
    return Response.json(account);
  });
  // The preview generates its binding at build time. Substitute a private in-memory blob.
  const source=readFileSync(new URL('../netlify/justyn-preview-functions/office.mjs',import.meta.url),'utf8')
    .replace("import {origin, project, key} from './_shared/binding.mjs';",
      `const origin='${base}',project='${project}',key='fixture';`)
    .replace("import {getStore} from '@netlify/blobs';",`
      let saved;
      const getStore=()=>({getWithMetadata:async()=>structuredClone(saved),
        setJSON:async(_,data)=>{ saved={data,etag:'fixture'}; return {modified:true}; }});`);
  const {default:handle}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
  const call=async(path,method='GET',body,origin=base)=>handle(new Request(base+'/api/affiliate-office/'+path,{
    method,headers:{authorization:'Bearer synthetic',origin,'idempotency-key':crypto.randomUUID()},body:JSON.stringify(body)
  }),context);
  const data=async(...args)=>{
    const response=await call(...args);
    assert.equal(response.status,200);
    return (await response.json()).data;
  };
  assert.equal((await data('session')).profile.display_name,'Riley Test');
  const {id:contact_id}=(await data('contacts')).items[0];
  const task={title:'Follow up',priority:'normal',contact_id};
  assert.equal((await call('tasks','POST',task,'https://other.invalid')).status,403);
  assert.equal((await call('tasks','POST',{...task,contact_id:'another'})).status,400);
  const {id}=await data('tasks','POST',task);
  await data('tasks/'+id,'PATCH',{status:'completed'});
  assert.equal((await data('tasks')).items.find(item=>item.id===id).status,'completed');
  await data('contacts/'+contact_id+'/notes','POST',{body:'Follow up tomorrow'});
  assert.equal((await data('contacts/'+contact_id+'/notes')).items[0].body,'Follow up tomorrow');
  account.id='another';
  assert.equal((await call('tasks')).status,403);
});
