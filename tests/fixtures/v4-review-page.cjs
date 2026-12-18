'use strict';

// Synthetic preview, rendered from the server's verified private draft. No
// scripts, storage, live routes, third-party fonts or client-side calculation.
const {drivers} = require('../../js/vitality-roadmap-b4-coverage.js');
const labels = Object.fromEntries(drivers);
const escape = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const render = (rows, fn) => rows.map(fn).join('');
const size = row => String(row.value).length>6 ? 'long' : '';
const refs = row => `<details><summary>Score sources (${row.calibrationRefs.length})</summary>
  ${render(row.calibrationRefs, ref => `<code>${escape(ref)}</code>`)}</details>`;
const evidence = item => `<small>Evidence · ${escape(item.evidenceRefs.join(', '))}</small>`;
const styles = `
*{box-sizing:border-box}
body{margin:0;color:#193f35;background:#f6f6ef;font:16px/1.5 system-ui,sans-serif;overflow-wrap:anywhere}
header{background:#073d27;color:white}
nav,main{max-width:1080px;margin:auto;padding:0 24px}
nav,.bar,.actions,.title,.scores a{display:flex;align-items:center;gap:12px;justify-content:space-between}
nav{padding-block:15px}
nav strong{letter-spacing:.015em}nav span{color:#d8eadc}
h1,h2,h3,p{margin:0}
h1,h2{font-family:Georgia,serif;font-weight:400;line-height:1.15}
h1{font-size:clamp(34px,4vw,47px);margin:9px 0 12px}
h2{font-size:29px;margin:28px 0 14px}
h3{font-size:18px}
p,li{color:#345247}
small,summary{color:#4a675c;font-size:14px}
a,summary{color:#0d624b;text-underline-offset:3px}
button,summary{cursor:pointer}
main{padding-block:24px 60px}
.bar,article,section{background:white;border:1px solid #d4ded9;border-radius:16px;padding:20px;margin:12px 0}
.bar{background:#fbefd8;border-color:#e7d3ad;margin:0 0 25px}
.ready{background:#deeedf;border-color:#bfd9bf}
.bar p{font-size:14px}
.actions{flex:none}
button{padding:10px 20px;font:inherit;font-weight:600;border-radius:9px;border:1px solid #073d27;color:#073d27;background:white}
button:last-child{background:#073d27;color:white}
button:hover{box-shadow:0 0 0 3px #94bda5}
button:disabled{opacity:.55;cursor:default}
.top{display:grid;grid-template-columns:1fr 2fr;gap:16px}
.top section{margin:16px 0 0}
.top strong{display:block;font-size:28px;line-height:1.2;padding:5px 0}
.top b{font-size:39px}
.scores{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.scores a{background:white;border:1px solid #d4ded9;border-radius:9px;padding:11px 14px;text-decoration:none;font-size:15px}
.scores a:hover{border-color:#0d624b;text-decoration:underline}
.scores b,.title b{font-size:20px;color:#073d27;white-space:nowrap}
.scores b.long,.title b.long{font-size:14px;font-variant-numeric:tabular-nums}
code{display:block;font:13px/1.5 monospace;overflow-wrap:anywhere}
details,article p,section p,ol,li,section h3{margin:9px 0}
#source{margin-top:24px}
@media(max-width:820px){.scores{grid-template-columns:repeat(2,1fr)}.bar{align-items:flex-start;flex-direction:column}}
@media(max-width:600px){main,nav{padding-inline:15px}.scores,.top{grid-template-columns:1fr}.top{gap:0}.actions button{padding:9px 12px}.bar,article,section{padding:15px}nav{font-size:14px}}
`;

function page({draft, decision, approvalSatisfied, canDecide}, name, token) {
  const {document: doc, coachingPlan: plan} = draft;
  const {healthStage: stage, scores, presentation, roadmap} = doc;
  const status = {pending:'Awaiting review',hold:'On hold',approve:'Approved'}[decision];
  return `<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Founder review · Synthetic preview</title><style>${styles}</style>
    <header id="start"><nav><strong>Founder review</strong><span>${escape(name)} · Test account</span></nav></header>
    <main>
      <form method="post" class="bar ${approvalSatisfied?'ready':''}">
        <div><strong role="status">${status} · Member release ${approvalSatisfied?'eligible':'locked'}</strong>
        <p>Members cannot see this draft. Approval sends nothing.</p></div>
        <div class="actions"><input type="hidden" name="view" value="${escape(token)}">
          <button name="decision" value="hold" ${!canDecide||decision==='hold'?'disabled':''}>Hold</button>
          <button name="decision" value="approve" ${!canDecide||approvalSatisfied?'disabled':''}>Approve revision ${draft.revision}</button>
        </div>
      </form>
      <small>SYNTHETIC PREVIEW · B2.1 COGNITIVE TEST CASE · REVISION ${draft.revision}</small>
      <h1>Vitality Report</h1>
      <p>${escape(roadmap.summary)}</p>
      <div class="top"><section><small>Overall score</small><strong data-score="overall"><b>${scores.overall.value}</b> / 100</strong>
        ${refs(scores.overall)}</section>
        <section><small>Health stage</small><strong>${escape(stage.stage)}</strong><p>${escape(stage.context)}</p>
        <small>${escape(stage.priorities.join(' · '))}</small></section>
      </div>
      <h2>Driver scores</h2><div class="scores">${render(drivers, ([key,title]) =>
        `<a href="#${key}">${title}<b class="${size(scores.drivers[key])}">${scores.drivers[key].value}</b></a>`)}</div>
      <h2>Strengths</h2>${render(presentation.strengths, item => `<p>${escape(item.text)}</p>${evidence(item)}`)}
      <h2>Priorities</h2><ol>${render(presentation.priorities, item =>
        `<li><b>${labels[item.driver]}</b><p>${escape(item.reason)}</p>${evidence(item)}</li>`)}</ol>
      <h2>Driver details</h2>
      ${render(drivers, ([key,title]) => {
        const {whatYourAnswersSuggest,whyThisMatters,recommendedNextSteps} = roadmap.drivers[key].sections;
        return `<article id="${key}"><div class="title"><h3>${title}</h3>
          <b class="${size(scores.drivers[key])}" data-score="${key}">${scores.drivers[key].value}</b></div>
          <p><strong>What your answers suggest</strong><br>${escape(whatYourAnswersSuggest)}</p>
          <p><strong>Why this matters</strong><br>${escape(whyThisMatters)}</p>
          <strong>Recommended next steps</strong>
          <ol>${render(recommendedNextSteps, text => `<li>${escape(text)}</li>`)}</ol>
          ${refs(scores.drivers[key])}<a href="#start">Back to review</a></article>`;
      })}
      <h2>Private coaching plan</h2><section id="plan">
        ${render(plan.phases, phase => `<h3>Days ${phase.from}–${phase.through} · ${escape(phase.title)}</h3><p>${escape(phase.guidance)}</p>`)}
        ${render(plan.reviews, review => `<h3>Day ${review.day} · ${escape(review.title)}</h3><p>${escape(review.guidance)}</p>`)}
      </section>
      <details id="source"><summary>Version and source details</summary>
        <p>${escape(stage.source)}</p>
        <p>Assessment revision ${escape(doc.sourceRevisions.assessment)} · Intake revision ${escape(doc.sourceRevisions.intake)}</p>
        <p>${escape(doc.calibrationRef.version)}</p><code>${escape(doc.calibrationRef.digest)}</code>
        <p>Report SHA-256</p><code>${escape(draft.documentHash)}</code>
      </details><a href="#start">Back to review</a>
    </main></html>`;
}

module.exports = {page};
