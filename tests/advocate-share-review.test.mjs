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

async function office(t, page, {ref = code, wrongDestination = null, tasksReady} = {}) {
  const {window: win} = new JSDOM('<main id="office"></main>', {
    url: origin + '/portal/?workspace=affiliate#' + page, pretendToBeVisual: true,
  });
  const doc = win.document;
  const host = doc.querySelector('#office');
  const user = 'advocate-' + ref;
  const contacts = [{id: 'contact-1', first_name: 'Taylor', last_name: 'Testgarden'}];
  const requests = [], lost = [], downloads = [];
  const profile = {referral_code: ref, status: 'active'};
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
        case 'GET /api/affiliate-office/contacts':
          return reply({items: contacts, next_cursor: null});
        case 'GET /api/affiliate-office/tasks':
          await tasksReady;
          return reply({items: [], next_cursor: null});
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

test('the dashboard starts with Add Contacts and loading tasks keeps the draft intact', async t => {
  const tasks = Promise.withResolvers();
  const {doc, find, all, requests} = await office(t, '', {tasksReady: tasks.promise});
  assert.equal(find('#page-title').textContent, 'Your Advocate Dashboard');
  const form = find('#page-content > section:first-of-type [data-affiliate-form="create-contact"]');
  assert.ok(form);
  assert.equal(form.closest('section').querySelector('h2').textContent.trim(), 'Add Contacts');
  assert.equal(all('[data-affiliate-form="create-contact"]').length, 1);
  for (const section of ['nav[aria-label="Quick actions"]', '.affiliate-work-grid']) {
    assert.ok(form.compareDocumentPosition(find('#page-content ' + section)) & form.DOCUMENT_POSITION_FOLLOWING);
  }
  const fields = {first_name: 'Alex', last_name: 'Testgarden', email: 'alex@example.invalid', phone: '5550101'};
  assert.deepEqual([...form.querySelectorAll('input')].map(input => input.name), Object.keys(fields));
  const first = form.elements.namedItem('first_name');
  first.focus();
  first.value = fields.first_name;
  tasks.resolve();
  await settle();
  assert.equal(doc.activeElement, first);
  assert.equal(first.value, fields.first_name);
  assert.match(find('.affiliate-list').textContent, /Taylor Testgarden/);
  form.requestSubmit();
  await settle();
  assert.ok(!form.checkValidity());
  assert.ok(!requests.some(r => r.route.startsWith('POST ')));
  for (const [key, value] of Object.entries(fields)) form.elements.namedItem(key).value = value;
  form.requestSubmit();
  await settle();
  assert.deepEqual(requests.filter(r => r.route === 'POST /api/affiliate-office/contacts').map(r => r.body), [fields]);
  assert.equal(find('[data-affiliate-status]').textContent, 'Saved.');
  assert.equal(find('[data-affiliate-form="create-contact"] input').value, '');
  assert.match(find('.affiliate-list').textContent, /Alex Testgarden/);
  assert.match(find('[data-affiliate-form="create-task"] select[name="contact_id"]').textContent, /Alex Testgarden/);
});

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
