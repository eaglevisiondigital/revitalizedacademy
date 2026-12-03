const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');

const read=(path)=>fs.readFileSync(path,'utf8');

test('sidebar shell does not invoke current Account module when portal-account owns the click',()=>{
  const shell=read('portal/portal-shell.js');
  assert.match(shell,/if\(window\.RA_ACCOUNT\?\.open\)return;/);
  assert.doesNotMatch(shell,/await\s+window\.RA_ACCOUNT\.open\(\)/);
});

test('Account settings stay in the sidebar and the header mounts the dashboard switcher',()=>{
  const html=read('portal/index.html');
  const account=read('portal/portal-account.js');
  assert.match(html,/<div id="staff-dashboard-switcher" data-dashboard-switcher>/);
  assert.doesNotMatch(html,/id="account-button"/);
  assert.match(account,/const side=qs\("\.ra-sidebar-footer \.ra-nav-item"\)/);
  assert.match(account,/side\.onclick=/);
  assert.match(account,/window\.RA_ACCOUNT=\{open:openAccount,close:closeAccount\}/);
});

test('Portal leaves Account interaction to its dedicated module without another click handler',()=>{
  const core=read('portal/portal.js');
  assert.doesNotMatch(core,/el\("account-button"\)\.addEventListener/);
  assert.doesNotMatch(core,/el\("account-password-form"\)\.addEventListener/);
});
