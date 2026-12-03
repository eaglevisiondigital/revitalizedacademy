'use strict';

// The repository versions of these modules also contain behavioral changes.
// Apply the reviewed copy and header changes to the verified snapshot.
const ADVOCATE_OFFICE_EDITS = new Map([
  ['portal/affiliate-office/app.mjs', [
    ['>Affiliate access ended<', '>Advocate access ended<'],
    ['The previous affiliate workspace has been cleared.', 'The previous Advocate workspace has been cleared.'],
    ['aria-label="Affiliate navigation"', 'aria-label="Advocate navigation"'],
    ['aria-label="ReVitalized Academy affiliate dashboard"', 'aria-label="ReVitalized Academy Advocate dashboard"'],
    ['>AFFILIATE OPERATIONS<', '>ADVOCATE OPERATIONS<'],
    ['aria-label="All affiliate pages"', 'aria-label="All Advocate pages"'],
    ['<strong>Affiliate Back Office</strong>', '<strong>Advocate Office</strong>'],
    ["live?'Affiliate':'Sample Affiliate'", "live?'Advocate':'Sample Advocate'"],
    ['class="role-pill">Affiliate<', 'class="role-pill">Advocate<'],
    ['aria-label="Open affiliate menu"', 'aria-label="Open Advocate menu"'],
    ["page.eyebrow||'Affiliate Back Office'", "page.eyebrow||'Advocate Office'"],
    ['aria-label="Quick affiliate pages"', 'aria-label="Quick Advocate pages"'],
    ['    root.innerHTML=`<div class="office-shell', [
      '    const dashboardControls=live&&options.dashboardControls;',
      '    const logo=`<img src="${LOGO}" alt="ReVitalized Academy">`;',
      '    const mobileLogo=dashboardControls?`<picture><source media="(max-width: 500px)" srcset="/assets/images/revitalized-icon-approved.png">${logo}</picture>`:logo;',
      '    root.innerHTML=`<div class="office-shell',
    ].join('\n')],
    ['<header class="office-topbar">', '<header class="office-topbar${dashboardControls?\' office-dashboard-header\':\'\'}">'],
    ['<img src="${LOGO}" alt="ReVitalized Academy"></a><span class="home-square">', '${mobileLogo}</a><span class="home-square">'],
    ['    doc.title=`${page.title}', [
      '    if(dashboardControls){',
      '      const signOut=root.querySelector(\'.topbar-actions [data-affiliate-action="sign-out"]\');',
      '      signOut.className=\'dashboard-sign-out\';',
      '      signOut.before(dashboardControls);',
      '    }',
      '    doc.title=`${page.title}',
    ].join('\n')],
  ]],
  ['portal/affiliate-office/live-office.mjs', [
    ['Affiliate reporting is unavailable.', 'Advocate reporting is unavailable.'],
    ['>Affiliate follow-up note<', '>Advocate follow-up note<'],
    ["panel('Affiliate notes',", "panel('Advocate notes',"],
    ["displayName: 'Affiliate'", "displayName: 'Advocate'"],
    ['onAccessLost, onSignOut, fetchImpl }) {', 'onAccessLost, onSignOut, dashboardControls, fetchImpl }) {'],
    ['        root: host,', '        root: host,\n        dashboardControls,'],
  ]],
]);

function applyAdvocateOfficeEdits(bytes, file) {
  let text = bytes.toString('utf8');
  for (const [before, after] of ADVOCATE_OFFICE_EDITS.get(file)) {
    const start = text.indexOf(before);
    if (start < 0 || start !== text.lastIndexOf(before)) {
      throw Error('Expected one locked Advocate Office marker in ' + file + ': ' + before);
    }
    text = text.replace(before, after);
  }
  return Buffer.from(text);
}

module.exports = { ADVOCATE_OFFICE_EDITS, applyAdvocateOfficeEdits };
