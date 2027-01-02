(() => {
  "use strict";

  const portal=window.RA_PORTAL;
  if(!portal)return;

  const client=portal.authClient;
  const inboxTasks=portal.createAuthenticatedTaskGuard(),contactTasks=portal.createAuthenticatedTaskGuard();
  const el=(id)=>document.getElementById(id);

  let inboxMode="mine";
  let inboxRows=[];
  let activeConversationId=null;
  let activeContact=null;
  let contactConversation=null;
  let draft=null;
  const modalTasks=portal.createAuthenticatedTaskGuard();
  const shortcuts=document.querySelectorAll('[data-coach-action="message"]');
  const canMessage=()=>portal.hasPermission?.("messaging.manage")===true;
  const submit=el("staff-message-form").querySelector('[type="submit"]');

  function title(value){return portal.titleCase(value||"");}

  function safeFilename(name){
    return String(name||"attachment").replace(/[^A-Za-z0-9._-]+/g,"-").replace(/-+/g,"-").replace(/^-|-$/g,"")||"attachment";
  }

  async function uploadAttachment(conversationId,messageId,file){
    if(!file)return null;
    if(file.size>10485760)throw new Error("Attachment must be 10 MB or smaller.");
    const path=conversationId+"/"+messageId+"/"+safeFilename(file.name);
    const {error:uploadError}=await client.storage.from("member-message-attachments").upload(path,file,{
      contentType:file.type||"application/octet-stream",
      upsert:false,
      cacheControl:"3600"
    });
    if(uploadError)throw uploadError;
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
  function closeModal(){
    activeConversationId=null;
    modalTasks.cancel();
    draft=null;
    submit.disabled=false;
    el("staff-message-body").disabled=false;
    el("staff-message-file").disabled=false;
    el("staff-message-modal").classList.add("hidden");
    el("staff-message-modal").setAttribute("aria-hidden","true");
    el("staff-message-body").value="";
    el("staff-message-file").value="";
    el("staff-message-thread").replaceChildren();
    setStatus("staff-message-status","");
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
    const task=inboxTasks.begin();
    if(!task||portal.hasPermission?.("messaging.manage")!==true)return;
    const {data,error}=await client
      .from("admin_staff_inbox")
      .select("*")
      .order("last_message_at",{ascending:false,nullsFirst:false});
    if(!inboxTasks.current(task)||portal.hasPermission?.("messaging.manage")!==true)return;
    if(error){
      el("staff-inbox-list").textContent="Coach Inbox could not be loaded. "+error.message;
      return;
    }
    inboxRows=data||[];
    renderInbox();
  }

  // The inbox's preview can be redacted or truncated. Always load authorized
  // message rows, in a stable order, for both the drawer and the open thread.
  async function readThread(request){
    try { return await request; }
    catch { return {error:true}; }
  }

  async function showThread(row,thread,current){
    const messages=[];
    const pageSize=100;
    for(let offset=0;;offset+=pageSize){
      const {data,error}=await readThread(client.from("member_messages")
        .select("id,sender_user_id,sender_contact_id,body,message_type,created_at")
        .eq("conversation_id",row.conversation_id).is("deleted_at",null)
        .order("created_at").order("id").range(offset,offset+pageSize-1));
      if(!current())return false;
      if(error){
        thread.textContent="Messages could not be loaded. Reopen the conversation to retry.";
        return false;
      }
      messages.push(...data);
      if(data.length<pageSize)break;
    }
    const bubbles=new Map();
    const fragment=document.createDocumentFragment();
    for(const message of messages){
      const mine=message.sender_user_id===portal.currentUserId();
      const bubble=document.createElement("article");
      bubble.className="staff-message-bubble"+(mine?" mine":"");
      const p=document.createElement("p");
      p.textContent=message.body;
      const meta=document.createElement("small");
      const author=mine?"You":message.sender_contact_id?"Member":message.message_type==="system"?"System":"Care team";
      meta.textContent=author+" · "+portal.formatDate(message.created_at,true);
      bubble.append(p,meta);
      fragment.append(bubble);
      bubbles.set(message.id,bubble);
    }
    if(!messages.length)fragment.append("No messages yet. Send a message to start the conversation.");
    thread.replaceChildren(fragment);
    thread.scrollTop=thread.scrollHeight;
    // File lookup should never delay rendering an otherwise readable transcript.
    void showFiles([...bubbles.keys()],bubbles,current).catch(()=>{
      if(current())thread.append("Some attachments could not be loaded.");
    });
    return true;
  }

  async function showFiles(ids,bubbles,current){
    for(let offset=0;offset<ids.length;offset+=75){
      const {data,error}=await client.from("member_message_attachments")
        .select("message_id,storage_path,original_filename").in("message_id",ids.slice(offset,offset+75));
      if(!current())return;
      if(error)throw error;
      for(const file of data||[]){
        const bubble=bubbles.get(file.message_id);
        if(!bubble)continue;
        const href=await signedAttachmentUrl(file.storage_path);
        if(!current())return;
        if(!href)continue;
        const link=document.createElement("a");
        link.className="staff-message-file";
        link.href=href;
        link.target="_blank";
        link.rel="noopener noreferrer";
        link.textContent=file.original_filename||"Attachment";
        bubble.append(link);
      }
    }
  }

  async function openConversation(row){
    if(activeConversationId!==row.conversation_id)closeModal();
    const task=modalTasks.begin();
    if(!task||!canMessage())return;
    const current=()=>modalTasks.current(task)&&activeConversationId===row.conversation_id&&canMessage();
    activeConversationId=row.conversation_id;
    el("staff-message-title").textContent=row.title||"ReVitalized Conversation";
    el("staff-message-meta").textContent=[personName(row),row.email,title(row.conversation_type)].filter(Boolean).join(" · ");
    const thread=el("staff-message-thread");
    thread.textContent="Loading messages…";
    el("staff-message-modal").classList.remove("hidden");
    el("staff-message-modal").setAttribute("aria-hidden","false");
    submit.disabled=true;
    if(!await showThread(row,thread,current)||!current())return;
    submit.disabled=false;
    await client.from("member_conversation_participants")
      .update({last_read_at:new Date().toISOString()})
      .eq("conversation_id",row.conversation_id)
      .eq("user_id",task.session.userId).is("left_at",null);
    if(!current())return;
    await loadInbox();
    if(current()&&activeContact?.id===row.contact_id)await loadContactConversation(row.contact_id);
  }

  async function loadContactConversation(contactId){
    const task=contactTasks.begin();
    if(!task||!canMessage()||activeContact?.id!==contactId)return;
    const current=()=>contactTasks.current(task)&&activeContact?.id===contactId&&canMessage();
    const section=el("client-messaging-section");
    const preview=el("client-message-preview");
    // The preview view also computes a last-message snippet. The record needs
    // only the authorized thread identity and then the actual transcript.
    const {data,error}=await readThread(client.from("member_conversations")
      .select("conversation_id:id,contact_id,conversation_type,status,title,last_message_at")
      .eq("contact_id",contactId).eq("conversation_type","coach_client")
      .eq("status","active").maybeSingle());
    if(!current())return;
    contactConversation=error?null:data;
    section.classList.remove("hidden");
    el("client-open-conversation").disabled=!data||Boolean(error);
    shortcuts.forEach(button=>button.hidden=false);
    function retry() {
      const button=document.createElement("button");
      button.type="button";
      button.textContent="Retry messages";
      button.onclick=()=>{ if(current())void loadContactConversation(contactId); };
      preview.append(button);
    }
    if(!contactConversation){
      preview.textContent=error?"Conversation could not be loaded. ":"No active conversation. Check the member’s account and primary coach assignment.";
      if(error)retry();
      el("client-message-chip").textContent="No thread";
      return;
    }
    const inboxRow=inboxRows.find(r=>r.conversation_id===data.conversation_id&&r.staff_user_id===task.session.userId);
    el("client-message-chip").textContent=Number(inboxRow?.unread_count||0)+" Unread";
    setStatus("client-message-status","");
    if(!await showThread(data,preview,current)&&current())retry();
  }

  portal.openCoachingMessage=async(contactId)=>{
    if(!contactId||activeContact?.id!==contactId||!canMessage())return false;
    if(!contactConversation)await loadContactConversation(contactId);
    if(!contactConversation||activeContact?.id!==contactId||contactConversation.contact_id!==contactId){
      if(activeContact?.id===contactId)el("client-messaging-section").scrollIntoView({block:"center"});
      return false;
    }
    await openConversation({...contactConversation,first_name:activeContact.first_name,last_name:activeContact.last_name,email:activeContact.email});
    return true;
  };

  async function sendMessage(event){
    event.preventDefault();
    const session=portal.captureStaffSession();
    const id=activeConversationId;
    const body=el("staff-message-body").value.trim();
    const file=el("staff-message-file").files?.[0]||null;
    if(!id||!body||submit.disabled||!canMessage()||!portal.isStaffSessionCurrent(session))return;
    if(file&&(!file.size||file.size>10485760)){
      setStatus("staff-message-status","Choose an attachment up to 10 MB.","error");
      return;
    }
    if(draft?.body!==body||draft?.conversation_id!==id){
      draft={id:crypto.randomUUID(),body,conversation_id:id,sender_user_id:session.userId,sender_contact_id:null,message_type:"text"};
    }
    const message=draft;
    const current=()=>draft===message&&id===activeConversationId&&canMessage()&&portal.isStaffSessionCurrent(session);
    submit.disabled=true;
    el("staff-message-body").disabled=true;
    el("staff-message-file").disabled=true;
    setStatus("staff-message-status","Sending…");
    try{
      const {error}=await client.from("member_messages").insert(message);
      if(!current())return;
      if(error){
        if(error.code!=="23505")throw error;
        const previous=await client.from("member_messages").select("id,body")
          .eq("id",message.id).eq("sender_user_id",session.userId)
          .eq("conversation_id",id).is("deleted_at",null).maybeSingle();
        if(!current())return;
        if(previous.error||previous.data?.body!==body)throw error;
      }
      let warning="";
      if(file){
        setStatus("staff-message-status","Uploading attachment…");
        try{await uploadAttachment(id,message.id,file);}
        catch{warning="Message sent. Attachment upload failed.";}
      }
      if(!current())return;
      el("staff-message-body").value="";
      el("staff-message-file").value="";
      setStatus("staff-message-status",warning||"Message sent.",warning?"error":"success");
      const row=inboxRows.find(r=>r.conversation_id===id)||{
        conversation_id:id,title:el("staff-message-title").textContent,
        contact_id:activeContact?.id,first_name:activeContact?.first_name,last_name:activeContact?.last_name,
        email:activeContact?.email,conversation_type:"coach_client"
      };
      await openConversation(row);
      if(current())draft=null;
    }catch(error){
      if(current())setStatus("staff-message-status","Delivery could not be confirmed. Retry this message.","error");
    }finally{
      if(activeConversationId===id&&portal.isStaffSessionCurrent(session)){
        el("staff-message-body").disabled=false;
        el("staff-message-file").disabled=false;
        submit.disabled=false;
      }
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

  el("staff-message-form").addEventListener("submit",sendMessage);
  document.querySelectorAll("[data-staff-message-close]").forEach((node)=>node.addEventListener("click",closeModal));

  const openClient=()=>portal.openCoachingMessage(activeContact?.id);
  el("client-open-conversation").addEventListener("click",openClient);
  shortcuts.forEach(button=>button.addEventListener("click",openClient));

  function clearContact(){
    contactTasks.cancel();
    activeContact=null;
    contactConversation=null;
    shortcuts.forEach(button=>button.hidden=true);
    el("client-messaging-section").classList.add("hidden");
    el("client-message-preview").replaceChildren();
    closeModal();
  }

  document.addEventListener("ra:contact-opened",event=>{
    if(activeContact?.id!==event.detail.contactId)clearContact();
    activeContact=event.detail.contact;
    void loadContactConversation(event.detail.contactId);
  });
  document.addEventListener("ra:contact-closed",clearContact);
  document.addEventListener("ra:staff-access-reset",()=>{
    inboxTasks.cancel();
    window.clearTimeout(startupTimer);
    inboxRows=[];
    el("staff-inbox-list").replaceChildren();
    el("staff-inbox-summary").replaceChildren();
    clearContact();
  });
  document.addEventListener("ra:dashboard-loaded",loadInbox);
  document.addEventListener("ra:permissions-loaded",()=>{
    if(!canMessage()){clearContact();return;}
    void loadInbox();
    if(activeContact)void loadContactConversation(activeContact.id);
  });
  const startupTimer=window.setTimeout(()=>loadInbox(),700);

  document.addEventListener("keydown",event=>{
    if(event.key==="Escape"&&!el("staff-message-modal").classList.contains("hidden"))closeModal();
  });
})();
