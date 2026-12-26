'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {dirname, resolve} = require('node:path');
const {JSDOM} = require('jsdom');

const issuer = 'issuer-5b0c7cd@invoice455.invalid';

// Runs before the real SDK and Portal. The server enforces the same narrow
// operation and account scope independently of these user interface limits.
function configure(origins, issuerEmail) {
  'use strict';
  const allowedOrigins = Object.freeze(origins);
  Object.defineProperty(window, 'RVA_PUBLIC_CONFIG', {value: Object.freeze({})});
  if (!allowedOrigins.includes(location.origin)) return;

  // No invite, recovery, access-token fragment or OAuth callback in this preview.
  const contact = new URLSearchParams(location.search).get('contact');
  const query = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(contact) ? '?contact=' + contact : '';
  if (location.hash || location.search !== query) history.replaceState(null, '', location.pathname + query);
  Object.defineProperty(window, 'RVA_ENV', {value: Object.freeze({
    environment: 'staging', allowedOrigins,
    supabaseUrl: location.origin + '/api/455', supabaseKey: 'invoice455-public',
    recoveryRedirect: null
  })});

  const block = event => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  document.addEventListener('submit', event => {
    const form = event.target;
    if (form.id === 'login-form' && form.querySelector('#login-email').value === issuerEmail) return;
    if (!form.matches('dialog[data-enrollment] form')) block(event);
  }, true);
  document.addEventListener('click', event => {
    if (event.target.closest('[inert], #invoice-create, #invoices-list button, #forgot-password, #pending-password')) block(event);
  }, true);
}

const styles = [
  'portal/portal.css', 'portal/portal-payment-requests.css', 'css/review-standard.css'
];
const scripts = [
  'js/foundations-pricing.js', 'member/navigation/local-day.js', 'portal/supabase.js',
  'portal/portal.js', 'portal/portal-permissions.js', 'portal/portal-invoices.js'
];
const assets = [
  'assets/images/revitalized-logo-dark-approved-v69.png', 'assets/images/revitalized-icon-approved.png',
  'assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2'
];
const reviewCss = `
[hidden], #invoice-create, #invoices-list .payment-request-actions, #invoices-list button,
.home-square, .menu-toggle { display: none !important; }
#test-only { display:block; position:sticky; top:0; z-index:91; background:#ffe28a; color:#392a07;
  text-align:center; padding:12px; font:700 16px/1.4 system-ui,sans-serif; }
#contact-drawer { top:48px; }
.office-topbar, .office-heading, .topbar-actions { display:flex; align-items:center; flex-wrap:wrap; gap:16px; }
.office-topbar { padding:18px 4vw; background:#faf7ed; justify-content:space-between; }
.office-heading small { display:block; }
.mobile-brand img { width:140px; }
.dashboard-sign-out { color:white; background:#174936; border:0; border-radius:8px; padding:12px 18px; cursor:pointer; }
.portal-content { padding-top:28px; }
@media(max-width:650px){
  #contact-drawer { top:90px; }
  .mobile-brand img { width:44px; }
}
`;

function stage(root, out, origin, alias) {
  assert.match(origin, /^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/);
  assert.equal(alias, 'https://deploy-preview-455--revitalizedacademy.netlify.app');
  const read = relative => {
    const file = resolve(root, relative);
    assert(fs.realpathSync(file) === file && fs.lstatSync(file).isFile());
    return fs.readFileSync(file);
  };
  const write = (relative, data) => {
    const file = resolve(out, relative);
    fs.mkdirSync(dirname(file), {recursive: true});
    fs.writeFileSync(file, data, {flag: 'wx'});
  };
  for (const asset of [...styles, ...scripts, ...assets]) {
    write(asset, read(asset === 'portal/supabase.js' ? 'node_modules/@supabase/supabase-js/dist/umd/supabase.js' : asset));
  }
  write('runtime-config.js', '(' + configure.toString() + ')(' + JSON.stringify([origin, alias]) + ',' + JSON.stringify(issuer) + ');\n');
  write('portal/invoice-455.css', reviewCss);

  // Keep the Portal's actual forms, dashboard, contact drawer and invoice
  // controls. Only this allowlist of assets and plugins is served.
  const dom = new JSDOM(read('portal/index.html').toString());
  const doc = dom.window.document;
  const at = selector => {
    const node = doc.querySelector(selector);
    assert(node, selector);
    return node;
  };
  doc.querySelectorAll('script,link,style,base,meta[http-equiv],iframe,object,embed').forEach(node => node.remove());
  doc.querySelectorAll('*').forEach(node => {
    for (const key of node.getAttributeNames()) {
      if (/^on|^(style|href|action|formaction)$/i.test(key)) node.removeAttribute(key);
    }
  });
  doc.querySelectorAll('[src],[srcset]').forEach(node => {
    const path = (node.getAttribute('src') || node.getAttribute('srcset')).replace(/^\.\.\//, '');
    assert(assets.includes(path), path);
  });
  doc.title = 'TEST only | Enrollment invoices | ReVitalized Academy';
  const add = (tag, attrs) => {
    const node = doc.createElement(tag);
    for (const [key,value] of Object.entries(attrs)) node.setAttribute(key,value);
    doc.head.append(node);
  };
  add('meta', {'http-equiv': 'Content-Security-Policy', content: "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'"});
  add('meta', {name: 'referrer', content: 'no-referrer'});
  add('link', {rel: 'icon', href: '/assets/images/revitalized-icon-approved.png'});
  for (const path of [...styles, 'portal/invoice-455.css']) add('link', {rel: 'stylesheet', href: '/' + path});
  add('script', {src: '/runtime-config.js'});
  for (const path of scripts) add('script', {src: '/' + path, defer: ''});

  const notice = doc.createElement('strong');
  notice.id = 'test-only';
  notice.textContent = 'TEST ONLY · Synthetic invoice drafts · Never enter a real password.';
  doc.body.prepend(notice);
  at('#login-card h1').textContent = 'TEST staff sign-in';
  at('#login-card .auth-copy p:last-child').textContent = 'Use only the temporary password for the synthetic account below.';
  const email = at('#login-email');
  email.setAttribute('value', issuer);
  email.readOnly = true;
  doc.querySelectorAll('#login-form, #login-form input').forEach(node => node.setAttribute('autocomplete','off'));

  at('.contacts-heading').append(at('#refresh-button'));
  at('#contacts-title').textContent = 'Assigned TEST contacts';
  at('.contacts-heading .panel-note').textContent = 'Select a contact, then choose Create enrollment invoice.';
  const headings = ['Name','Stage','Vitality','Enrollment','Webinar','Follow-up','Created'];
  at('.contacts-panel thead tr').replaceChildren(...headings.map(label => {
    const th = doc.createElement('th');
    th.textContent = label;
    return th;
  }));
  at('#contact-content').prepend(at('#contact-email').closest('.contact-info-grid'));

  // Core Portal listeners still require several inactive controls. Keep their
  // DOM nodes inert and disabled. Do not load optional workflow plugins.
  const keep = new Set([...read('portal/portal.js').toString().matchAll(/\bel\("([^"]+)"\)/g)].map(match => match[1]));
  const hide = node => {
    node.hidden = true;
    node.setAttribute('inert','');
    if (node.matches('button')) node.disabled = true;
    node.querySelectorAll('button,input,textarea,select').forEach(control => { control.disabled = true; });
  };
  const only = (parent, selector) => {
    for (const node of [...at(parent).children]) {
      if (node.matches(selector)) continue;
      if (keep.has(node.id) || [...node.querySelectorAll('[id]')].some(child => keep.has(child.id))) hide(node);
      else node.remove();
    }
  };
  only('body', '#test-only, #shared-portal-page, noscript');
  only('#portal-view', '.office-topbar, #contact-drawer, .portal-content');
  only('.portal-content', '.contacts-panel');
  only('.contacts-panel', '.contacts-heading, .table-wrap, #portal-status');
  only('.contacts-heading', 'div:first-child, #refresh-button');
  only('#contact-content', '.contact-info-grid, #invoices-section');
  doc.querySelectorAll('#password-card, #staff-setup-card, #forgot-password, #pending-password, #invoice-create').forEach(hide);
  write('portal/index.html',dom.serialize());
  dom.window.close();
}

module.exports = {stage};
