'use strict';
// Netlify UI plus disposable SQL. No real sign-in or live data.
const assert = require('node:assert/strict');
const {join} = require('node:path');
const {db,role,id,first,staff} = require('../founder-recurrence-db.cjs');
const prepareCoachGroups = require('./group-fixture.cjs');

module.exports = async function groups({browser,origin,out}) {
  await prepareCoachGroups();
  try {
    for (const n of [31,2]) {
      await role(n);
      const page = await browser.newPage({viewport:{width:1152,height:920},serviceWorkers:'block'});
      page.setDefaultTimeout(12000);
      await page.route('**/*',route=>{
        const url = new URL(route.request().url());
        if (url.origin!==origin) return route.abort();
        if (url.pathname==='/js/supabase.min.js') return route.fulfill({contentType:'application/javascript',body:''});
        return route.continue();
      });
      await page.exposeFunction('groupRpc',async(name,args)=>{
        try {
          if (name==='my_managed_groups') return {data:await first('public.my_managed_groups()')};
          assert.equal(name,'hhl_event_operations');
          return {data:await staff(args.p_action,args.p_data)};
        } catch(error) {
          if (error.code!=='42501') throw error;
          return {error:{code:error.code}};
        }
      });
      await page.addInitScript(actor=>{
        window.supabase={createClient:()=>({
          auth:{getSession:async()=>({data:{session:{user:{id:actor}}}}),onAuthStateChange(){}},
          rpc:(name,args)=>({abortSignal:()=>window.groupRpc(name,args)})
        })};
      },id(n));
      await page.goto(origin+'/portal/health-hope-live#groups');
      const dialog=page.locator('#hhl-groups');
      if (n===31) {
        await dialog.getByLabel('New group name').fill('Saturday walking circle');
        await dialog.locator('#hhl-group-type').fill('Walking club');
        await dialog.getByRole('button',{name:'Create group'}).click();
        await dialog.getByRole('button',{name:/Add Riley Test/}).click();
        await dialog.getByText('Member added.',{exact:false}).waitFor();
        assert.equal(await dialog.locator('#hhl-group-use').isHidden(),true);
        await page.screenshot({path:join(out,'simulated-coach-group.png'),animations:'disabled'});
        const group_id = (await first('public.my_managed_groups()'))[0].id;
        assert.equal((await staff('group-roster',{group_id})).members[0].contact_id,id(102));
      } else {
        await page.getByText('This account cannot manage groups.').waitFor();
        assert.equal(await dialog.isHidden(),true);
        await page.screenshot({path:join(out,'simulated-member-groups-denied.png'),animations:'disabled'});
      }
      await page.close();
    }
  } finally { await db.close(); }
};
