(()=>{
  "use strict";
  const portal=window.RA_PORTAL;
  if(!portal?.authClient)return;
  const client=portal.authClient;
  const button=document.getElementById("program-content-import-recipes");
  if(!button)return;
  let modal=null,methodologies=[],selectedDraft=null,busy=false;
  const esc=(value)=>String(value??"");
  const canManage=()=>portal.hasPermission?.("learning.manage")===true;
  const status=(message,type="")=>{
    const node=modal?.querySelector("#recipe-import-status");
    if(node){node.textContent=message||"";node.className="recipe-import-status"+(type?" "+type:"");}
  };
  function showImportButton(){
    const active=document.querySelector('[data-program-content].active');
    button.hidden=!canManage()||active?.dataset.programContent!=="recipes";
  }
  function ensureModal(){
    if(modal)return modal;
    modal=document.createElement("div");
    modal.className="recipe-import-modal hidden";
    modal.setAttribute("aria-hidden","true");
    modal.innerHTML=
      '<div class="recipe-import-backdrop" data-recipe-import-close></div>'+
      '<section class="recipe-import-dialog" role="dialog" aria-modal="true" aria-labelledby="recipe-import-title">'+
        '<header class="recipe-import-head"><div><p class="eyebrow">REVITALIZED ACADEMY · CONTENT INTAKE</p><h2 id="recipe-import-title">Recipe Import &amp; Review</h2><p>Upload one recipe per file. Nothing enters the client library until staff approves it.</p></div><button type="button" class="recipe-import-close" aria-label="Close">×</button></header>'+
        '<section class="recipe-import-upload">'+
          '<label><span>Nutrition methodology</span><select id="recipe-import-methodology"><option value="">Choose at review</option></select></label>'+
          '<label class="recipe-import-file-label"><span>Recipe files</span><input id="recipe-import-files" type="file" multiple accept=".csv,.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.rtf,.txt,.md,text/csv,application/pdf,image/*"></label>'+
          '<p class="recipe-import-hint">Accepted: Cronometer CSV (one recipe per file), screenshots/photos, PDFs, Word/RTF and typed text. CSV, TXT/MD, DOCX and RTF are parsed locally. PDF/image/DOC vision extraction is disabled in this preview pending explicit usage approval; those files are stored privately for review. Maximum 25 MB per file.</p>'+
          '<button id="recipe-import-upload" class="recipe-import-primary" type="button">Upload Recipes</button>'+
        '</section>'+
        '<p id="recipe-import-status" class="recipe-import-status" role="status" aria-live="polite"></p>'+
        '<section class="recipe-import-queue"><div class="recipe-import-queue-head"><h3>Staff review queue</h3><button id="recipe-import-refresh" type="button" class="recipe-import-secondary">Refresh</button></div><div id="recipe-import-rows"></div></section>'+
        '<section id="recipe-import-review" class="recipe-import-review hidden">'+
          '<div class="recipe-import-queue-head"><h3>Review structured recipe draft</h3><button id="recipe-import-source" type="button" class="recipe-import-secondary">Open original source</button></div>'+
          '<label><span>Review and correct the structured recipe JSON</span><textarea id="recipe-import-json" rows="18" spellcheck="false"></textarea></label>'+
          '<label><span>Nutrition methodology for the new recipe</span><select id="recipe-import-review-methodology"></select></label>'+
          '<label><span>Review notes (optional)</span><textarea id="recipe-import-review-notes" rows="2" maxlength="2000"></textarea></label>'+
          '<div class="recipe-import-review-actions"><button id="recipe-import-reject" type="button" class="recipe-import-danger">Reject import</button><button id="recipe-import-approve" type="button" class="recipe-import-primary">Approve into unpublished Recipe Builder draft</button></div>'+
        '</section>'+
      '</section>';
    document.body.append(modal);
    modal.querySelectorAll("[data-recipe-import-close],.recipe-import-close").forEach(n=>n.addEventListener("click",close));
    modal.querySelector("#recipe-import-upload").addEventListener("click",uploadFiles);
    modal.querySelector("#recipe-import-refresh").addEventListener("click",refreshQueue);
    modal.querySelector("#recipe-import-source").addEventListener("click",openSource);
    modal.querySelector("#recipe-import-approve").addEventListener("click",approveDraft);
    modal.querySelector("#recipe-import-reject").addEventListener("click",rejectDraft);
    return modal;
  }
  function close(){
    if(!modal)return;
    modal.classList.add("hidden");modal.setAttribute("aria-hidden","true");
    selectedDraft=null;status("");
  }
  async function loadMethodologies(){
    const {data,error}=await client.from("nutrition_methodologies").select("id,name,version").eq("status","published").order("name");
    if(error)throw error;
    methodologies=data||[];
    for(const id of ["recipe-import-methodology","recipe-import-review-methodology"]){
      const select=modal.querySelector("#"+id);select.replaceChildren();
      const blank=document.createElement("option");blank.value="";blank.textContent="Choose a published methodology";select.append(blank);
      methodologies.forEach(row=>{const option=document.createElement("option");option.value=row.id;option.textContent=row.name+" · "+row.version;select.append(option);});
    }
  }
  async function request(action,payload={}){
    const {data:{session}}=await client.auth.getSession();
    if(!session?.access_token)throw new Error("Your staff session has expired. Sign in again.");
    const response=await fetch(window.RVA_ENV.edgeBaseUrl+"/recipe-import",{
      method:"POST",
      headers:{Authorization:"Bearer "+session.access_token,apikey:window.RVA_ENV.supabaseKey,"Content-Type":"application/json"},
      body:JSON.stringify({action,...payload})
    });
    const result=await response.json().catch(()=>({error:"The recipe import service returned an unreadable response."}));
    if(!response.ok)throw new Error(result.error||"Recipe import request failed.");
    return result;
  }
  async function open(){
    if(!canManage())return;
    ensureModal();modal.classList.remove("hidden");modal.setAttribute("aria-hidden","false");
    status("Loading approved nutrition methodologies...");
    try{await loadMethodologies();await refreshQueue();status("Ready for recipe files.");}
    catch(error){status(error.message||String(error),"error");}
  }
  async function uploadFiles(){
    if(busy||!canManage())return;
    const input=modal.querySelector("#recipe-import-files");
    const files=[...(input.files||[])];
    if(!files.length){status("Choose one or more recipe files first.","error");return;}
    busy=true;const uploadButton=modal.querySelector("#recipe-import-upload");uploadButton.disabled=true;
    const methodologyId=modal.querySelector("#recipe-import-methodology").value||"";
    let successes=0,failures=0;
    for(const file of files){
      status("Uploading "+file.name+"...");
      try{
        const {data:{session}}=await client.auth.getSession();
        if(!session?.access_token)throw new Error("Your staff session has expired.");
        const form=new FormData();form.append("file",file,file.name);if(methodologyId)form.append("methodology_id",methodologyId);
        const response=await fetch(window.RVA_ENV.edgeBaseUrl+"/recipe-import",{
          method:"POST",headers:{Authorization:"Bearer "+session.access_token,apikey:window.RVA_ENV.supabaseKey},body:form
        });
        const result=await response.json().catch(()=>({error:"The recipe import service returned an unreadable response."}));
        if(!response.ok)throw new Error(result.error||"Upload failed.");
        successes++;
      }catch(error){failures++;status(file.name+": "+(error.message||String(error)),"error");}
    }
    input.value="";await refreshQueue();
    status(successes+" file(s) added to the staff review queue"+(failures?", "+failures+" failed.":".") ,"success");
    busy=false;uploadButton.disabled=false;
  }
  function rowNode(row){
    const item=document.createElement("article");item.className="recipe-import-row";
    const main=document.createElement("div");main.className="recipe-import-row-main";
    const name=document.createElement("strong");name.textContent=row.source_filename;
    const meta=document.createElement("span");meta.textContent=[row.source_kind.replaceAll("_"," "),row.status.replaceAll("_"," "),new Date(row.created_at).toLocaleString()].join(" · ");
    main.append(name,meta);
    const actions=document.createElement("div");actions.className="recipe-import-row-actions";
    if(row.approved_recipe_id){
      const link=document.createElement("span");link.className="recipe-import-chip";link.textContent="Unpublished recipe draft created";actions.append(link);
    }else{
      const review=document.createElement("button");review.type="button";review.className="recipe-import-secondary";review.textContent="Review";review.addEventListener("click",()=>openReview(row));actions.append(review);
    }
    const warningCount=Array.isArray(row.warnings)?row.warnings.length:0;
    const warning=document.createElement("small");warning.textContent=warningCount?warningCount+" review note(s)": "No warnings reported";
    item.append(main,warning,actions);return item;
  }
  async function refreshQueue(){
    const target=modal.querySelector("#recipe-import-rows");target.replaceChildren();
    const {data,error}=await client.from("recipe_import_drafts").select("id,source_filename,source_kind,status,warnings,created_at,methodology_id,approved_recipe_id,draft_json,error_code").order("created_at",{ascending:false}).limit(40);
    if(error){target.textContent="Review queue could not be loaded: "+error.message;return;}
    if(!data?.length){const empty=document.createElement("p");empty.className="recipe-import-empty";empty.textContent="No recipe imports yet. Uploaded files will appear here.";target.append(empty);return;}
    data.forEach(row=>target.append(rowNode(row)));
  }
  function openReview(row){
    selectedDraft=row;
    modal.querySelector("#recipe-import-review").classList.remove("hidden");
    modal.querySelector("#recipe-import-json").value=JSON.stringify(row.draft_json||{},null,2);
    modal.querySelector("#recipe-import-review-notes").value=row.review_notes||"";
    const select=modal.querySelector("#recipe-import-review-methodology");
    select.value=row.methodology_id||modal.querySelector("#recipe-import-methodology").value||"";
    status(row.status==="awaiting_extraction"?"Automatic OCR/vision extraction is not enabled in this staging build. Review the source and complete the structured draft manually.":"Compare every field with the original before approving.");
    modal.querySelector("#recipe-import-review").scrollIntoView({behavior:"smooth",block:"start"});
  }
  async function openSource(){
    if(!selectedDraft)return;
    try{const result=await request("source_url",{draft_id:selectedDraft.id});window.open(result.url,"_blank","noopener,noreferrer");}
    catch(error){status(error.message||String(error),"error");}
  }
  async function approveDraft(){
    if(!selectedDraft||busy)return;
    let draft;
    try{draft=JSON.parse(modal.querySelector("#recipe-import-json").value);}
    catch{status("The recipe draft JSON is not valid. Correct it before approval.","error");return;}
    const methodologyId=modal.querySelector("#recipe-import-review-methodology").value;
    if(!methodologyId){status("Choose a published nutrition methodology before creating the recipe.","error");return;}
    busy=true;const button=modal.querySelector("#recipe-import-approve");button.disabled=true;
    try{
      const result=await request("approve",{draft_id:selectedDraft.id,methodology_id:methodologyId,draft_json:draft,review_notes:modal.querySelector("#recipe-import-review-notes").value});
      status("Recipe draft created. It remains unpublished and is available in the existing Recipe Builder. Unmatched ingredients: "+result.unmatched_ingredients+".","success");
      selectedDraft=null;modal.querySelector("#recipe-import-review").classList.add("hidden");await refreshQueue();
    }catch(error){status(error.message||String(error),"error");}
    finally{busy=false;button.disabled=false;}
  }
  async function rejectDraft(){
    if(!selectedDraft||busy)return;
    if(!window.confirm("Reject this recipe import? The source file will remain in the audit queue."))return;
    busy=true;
    try{await request("reject",{draft_id:selectedDraft.id,review_notes:modal.querySelector("#recipe-import-review-notes").value});selectedDraft=null;modal.querySelector("#recipe-import-review").classList.add("hidden");await refreshQueue();status("Import rejected. The original file remains retained for audit.","success");}
    catch(error){status(error.message||String(error),"error");}
    finally{busy=false;}
  }
  button.addEventListener("click",open);
  document.addEventListener("click",event=>{
    const tab=event.target.closest("[data-program-content]");
    if(tab)window.setTimeout(showImportButton,0);
  });
  document.addEventListener("ra:staff-access-reset",close);
  showImportButton();
  window.RA_RECIPE_INGESTION={open,close,refresh:refreshQueue};
})();
