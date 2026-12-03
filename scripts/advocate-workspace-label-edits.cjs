'use strict';

// The repository versions of these modules also contain behavioral changes.
// Apply only the reviewed labels to the verified snapshot.
const ADVOCATE_LABEL_EDITS = new Map([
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
  ]],
  ['portal/affiliate-office/live-office.mjs', [
    ['Affiliate reporting is unavailable.', 'Advocate reporting is unavailable.'],
    ['>Affiliate follow-up note<', '>Advocate follow-up note<'],
    ["panel('Affiliate notes',", "panel('Advocate notes',"],
    ["displayName: 'Affiliate'", "displayName: 'Advocate'"],
  ]],
]);

function applyAdvocateLabelEdits(bytes, file) {
  let text = bytes.toString('utf8');
  for (const [before, after] of ADVOCATE_LABEL_EDITS.get(file)) {
    const start = text.indexOf(before);
    if (start < 0 || start !== text.lastIndexOf(before)) {
      throw Error('Expected one locked Advocate label marker in ' + file + ': ' + before);
    }
    text = text.replace(before, after);
  }
  return Buffer.from(text);
}

module.exports = { ADVOCATE_LABEL_EDITS, applyAdvocateLabelEdits };
