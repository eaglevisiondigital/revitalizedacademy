(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const el=(id)=>document.getElementById(id);
  const compose=el("staff-message-form");
  const bodyInput=el("staff-message-body");
  const fileInput=el("staff-message-file");
  const submit=compose.querySelector('[type="submit"]');

  let inboxMode="mine";
  let inboxRows=[];
  let inboxRequest=0;
  let activeConversation=null;
  let activeContact=null;
  let contactConversation=null;

  function canShowThread(selection,session){
    return activeConversation===selection&&portal.isStaffSessionCurrent(session);
  }

  function title(value){return portal.titleCase(value||"");}

  function safeFilename(name){
    return String(name||"attachment").replace(/[^A-Za-z0-9._-]+/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"")||"attachment";
  }

  async function uploadAttachment(conversationId,messageId,file,session){
    if(!file)return null;
    if(file.size>10485760)throw new Error("Attachment must be 10 MB or smaller.");
    const path=conversationId+"/"+messageId+"/"+safeFilename(file.name);
    const {error:uploadError}=await client.storage.from("member-message-attachments").upload(path,file,{
      contentType:file.type||"application/octet-stream",
      upsert:false,
      cacheControl:"3600"
    });
    if(uploadError)throw uploadError;
    if(!portal.isStaffSessionCurrent(session))return null;
    const {data,error}=await client.from("member_message_attachments").insert({
      message_id:messageId,
      storage_path:path,
      original_filename:file.name,
      content_type:file.type||null,
      size_bytes:file.size
    }).select("*").single();
    if(error)throw error;
    return data;
  }

  async function signedAttachmentUrl(path){
    const {data,error}=await client.storage.from("member-message-attachments").createSignedUrl(path,900);
    if(error||!data?.signedUrl)return null;
    return data.signedUrl;
  }

  function setStatus(id,message,type=""){
    const t=el(id); if(!t)return;
    t.textContent=message||"";
    t.className="form-status"+(type?" "+type:"");
  }
  function personName(row){
    return [row.first_name,row.last_name].filter(Boolean).join(" ").trim()||row.email||"Member";
  }
  function disableComposer(disabled){
    bodyInput.disabled=fileInput.disabled=submit.disabled=disabled;
  }
  function clearComposer(){
    compose.reset();
    disableComposer(false);
    setStatus("staff-message-status","");
  }
  function closeModal(){
    activeConversation=null;
    el("staff-message-modal").classList.add("hidden");
    el("staff-message-modal").setAttribute("aria-hidden","true");
    el("staff-message-title").textContent="";
    el("staff-message-meta").textContent="";
    el("staff-message-thread").replaceChildren();
    clearComposer();
  }

  function filteredInbox(){
    if(inboxMode==="team")return inboxRows;
    return inboxRows.filter((row)=>row.staff_user_id===portal.currentUserId());
  }

  function renderInboxSummary(){
    const rows=filteredInbox();
    const unread=rows.reduce((sum,row)=>sum+Number(row.unread_count||0),0);
    const active=rows.length;
    const waiting=rows.filter((row)=>Number(row.unread_count||0)>0).length;

    const target=el("staff-inbox-summary");
    target.replaceChildren();
    [["Conversations",active],["Unread Messages",unread],["Need Reply",waiting]].forEach(([label,value])=>{
      const card=document.createElement("div");
      card.className="staff-inbox-stat";
      const s=document.createElement("span"); s.textContent=label;
      const strong=document.createElement("strong"); strong.textContent=String(value);
      card.append(s,strong); target.append(card);
    });
  }

  function renderInbox(){
    renderInboxSummary();
    const list=el("staff-inbox-list");
    list.replaceChildren();
    const rows=filteredInbox();

    if(!rows.length){
      const empty=document.createElement("div");
      empty.className="empty-state";
      empty.textContent=inboxMode==="mine"?"No active member conversations are assigned to you yet.":"No active member conversations yet.";
      list.append(empty);
      return;
    }

    rows.forEach((row)=>{
      const item=document.createElement("article");
      item.className="staff-inbox-item"+(Number(row.unread_count||0)>0?" unread":"");
      item.addEventListener("click",()=>openConversation(row));

      const person=document.createElement("div");
      person.className="staff-inbox-person";
      const name=document.createElement("strong");
      name.textContent=personName(row);
      const meta=document.createElement("span");
      meta.textContent=title(row.conversation_type)+(row.email?" · "+row.email:"");
      person.append(name,meta);

      const copy=document.createElement("div");
      copy.className="staff-inbox-copy";
      const titleEl=document.createElement("strong");
      titleEl.textContent=row.title||"ReVitalized Conversation";
      const preview=document.createElement("span");
      preview.textContent=row.last_message_preview||"No messages yet.";
      copy.append(titleEl,preview);

      const state=document.createElement("div");
      if(Number(row.unread_count||0)>0){
        const badge=document.createElement("span");
        badge.className="staff-inbox-unread";
        badge.textContent=row.unread_count+" unread";
        state.append(badge);
      }else{
        const time=document.createElement("span");
        time.className="staff-inbox-time";
        time.textContent=row.last_message_at?portal.formatDate(row.last_message_at,true):"No messages";
        state.append(time);
      }

      const actions=document.createElement("div");
      actions.className="staff-inbox-actions";
      const open=document.createElement("button");
      open.type="button";
      open.textContent="Open";
      open.addEventListener("click",(event)=>{event.stopPropagation();openConversation(row);});
      actions.append(open);

      item.append(person,copy,state,actions);
      list.append(item);
    });
  }

  async function loadInbox(){
    const session=portal.captureStaffSession();
    if(!portal.isStaffSessionCurrent(session))return;
    const request=++inboxRequest;
    const {data,error}=await client
      .from("admin_staff_inbox")
      .select("*")
      .order("last_message_at",{ascending:false,nullsFirst:false});
    if(request!==inboxRequest||!portal.isStaffSessionCurrent(session))return;
    if(error){
      const state=document.createElement("div");
      state.className="empty-state";
      state.textContent="Coach Inbox could not be loaded. "+error.message;
      el("staff-inbox-list").replaceChildren(state);
      return;
    }
    inboxRows=data||[];
    renderInbox();
  }

  async function markRead(conversationId,session){
    await client.from("member_conversation_participants")
      .update({last_read_at:new Date().toISOString()})
      .eq("conversation_id",conversationId)
      .eq("user_id",session.userId);
  }

  function openConversation(row){
    const session=portal.captureStaffSession();
    if(!portal.isStaffSessionCurrent(session))return;
    const selection={row,sending:false,readable:false};
    activeConversation=selection;
    clearComposer();
    disableComposer(true);
    el("staff-message-title").textContent=row.title||"ReVitalized Conversation";
    el("staff-message-meta").textContent=[
      personName(row),
      row.email||"",
      title(row.conversation_type)
    ].filter(Boolean).join(" · ");
    el("staff-message-thread").innerHTML='<div class="empty-state">Loading messages...</div>';
    el("staff-message-modal").classList.remove("hidden");
    el("staff-message-modal").setAttribute("aria-hidden","false");
    return loadThread(selection,session);
  }

  async function loadThread(selection,session){
    const {row}=selection;
    const {data,error}=await client.from("member_messages")
      .select("id,sender_user_id,body,message_type,created_at")
      .eq("conversation_id",row.conversation_id)
      .is("deleted_at",null)
      .order("created_at");
    if(!canShowThread(selection,session))return;

    if(error){
      el("staff-message-thread").innerHTML='<div class="empty-state">Messages could not be loaded.</div>';
      selection.readable=false;
      disableComposer(true);
      return;
    }

    const thread=el("staff-message-thread");
    const transcript=document.createDocumentFragment();

    const ids=(data||[]).map((m)=>m.id);
    const attachmentMap=new Map();
    if(ids.length){
      const {data:attachments}=await client.from("member_message_attachments").select("*").in("message_id",ids);
      if(!canShowThread(selection,session))return;
      for(const attachment of attachments||[]){
        if(!attachmentMap.has(attachment.message_id))attachmentMap.set(attachment.message_id,[]);
        attachmentMap.get(attachment.message_id).push(attachment);
      }
    }

    for(const message of (data||[])){
      const bubble=document.createElement("div");
      bubble.className="staff-message-bubble"+(message.sender_user_id===session.userId?" mine":"");
      const p=document.createElement("p"); p.textContent=message.body;
      const time=document.createElement("small"); time.textContent=portal.formatDate(message.created_at,true);
      bubble.append(p,time);

      const attachments=attachmentMap.get(message.id)||[];
      if(attachments.length){
        const files=document.createElement("div");
        files.className="staff-message-files";
        for(const attachment of attachments){
          const href=await signedAttachmentUrl(attachment.storage_path);
          if(!canShowThread(selection,session))return;
          if(!href)continue;
          const link=document.createElement("a");
          link.className="staff-message-file";
          link.href=href;
          link.target="_blank";
          link.rel="noopener noreferrer";
          link.textContent=attachment.original_filename||"Attachment";
          files.append(link);
        }
        bubble.append(files);
      }

      transcript.append(bubble);
    }
    thread.replaceChildren(transcript);
    selection.readable=true;
    disableComposer(selection.sending);
    thread.scrollTop=thread.scrollHeight;

    await markRead(row.conversation_id,session);
    if(!canShowThread(selection,session))return;
    await loadInbox();
    if(canShowThread(selection,session)&&activeContact?.id===row.contact_id)await loadContactConversation(activeContact.id);
  }

  async function loadContactConversation(contactId){
    const session=portal.captureStaffSession();
    if(!portal.isStaffSessionCurrent(session)||activeContact?.id!==contactId)return;
    const contact=activeContact;
    const {data,error}=await client.from("admin_contact_conversations")
      .select("*")
      .eq("contact_id",contactId)
      .eq("conversation_type","coach_client")
      .maybeSingle();
    if(!portal.isStaffSessionCurrent(session)||activeContact!==contact)return;

    if(error){
      setStatus("client-message-status",error.message,"error");
      return;
    }

    contactConversation=data||null;
    const section=el("client-messaging-section");

    if(!contactConversation){
      section.classList.add("hidden");
      return;
    }

    section.classList.remove("hidden");

    const inboxRow=inboxRows.find((row)=>row.conversation_id===contactConversation.conversation_id&&row.staff_user_id===portal.currentUserId())
      || inboxRows.find((row)=>row.conversation_id===contactConversation.conversation_id);

    const unread=Number(inboxRow?.unread_count||0);
    el("client-message-chip").textContent=unread+" Unread";

    const preview=el("client-message-preview");
    preview.replaceChildren();
    const heading=document.createElement("strong");
    heading.textContent=contactConversation.title||"ReVitalized Conversation";
    const p=document.createElement("p");
    p.textContent=contactConversation.last_message_preview||"No messages yet.";
    const small=document.createElement("small");
    small.textContent=contactConversation.last_message_at?portal.formatDate(contactConversation.last_message_at,true):"Conversation ready";
    preview.append(heading,p,small);
    setStatus("client-message-status","");
  }

  async function sendMessage(event){
    event.preventDefault();
    const selection=activeConversation;
    const session=portal.captureStaffSession();
    if(!selection?.readable||selection.sending||!canShowThread(selection,session))return;
    const body=bodyInput.value.trim();
    if(!body)return;
    const file=fileInput.files?.[0]||null;
    const conversationId=selection.row.conversation_id;

    selection.sending=true;
    disableComposer(true);
    setStatus("staff-message-status","Sending...");
    try{
      const {data:message,error}=await client.from("member_messages").insert({
        conversation_id:conversationId,
        sender_user_id:session.userId,
        sender_contact_id:null,
        body,
        message_type:"text"
      }).select("id").single();

      if(!portal.isStaffSessionCurrent(session))return;
      if(error){
        if(canShowThread(selection,session))setStatus("staff-message-status",error.message,"error");
        return;
      }

      if(file){
        try{
          if(canShowThread(selection,session))setStatus("staff-message-status","Uploading attachment...");
          await uploadAttachment(conversationId,message.id,file,session);
        }catch(uploadError){
          if(canShowThread(selection,session)){
            setStatus("staff-message-status","Message sent, but attachment failed: "+uploadError.message,"error");
          }
          return;
        }
      }

      if(!canShowThread(selection,session))return;
      compose.reset();
      setStatus("staff-message-status","Sent.","success");
      await loadThread(selection,session);
    }finally{
      selection.sending=false;
      if(activeConversation===selection)disableComposer(!selection.readable);
    }
  }

  el("inbox-tab-mine").addEventListener("click",()=>{
    inboxMode="mine";
    el("inbox-tab-mine").classList.add("active");
    el("inbox-tab-team").classList.remove("active");
    renderInbox();
  });

  el("inbox-tab-team").addEventListener("click",()=>{
    inboxMode="team";
    el("inbox-tab-team").classList.add("active");
    el("inbox-tab-mine").classList.remove("active");
    renderInbox();
  });

  compose.addEventListener("submit",sendMessage);
  document.querySelectorAll("[data-staff-message-close]").forEach((node)=>node.addEventListener("click",closeModal));

  el("client-open-conversation").addEventListener("click",()=>{
    if(!contactConversation)return;
    const row=inboxRows.find((r)=>r.conversation_id===contactConversation.conversation_id)||{
      ...contactConversation,
      first_name:activeContact?.first_name||"",
      last_name:activeContact?.last_name||"",
      email:activeContact?.email||""
    };
    openConversation(row);
  });

  document.addEventListener("ra:contact-opened",async(event)=>{
    activeContact=event.detail.contact;
    contactConversation=null;
    el("client-messaging-section").classList.add("hidden");
    if(!inboxRows.length)await loadInbox();
    await loadContactConversation(event.detail.contactId);
  });

  document.addEventListener("ra:contact-closed",()=>{
    activeContact=null;
    contactConversation=null;
    el("client-messaging-section").classList.add("hidden");
    closeModal();
  });

  document.addEventListener("ra:dashboard-loaded",loadInbox);
  document.addEventListener("ra:staff-access-refreshed",()=>{
    const session=portal.captureStaffSession();
    if(!portal.isStaffSessionCurrent(session))return;
    if(activeConversation)loadThread(activeConversation,session);
    else loadInbox();
  });
  document.addEventListener("ra:staff-access-reset",()=>{
    inboxMode="mine";
    inboxRequest++;
    inboxRows=[];
    el("inbox-tab-mine").classList.add("active");
    el("inbox-tab-team").classList.remove("active");
    el("staff-inbox-summary").replaceChildren();
    el("staff-inbox-list").replaceChildren();
    activeContact=null;
    contactConversation=null;
    el("client-messaging-section").classList.add("hidden");
    el("client-message-preview").replaceChildren();
    el("client-message-chip").textContent="0 Unread";
    setStatus("client-message-status","");
    closeModal();
  });

  document.addEventListener("keydown",(event)=>{
    if(event.key==="Escape"&&!el("staff-message-modal").classList.contains("hidden"))closeModal();
  });
})();
