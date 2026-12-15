const fs = require("node:fs");
const assert = require("node:assert/strict");
module.exports = async ({login,shot,base,only}) => {
  const run = String(Date.now()).slice(-6);
  const fileName = 'client-plan-'+run+'.txt';
  const file = Buffer.from('ReVitalized Academy · TEST coaching file '+run+'\nPrivate delivery verification.\n');
  const selected = n => !only || only.includes(n);
  const coachMsg = (selected(5) ? 'Your plan is ready in Client Files. Can you open it? ' : 'What would you like to cover in our next coaching session? ')+run;
  const memberMsg = (selected(5) ? 'Yes, I downloaded my plan. Thank you! ' : 'I would like to discuss my weekly routine. ')+run;
  const owner = await login('owner');
  const ownerId = '68141214-0000-4000-8000-000000000001';
  const clientId = '221e7fdb-3054-4b2f-83df-d54ac7be19c6';
  const ownerName = (await owner.locator('#staff-name').textContent()).trim();
  const role = 'Owner (Rowan Testgarden’s assigned coach)';
  const path = role+' → People → Directory → search Rowan Testgarden → Rowan Testgarden';
  const desk = role+' → Coaching → Work Desk';
  const navigate = async (workspace, target) => {
    if(await owner.locator('#contact-close').isVisible())await owner.locator('#contact-close').click();
    await owner.locator('.ra-sidebar-nav .ra-nav-item[data-workspace="'+workspace+'"]').click();
    await owner.locator('.ra-sidebar-nav .ra-subnav button[data-workspace="'+workspace+'"][data-target="'+target+'"]').click();
  };
  const center = async loc => {
    await loc.evaluate(el => el.scrollIntoView({block:'center', behavior:'instant'}));
    await loc.page().waitForTimeout(250);
  };
  const download = async (page,button) => {
    const result = page.waitForEvent('download',{timeout:15000});
    await button.click();
    const transfer=await result;
    assert.equal(transfer.suggestedFilename(),fileName);
    assert.deepEqual(fs.readFileSync(await transfer.path()),file);
  };
  const visitMember = async (member,route) => {
    if(!member.url().startsWith(base+'/member/app/'))await member.goto(base+'/member/app/');
    await member.locator('button[data-panel="more"]').click();
    await member.locator('a[href="/member/'+route+'/"]:visible').first().click();
  };
  const openClient = async () => {
    await navigate('people','.contacts-panel');
    await owner.locator('#people-search-input').fill('Rowan Testgarden');
    await owner.locator('.people-directory-name strong').filter({hasText:/^Rowan Testgarden$/}).click();
    await owner.locator('#contact-content:visible').waitFor();
    assert.equal((await owner.locator('#contact-title').textContent()).trim(),'Rowan Testgarden');
  };
  let member;
  if (selected(5)) {
    await openClient();
    await owner.locator('#contact-content [data-coach-action="upload"]').click();
    await owner.locator('#client-document-title').fill('Review plan '+run);
    await owner.locator('#client-document-file').setInputFiles({name:fileName,mimeType:'text/plain',buffer:file});
    await shot(owner,'05-upload',path+' → Upload → title “Review plan '+run+'” → choose '+fileName+'.');
    await owner.locator('#client-document-form button[type="submit"]').click();
    await owner.locator('#client-document-modal.hidden').waitFor({state:'attached',timeout:16000}).catch(async error=>{
      throw Error('Assigned Owner upload: '+await owner.locator('#client-document-form-status').textContent()+' / '+error.message);
    });
    await owner.locator('#contact-close').click();
    await openClient();
    const document = owner.locator('.client-document-item').filter({hasText:fileName});
    await document.waitFor();
    await center(document);
    await download(owner,document.getByRole('button',{name:/Download/}));
    await owner.locator('#client-documents-status').filter({hasText:'Downloaded '+fileName}).waitFor();
    await center(document);
    await shot(owner,'05-coach-download',path+' → Upload → Upload Securely → close and reopen record → Secure client files → Download '+fileName+'. All '+file.length+' bytes matched the original.');
    member = await login('member');
    await visitMember(member,'files');
    const memberFile = member.locator('[data-files-list] li').filter({hasText:fileName});
    await memberFile.waitFor();
    await center(memberFile);
    await download(member,memberFile.getByRole('button',{name:/Download/}));
    await shot(member,'05-member-download','Member (Rowan Testgarden) → Home → More → Client Files → Download '+fileName+'. All '+file.length+' bytes matched the uploaded file.');
  }
  if (selected(6)) {
    await openClient();
    await owner.locator('#contact-content [data-coach-action="message"]').click();
    await owner.locator('#staff-message-body').fill(coachMsg);
    await owner.locator('#staff-message-form button[type="submit"]').click();
    await owner.locator('#staff-message-thread .mine p').filter({hasText:coachMsg}).waitFor();
    await owner.locator('#staff-message-status').filter({hasText:'Message sent.'}).waitFor();
    await shot(owner,'06-sent',path+' → Message → enter “'+coachMsg+'” → Send Message → sent message in transcript.');
    await owner.locator('.staff-message-close').click();
    member ||= await login('member');
    await visitMember(member,'messages');
    await member.locator('#messages-list button').first().click();
    await member.locator('#messages-transcript p').filter({hasText:coachMsg}).waitFor();
    await member.locator('#messages-body').fill(memberMsg);
    await member.locator('#messages-send').click();
    await member.locator('#messages-transcript .is-mine p').filter({hasText:memberMsg}).waitFor();
    await member.locator('#messages-send-status').filter({hasText:'Message sent.'}).waitFor();
    await member.reload();
    await member.locator('#messages-list button').first().click();
    await member.locator('#messages-transcript p').filter({hasText:coachMsg}).waitFor();
    await member.locator('#messages-transcript p').filter({hasText:memberMsg}).waitFor();
    await member.locator('#messages-form:visible').waitFor();
    await shot(member,'06-reply','Member (Rowan Testgarden) → Home → More → Coach Messages → open conversation → read coach message → reply “'+memberMsg+'” → Send Message → reload and reopen.');
    await openClient();
    const history=owner.locator('#client-message-preview');
    await history.getByText(coachMsg,{exact:true}).waitFor();
    await history.getByText(memberMsg,{exact:true}).waitFor();
    await center(history);
    await shot(owner,'06-history',path+' → Client Conversation → read both persisted messages on the record.');
  }
  if (selected(10)||selected(11)) {
    await navigate('coaching','.work-desk-panel');
    const newTask=async(type,title,id) => {
      await owner.locator('#work-create').click();
      await owner.locator('#work-new-title').fill(title);
      await owner.locator('#work-new-type').selectOption(type);
      if(id){
        await owner.locator('#work-new-target').selectOption(id);
        const target = await owner.locator('#work-new-target option:checked').textContent();
        if(type==='client')assert.ok(target.includes('Rowan Testgarden'));
        if(type==='staff')assert.ok(/owner/i.test(target));
      }
      if(type==='client'){
        await center(owner.locator('#work-create-form'));
        await shot(owner,'10-create',desk+' → Create Task → Client → Rowan Testgarden.');
      }
      await owner.locator('#work-save').click();
      await owner.locator('#work-status').filter({hasText:'Task created.'}).waitFor();
      await owner.locator('.work-task strong').filter({hasText:title}).waitFor();
    };
    const general='Add captions to the video '+run;
    const staff='Review this week’s calendar '+run;
    const assigned='Review your coaching plan '+run;
    if(selected(10)){
      await newTask('client',assigned,clientId);
      await newTask('staff',staff,ownerId);
    }
    await newTask('general',general);
    await owner.reload();
    await owner.locator('#work-tab-team').click();
    const rows=owner.locator('.work-item');
    await rows.filter({hasText:general}).filter({hasText:'No person attached'}).waitFor();
    if(selected(10)){
      await rows.filter({hasText:assigned}).filter({hasText:'Rowan Testgarden'}).filter({hasText:'Assigned to client'}).waitFor();
      const staffTask=rows.filter({hasText:staff}).filter({hasText:'Coach or staff'});
      await staffTask.waitFor();
      if(ownerName)assert.ok((await staffTask.innerText()).includes(ownerName));
      await center(staffTask);
      await shot(owner,'10-team',desk+' → Create Task → Client → Rowan Testgarden → Save Task. Repeat for Coach or staff → '+(ownerName||'Owner')+' (Owner) and General work · No person → reload → Team Work.');
    }
    if(!selected(11))return;
    await rows.filter({hasText:general}).getByRole('button',{name:'Complete',exact:true}).click();
    await owner.locator('#work-status').filter({hasText:'Completed.'}).waitFor();
    await owner.reload();
    await owner.locator('#work-tab-history').click();
    const completed=rows.filter({hasText:general});
    await completed.filter({hasText:/Completed by/}).waitFor();
    const completedLabel = await completed.locator('.work-meta').textContent();
    assert.ok(!completedLabel.includes('unknown') && !completedLabel.includes('Automation'));
    if(ownerName)assert.ok(completedLabel.includes('Completed by '+ownerName));
    assert.ok(!(await completed.locator('.work-due strong').textContent()).includes('unavailable'));
    await center(completed);
    await shot(owner,'11-history',desk+' → Create Task → General work · No person → Save Task → reload → Team Work → Complete “'+general+'” → reload → Task History → verify the Owner’s name and completion time.');
  }
};
