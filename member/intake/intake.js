(() => {
  'use strict';
  const root = document.querySelector('#profile');
  const status = document.querySelector('[role=status]');
  const query = new URLSearchParams(location.search);
  const coach = query.has('coach');
  const guided = !coach && query.has('health-score');
  if (guided) document.querySelector('h1').textContent = 'Health Score questions';
  const account = document.querySelector('header a');
  if (coach) {
    document.querySelector('h1').textContent = 'Client profiles';
    account.href = '/portal/';
    account.textContent = 'Staff portal';
  }
  const node = (tag, text) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const reasons = {
    lead1:'First and last name', lead2:'Email', lead3:'Phone', lead6:'Referral source',
    health3:'Most concerning symptoms', health93:'Bowel movement frequency',
    health67:'Current supplements', discovery10:'Health priorities'
  };
  // Keep the MK4 source and existing answer keys independent of display order.
  const ratingOrder = [2,1,4,5,3,6,7,8,9,10,11,12];
  const section = (title,prefix,items) => ({
    title, questions:items.flatMap((text,index) => Array.isArray(text)
      ? ratingOrder.map(n => ({id:'rating'+n,label:'1'+String.fromCharCode(96+n)+'. '+text[n]}))
      : [{id:prefix+(index+1),label:(index+1)+'. '+text}])
  });
  const lead = section('New Lead','lead',window.MK4['New Lead']);
  const basics = section('Basic Info','basic',window.MK4['Basic Info']);
  const diagnostic = window.MK4['Part 2 - Health Diagnostic'];
  const instructions = diagnostic[0][0];
  const enrolled = [
    basics,
    {title:'Measurements',questions:[{id:'height',label:'Height (include units)'},{id:'weight',label:'Weight (include units)'}]},
    section('Part 1 - Health Diagnostic','health',diagnostic),
    section('Part 2 - Discovery Profile','discovery',window.MK4['Part 1 - Discovery Profile'])
  ];
  // Keep the original catalog for saved responses. The order only changes
  // after assigning the stable answer keys, before filtering and pagination.
  // Justyn's Enrollment Form Changes Part 2, Basecamp 10621400209.
  const revisedLabels = {
    health92:'92. Are your bowel movements consistent in quality and frequency throughout the average week?',
    health98:'98. On average, how many times do you pee per day?',
    health123:'123. How easy is it for you to mentally and physically relax? (1= Very hard to relax, 10=Easily relaxed)',
    discovery62:'62. How confident are you that ReVitalized Academy will help you achieve your goals? (1= Almost zero confidence, 10=I KNOW ReVitalized Academy will help me!)'
  };
  const revised = enrolled.map(({title,questions}) => {
    const items = questions.map(q => revisedLabels[q.id] ? {...q,label:revisedLabels[q.id]} : q);
    const at = items.findIndex(q=>q.id==='health96');
    if(at>=0 && items[at+1]?.id==='health97') [items[at],items[at+1]] = [items[at+1],items[at]];
    return {title,questions:items};
  });
  function sectionsFor(record) {
    // A backend without version support can only safely display the old set.
    if (record.mk4_edition == null || record.mk4_edition === 1) return enrolled;
    if (record.mk4_edition === 2) return revised;
    throw Error('Unknown enrollment question version');
  }
  const missing = (record,q) => !record.carried[q.id] && !record.answers[q.id];
  const measurements = new Set(['height','weight']);
  let epoch = 0, user, client, visitor = false;
  function clear() {
    epoch++;
    visitor = false;
    root.replaceChildren();
    status.textContent = 'Return to your account to sign in again.';
  }
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',event => { if(event.persisted) location.reload(); });
  async function rpc(op,target=null,payload={}) {
    const {data,error} = guided && (op==='read' || op==='roadmap')
      ? await client.rpc('member_health_questions',{op,payload})
      : await client.rpc('review_member_profile',{op,target,payload});
    if (error) throw error;
    return data;
  }
  function button(label,action) {
    const b = node('button',label);
    b.type = 'button';
    b.onclick = async () => {
      b.disabled = true;
      try { await action(); }
      catch (e) {
        if (b.isConnected) {
          status.textContent = e.code==='40001' ? 'Profile changed elsewhere. Reload before saving.' :
            'Could not complete this action. Check your entries and access, then retry.';
          status.scrollIntoView();
        }
      } finally { b.disabled = false; }
    };
    return b;
  }
  function skipProfile() {
    const member = user;
    const skip = button('Skip for now', async () => {
      if (!member || member !== user || !skip.isConnected) return;
      const controls = [...root.querySelectorAll('button,select,input,textarea')].filter(c => !c.disabled);
      controls.forEach(c => { c.disabled = true; });
      try {
        // Leave the entire request without submitting answers or marking it complete.
        await window.RVAProfilePreferences.dismiss(client, member);
        if (member === user && skip.isConnected) location.replace('/member/app/');
      } catch {
        if (!skip.isConnected) return;
        controls.forEach(c => { c.disabled = false; });
        status.textContent = 'Could not dismiss this request. Your entries are still here. Please try again.';
        status.scrollIntoView({block:'center'});
      }
    });
    skip.id = 'profile-skip';
    return skip;
  }
  async function plan(box,record,target) {
    const card = node('article');
    card.id = 'coaching-plan';
    card.tabIndex = -1;
    card.append(node('h2','Coaching plan'));
    box.append(card);
    if (!coach) {
      const link = node('a','Open all my files');
      link.href = '/member/files/';
      card.append(link);
      const {data,error} = await client.from('my_client_files')
        .select('title,storage_path,created_at').eq('category','coaching')
        .eq('title','Coaching plan').order('created_at',{ascending:false}).limit(1);
      if (!card.isConnected) return;
      if (error || !data?.length) {
        card.append(node('p',error?'Could not load your plan. Check your files.':'No plan uploaded yet.'));
        return;
      }
      const file = data[0];
      card.append(node('p','Uploaded '+new Date(file.created_at).toLocaleDateString()),button('Download plan (PDF)',async () => {
        const {data,error} = await client.storage.from('client-documents').download(file.storage_path);
        if(error) throw error;
        if(!card.isConnected) return;
        const a = node('a');
        a.href = URL.createObjectURL(data);
        a.download = 'coaching-plan.pdf';
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      }));
      return;
    }
    if (!record.writable) {
      card.append(node('p','Read-only access'));
      return;
    }
    const label = node('label','Plan PDF · up to 25 MB');
    const input = node('input');
    input.type = 'file';
    input.accept = 'application/pdf';
    label.append(input);
    const note = node('p');
    note.setAttribute('role','status');
    card.append(label,button('Upload plan',async () => {
      const file = input.files[0];
      if (!file || file.size>26214400 || await file.slice(0,5).text()!=='%PDF-') {
        note.textContent = 'Choose a PDF up to 25 MB.';
        return;
      }
      if (!card.isConnected) return;
      const id = crypto.randomUUID();
      const path = target+'/'+id+'/coaching-plan.pdf';
      const docs = () => client.from('client_documents');
      note.textContent = 'Uploading…';
      // Storage requires an active row and workspace rows require member_visible.
      // Only select it as the current plan after the upload succeeds.
      const {error} = await docs().insert({
        id, contact_id:target, category:'coaching', title:'Uploading coaching plan', client_workspace:true,
        member_visible:true, storage_path:path, original_filename:'coaching-plan.pdf',
        size_bytes:file.size, content_type:'application/pdf', uploaded_by_user_id:user
      });
      if(error) { note.textContent='Upload unavailable for this client.'; throw error; }
      try {
        if (!card.isConnected) throw Error('Selection changed');
        const upload = await client.storage.from('client-documents').upload(path,file,{contentType:'application/pdf',upsert:false});
        if(upload.error) throw upload.error;
        if (!card.isConnected) throw Error('Selection changed');
        const shared = await docs().update({title:'Coaching plan'}).eq('id',id).eq('contact_id',target).select('id').single();
        if(shared.error) throw shared.error;
        note.textContent = 'Shared in Client Files.';
        input.value = '';
      } catch(e) {
        note.textContent = 'Could not share the plan.';
        await docs().update({status:'archived'}).eq('id',id);
        throw e;
      }
    }),note);
  }
  function review(box,record) {
    const group = (title,rows) => {
      const section = node('details'), list = node('dl');
      section.append(node('summary',title),list);
      for(const [label,value] of rows) list.append(node('dt',label),node('dd',value));
      box.append(section);
    };
    const previous = lead.questions.filter(q=>record.answers[q.id] || record.carried[q.id]);
    if(previous.length) group('Earlier responses',previous.map(({id,label})=>[label,record.answers[id] || record.carried[id]]));
    for (const {title,questions} of sectionsFor(record)) {
      group(title,questions.map(({id,label})=>[label,record.answers[id] ||
        (record.carried[id] ? record.carried[id]+' · Vitality Roadmap' : 'Unanswered')]));
    }
    const catalog = window.RVA_VITALITY_QUESTION_CATALOG?.Adult.fields;
    if (record.source) group('Vitality Roadmap',Object.entries(record.roadmap).map(([k,v])=>
      [catalog?.[k]?.label || k,v.join(', ')]));
  }
  // Saved answers still skip the queue, but the four Basic Info questions
  // remain visible for review on a resumed or completed enrollment.
  function basicSummary(box,record) {
    const saved = basics.questions.filter(q=>!missing(record,q));
    if(!saved.length) return;
    const details = node('details'), list = node('dl');
    details.append(node('summary','Basic Info · '+saved.length+' of '+basics.questions.length+' saved'),list);
    for(const {id,label} of basics.questions) {
      list.append(node('dt',label),node('dd',record.answers[id] || record.carried[id] || 'Unanswered'));
    }
    box.append(details);
    return details;
  }
  function startVisitor() {
    visitor = true;
    account.textContent = 'Member sign-in';
    document.querySelector('h1').textContent = 'New client intake';
    status.textContent = 'You can complete this form without an account. Keep this tab open until you submit.';
    editor(root,{answers:{},carried:{},mk4_edition:2},false,false,true);
  }
  function editor(box,record,editing=false,completeProfile=false,guest=false) {
    if(guided) basicSummary(box,record);
    const matches = guided ? window.RVAHealthGuide.matches(record) : {};
    const form = node('form'), answers = {...record.answers, ...matches};
    const profilePayload = () => ({
      answers, revision:record.revision, source:record.source,
      ...(record.mk4_edition == null ? {} : {mk4_edition:record.mk4_edition})
    });
    if (Object.keys(matches).length) {
      const notice = node('article');
      notice.append(node('h2','Matching Roadmap answers'),
        node('p','Your next save will include these answers in your intake. You can edit them later in your profile.'));
      for (const [id,value] of Object.entries(matches)) notice.append(node('p',reasons[id]+' — '+value));
      box.append(notice);
    }
    form.autocomplete = 'off';
    form.onsubmit = event=>event.preventDefault();
    const pages = [];
    const submissionId = guest ? crypto.randomUUID() : null;
    const contact = {};
    function contactField(label,key,type,max) {
      const row = node('label',label), field = node('input');
      field.type = type;
      field.name = key;
      field.required = true;
      field.maxLength = max;
      field.value = contact[key] || '';
      field.oninput = () => {
        const value = field.value.trim();
        const valid = type === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
          : value.length >= 2 && !/[\x00-\x1f\x7f]/.test(value);
        field.setCustomValidity(valid ? '' : type==='email' ? 'Enter a valid email address.' : 'Enter your full name.');
        contact[key] = valid ? value : '';
      };
      row.append(field);
      form.append(row);
    }
    for (const {title,questions} of sectionsFor(record)) {
      const visible = questions.filter(q=>!record.carried[q.id] && (editing || !answers[q.id]));
      for(let i=0;i<visible.length;i+=6) pages.push({title,items:visible.slice(i,i+6)});
    }
    if (!pages.length) {
      if (guided && record.completed && !Object.keys(matches).length) return complete(box, record);
      if (guided || !record.completed) box.append(skipProfile(),button('Finish profile', async () => {
        await rpc('finish',null,profilePayload());
        if (box.isConnected) await show(root,null);
      }));
      return;
    }
    function render(index) {
      const {title,items} = pages[index];
      const heading = node('h2',title);
      const jump = node('select');
      jump.setAttribute('aria-label','Go to profile page');
      pages.forEach((page,i)=>{
        const start = page.items[0].label.split('.')[0];
        const end = page.items.at(-1).label.split('.')[0];
        const range = page.items[0].id.startsWith('rating')
          ? page.items.map(q=>q.label.split('.')[0]).join(', ')
          : start===end ? start : start+' – '+end;
        jump.add(new Option(page.title==='Measurements' ? page.title : page.title+' · '+range,i));
      });
      jump.value = String(index);
      jump.onchange = ()=>render(Number(jump.value));
      heading.tabIndex = -1;
      const bar = node('progress');
      bar.max = pages.length;
      bar.value = index+1;
      bar.setAttribute('aria-label','Profile pages');
      form.replaceChildren(node('small','Page '+(index+1)+' of '+pages.length),bar,heading,jump);
      if (!completeProfile && !guest) heading.after(skipProfile());
      if (guest && index===0) {
        form.append(node('p','This form includes measurements, health history and coaching goals. Your answers stay in this tab until you submit. Closing or reloading it clears your progress.'));
        contactField('Full name','full_name','text',120);
        contactField('Email address','email','email',254);
      }
      if (items[0].id.startsWith('rating')) {
        for (const line of instructions.split('\n')) form.append(node('p',line));
      }
      form.append(node('p',(guest?'':'Save before leaving. ')+'Enter N/A where a written question does not apply.'));
      for (const {id,label} of items) {
        const row = node('label',label);
        const rating = id.startsWith('rating');
        const input = node(rating?'select':'textarea');
        if(rating) {
          input.add(new Option('Choose 1–10',''));
          for(let n=1;n<=10;n++) input.add(new Option(n,n));
        } else input.maxLength = 3000;
        input.required = true;
        input.name = id;
        input.value = answers[id] || '';
        input.oninput = () => {
          input.setCustomValidity(input.value && !input.value.trim()?'Enter an answer.':'');
          if(input.value.trim()) answers[id] = input.value.trim();
          else delete answers[id];
        };
        row.append(input);
        form.append(row);
      }
      const last = index===pages.length-1;
      const consent = guest && last ? node('input') : null;
      if (consent) {
        const label = node('label');
        consent.type='checkbox';
        consent.name='consent';
        consent.required=true;
        label.append(consent,'I agree to share my answers, including health information, with ReVitalized Academy for intake review and follow-up.');
        form.append(node('p','Your submission will be held for review. It will not change an existing member profile.'),label);
      }
      const nav = node('nav'), message = node('p');
      message.setAttribute('role','status');
      async function save(next,update=false) {
        if(next && !form.reportValidity()) return;
        const finish = update || (next && index===pages.length-1);
        if (guest && !finish) return render(index+1);
        if (guest && (!contact.full_name || !contact.email)) {
          render(0);
          form.reportValidity();
          return;
        }
        if(finish) {
          const missing = pages.findIndex(page=>page.items.some(q=>!answers[q.id]));
          if(missing>=0) {
            render(missing);
            form.reportValidity();
            return;
          }
        }
        const controls = [...form.elements];
        controls.forEach(c=>c.disabled=true);
        message.textContent = 'Saving…';
        try {
          if (guest) {
            if (!visitor || !form.isConnected || !consent?.checked) return;
            const {data,error}=await client.rpc('submit_guest_intake',{
              p_submission_id:submissionId, p_name:contact.full_name, p_email:contact.email,
              p_answers:answers, p_consent:true
            });
            if (!form.isConnected) return;
            if (error || data!==true) throw Error('Submission unconfirmed');
            visitor=false;
            const receipt=node('article');
            receipt.tabIndex=-1;
            receipt.append(node('h2','Intake received'),node('p','Thank you. Your answers have been sent to ReVitalized Academy for review. You can close this tab.'));
            status.textContent='Submission complete.';
            root.replaceChildren(receipt);
            receipt.focus();
            return;
          }
          const updated = await rpc(finish?'finish':'save',null,profilePayload());
          if (!form.isConnected) return;
          Object.assign(record, updated);
          if(finish) await show(root,null);
          else if(next) render(index+1);
          else message.textContent = 'Progress saved.';
        } catch (error) {
          if (!guest) throw error;
          message.textContent = 'We could not confirm your submission. Keep this tab open and try again.';
        } finally {
          controls.forEach(c=>c.disabled=false);
          if(message.textContent==='Saving…') message.textContent='';
        }
      }
      if (!guided && record.completed && index<pages.length-1) nav.append(button('Save updates',()=>save(true,true)));
      if(index) nav.append(button('Back',()=>render(index-1)));
      if (!guest) nav.append(button('Save progress',()=>save(false)));
      nav.append(button(guest ? (last?'Submit intake':'Continue') : (last?'Finish profile':'Save and continue'),()=>save(true)));
      form.append(nav,message);
      if (location.hash!=='#coaching-plan') {
        heading.focus({preventScroll:true});
        if (index || editing) form.scrollIntoView({block:'start'});
      }
    }
    box.append(form);
    const first = pages.findIndex(page=>page.items.some(q=>!answers[q.id]));
    render(editing || first<0 ? 0 : first);
  }
  function complete(box,record) {
    const extra = Object.entries(record.items).some(([key,state]) =>
      !key.startsWith('progress_') && ['pending','skipped'].includes(state));
    const card = node('article');
    const link = node('a',extra ? 'Continue to your remaining details' : 'Return to Member Home');
    link.href = extra ? '/member/app/?health-score#member-intake' : '/member/app/';
    card.id = extra ? 'health-answers-next' : 'health-answers-complete';
    status.textContent = 'Roadmap and intake answers saved.';
    card.append(node('h2',extra ? 'A few more details' : 'All questions answered'),
      node('p',extra ? 'Complete the remaining questions in your profile.' :
        'Your answers are saved. Your score will update when a new result is available.'),link);
    if (extra) card.append(skipProfile());
    box.append(card);
    root.scrollIntoView({block:'start'});
  }
  function guide(box,record) {
    if (typeof record.roadmap_missing!=='boolean' || !record.roadmap || !record.items) {
      throw Error('Incomplete question history');
    }
    box.replaceChildren();
    if (record.roadmap_missing) {
      status.textContent = 'First, answer your remaining Vitality Roadmap questions. Intake questions follow.';
      window.RVAHealthGuide.page(box,record,{
        node, button, skipProfile,
        save: payload => rpc('roadmap',null,payload),
        done: updated => { if (box.isConnected) guide(box,updated); }
      });
      return;
    }
    status.textContent = 'Your Roadmap answers are saved. Continue with your unanswered intake questions.';
    editor(box,record);
    root.scrollIntoView({block:'start'});
  }
  async function show(box,target) {
    const run = ++epoch;
    if (guided) {
      // A saved link can outlive its invitation. Check the workflow before
      // requesting the full answer history, which omits completion status.
      const summary = await rpc('summary');
      if (run!==epoch || !box.isConnected) return;
      if (summary.roadmap_state === 'completed') {
        location.replace('/member/roadmap/');
        return;
      }
    }
    const record = await rpc('read',target);
    if(run!==epoch || !box.isConnected) return;
    if (guided) return guide(box,record);
    box.replaceChildren();
    const completeProfile = record.completed && (coach || !enrolled.some(s=>s.questions.some(q=>missing(record,q))));
    status.textContent = completeProfile?'Profile complete':record.revision?'Profile in progress':'Profile not started';
    plan(box,record,target).catch(()=>{ if(run===epoch) status.textContent='Plan unavailable. Reload to retry.'; });
    const skips = Object.keys(record.carried).filter(id=>!measurements.has(id));
    if(skips.length) {
      const details = node('details');
      details.append(node('summary',skips.length+' answers from your Vitality Roadmap'));
      for(const id of skips) {
        if (reasons[id]) details.append(node('p',reasons[id]+' — '+record.carried[id]));
      }
      box.append(details);
    }
    if(coach) return review(box,record);
    const known = [...measurements].filter(id=>record.carried[id]);
    if(known.length) {
      const body = node('details');
      body.append(node('summary','Measurements from your profile'));
      for(const id of known) body.append(node('p',(id==='height'?'Height':'Weight')+' — '+record.carried[id]));
      box.append(body);
    }
    const savedBasics = basicSummary(box,record);
    const panel = node('div');
    if(completeProfile || Object.keys(record.answers).length) {
      const edit = button(completeProfile?'Update your profile':'Edit saved answers',()=>{
        panel.replaceChildren();
        savedBasics?.remove();
        edit.remove();
        editor(panel,record,true,completeProfile);
      });
      box.append(edit);
    }
    box.append(panel);
    if(!completeProfile) editor(panel,record);
    if(location.hash==='#coaching-plan') box.querySelector('#coaching-plan')?.focus();
  }
  async function start() {
    const env = window.RVA_ENV;
    client = window.supabase.createClient(env.supabaseUrl,env.supabaseKey);
    client.auth.onAuthStateChange((event,session)=>{
      if(event==='SIGNED_OUT'||(user && user!==session?.user?.id)||(visitor && session?.user)) clear();
    });
    const run = epoch;
    const result = await client.auth.getUser();
    if(run!==epoch) return;
    if(!result.data?.user) {
      if (coach || guided) return clear();
      if (result.error && result.error.name!=='AuthSessionMissingError') throw result.error;
      return startVisitor();
    }
    user = result.data.user.id;
    if(!coach) return show(root,null);
    const clients = await rpc('clients');
    if(run!==epoch) return;
    const box = node('div'), select = node('select');
    select.setAttribute('aria-label','Client');
    select.add(new Option('Select a client',''));
    for(const c of clients) select.add(new Option(c.name+' · '+c.email,c.id));
    select.onchange = () => {
      epoch++;
      box.replaceChildren();
      status.textContent = '';
      if(select.value) show(box,select.value).catch(()=>{status.textContent='Could not load client profile.';});
    };
    root.append(select,box);
    status.textContent = clients.length?'':'No accessible client profiles.';
  }
  start().catch(()=>{status.textContent='Profile unavailable. Check your sign-in and access, then reload.';});
})();
