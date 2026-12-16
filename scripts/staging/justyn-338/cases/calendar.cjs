const assert = require("node:assert/strict");

module.exports=async({login,shot,base,retry})=>{
  const owner="68141214-0000-4000-8000-000000000001";
  const coach=owner; // The TEST Owner is also the assigned coach.
  const leadStamp=Date.now().toString().slice(-7);
  const leadName="Jamie Calendar"+leadStamp;
  const email="calendar-"+leadStamp+"@example.invalid";
  const url="https://zoom.us/j/00000000000";
  const groupUrl="https://zoom.us/j/00000000001";
  const customUrl="https://zoom.us/j/00000000002";
  const group="Calendar review class";
  const page=await login("owner");
  if(!page.url().startsWith(base+"/portal/"))await page.goto(base+"/portal/#team");
  const el=id=>page.locator("#"+id);
  const nav=key=>page.locator('button.ra-nav-item[data-workspace="'+key+'"]').first().click();
  const center=target=>target.evaluate(node=>node.scrollIntoView({block:"center",behavior:"instant"}));
  const capture=async(name,steps,target)=>{
    if(target)await center(target);
    await shot(page,name,"Owner (assigned coach) → "+steps);
  };
  const staffOption=id=>page.locator('#calendar-staff-filter option[value="'+id+'"]');
  await staffOption(owner).waitFor({state:"attached"});
  const ownerName=await staffOption(owner).innerText();
  const coachName=ownerName+" (assigned coach)";
  const capacity=async(max)=>{
    await nav("team");
    const row=page.locator(".staff-access-item").filter({has:page.getByText(ownerName,{exact:true})});
    await row.getByRole("button",{name:"Capacity",exact:true}).click();
    await page.locator("#staff-capacity-modal:not(.hidden) #staff-capacity-form:not([inert])").waitFor();
    assert.ok((await el("staff-capacity-title").innerText()).includes(ownerName));
    for(const metric of ["clients","day","week"])await el("capacity-max-"+metric).fill(max);
    await el("capacity-timezone").fill("UTC");
    await el("staff-capacity-form").getByRole("button",{name:"Save Capacity"}).click();
    await el("staff-capacity-status").filter({hasText:/Capacity saved/}).waitFor();
    if(max==="0")await capture("07-team-limits","Team → "+ownerName+" → Capacity → Max active clients, sessions per day and sessions per week all 0 → Save Capacity.",el("staff-capacity-form"));
    await page.getByRole("button",{name:"Close capacity settings"}).click();
  };
  const d=new Date();
  d.setUTCDate(d.getUTCDate()+8+Math.floor(Math.random()*55));
  const date=d.toISOString().slice(0,10);
  const slot=hour=>page.locator('.calendar-slot[data-start="'+date+"T"+hour+':00"]');
  const selectDate=async()=>{
    await nav("calendar");
    await el("calendar-date").fill(date);
    await el("calendar-date").press("Tab");
    await slot("10").waitFor();
  };
  const newLead=async()=>{
    await el("calendar-person-mode").selectOption("lead");
    await el("calendar-first").fill("Jamie");
    await el("calendar-last").fill("Calendar"+leadStamp);
    await el("calendar-email").fill(email);
  };
  const existing=async()=>{
    await el("calendar-search").fill(email);
    const result=el("calendar-contact").locator("option").filter({hasText:email});
    await result.waitFor({state:"attached"});
    await el("calendar-contact").selectOption(await result.getAttribute("value"));
  };
  const chooseLink=async(label)=>{
    const choice=el("calendar-link-choice").locator("option").filter({hasText:label});
    await choice.waitFor({state:"attached"});
    await el("calendar-link-choice").selectOption(await choice.getAttribute("value"));
  };
  const save=async(link)=>{
    await el("calendar-book").click();
    await el("calendar-booking").waitFor({state:"hidden",timeout:12000}).catch(async err=>{throw new Error("Appointment failed. "+await el("calendar-booking-status").innerText(),{cause:err});});
    const row=page.locator(".team-calendar-item").filter({hasText:leadName}).filter({has:page.locator('a[href="'+link+'"]')});
    await row.waitFor();
    return row;
  };

  if(retry){
    await nav("team");
    await page.locator(".ra-sidebar-footer button.ra-nav-item").first().click();
    await page.locator("#calendar-zoom-settings summary").click();
    await page.locator('#calendar-zoom-settings[open][aria-busy="false"]').waitFor();
    assert.equal(await el("calendar-zoom-url").inputValue(),url);
    await capture("19-coach-settings","Account & Settings → Recurring Zoom links → My recurring Zoom link. Reopened settings and verified the saved coach URL.",el("calendar-zoom-form"));
    return;
  }
  await capacity("0");
  await selectDate();
  await slot("10").click();
  await newLead();
  await el("calendar-capacity").filter({hasText:/Client limit reached.*Daily session limit reached.*Weekly session limit reached/}).waitFor();
  await el("calendar-book").click();
  await el("calendar-booking-status").filter({hasText:/Over capacity/}).waitFor();
  await capture("07-blocked","Calendar → Day → "+date+" 10:00 → New lead → Save appointment. The server rejected all three limits for "+ownerName+".");
  await el("calendar-close").click();
  await capacity("");

  const settings=async p=>{
    await p.locator(".ra-sidebar-footer button.ra-nav-item").first().click();
    await p.locator("#calendar-zoom-settings summary").click();
    await p.locator('#calendar-zoom-settings[open][aria-busy="false"]').waitFor();
  };
  await settings(page);
  const groupRow=el("calendar-zoom-list").locator("div").filter({hasText:group});
  if(await groupRow.count())await groupRow.getByRole("button",{name:"Edit"}).click();
  await el("calendar-class-name").fill(group);
  await el("calendar-class-url").fill(groupUrl);
  await el("calendar-class-form").getByRole("button").click();
  await el("calendar-zoom-status").filter({hasText:"Zoom link saved."}).waitFor();
  await capture("19-group-settings","Account & Settings → Recurring Zoom links → "+group+" → Save group link.",el("calendar-class-form"));
  await el("calendar-zoom-url").fill(url);
  await page.getByRole("button",{name:"Save my link"}).click();
  await el("calendar-zoom-status").filter({hasText:"Zoom link saved."}).waitFor();
  await capture("19-coach-settings","Account & Settings → Recurring Zoom links → My recurring Zoom link → Save my link.",el("calendar-zoom-form"));
  await el("account-close").click();
  await selectDate();
  await capture("12-day","Calendar → Day → "+date+" → choose 10:00.",slot("10"));
  await slot("10").click();
  await el("calendar-staff").selectOption(coach);
  await newLead();
  await chooseLink("recurring Zoom");
  await el("calendar-capacity").filter({hasText:"Within capacity"}).waitFor();
  await capture("19-choose-coach","Calendar → Day → "+date+" 10:00 → "+coachName+" → New lead → Meeting link → recurring Zoom.");
  const row=await save(url);
  await capture("12-created","Calendar → Day → "+date+" 10:00 → Consultation → "+coachName+" → New lead → "+leadName+" → Save appointment. Meeting URL matched the coach’s saved link.",row);
  await row.getByRole("button",{name:"Open Contact"}).click();
  await el("contact-email").filter({hasText:email}).waitFor({state:"attached"});
  assert.equal(await el("contact-lifecycle").inputValue(),"lead");
  await capture("12-lead","Calendar → "+leadName+" → Open Contact → confirm the new Lead record and email.",el("contact-lifecycle"));
  await el("contact-close").click();
  await el("calendar-view-week").click();
  await page.locator("#calendar-grid.week").waitFor();
  await capture("12-week","Calendar → Week → "+date+" → choose 13:00.",slot("13"));
  await slot("13").click();
  await existing();
  await chooseLink(group);
  await el("calendar-capacity").filter({hasText:"Within capacity"}).waitFor();
  await capture("19-choose-group","Calendar → Week → "+date+" 13:00 → Existing contact → "+leadName+" → Meeting link → Class · "+group+".");
  const weekRow=await save(groupUrl);
  await capture("12-week-saved","Calendar → Week → "+date+" 13:00 → Existing contact → "+leadName+" → Save appointment. Meeting URL matched the saved class.",weekRow);
  await el("calendar-view-month").click();
  await page.locator("#calendar-grid.month").waitFor();
  await capture("12-month","Calendar → Month → choose "+date+".",slot("09"));
  await slot("09").click();
  await existing();
  await el("calendar-start").fill(date+"T16:00");
  await el("calendar-end").fill(date+"T17:00");
  await chooseLink("Custom link");
  await el("calendar-link").fill(customUrl);
  await el("calendar-capacity").filter({hasText:"Within capacity"}).waitFor();
  await capture("19-custom","Calendar → Month → "+date+" → Existing contact → "+leadName+" → 16:00 → Meeting link → Custom link.");
  const monthRow=await save(customUrl);
  await capture("12-month-saved","Calendar → Month → "+date+" 16:00 → Existing contact → "+leadName+" → Save appointment. The new row kept the custom URL.",monthRow);
};
