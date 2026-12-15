'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const {open,shot} = require('./founder-class-browser.cjs');
const {prepareAccess,rules} = require('./founder-class-access-db.cjs');
const {db,role,staff,plan,events,register} = require('./founder-recurrence-db.cjs');
const baseline='f3f2678ff28db17f8ed8f3dcc7c555215f8dd541';
async function run(){
  await prepareAccess();
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
  const out=path.join(__dirname,'../docs/engineering/founder-f2');
  fs.mkdirSync(out,{recursive:true});
  const title='Kids movement';
  try {
    for (const width of [390,1440]) {
      const capture=(page,selector,name,offset=-84)=>shot(page,selector,path.join(out,name+'-'+width+'.png'),offset);
      await db.exec('reset role;delete from private.hhl_group_classes;delete from private.hhl_class_types;set role authenticated');
      await role(1);
      await staff('class-save',{...plan,title,repeat:'weekly',weekdays:[]});
      await staff('class-save',{...plan,title:'Open stretch',repeat:'weekly',weekdays:[],zoom_url:''});
      for(const before of [true,false]){
        await role(1);
        const ref=before?baseline:null;
        const manager=await open(browser,width,'staff',staff,ref);
        await manager.locator('.list-row').filter({hasText:title}).getByRole('button',{name:'Edit class'}).click();
        const form=manager.locator('#hhl-class-form');
        if(before) {
          assert.equal(await form.locator('#hhl-access').count(),0);
          await capture(manager,'#hhl-class-form','setup-before');
        } else {
          await form.locator('[name=class_type_id]').selectOption('new');
          await form.locator('[name=class_type_name]').fill(rules.name);
          await form.locator('[name=class_type_name]').blur();
          assert.equal(await form.locator('#hhl-type-view').inputValue(),'kids');
          assert.equal(await form.locator('#hhl-type-join').inputValue(),'kids');
          assert.equal(await form.locator('#hhl-type-join [value=members]').evaluate(option=>option.disabled),true);
          assert.equal(await manager.evaluate(()=>document.documentElement.scrollWidth),width);
          await capture(manager,width===390?'#hhl-access':'#hhl-class-form','setup-after');
          await form.locator('[type=submit]').click();
          await manager.locator('.list-row').filter({hasText:rules.name}).waitFor();
          await manager.reload();
          await manager.locator('.list-row').filter({hasText:rules.name}).getByRole('button',{name:'Edit class'}).click();
          assert.equal(await form.locator('#hhl-type-view').isDisabled(),true);
          await form.locator('#hhl-type-change').check();
          assert.equal(await form.locator('#hhl-type-view').isDisabled(),false);
        }
        await manager.close();
        for(const n of before?[13]:[13,2,12]){
          await role(n);
          const member=await open(browser,width,'member',async(name,args)=>{
            if(name==='my_member_events')return events();
            assert.equal(name,'register_my_group_class');
            return register({id:args.p_class_id,starts_at:args.p_starts_at});
          },ref);
          await member.locator('[data-kind=class]').click();
          assert.ok(await member.getByText('Open stretch').count());
          const kids=member.locator('article').filter({hasText:title});
          if(n===13) {
            assert.equal((await kids.count())>0,before);
            await capture(member,'#schedule','adult-'+(before?'before':'after'));
          } else {
            const card=kids.nth(1);
            await card.locator('summary').click();
            await card.getByRole('button',{name:'Register for this class'}).click();
            await card.getByText('Join on Zoom').waitFor();
            await card.evaluate(el=>window.scrollTo({top:window.scrollY+el.getBoundingClientRect().top-122,behavior:'instant'}));
            await member.screenshot({path:path.join(out,(n===2?'child':'guardian')+'-after-'+width+'.png')});
          }
          await member.close();
        }
      }
      console.log('Founder F2',width,'manager setup, other adult denied, child and guardian registration passed');
    }
  } finally {await browser.close()}
}
run().catch(e=>{console.error(e.message,e.stack);process.exitCode=1}).finally(()=>db.close());
