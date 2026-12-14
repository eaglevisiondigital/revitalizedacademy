(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;
  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);

  let activeContact=null;
  const uploads=document.querySelectorAll('[data-coach-action="upload"], #coach-files-upload');
  const lists=portal.createAuthenticatedTaskGuard();
  let documents=[];
  let uploadTarget=null;
  const submitButton=el("client-document-form").querySelector('[type="submit"]');

  function setStatus(id,message,type=""){
    const target=el(id);if(!target)return;
    target.textContent=message||"";
    target.className="form-status"+(type?" "+type:"");
  }

  function safeFilename(name){
    const result=name.replace(/[^A-Za-z0-9._-]+/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"").slice(0,180);
    return !result||result==="."||result===".."?"document":result;
  }

  const types={
    pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",txt:"text/plain",
    doc:"application/msword",docx:"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls:"application/vnd.ms-excel",xlsx:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
  };

  async function documentType(file){
    const ext=file.name.split(".").pop().toLowerCase();
    const type=Object.hasOwn(types,ext)?types[ext]:null;
    if(!type||!file.size||file.size>26214400)throw Error("Choose a PDF, image, Word, Excel or text file up to 25 MB.");
    const head=new Uint8Array(await file.slice(0,512).arrayBuffer());
    const starts=(...bytes)=>bytes.every((v,i)=>head[i]===v);
    const matches={
      pdf:starts(37,80,68,70,45),jpg:starts(255,216,255),jpeg:starts(255,216,255),
      png:starts(137,80,78,71,13,10,26,10),
      webp:starts(82,73,70,70)&&String.fromCharCode(...head.slice(8,12))==="WEBP",
      doc:starts(208,207,17,224,161,177,26,225),xls:starts(208,207,17,224,161,177,26,225),
      docx:starts(80,75,3,4),xlsx:starts(80,75,3,4),txt:!head.includes(0)
    };
    if(!matches[ext])throw Error("File contents do not match the filename. Choose a valid document.");
    return type;
  }

  function canManageCategory(category){
    const p=portal.permissions?.()||{};
    if(category==="general")return Boolean(p["crm.manage"]);
    if(category==="coaching")return Boolean(p["coaching.manage"]);
    if(category==="health"||category==="progress")return Boolean(p["health.progress.manage"]);
    if(category==="financial"||category==="agreement")return Boolean(p["finance.manage"]);
    return false;
  }

  async function download(row,button){
    if(button.disabled||activeContact?.id!==row.contact_id)return;
    const session=portal.captureStaffSession();
    if(!portal.isStaffSessionCurrent(session))return;
    const current=()=>portal.isStaffSessionCurrent(session)&&activeContact?.id===row.contact_id;
    button.disabled=true;
    try{
      const {data,error}=await client.storage.from("client-documents").download(row.storage_path);
      if(!current())return;
      if(error||!data||row.size_bytes&&data.size!==Number(row.size_bytes))throw Error();
      const url=URL.createObjectURL(data);
      const link=document.createElement("a");
      link.href=url;
      link.download=row.original_filename||"document";
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),5000);
      setStatus("client-documents-status","Downloaded "+link.download+".","success");
    }catch{
      if(current())setStatus("client-documents-status","Download failed. Refresh the client record and try again.","error");
    }finally{button.disabled=false;}
  }

  function closeModal(){
    uploadTarget=null;
    el("client-document-form").reset();
    el("client-document-modal").classList.add("hidden");
    el("client-document-modal").setAttribute("aria-hidden","true");
    setStatus("client-document-form-status","");
  }

  function populateAllowedCategories(){
    const select=el("client-document-category");
    const current=select.value;
    [...select.options].forEach((o)=>o.disabled=!canManageCategory(o.value));
    const first=[...select.options].find((o)=>!o.disabled);
    if(!canManageCategory(current)&&first)select.value=first.value;
  }

  function openModal(coaching=false){
    const session=portal.captureStaffSession();
    if(!activeContact||!portal.isStaffSessionCurrent(session))return false;
    uploadTarget={contactId:activeContact.id,session,coaching};
    submitButton.disabled=false;
    el("client-document-form").reset();
    populateAllowedCategories();
    const category=el("client-document-category"),visible=el("client-document-visible");
    category.disabled=coaching;
    if(coaching)category.value="coaching";
    visible.checked=true;
    visible.disabled=coaching;
    visible.nextElementSibling.textContent=coaching?"Shared in this client’s Client Files":"Visible to member in their Document Vault";
    el("client-document-modal-title").textContent=coaching?"Upload to Client Files":"Upload client document";
    setStatus("client-document-form-status","");
    el("client-document-modal").classList.remove("hidden");
    el("client-document-modal").setAttribute("aria-hidden","false");
    el("client-document-title").focus();
    return true;
  }

  portal.openCoachingUpload=(contactId)=>{
    if(!contactId||activeContact?.id!==contactId||!canManageCategory("coaching"))return false;
    return openModal(true);
  };

  function render(){
    uploads.forEach(button=>button.hidden=!activeContact||!canManageCategory("coaching"));
    const section=el("client-documents-section");
    if(!activeContact){
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");
    el("client-documents-chip").textContent=documents.length+" File"+(documents.length===1?"":"s");
    const list=el("client-documents-list");
    list.replaceChildren();

    if(!documents.length){
      list.innerHTML='<div class="drawer-empty">No authorized documents are visible for this client.</div>';
    }else{
      documents.forEach((row)=>{
        const item=document.createElement("div");
        item.className="client-document-item";

        const copy=document.createElement("div");
        copy.className="client-document-copy";
        const heading=document.createElement("strong");heading.textContent=row.title;
        const meta=document.createElement("span");meta.textContent=[row.original_filename,row.uploaded_by_name||(row.uploaded_by_contact_id?"Member upload":"Staff upload"),portal.formatDate(row.created_at,true)].filter(Boolean).join(" · ");
        copy.append(heading,meta);

        const category=document.createElement("div");
        category.className="client-document-state";
        category.textContent=portal.titleCase(row.category);

        const visible=document.createElement("div");
        visible.className="client-document-state";
        visible.textContent=row.member_visible?"Member Visible":"Staff Only";

        const actions=document.createElement("div");
        actions.className="client-document-actions-row";
        const open=document.createElement("button");
        open.type="button";open.textContent="Download";
        open.setAttribute("aria-label","Download "+row.title);
        open.addEventListener("click",()=>download(row,open));
        actions.append(open);

        if(canManageCategory(row.category)){
          const archive=document.createElement("button");
          archive.type="button";archive.textContent="Archive";
          archive.addEventListener("click",()=>archiveDocument(row));
          actions.append(archive);
        }

        item.append(copy,category,visible,actions);
        list.append(item);
      });
    }

    const anyManage=["general","coaching","health","progress","financial","agreement"].some(canManageCategory);
    el("client-document-upload-button").disabled=!anyManage;
  }

  async function load(contactId){
    const task=lists.begin();
    if(!task)return;
    // Filter at the source. The older admin view omits the staging flag.
    const {data,error}=await client.from("client_documents")
      .select("id,contact_id,storage_path,category,title,original_filename,size_bytes,member_visible,uploaded_by_user_id,uploaded_by_contact_id,created_at")
      .eq("contact_id",contactId).eq("status","active").eq("staff_upload_pending",false)
      .order("created_at",{ascending:false});
    if(!lists.current(task)||activeContact?.id!==contactId)return;
    if(error){
      setStatus("client-documents-status",error.message,"error");
      documents=[];render();return;
    }
    const names=new Map(portal.staffDirectory().map(person=>[person.user_id,person.display_name]));
    documents=(data||[]).map(row=>({...row,uploaded_by_name:names.get(row.uploaded_by_user_id)}));
    setStatus("client-documents-status","");
    render();
  }

  async function archiveDocument(row){
    if(!window.confirm("Archive this document? The file will no longer appear in the active vault."))return;
    const {error}=await client.from("client_documents").update({status:"archived",updated_at:new Date().toISOString()}).eq("id",row.id);
    if(error){window.alert(error.message);return;}
    if(activeContact?.id===row.contact_id)await load(row.contact_id);
  }

  async function uploadDocument(event){
    event.preventDefault();
    const target=uploadTarget;
    if(!target||submitButton.disabled||activeContact?.id!==target.contactId||!portal.isStaffSessionCurrent(target.session))return;
    const file=el("client-document-file").files?.[0];
    if(!file)return;
    if(file.size>26214400){setStatus("client-document-form-status","File must be 25 MB or smaller.","error");return;}

    const category=target.coaching?"coaching":el("client-document-category").value;
    if(!canManageCategory(category)){setStatus("client-document-form-status","You do not have permission to upload this document category.","error");return;}

    const id=crypto.randomUUID();
    const path=target.contactId+"/"+id+"/"+safeFilename(file.name);
    const title=el("client-document-title").value.trim();
    if(!title){setStatus("client-document-form-status","Enter a title for this file.","error");return;}
    const description=el("client-document-description").value.trim()||null;
    const memberVisible=target.coaching||el("client-document-visible").checked;
    const current=()=>uploadTarget===target&&portal.isStaffSessionCurrent(target.session);
    const store=client.storage.from("client-documents");
    let staged=false;
    let uploaded=false;
    submitButton.disabled=true;
    try{
      const type=await documentType(file);
      if(!current())return;
      setStatus("client-document-form-status","Preparing secure upload…");
      // Workspace documents must be member-visible at creation. A separate
      // pending flag hides the record until Storage confirms the private file.
      const {error:rowError}=await client.from("client_documents").insert({
        id,contact_id:target.contactId,category,title,description,storage_path:path,
        original_filename:file.name,content_type:type,size_bytes:file.size,
        member_visible:memberVisible,client_workspace:target.coaching,
        staff_upload_pending:true,uploaded_by_user_id:target.session.userId
      });
      if(rowError)throw rowError;
      staged=true;
      if(!portal.isStaffSessionCurrent(target.session))return;
      const {error:uploadError}=await store.upload(path,file,{contentType:type,upsert:false});
      if(uploadError)throw uploadError;
      uploaded=true;
      if(!portal.isStaffSessionCurrent(target.session))return;
      const {error:shareError}=await client.from("client_documents").update({staff_upload_pending:false})
        .eq("id",id).eq("contact_id",target.contactId).eq("staff_upload_pending",true).select("id").single();
      if(shareError)throw shareError;
      if(current()){
        closeModal();
        setStatus("client-documents-status",target.coaching?"Shared in Client Files.":"Document uploaded securely.","success");
      }
    }catch(error){
      if(staged&&portal.isStaffSessionCurrent(target.session)){
        // A lost response might follow a successful commit. Never remove a
        // published file. Claim only our own still-pending row before cleanup.
        const rollback=await client.from("client_documents").update({status:"archived"})
          .eq("id",id).eq("uploaded_by_user_id",target.session.userId)
          .eq("staff_upload_pending",true).select("id").maybeSingle();
        if(rollback.data?.id===id&&uploaded)await store.remove([path]);
      }
      if(current()){
        const denied=error.code==="42501";
        setStatus("client-document-form-status",denied?"This upload requires access to the client’s care team and file category.":error.message||"The upload could not be completed.","error");
        submitButton.disabled=false;
      }
      return;
    }
    if(portal.isStaffSessionCurrent(target.session)){
      await portal.logActivity(target.contactId,"document_uploaded","Client document uploaded",title,{document_id:id,category});
      if(activeContact?.id===target.contactId){
        await load(target.contactId);
        if(documents.some(row=>row.id===id))setStatus("client-documents-status",
          (target.coaching?"Shared in Client Files. ":"Document uploaded securely. ")+file.name,"success");
      }
    }
  }

  document.addEventListener("ra:contact-opened",(event)=>{
    if(activeContact?.id!==event.detail.contactId){closeModal();documents=[];}
    activeContact=event.detail.contact;
    render();
    load(event.detail.contactId);
  });
  function clearContact(){
    lists.cancel();
    activeContact=null;documents=[];
    el("client-documents-list").replaceChildren();
    render();
    closeModal();
  }
  document.addEventListener("ra:contact-closed",clearContact);
  document.addEventListener("ra:staff-access-reset",clearContact);
  uploads.forEach(button=>button.addEventListener("click",()=>portal.openCoachingUpload(activeContact?.id)));
  document.addEventListener("ra:permissions-loaded",()=>{if(activeContact)render();});

  el("client-document-upload-button").addEventListener("click",()=>openModal());
  el("client-document-form").addEventListener("submit",uploadDocument);
  document.querySelectorAll("[data-client-document-close]").forEach((n)=>n.addEventListener("click",closeModal));
})();
