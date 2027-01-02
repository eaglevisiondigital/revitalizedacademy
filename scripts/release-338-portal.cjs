'use strict';

// The live portal has newer session guards, a course editor, audited People
// exports and a coach workspace missing from the review checkout. Keep those
// sections from the pinned deployment while packaging the #338 changes.
function section(text, start, end) {
  const a = text.indexOf(start), b = text.indexOf(end);
  if (a < 0 || b <= a || a !== text.lastIndexOf(start) || b !== text.lastIndexOf(end)) {
    throw Error('Review changed portal section: ' + start + ' … ' + end);
  }
  return text.slice(a, b);
}

function replace(text, before, after) {
  const parts = text.split(before);
  if (parts.length !== 2) throw Error('Expected a single portal marker: ' + before.slice(0, 65));
  return parts.join(after);
}

function preserve(source, locked, markers) {
  for (const [start, end, from = start, to = end] of markers) {
    source = replace(source, section(source, start, end), section(locked, from, to));
  }
  return source;
}

function shell(source, locked) {
  const page = preserve(source, locked, [
    ['href="portal-coaching.css', 'href="portal-wellness.css'],
    ['</style>\n  <link rel="stylesheet" href="/css/review-standard', '</head>', '</style>\n  <link rel="stylesheet" href="/portal/portal-coach-workspace'],
    ['<section id="portal-view"', '<button class="menu-scrim"'],
    ['<div id="contact-content"', '<section id="client-starting-score"', undefined, '<section id="client-wellness-section"'],
    ['<h2 id="coaching-title"', '<div><span>COACH OWNERSHIP'],
    ['<div id="coaching-habit-checkins"', '<div><span>CLIENT ACTION ITEMS'],
    ['<div id="coaching-note-list"', '<div id="wellness-modal"'],
    ['<h2 id="referral-program-title"', '<form id="referral-program-form"'],
    ['REFERRALS &amp; AMBASSADORS', '<h2 id="referral-admin-title"', 'REFERRALS &amp; ADVOCATES'],
    ['<select id="people-enrollment-filter"', '<button id="people-clear-filters"'],
    ['src="portal.js?', 'src="portal-pipeline.js?'],
    ['src="portal-client-foundation.js?', 'src="portal-coaching.js?'],
    ['src="portal-health-integrations.js?', 'src="portal-challenges.js?'],
    ['src="portal-agreements.js?', 'src="portal-payment-requests.js?'],
    ['src="/portal/v3-founder-review/founder.js?', '</body>'],
  ]);
  const style = section(source, '  <link rel="stylesheet" href="/css/review-standard', '</head>');
  let result = replace(page, '</head>', style + '</head>');
  // The locked session scripts replace everything before portal-pipeline.
  // Both reviewed controls and their bindings must survive exactly once.
  for (const marker of ['id="contact-details-form"', 'id="work-person-filter"',
    'src="portal-contact-details.js?', 'src="portal-work-desk.js?']) {
    if (result.split(marker).length !== 2) throw Error('Check contact and Team Work controls: ' + marker);
  }
  // The finance panel and script come from the reviewed source, outside
  // the locked sections. Refuse to package a partial or duplicated panel.
  for (const marker of ['id="enrollment-adjustments"', 'id="adjustment-open"', 'id="adjustment-body"',
    'id="adjustment-status"', 'src="portal-enrollment-adjustments.js?']) {
    if (result.split(marker).length !== 2) throw Error('Check enrollment adjustments: ' + marker);
  }
  // Keep the locked mission link, but ship the reviewed coaching stylesheet version.
  const coachingStyle = html => html.match(/href="portal-coaching\.css\?v=[\w-]+"/)[0];
  result = replace(result, coachingStyle(result), coachingStyle(source));
  // Use the multiline editor inside the locked coach workspace.
  function missionBlock(html) {
    const start = html.indexOf('<section class="coaching-block staff-health-mission"');
    const end = html.indexOf('</section>', start);
    if (start < 0 || end < start) throw Error('Missing Mission editor');
    return html.slice(start, end);
  }
  result = replace(result, missionBlock(result), missionBlock(source));
  result = result.replace('/portal/portal-health-mission.css?v=1', '/portal/portal-health-mission.css?v=2');
  for (const file of ['portal-health-mission.js', 'portal-health-mission.css', 'id="client-health-mission-form"']) {
    if (result.split(file).length !== 2) throw Error('Check Mission asset: ' + file);
  }
  result = replace(result, 'portal-programs.js?v=182', 'portal-programs.js?v=343');
  result = replace(result, 'portal-programs.css?v=review-20261214', 'portal-programs.css?v=342');
  // Several script references come from the locked shell, not the review page.
  for (const file of ['programs', 'client-foundation', 'client-lifecycle', 'agreements',
    'action-center', 'billing', 'client-billing', 'payment-requests']) {
    const src = result.match(new RegExp('src="portal-' + file + '\\.js\\?v=[\\w-]+"', 'g'));
    if (src?.length !== 1) throw Error('Missing or duplicate pricing script: ' + file);
    result = replace(result, src[0], src[0].slice(0, -1) + (file === 'agreements' ? '-view-1"' : '-pricing"'));
  }
  // These controls must load together even when the shell came from an
  // earlier release. Keep the version changes confined to enrollment entry.
  for (const file of ['permissions', 'client-lifecycle', 'invoices']) {
    const src = result.match(new RegExp('src="portal-' + file + '\\.js\\?v=[\\w-]+"', 'g'));
    if (src?.length !== 1) throw Error('Missing or duplicate enrollment script: ' + file);
    result = replace(result, src[0], src[0].slice(0, -1) + '-enrollment-20261231"');
  }
  // The pinned shell predates personal wins. A successful merge must retain
  // both the coaching panel and the assets needed to render it.
  for (const marker of ['id="coaching-wins"', 'src="/js/personal-wins.js?', 'href="/css/personal-wins.css?']) {
    if (result.split(marker).length !== 2) throw Error('Check coaching wins asset: ' + marker);
  }
  return result;
}

function programs(source, locked) {
  return preserve(source, locked, [
    ['const client=portal.authClient;', 'const canEditCatalog='],
    ['async function load(){', 'if(error){summary.replaceChildren();'],
    ['async function loadProgramAccess(){', 'if(programs.error||entitlements.error'],
    ['if(activeContent==="courses"&&canManagePrograms())', 'build.addEventListener("click",()=>openCourseBuilder(row))'],
    ['async function loadContent(){', 'nutritionMethodologies=nutritionResult.error?'],
    ['document.addEventListener("ra:dashboard-loaded"', 'window.RA_PROGRAM_CONTENT='],
  ]);
}

function people(source, locked) {
  const audited = section(locked, '  // Existing CRM relation', '  function closeImport()');
  const snapshot = replace(audited, '    const snapshot=Object.freeze({...currentConfiguration()});',
    `    const {program,...filters}=currentConfiguration();
    if(program){
      window.alert("CSV export cannot apply the plan or course filter. No file was created.");
      return;
    }
    const snapshot=Object.freeze(filters);`);
  let text = replace(source, section(source, '  async function exportCsv(){', '  function closeImport()'), snapshot);
  text = replace(text, '  const programTasks=', '  let exportBusy=false,exportAuditUncertain=false;\n  const programTasks=');
  text = replace(text, 'portal.hasPermission?.("crm.view"));', 'portal.hasPermission?.("crm.view")===true);');
  const guard = '    if(!directoryTasks.current(task)||!canRead())return;\n';
  const error = '    if(error){\n      el("people-result-count")';
  return replace(replace(text, guard, ''), error, guard + error);
}

function coaching(source, locked) {
  let text = preserve(source, locked, [
    ['let contact = null;', 'let access = null;', undefined, 'let loadRevision ='],
    ['el("coaching-modal").setAttribute("aria-hidden", "true");', 'function populateCoachSelect('],
    ['document.addEventListener("keydown",', '})();'],
  ]);
  text = replace(text, 'contact.id !== loadedContactId)', 'contact.id !== loadedContactId || !portal.hasPermission("coaching.view"))');
  text = replace(text, '    if (scrollToSessions)', '    loadHabitCheckins();\n    loadClientWins();\n    if (scrollToSessions)');
  text = replace(text, section(text, '    const actor = portal.currentUserId();', '    const accessResult = await client'),
    `    const session = portal.captureStaffSession();
    return () => contactVersion === version && portal.isStaffSessionCurrent(session);
  }

  async function loadCoaching(contactId) {
    if (!contactId || contact?.id !== contactId) return false;
    const request = ++coachingLoad;
    const current = captureContact();
    if (!current()) return false;
    loadedContactId = null;

`);
  text = replace(text, '    if (!membership) closeModal();\n    renderSummary();',
    `    if (!membership) closeModal();
    else loadedContactId = contactId;
    renderSummary();
    if (membership) document.dispatchEvent(new CustomEvent("ra:coaching-data-ready", { detail: { contactId } }));`);
  return replace(text, '    contact = null;\n    access = null;', '    contact = null;\n    loadedContactId = null;\n    access = null;');
}

// The deployed workspace already binds its Message and Upload shortcuts.
function messaging(source) {
  let text = replace(source, '    if(!contactId||activeContact?.id!==contactId||!canMessage())return false;',
    `    const session=portal.captureStaffSession();
    if(!contactId||activeContact?.id!==contactId||!canMessage()||!portal.isStaffSessionCurrent(session))return false;`);
  text = replace(text, '    if(!contactConversation)await loadContactConversation(contactId);',
    `    if(!contactConversation)await loadContactConversation(contactId);
    if(!portal.isStaffSessionCurrent(session)||!canMessage())return false;`);
  text = replace(text, '    await openConversation({...contactConversation,',
    '    const id=contactConversation.conversation_id;\n    await openConversation({...contactConversation,');
  text = replace(text, '    return true;\n  };\n\n  async function sendMessage',
    '    return activeConversationId===id&&portal.isStaffSessionCurrent(session);\n  };\n\n  async function sendMessage');
  return replace(text, '  shortcuts.forEach(button=>button.addEventListener("click",openClient));',
    `  // The locked coach workspace dispatches Message from both shortcut groups.
  if(!document.querySelector('script[src^="/portal/portal-coach-workspace.js"]'))shortcuts.forEach(button=>button.addEventListener("click",openClient));`);
}

// The production account page is invitation-only. Keep its create-account
// guard and OTP exchange, and take only the new signup result and login UX.
function invitationHandlers(source, locked) {
  const start = "  const unavailable=";
  const login = "  el('login-form').addEventListener";
  const create = "  el('create-account').addEventListener";
  const handlers = section(source, start, create);
  if (locked.includes(handlers)) return locked;
  const oldResult = "      if(result.error||!result.data?.ok)throw Error('Unable to send your confirmation email. Please try again in a minute.');";
  const updated = replace(locked, oldResult,
    "      requireConfirmation(result);");
  return replace(updated, section(updated, login, create), handlers);
}

function onboarding(source, locked) {
  locked = invitationHandlers(source, locked);
  const copy = '    showProgramCopy(card,packages.get(enrollment.program_code));';
  const summary = '    if(showRecordedBalance(card,enrollment,fullAccess))return card;';
  if (!locked.includes(summary)) locked = replace(locked, copy, copy + '\n' + summary);
  const remind = require('./profile-reminder.cjs');
  const retry = section(source, "else if(event==='SIGNED_IN'", 'else if(session?.user?.id&&identity');
  const resume = section(source, '  // An assignment may have arrived', '  async function openAccount(){');
  const completion = section(source, '      const returnHome=', '      // A failed optional copy');

  // A snapshot already carrying #411 needs only the reminder correction.
  if ([retry, resume, completion, "if(returnHome)location.replace('/member/app/');"].every(part => locked.includes(part))) {
    return remind(locked);
  }

  // Keep the private claim in this tab until the confirmed session arrives.
  // Leave the locked OTP, sign-out and account-switch handlers intact.
  let text = replace(locked, 'if(!user.email_confirmed_at){clearPrivate();',
    'if(!user.email_confirmed_at){identity=null;clearPrivate();');
  const switched = 'else if(session?.user?.id&&identity';
  text = replace(text, switched, retry + switched);
  const open = '  async function openAccount(){';
  text = replace(text, open, resume + open);

  // Use the refreshed context for agreement returns. Preserve ordinary member
  // login and the locked checks for portal offers, statements and suspension.
  const redirect = '      if(context.full_access===true&&!(context.agreements||[]).some(needsSignature)&&';
  text = replace(text, redirect, completion + `      const plainLogin=memberLogin && location.pathname==='/member/' && context.full_access===true
          && !el('agreements').querySelector('form')
          && !context.agreements?.some(a=>['sent','viewed'].includes(a.status) && !a.already_signed);
      if((returnHome || plainLogin) && !(context.agreements||[]).some(needsSignature)&&`);
  return remind(text);
}

// Preserve the deployed portal's unrelated controls. Carry the narrow
// enrollment reader and the post-save refresh into the locked script.
function paymentSummary(source, locked) {
  const start = '  // The Action Center and override dialog read';
  const render = '  function render(){';
  if (!locked.includes(start)) locked = replace(locked, render, section(source, start, render) + render);
  const owner = '    const owner=portal.currentUserId();';
  if (!locked.includes(owner)) {
    const marker = '    const external=state.';
    locked = replace(locked, marker, section(source, owner, marker) + marker);
  }
  return locked;
}

module.exports = new Map([
  // Keep the locked Health & Hope Live section and mobile layout. Take only
  // the heading and the two versioned hero dependencies from the checkout.
  ['index.html', (source, locked) => {
    for (const pattern of [
      /<h1 id="hero54-title">[^\n]*?<\/h1>/g,
      /href="css\/hero54\.css\?v=[\w-]+"/g,
      /src="js\/app\.js\?v=[\w-]+"/g,
    ]) {
      const before = locked.match(pattern);
      const after = source.match(pattern);
      if (before?.length !== 1 || after?.length !== 1) throw Error('Missing or duplicate homepage marker: ' + pattern);
      locked = replace(locked, before[0], after[0]);
    }
    return locked;
  }],
  ['member/onboarding/onboarding.js', (source, locked) => {
    const labels = section(source, '  function enrollmentPrice(', '  function renderEnrollment(');
    const old = section(locked, '  // The legacy context calls', '  // Only use a checkout supplied');
    // Replace the pricing copy before either onboarding path applies the reminder.
    const target = "    if(!href){\n      card.append(node('p','Awaiting Payment. ReVitalized Academy will send you a payment link.'));";
    const wired = replace(locked, target, "    if(!href&&foundationsPayment(card,enrollment))return;\n" + target);
    return onboarding(source, replace(wired, old, labels));
  }],
  ['portal/portal-client-foundation.js', (source, locked) => preserve(locked, source, [
    ['    el("client-billing-summary").textContent =', '    el("client-assigned-coach").textContent =',
      '    const billing = window.RVAFoundationsPricing?.summary(membership);'],
  ])],
  ['portal/portal-client-lifecycle.js', (source, locked) => {
    // Keep the deployed supersession form, waiver gates, offer rendering
    // and session cleanup. Take the entire picker and schedule handlers so
    // every helper used by the new controls ships in this same script.
    const assignment = '  // This action never unlocks the ordinary editor.';
    const external = '  // Only the authenticated preview can set installment amounts';
    const prepare = "  el('lifecycle-prepare-agreement').addEventListener(";
    const refresh = '    renderOptions();\n  }\n  async function load(){';
    let text = preserve(locked, source, [
      ['  let countryPreview=', '    enrollmentStatus=foundation='],
      ['  function planText(', '  // Preview data can populate', '  function foundationsTerms('],
      ['  function appendProgramDetails(', '  function renderOptions()'],
      ['  function canRecordExternal()', '  function nextStep()'],
      ['    const saved=state.enrollment_plan', '\n    const payment='],
      [refresh, assignment, '    configureSigningAction();', external],
      [external, prepare],
      ["  document.addEventListener('ra:contact-opened'", "  document.addEventListener('ra:client-foundation-loaded'"],
    ]);
    text = replace(text, "    if(state.terms_locked)values.Terms='Locked';", "    showSigningBalance(values);\n    if(state.terms_locked)values.Terms='Locked';");
    text = replace(text, '  function nextStep(){', '  function nextStep(){\n' +
      section(source, '    if(state.staff_finance_review)return ', '    if(state.signing_blocker)return '));
    text = replace(text, '  async function load(){', '  async function load(){\n    clearReplacement();');
    return replace(text, "Plan:saved?.display_name||state.plan_code||'Not selected',Market:", 'Plan:planName,Market:');
  }],
  ['portal/portal-agreements.js', (source, locked) => {
    const marker = '  async function prefillClientContract()';
    const helper = section(source, '  function prefillFoundations(', marker);
    const monthly = '      if(intent.billing_choice==="monthly"){';
    // Leave the deployed template selection, period field and merge keys intact.
    // Keep the locked portal-only assignment and waiver guards around the new reader.
    const library = '  function renderLibrary(';
    const reader = section(source, '  let reader=null;', library);
    let result = replace(locked, library, reader + library);
    for (const [state, instance] of [['status', false], ['state', true]]) {
      const append = '      item.append(copy,version,' + state + ',actions);';
      result = replace(result, append, '      addAgreementView(item,actions,row,' + instance + ');\n' + append);
    }
    result = preserve(result, source, [
      ['      const heading=document.createElement("strong");heading.textContent=row.agreement_name;', '      copy.append(heading,meta);'],
    ]);
    return replace(replace(result, marker, helper + marker), monthly,
      '      if(prefillFoundations(intent,agreementBillingInterval))return;\n' + monthly);
  }],
  // Use the same runtime configuration and checkout validator on the locked
  // Journey page as on the other pages. Keep the existing environment checks.
  ['journey/index.html', (_source, locked) => replace(locked, '  <script src="journey107.js?v=112" defer></script>',
    '  <script src="/runtime-config.js"></script>\n  <script src="/js/environment.js?v=nmi-20261214"></script>\n  <script defer src="/js/roadmap-copy.js?v=20261228"></script>\n  <script src="journey107.js?v=20261228" defer></script>')],
  ['js/environment.js', (source, locked) => preserve(locked, source, [
    ['  function paymentUrl(', '  if (typeof module'],
  ])],
  ['portal/index.html', shell],
  // #411 only adds staging review hints here. Keep the locked session and CRM code.
  ['portal/portal.js', (_source, locked) => locked],
  ['portal/portal-people.js', (_source, locked) => locked],
  ['portal/portal-programs.js', programs],
  // #342 includes the lesson styles and extends them to the module editor.
  ['portal/portal-programs.css', source => source],
  ['portal/portal-people-directory.js', people],
  ['portal/portal-action-center.js', (source, locked) => preserve(source, locked, [
    ['const financialAuthorized =', 'const appointmentPanel ='],
  ])],
  ['portal/portal-coaching.js', coaching],
  ['portal/portal-member-messaging.js', messaging],
  ['portal/portal-documents.js', source => replace(source,
    '  uploads.forEach(button=>button.addEventListener("click",()=>portal.openCoachingUpload(activeContact?.id)));',
    `  // The locked coach workspace handles its shortcuts. Client Files has a standalone button.
  const workspace=document.querySelector('script[src^="/portal/portal-coach-workspace.js"]');
  uploads.forEach(button=>{
    if(!workspace||button.id==="coach-files-upload")button.addEventListener("click",()=>portal.openCoachingUpload(activeContact?.id));
  });`)],
]);

const lifecycle = module.exports.get('portal/portal-client-lifecycle.js');
module.exports.set('portal/portal-client-lifecycle.js', (source, locked) =>
  paymentSummary(source, lifecycle(source, locked)));
