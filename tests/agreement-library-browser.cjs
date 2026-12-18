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
        const tables={agreement_templates:[],program_agreement_requirements:[],admin_client_agreements:[{status:'signed'}],program_catalog:[]};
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
        window.RA_PORTAL={authClient:db,currentUserId:()=> 'owner',currentStaffRole:()=> 'owner',hasPermission:()=>true,titleCase:v=>v,showStatus:(n,v)=>{n.textContent=v;}};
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
      assert.deepEqual(await page.evaluate(()=>calls),['staff_draft_agreement','staff_draft_agreement','staff_agreement_plans','staff_attach_agreement']);
      assert.deepEqual(errors,[]);
      console.log(width,'create, revise, review, attach, library reload, no dialog overflow and no errors PASS');
      await page.close();
    }
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
