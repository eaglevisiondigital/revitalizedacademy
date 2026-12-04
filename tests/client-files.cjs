const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const source = readFileSync('member/client-files.js', 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const pdf = { id: 'file', title: '<img src=x onerror=alert(1)>', original_filename: 'plan.pdf',
  storage_path: 'contact/file/plan.pdf', created_at: '2026-12-04T13:00:00Z' };

function setup({ list = () => ({ data: [] }), upload = () => ({ data: { ok: true } }) } = {}) {
  const { window } = new JSDOM('<div id="files"></div>', { url: 'https://example.invalid/', runScripts: 'outside-only' });
  const root = window.document.getElementById('files');
  const calls = [];
  const downloads = [];
  window.URL.createObjectURL = () => 'blob:https://example.invalid/test';
  window.URL.revokeObjectURL = () => {};
  window.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  window.eval(source);
  const client = {
    from(table) {
      assert.equal(table, 'my_client_files');
      return { select: () => ({ order: () => list() }) };
    },
    functions: { invoke: (endpoint, { body }) => { calls.push({ endpoint, body }); return upload(); } },
    storage: { from(bucket) {
      assert.equal(bucket, 'client-documents');
      return { async download(path) {
        assert.equal(path, pdf.storage_path);
        return { data: new window.Blob(['%PDF-']) };
      } };
    } }
  };
  const unmount = window.RvaClientFiles.mount({ root, client });
  const form = root.querySelector('form');
  function chooseFile() {
    form.elements.title.value = '  My plan  ';
    const file = new window.File(['%PDF-1.7'], 'plan.pdf', { type: 'application/pdf' });
    Object.defineProperty(form.elements.file, 'files', { value: [file] });
  }
  const submit = () => form.dispatchEvent(new window.Event('submit', { cancelable: true }));
  return { calls, downloads, root, window, unmount, chooseFile, submit };
}

test('lists private metadata as text and downloads from authenticated storage', async () => {
  const fixture = setup({ list: () => ({ data: [pdf] }) });
  try {
    await tick();
    assert.match(fixture.root.querySelector('li').textContent, /<img src=x/);
    assert.equal(fixture.root.querySelector('img'), null);
    fixture.root.querySelector('li button').click();
    await tick();
    assert.deepEqual(fixture.downloads, ['plan.pdf']);
  } finally { fixture.window.close(); }
});

test('upload conveys file and idempotency key with no caller-selected identity', async () => {
  let attempts = 0;
  const fixture = setup({ list: () => ({ data: attempts === 2 ? [pdf] : [] }), upload: () => {
    if (++attempts === 1) return { error: new Error('Transient error') };
    return { data: { ok: true } };
  } });
  try {
    await tick();
    fixture.chooseFile();
    fixture.submit();
    fixture.submit();
    await tick();
    assert.equal(fixture.calls.length, 1);
    const first = fixture.calls[0];
    assert.equal(first.endpoint, 'client-file-upload');
    assert.equal(first.body.get('title'), 'My plan');
    assert.equal(first.body.get('file').name, 'plan.pdf');
    assert.equal(first.body.has('contact_id'), false);
    assert.match(fixture.root.querySelector('[data-upload-status]').textContent, /Upload failed/);
    fixture.submit();
    await tick();
    assert.equal(fixture.calls[1].body.get('request_id'), first.body.get('request_id'));
    assert.match(fixture.root.querySelector('[data-upload-status]').textContent, /File uploaded/);
    assert.match(fixture.root.querySelector('li').textContent, /plan.pdf/);
  } finally { fixture.window.close(); }
});

test('a file listing that resolves after access closes cannot restore private rows', async () => {
  let complete;
  const fixture = setup({ list: () => new Promise(resolve => { complete = resolve; }) });
  try {
    fixture.unmount();
    complete({ data: [pdf] });
    await tick();
    assert.equal(fixture.root.textContent, '');
  } finally { fixture.window.close(); }
});
