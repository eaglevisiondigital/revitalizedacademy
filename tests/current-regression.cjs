const {test}=require('node:test');
const assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {JSDOM}=require('jsdom');
const {resolve}=require('../js/environment.js');
const read=f=>fs.readFileSync(f,'utf8');

// PR #257 integrates this reviewed production source. The preview checkpoint
// retains its historical hash checks in the original suite.
const productionCommit = 'a5da4abd6e51a05b7d05aa893c9b20456a70ef7d';
const readProduction = file => execFileSync('git', ['show', `${productionCommit}:${file}`], {
  cwd: path.resolve(__dirname, '..'),
  encoding: 'utf8',
});

for (const file of ['consult.html', 'js/vitality55.js', 'js/vitality-child.js', 'css/vitality55.css', 'webinar.html']) {
  test(`preserves approved production source for ${file}`, () => {
    assert.equal(read(file), readProduction(file));
  });
}

function webinarCounterRequests(source, { origin, environment, publicConfig }) {
  const dom = new JSDOM('<span data-webinar-priority-count></span>', {
    url: origin,
    runScripts: 'outside-only',
  });
  const requests = [];
  try {
    const { window } = dom;
    window.RVA_ENV = environment;
    window.RVA_PUBLIC_CONFIG = publicConfig;
    window.fetch = async (url, options) => {
      requests.push({ url, key: options.headers.apikey });
      return { ok: false };
    };
    window.eval(source);
    return requests;
  } finally {
    dom.window.close();
  }
}

test('public intake preserves approved production behavior and uses only the isolated binding on previews', () => {
  const file = 'js/revitalized-data.js';
  const source = read(file);
  const production = readProduction(file);
  const firstHandler = '\n\n  const updateWebinarCounter = ';
  const sourceStart = source.indexOf(firstHandler);
  const productionStart = production.indexOf(firstHandler);
  assert.ok(sourceStart > 0 && productionStart > 0);
  assert.equal(source.slice(sourceStart), production.slice(productionStart));

  for (const origin of ['https://revitalizedacademy.com', 'https://www.revitalizedacademy.com', 'https://revitalizedacademy.netlify.app']) {
    const expected = webinarCounterRequests(production, { origin });
    assert.equal(expected.length, 1);
    assert.deepEqual(webinarCounterRequests(source, { origin }), expected);
    assert.deepEqual(webinarCounterRequests(source, { origin, publicConfig: {} }), []);
  }

  const origin = 'https://deploy-preview-257.example.test';
  const publicConfig = {
    environment: 'staging',
    supabaseUrl: 'https://abcdefghijklmnopqrst.supabase.co',
    supabaseKey: 'sb_publishable_synthetic_fixture',
    appOrigin: origin,
    paymentMode: 'synthetic',
  };
  assert.deepEqual(webinarCounterRequests(source, { origin, publicConfig, environment: resolve(publicConfig) }), [{
    url: `${publicConfig.supabaseUrl}/functions/v1/public-intake?event_slug=founders-webinar-2026`,
    key: publicConfig.supabaseKey,
  }]);
  assert.deepEqual(webinarCounterRequests(source, { origin }), []);
  assert.deepEqual(webinarCounterRequests(source, { origin, publicConfig: {} }), []);
});

test('homepage routes assessment and webinar visitors to existing protected flows',()=>{
 const d=new JSDOM(read('index.html')).window.document;
 assert(d.querySelector('a[href="consult.html"]'));assert(d.querySelector('a[href="webinar.html"]'));
 assert(d.querySelector('script[src^="js/vitality55.js"]'));assert(d.querySelector('link[href^="css/vitality55.css"]'));
 assert(d.querySelector('footer a[href="disclaimer.html"]'));
});
test('priority webinar retains fifty-seat copy, free priority form and required contact/consent',()=>{
 const d=new JSDOM(read('webinar.html')).window.document;
 const f=d.querySelector('form[name="revitalized-founders-webinar-priority"]');assert(f);assert.equal(f.getAttribute('data-netlify'),'true');assert.equal(f.method,'post');assert.equal(f.getAttribute('action'),'/webinar-priority.html');
 for(const n of ['first-name','last-name','email','phone','priority-contact-consent'])assert(f.querySelector(`[name="${n}"]`).required,n);
 assert.equal(f.querySelector('[name="form-name"]').value,f.name);assert.match(d.body.textContent,/Only 50 seats/);assert.match(d.body.textContent,/No payment (?:is required )?today/i);assert.match(d.body.textContent,/does not guarantee a seat/);
});
test('held member entry serves production enrollment with the displayed agreement hash', () => {
  const messagesLink = '<a href="/member/messages/">Coach Messages</a>';
  for (const file of ['member/index.html', 'member/onboarding/index.html']) {
    const html = read(file);
    assert.equal(html.replace(messagesLink, ''), readProduction(file));
    const dom = new JSDOM(html);
    try {
      const panel = dom.window.document.querySelector('#account-panel');
      assert(panel.hidden);
      assert.equal(panel.querySelector('a[href="/member/messages/"]').textContent, 'Coach Messages');
    } finally {
      dom.window.close();
    }
  }
  assert.equal(read('member/onboarding/onboarding.js'), readProduction('member/onboarding/onboarding.js'));
  const dom = new JSDOM(read('member/index.html'));
  try {
    const { document } = dom.window;
    assert.equal(document.querySelector('h1').textContent, 'Enrollment & Signature Center');
    assert.equal(document.querySelector('script[src*="member110.js"]'), null);
    assert.match(read('member/onboarding/onboarding.js'), /p_expected_content_hash:a\.content_hash/);
  } finally {
    dom.window.close();
  }
});
test('CSV uses atomic export RPC; independent audit-call race is gone',()=>{const s=read('portal/portal-people-directory.js');const block=s.slice(s.indexOf('  async function exportCsv()'),s.indexOf('  function closeImport()'));assert.match(block,/rpc\("export_people"/);assert.doesNotMatch(block,/from\("admin_people_directory"\)|log_people_export/);assert.match(block,/if\(error\).*return;/);});
test('CSV quoting neutralizes formula prefixes and preserves ordinary names',()=>{
 const vm=require('node:vm');const line=read('portal/portal-people-directory.js').split('\n').find(l=>l.includes('const esc=(v)=>'));
 const escape=vm.runInNewContext(line+';esc');
 for(const value of ['=1+1','+SUM(A1)','-1+2','@SUM(A1)','  =cmd','\tvalue','\rvalue','\nvalue'])assert(escape(value).startsWith('"\''),value);
 assert.equal(escape('test person'),'"test person"');assert.equal(escape('A "quote"'),'"A ""quote"""');
});
