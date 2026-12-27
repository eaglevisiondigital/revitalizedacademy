// Read-only comparison of the very same renderer used by the TEST V4 viewer.
// No queue objects, private report text, approvals or document transport.
if(location.protocol==='https:' && location.host==='deploy-preview-459--revitalizedacademy.netlify.app' &&
   env.environment==='staging' && env.paymentMode==='synthetic' &&
   new URLSearchParams(location.search).get('matrix')==='example'){
  let sample;
  function clearExample(){sample?.remove();sample=null;}
  async function showChartExample(){
    const session=portal.captureStaffSession?.();
    if(!session||sample||portal.currentStaffRole?.()!=='owner'||
       !portal.hasPermission?.('health.private.view')||!portal.hasPermission?.('crm.view'))return;
    const {data,error}=await portal.authClient.auth.getUser();
    if(error||!data.user?.email?.endsWith('@example.invalid')||data.user.id!==portal.currentUserId()||
       !portal.isStaffSessionCurrent(session)||sample)return;
    const scores={
      'Overall Health Score':72,'Cellular Hydration':74,'Systemic Detoxification':80,
      'Electrobiology Regulation':76,'The Living Diet':48,'Functional Training':78,
      'Holistic Recovery':70,'G.I. Renovation':82,'Hormonal Balancing':81,
      'Neural Repatterning':75,'Momentum Regimens':65,'Mentality Realignment':96,'Wise Budgeting':12
    };
    sample=n('dialog');
    sample.setAttribute('aria-label','Driver chart example');
    sample.style.cssText='width:min(1160px,98vw);padding:0;border:0;border-radius:16px;max-height:96dvh';
    const root=n('div',undefined,'roadmap-workspace'),viewer=n('div',undefined,'v4-viewer');
    root.dataset.savedV4='';
    root.dataset.exampleChart='';
    const status=n('p','TEST · Fictional scores for visual review');
    const detail=n('p');
    detail.setAttribute('role','status');
    matrixChart(viewer,scores,key=>{
      detail.textContent=labels[key]+' · '+scores[labels[key]]+' out of 100';
      detail.scrollIntoView({block:'nearest'});
    });
    root.append(n('style',viewerStyles),n('style',matrixPreviewStyles),status,viewer,detail,
      button('Close example',clearExample));
    sample.append(root);
    sample.addEventListener('close',clearExample,{once:true});
    document.body.append(sample);
    sample.showModal();
    sample.scrollTop=0;
  }
  document.addEventListener('ra:permissions-loaded',showChartExample);
  document.addEventListener('ra:staff-access-reset',clearExample);
  window.addEventListener('pagehide',clearExample);
  void showChartExample();
}
