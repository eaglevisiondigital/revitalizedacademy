'use strict';
// Staff shell component preview. Load only modules needed for dashboard grants
// and Team Calendar and supply a synthetic staff session with no real contacts.
const {chromium}=require('playwright');
const {readFileSync,existsSync,mkdirSync}=require('node:fs');
const {execFileSync}=require('node:child_process');
const {join,extname}=require('node:path');
const assert=require('node:assert/strict');
const root=join(__dirname,'..'), proof=join(root,'docs/engineering/founder-b6');
const origin='http://127.0.0.1:3966';
const scripts=['portal.js','portal-dashboard-switcher.js','portal-shell.js','portal-team-calendar.js','portal-permissions.js'];
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.png':'image/png','.woff2':'font/woff2'};
const staff={status:'active',display_name:'Alex Preview',role:'owner',contact_scope:'all',onboarding_status:'complete'};
async function run(){
  mkdirSync(proof,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  try {
    for(const width of [390,1440])for(const stage of ['before','after']){
      const page=await browser.newPage({viewport:{width,height:width===390?844:1000},timezoneId:'America/New_York',serviceWorkers:'block'});
      page.setDefaultTimeout(45000);
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      const user={id:'10000000-0000-4000-8000-000000000001',role:'authenticated',user_metadata:{}};
      await page.addInitScript(value=>localStorage.setItem('sb-127-auth-token',JSON.stringify(value)),
        {user,access_token:'local.synthetic.token',refresh_token:'local',expires_at:Date.now()/1000+86400});
      await page.route('**/*',async route=>{
        const u=new URL(route.request().url()), path=u.pathname;
        if(u.origin==='https://cdn.jsdelivr.net' && path.includes('/@supabase/supabase-js@2.57.4/'))
          return route.fulfill({body:readFileSync(join(root,'node_modules/@supabase/supabase-js/dist/umd/supabase.js')),contentType:'text/javascript'});
        if(u.origin!==origin)return route.abort();
        if(path==='/runtime-config.js')return route.fulfill({body:'window.RVA_PUBLIC_CONFIG='+JSON.stringify({
          supabaseKey:'sb_publishable_local',supabaseUrl:origin,appOrigin:origin,environment:'local',paymentMode:'synthetic'
        }),contentType:'text/javascript'});
        if(path==='/auth/v1/user')return route.fulfill({json:user});
        if(path==='/api/health-hope-live/staff')return route.fulfill({json:{sessions:[],can_manage:true}});
        if(path.startsWith('/rest/v1/')){
          const rows={
            get_my_staff_access:staff,admin_dashboard_metrics:{},staff_directory:[{user_id:user.id,...staff}],
            my_staff_permissions_view:['crm.view','crm.manage'].map(permission_key=>({permission_key,allowed:true}))
          };
          return route.fulfill({json:rows[path.split('/').at(-1)]||[]});
        }
        const name=path==='/portal/'?'portal/index.html':path.slice(1);
        const type=mime[extname(name)];
        if(!type || !existsSync(join(root,name)) || !/^(assets|css|js|portal)\//.test(name))return route.abort();
        if(name.endsWith('.js') && name!=='js/environment.js' && !scripts.includes(name.split('/').at(-1)))return route.abort();
        const body=stage==='before' && ['portal/index.html','portal/portal-team-calendar.css'].includes(name)?
          execFileSync('git',['show','48d0a0d3059b3a5a099b7fbee091875a9bbc12aa:'+name],{cwd:root}):readFileSync(join(root,name));
        return route.fulfill({body,contentType:type});
      });
      try{
        await page.goto(origin+'/portal/#calendar');
        await page.locator('#calendar-grid .calendar-slot').first().waitFor();
        await page.locator('#staff-dashboard-switcher [data-dashboard="health-hope-live"]').waitFor({state:'attached'});
        const link=page.locator('.calendar-events-guide a');
        assert.equal(await link.isVisible(),stage==='after');
        await page.evaluate(()=>document.fonts.ready);
        await page.screenshot({path:join(proof,`calendar-${stage}-${width}.png`),animations:'disabled'});
        if(stage==='after'){
          assert.equal(await link.getAttribute('href'),'/portal/health-hope-live#scheduling');
          await page.locator('#staff-dashboard-switcher [data-dashboard="health-hope-live"]').evaluate(e=>e.remove());
          assert.ok(!await link.isVisible());
        }
        assert.deepEqual(errors,[]);
        console.log('B6 Team Calendar',stage,width,'passed');
      }catch(error){console.error(errors,(await page.locator('body').innerText()).slice(0,600));throw error;}
      finally{await page.close();}
    }
  } finally {await browser.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
