// Isolated editor exercise with fixture RPCs and all browser network disabled.
// Use the generated overlay as the optional root. Styles come from source.
const fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require(process.env.RVA_PLAYWRIGHT_PATH||'playwright');
const read=file=>fs.readFileSync(file,'utf8');
const root=path.resolve(process.argv[2]||'.');
const html=read(path.join(root,'portal/index.html'));
const script=read(path.join(root,'portal/portal-agreements.js'));
(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.RVA_CHROMIUM_EXECUTABLE||undefined});
  try{
    for(const [width,height] of [[1440,1000],[390,844]]){
      const page=await browser.newPage({viewport:{width,height}});
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.route('**/*',r=>r.abort());
      await page.setContent(html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,''));
      for(const name of ['portal','portal-people','portal-shell','portal-agreements'])await page.addStyleTag({content:read('portal/'+name+'.css')});
      await page.evaluate(()=>{
        document.body.replaceChildren(document.getElementById('agreement-library-panel'),document.getElementById('agreement-template-modal'),document.getElementById('client-agreement-assign-modal'),document.getElementById('client-agreements-section'));
        window.calls=[];
        const tables=window.fixtures={agreement_templates:[],program_agreement_requirements:[],admin_client_agreements:[{status:'signed'}],program_catalog:[]};
        const db={
          from(table){
            const query={};for(const method of ['select','eq','order','limit'])query[method]=()=>query;
            query.then=(resolve)=>resolve({data:tables[table]||[]});
            return query;
          },
          async rpc(name,args){
            calls.push(name);
            if(name==='staff_agreement_plans')return {data:[{key:'cad',label:'Synthetic plan · CAD',previous:null,blocker:null}]};
            if(name==='staff_draft_agreement'){
              tables.agreement_templates.unshift({id:args.p_version,agreement_key:args.p_key,name:args.p_name,version:args.p_version,
                content_text:args.p_content,document_type:args.p_kind,content_hash:'hash',status:'draft'});
              return {data:args.p_version};
            }
            if(name==='staff_attach_agreement'){
              tables.program_agreement_requirements.push({active:true,agreement_template_id:args.p_template_id,program_code:'TEST',currency:'CAD',plan_code:'Synthetic plan'});
              tables.agreement_templates[0].status='published';return {data:'requirement'};
            }
            throw Error('unexpected rpc');
          }
        };
        window.RA_PORTAL={authClient:db,currentUserId:()=> 'owner',currentStaffRole:()=> 'owner',hasPermission:()=>true,titleCase:v=>v,formatDate:v=>new Date(v).toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"UTC"}),showStatus:(n,v)=>{n.textContent=v;}};
      });
      await page.addScriptTag({content:script});
      await page.evaluate(()=>document.dispatchEvent(new Event('ra:permissions-loaded')));
      const field=key=>page.locator('#agreement-template-'+key);
      await page.locator('#agreement-new-template').click();
      await field('key').fill('local');await field('name').fill('Synthetic');await field('content').fill('{{client_name}} {{program_name}} {{appendix_a_plan_structure}}');
      await field('submit').click();await field('modal').waitFor({state:'hidden'});
      await page.getByText('Edit as new version').click();await field('version').fill('2');
      await field('submit').click();await field('modal').waitFor({state:'hidden'});
      await page.getByText('Publish & attach').first().click();await field('plan').selectOption('cad');
      const size=await page.locator('#agreement-template-modal .people-dialog').evaluate(n=>[n.scrollWidth,n.clientWidth]);
      assert.ok(size[0]<=size[1]+1,'modal '+size);
      await field('confirm').check();await field('submit').click();await field('modal').waitFor({state:'hidden'});
      assert.match(await page.locator('#agreement-library-list').innerText(),/Synthetic plan · CAD/);
      const dialog=page.getByRole('dialog');
      await page.locator('.agreement-template-item').first().getByText('View').click();
      assert.match(await dialog.innerText(),/published · v2/i);
      assert.match(await dialog.innerText(),/\{\{client_name\}\}/);
      await page.keyboard.press('Escape');
      await page.locator('.agreement-template-copy strong').first().click();
      await dialog.getByText('Close').click();
      await page.evaluate(()=>{
        const contract={contact_id:'test',agreement_template_id:'2',agreement_name:'USD contract',
          template_version:'MK7-USD',document_type:'client_contract',status:'sent',
          created_at:'2026-12-10T12:00:00Z',sent_at:'2026-12-30T12:00:00Z',
          rendered_content_text:'Original <b>USD</b>\n'+('Terms '.repeat(2000))+'End',
          signature_count:1,required_client_signatures:2};
        fixtures.admin_client_agreements=[contract,
          {...contract,agreement_name:'CAD contract',template_version:'MK7-CAD',sent_at:null,
            status:'signed',signed_at:'2026-12-31T12:00:00Z',signature_count:2,rendered_content_text:'CAD snapshot'},
          {...contract,rendered_content_text:null}];
        RA_PORTAL.hasPermission=p=>p==='finance.view';
        document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contact:{id:'test'},contactId:'test'}}));
      });
      const rows=page.locator('.client-agreement-item');
      await rows.first().locator('strong').click();
      assert.match(await rows.first().innerText(),/Sent Dec 30, 2026/);
      assert.doesNotMatch(await rows.first().innerText(),/Dec 10|Resend|Waive/);
      assert.match(await dialog.innerText(),/sent · vMK7-USD · Sent Dec 30, 2026 · 1 of 2 client signatures/i);
      assert.equal(await dialog.locator('div').textContent(),'Original <b>USD</b>\n'+('Terms '.repeat(2000))+'End');
      assert.equal(await dialog.locator('b').count(),0);
      assert.ok(await dialog.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
      await dialog.getByText('Close').click();
      await rows.nth(1).getByText('View').click();
      assert.match(await dialog.innerText(),/No email send recorded · Signed Dec 31, 2026 · 2 of 2/);
      assert.match(await dialog.innerText(),/CAD snapshot/);
      await page.keyboard.press('Escape');
      await rows.last().getByText('View').click();
      assert.match(await dialog.innerText(),/unavailable/);
      await page.evaluate(()=>document.dispatchEvent(new Event('ra:permissions-reset')));
      assert.equal(await dialog.count(),0);
      assert.deepEqual(await page.evaluate(()=>calls),['staff_draft_agreement','staff_draft_agreement','staff_agreement_plans','staff_attach_agreement']);
      assert.deepEqual(errors,[]);
      console.log(width,'create, revise, review, attach, library and instance readers, no dialog overflow and no errors PASS');
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
