(() => {
  "use strict";

  const qs=(s)=>document.querySelector(s);
  const byId=(id)=>document.getElementById(id);
  const sessionChanged="Your session changed. Open Account and try again.";
  const verificationUnavailable="Could not verify this session. Open Account and try again.";
  const assuranceError=error=>error?.code==="insufficient_aal"||/\bAAL2 session is required\b/i.test(error?.message||"");
  let activeSave=null;
  let closeTimer=null;

  function titleCase(value){
    return String(value||"").replaceAll("_"," ").replace(/\b\w/g,(m)=>m.toUpperCase());
  }

  function setHidden(node,hidden){
    if(!node)return;
    node.classList.toggle("hidden",Boolean(hidden));
  }

  function showStatus(node,message,type=""){
    node.textContent=message;
    node.className="form-status"+(type?" "+type:"");
  }

  async function saveAccountForm(form,status,panel,saving,fn){
    if(activeSave)return;
    const portal=window.RA_PORTAL;
    const staffSession=portal?.captureStaffSession();
    if(!staffSession){showStatus(status,sessionChanged,"error");return;}
    const abort=new AbortController();
    activeSave=abort;
    const controls=[...form.elements].filter(element=>!element.disabled);
    controls.forEach(element=>{element.disabled=true;});
    const save={
      portal,panel,userId:staffSession.userId,signal:abort.signal,steppedUp:false,
      check(){
        if(abort.signal.aborted)throw abort.signal.reason;
        if(!portal.isStaffSessionCurrent(staffSession))throw new Error(sessionChanged);
      }
    };
    showStatus(status,saving);
    try{
      await fn(save);
    }catch(error){
      if(status.isConnected&&!byId("account-modal")?.classList.contains("hidden")){
        showStatus(status,assuranceError(error)?verificationUnavailable:(error?.message||"Your changes could not be saved."),"error");
      }
    }finally{
      controls.forEach(element=>{element.disabled=false;});
      activeSave=null;
    }
  }

  function promptForAuthenticator(panel,choices,controller,signal){
    const dialog=panel.closest(".account-dialog");
    const label=dialog.getAttribute("aria-labelledby");
    const challenge=document.createElement("section");
    challenge.id="account-step-up";
    challenge.innerHTML=`
      <h2 id="account-step-up-title">Verify your identity</h2>
      <p class="account-intro">Enter the six-digit code from your authenticator app to save your changes.</p>
      <form class="portal-form">
        <label>Authenticator <select name="factor"></select></label>
        <label>Authenticator code <input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>
        <div class="account-actions">
          <button class="secondary-button" type="button">Cancel</button>
          <button class="primary-button" type="submit">Verify and continue</button>
        </div>
        <p class="form-status" role="status" aria-live="polite"></p>
      </form>`;
    const form=challenge.querySelector("form");
    const factor=form.elements.namedItem("factor");
    const code=form.elements.namedItem("code");
    const submit=form.querySelector('[type="submit"]');
    const status=form.querySelector('[role="status"]');
    for(const choice of choices){
      const option=document.createElement("option");
      option.value=String(choice.index);
      option.textContent=choice.label;
      factor.append(option);
    }

    return new Promise((resolve,reject)=>{
      let closed=false;
      function finish(error){
        if(closed)return;
        closed=true;
        signal.removeEventListener("abort",abort);
        controller.cancel();
        code.value="";
        challenge.remove();
        setHidden(panel,false);
        dialog.setAttribute("aria-labelledby",label);
        if(error)reject(error);
        else resolve();
      }
      function abort(){finish(signal.reason);}

      form.querySelector('[type="button"]').addEventListener("click",()=>{
        finish(new Error("Verification canceled. Submit again to continue."));
      });
      form.addEventListener("submit",async event=>{
        event.preventDefault();
        if(submit.disabled||closed)return;
        if(!/^\d{6}$/.test(code.value)){
          showStatus(status,"Enter a six-digit code.","error");
          return;
        }
        const enteredCode=code.value;
        code.value="";
        submit.disabled=factor.disabled=code.disabled=true;
        showStatus(status,"Verifying your code...");
        try{
          const result=await controller.verifyStepUp(Number(factor.value),enteredCode);
          if(closed)return;
          if(result.verified)finish();
          else showStatus(status,"That code could not be verified. Try a fresh code from your authenticator.","error");
        }catch(_error){
          finish(new Error(verificationUnavailable));
        }finally{
          if(!closed){
            submit.disabled=factor.disabled=code.disabled=false;
            code.focus();
          }
        }
      });
      signal.addEventListener("abort",abort,{once:true});
      setHidden(panel,true);
      dialog.setAttribute("aria-labelledby","account-step-up-title");
      dialog.append(challenge);
      code.focus();
    });
  }

  async function stepUp(save){
    save.steppedUp=true;
    let controller;
    try{
      controller=window.RA_MFA?.controller({portal:save.portal});
      if(!controller)throw new Error(verificationUnavailable);
      const view=await controller.inspect();
      save.check();
      if(!view.requiresStepUp)return;
      if(view.phase!=="existing")throw new Error(verificationUnavailable);
      await promptForAuthenticator(save.panel,view.verified,controller,save.signal);
      save.check();
    }catch(error){
      if(error?.message?.startsWith("MFA_"))throw new Error(verificationUnavailable);
      throw error;
    }finally{
      controller?.cancel();
    }
  }

  async function stepUpIfNeeded(save){
    save.check();
    const {data,error}=await save.portal.authClient.auth.mfa.getAuthenticatorAssuranceLevel();
    save.check();
    if(error||!["aal1","aal2"].includes(data?.currentLevel))throw new Error(verificationUnavailable);
    if(data.currentLevel==="aal1"&&data.nextLevel==="aal2")await stepUp(save);
  }

  async function updateCredentials(save,attributes){
    const auth=save.portal.authClient.auth;
    async function write(){
      save.check();
      const {data,error}=await auth.getSession();
      save.check();
      if(error||data?.session?.user?.id!==save.userId)throw new Error(sessionChanged);
      return auth.updateUser(attributes);
    }
    let result=await write();
    save.check();
    if(!save.steppedUp&&assuranceError(result.error)){
      // The cached session may not yet reflect a factor enrolled in another tab.
      await stepUp(save);
      result=await write();
      save.check();
    }
    if(result.error)throw result.error;
  }

  async function loadAccountDetails(){
    const client=window.RA_PORTAL?.authClient;
    if(!client) throw new Error("Account service is still loading.");

    // Resolve the signed-in user independently so a profile/RPC issue can never blank the email field.
    const sessionResult=await client.auth.getSession();
    const sessionUser=sessionResult?.data?.session?.user||null;

    let authUser=sessionUser;
    try{
      const userResult=await client.auth.getUser();
      if(userResult?.data?.user)authUser=userResult.data.user;
    }catch(_error){
      // The active session still provides the current authenticated email.
    }

    if(!authUser)throw new Error("Your signed-in account could not be loaded.");

    const [accessResult,profileResult]=await Promise.allSettled([
      client.rpc("get_my_staff_access"),
      client.from("staff_access").select("display_name,phone,role,status").eq("user_id",authUser.id).maybeSingle()
    ]);

    const accessData=accessResult.status==="fulfilled"&&!accessResult.value.error
      ? accessResult.value.data
      : null;
    const profileData=profileResult.status==="fulfilled"&&!profileResult.value.error
      ? profileResult.value.data
      : null;
    const access=Array.isArray(accessData)?accessData[0]:accessData;

    return {user:authUser,access,profile:profileData||null};
  }

  async function openAccount(){
    const modal=byId("account-modal");
    const overview=byId("account-overview");
    const passwordPanel=byId("account-password-panel");
    if(!modal||!modal.classList.contains("hidden"))return;

    try{
      const {user,access,profile}=await loadAccountDetails();
      byId("account-name-input").value=profile?.display_name||access?.display_name||"";
      byId("account-email-input").value=user.email||"";
      byId("account-phone-input").value=profile?.phone||"";
      byId("account-role").textContent=titleCase(profile?.role||access?.role||"staff");
      const profileStatus=byId("account-profile-status");
      if(profileStatus){profileStatus.textContent="";profileStatus.className="form-status";}
    }catch(error){
      byId("account-name-input").value=byId("staff-name")?.textContent||"";
      byId("account-email-input").value="";
      byId("account-phone-input").value="";
      byId("account-role").textContent=titleCase(byId("staff-role")?.textContent||"staff");
      const status=byId("account-password-status");
      if(status){
        status.textContent=error?.message||"Account details could not be refreshed.";
        status.className="form-status error";
      }
    }

    setHidden(overview,false);
    setHidden(passwordPanel,true);
    modal.classList.remove("hidden");
    modal.setAttribute("aria-hidden","false");
  }

  function closeAccount(){
    const modal=byId("account-modal");
    if(!modal)return;
    modal.classList.add("hidden");
    modal.setAttribute("aria-hidden","true");
    window.clearTimeout(closeTimer);
    activeSave?.abort(new Error(sessionChanged));
    setHidden(byId("account-overview"),false);
    setHidden(byId("account-password-panel"),true);
    const p1=byId("account-new-password");
    const p2=byId("account-confirm-password");
    if(p1)p1.value="";
    if(p2)p2.value="";
  }

  async function saveProfile(event){
    event.preventDefault();
    const client=window.RA_PORTAL?.authClient;
    const status=byId("account-profile-status");
    if(!client||!status)return;

    const name=byId("account-name-input").value.trim();
    const email=byId("account-email-input").value.trim().toLowerCase();
    const phone=byId("account-phone-input").value.trim();

    if(!name||!email){
      status.textContent="Name and email are required.";
      status.className="form-status error";
      return;
    }

    await saveAccountForm(event.currentTarget,status,byId("account-overview"),"Saving profile...",async save=>{
      const sessionResult=await client.auth.getSession();
      let user=sessionResult?.data?.session?.user||null;
      try{
        const userResult=await client.auth.getUser();
        if(userResult?.data?.user)user=userResult.data.user;
      }catch(_error){}
      save.check();
      if(!user)throw new Error("Your signed-in account could not be loaded.");
      if(user.id!==save.userId)throw new Error(sessionChanged);
      const emailChanged=Boolean(user.email&&user.email.toLowerCase()!==email);
      if(emailChanged)await stepUpIfNeeded(save);

      save.check();
      const {error:profileError}=await client.rpc("update_my_staff_profile",{
        p_display_name:name,
        p_phone:phone||null
      });
      if(profileError)throw profileError;

      save.check();
      if(emailChanged)await updateCredentials(save,{email});

      if(byId("staff-name"))byId("staff-name").textContent=name;

      // Keep the settings window open after saving so confirmation messages remain visible.
      // Always repopulate the field with the currently authenticated email.
      const sessionAfter=await client.auth.getSession();
      save.check();
      const currentEmail=sessionAfter?.data?.session?.user?.email||user.email||email;
      byId("account-email-input").value=currentEmail;

      status.textContent=emailChanged
        ?"Profile saved. Check your email to confirm the address change. Your current sign-in email will remain here until confirmation is complete."
        :"Profile saved.";
      status.className="form-status success";
    });
  }

  function bind(){
    const header=byId("account-button");
    if(header){
      header.onclick=(event)=>{
        event.preventDefault();
        event.stopPropagation();
        openAccount();
      };
    }

    const side=qs(".ra-sidebar-footer .ra-nav-item");
    if(side){
      side.onclick=(event)=>{
        event.preventDefault();
        event.stopPropagation();
        document.body.classList.remove("ra-mobile-nav-open");
        openAccount();
      };
    }

    byId("account-profile-form")?.addEventListener("submit",saveProfile);

    const changePassword=byId("account-change-password");
    if(changePassword){
      changePassword.onclick=(event)=>{
        event.preventDefault();
        setHidden(byId("account-overview"),true);
        setHidden(byId("account-password-panel"),false);
        const status=byId("account-password-status");
        if(status){status.textContent="";status.className="form-status";}
        byId("account-new-password")?.focus();
      };
    }

    const passwordCancel=byId("account-password-cancel");
    if(passwordCancel){
      passwordCancel.onclick=(event)=>{
        event.preventDefault();
        setHidden(byId("account-password-panel"),true);
        setHidden(byId("account-overview"),false);
      };
    }

    const passwordForm=byId("account-password-form");
    if(passwordForm){
      passwordForm.addEventListener("submit",async(event)=>{
        event.preventDefault();
        event.stopImmediatePropagation();
        const client=window.RA_PORTAL?.authClient;
        const status=byId("account-password-status");
        const password=byId("account-new-password")?.value||"";
        const confirm=byId("account-confirm-password")?.value||"";
        if(!client||!status)return;
        if(password.length<10){
          status.textContent="Use at least 10 characters for your password.";
          status.className="form-status error";
          return;
        }
        if(password!==confirm){
          status.textContent="The passwords do not match.";
          status.className="form-status error";
          return;
        }
        await saveAccountForm(event.currentTarget,status,byId("account-password-panel"),"Saving your new password...",async save=>{
          await stepUpIfNeeded(save);
          await updateCredentials(save,{password});
          byId("account-new-password").value="";
          byId("account-confirm-password").value="";
          showStatus(status,"Password updated successfully.","success");
          closeTimer=window.setTimeout(closeAccount,700);
        });
      },true);
    }

    byId("account-close")?.addEventListener("click",closeAccount);
    byId("account-done")?.addEventListener("click",closeAccount);
    document.querySelectorAll("[data-account-close]").forEach((node)=>{
      node.addEventListener("click",closeAccount);
    });
    for(const event of ["ra:staff-access-reset","ra:staff-access-refreshing","ra:staff-access-unavailable"]){
      document.addEventListener(event,()=>activeSave?.abort(new Error(sessionChanged)));
    }
    window.addEventListener("pagehide",()=>activeSave?.abort(new Error(sessionChanged)));

    window.RA_ACCOUNT={open:openAccount,close:closeAccount};
  }

  if(document.readyState==="loading"){
    document.addEventListener("DOMContentLoaded",()=>setTimeout(bind,0),{once:true});
  }else{
    setTimeout(bind,0);
  }
})();
