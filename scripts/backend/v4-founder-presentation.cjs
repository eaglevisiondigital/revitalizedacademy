'use strict';

// TEST server adapter only. No listener, public route, decision or release.
// Reading an existing draft always requires the exact private revision.
const {createHash} = require('node:crypto');
const {createFounderRuntime} = require('./v4-founder-runtime.cjs');
const {scoreNames: labels} = require('./v4-test-score-names.cjs');
const {extendedEvidence} = require('./v4-extended-evidence.cjs');
const {reviewTitle} = require('./v4-approved-writing.cjs');
const {regimen} = require('./v4-daily-plan.cjs');
const drivers = Object.entries(labels).filter(([key]) => key !== 'overall');
const html = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const each = (rows,fn) => rows.map(fn).join('');
const precision = value => String(value).length > 7 ? 'precise' : '';
const index = n => String(n + 1).padStart(2,'0');

const style = `
*{box-sizing:border-box}body{margin:0;background:#f7f7f2;color:#143c31;font:16px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
header{background:#103e32;color:white}header div,main{max-width:1040px;margin:auto;padding:20px 26px}header div,.line,summary{display:flex;align-items:center;justify-content:space-between;gap:12px}
header b{font:23px Georgia,serif}header span,small{font-size:13px;letter-spacing:.04em}main{padding-block:34px 64px}
h1,h2,h3,p{margin:0}h1,h2{font:normal 30px/1.15 Georgia,serif}h1{font-size:clamp(35px,5vw,51px);margin:14px 0}h2{margin:30px 0 14px}h3{font-size:17px}p,li{color:#334e46;margin:7px 0 15px}small{color:#50675d}
strong[role=status]{border-radius:6px;background:#fbe9c4;color:#67400c;font-size:14px;padding:5px 10px}
.overview,.pair{display:grid;grid-template-columns:1fr 1fr;align-items:center;gap:24px}
section,details{border:1px solid #cadbd1;background:white;border-radius:14px;padding:22px}
.overview{margin-top:24px}.overall{font:48px/1.1 Georgia,serif;font-variant-numeric:tabular-nums;margin:4px 0 16px}
.stage{padding-top:15px;border-top:1px solid #dbe6df}.stage strong{display:block;font-size:23px}svg{display:block;width:100%;max-width:320px;margin:auto}
figcaption{text-align:center;color:#50675d;font-size:13px}figure{margin:0}
ol{margin:0;padding-left:22px}li::marker{font-weight:bold;color:#287355}
details{padding:0;margin:9px 0}summary{cursor:pointer;list-style:none;padding:16px 20px;font-weight:600}
summary:hover,summary:focus-visible{background:#f2f8f3;border-radius:14px}summary:focus-visible{outline:3px solid #277653}
.overall.precise{font-size:23px}
summary::after{content:'+';font-size:22px;font-weight:400}details[open]>summary::after{content:'−'}
summary span{flex:1}summary b{font-variant-numeric:tabular-nums;color:#185940;max-width:40%;text-align:right}
.detail{padding:5px 22px 22px}.private{margin-top:30px;background:#edf4ee}.private h2{margin-top:0}
.private .pair{align-items:start;margin-top:18px}.review{border-top:1px solid #c5d9cb;padding-top:13px}
footer{margin-top:28px;font-size:14px;color:#50675d}.hold{max-width:620px;margin:30px auto}
@media(max-width:650px){.overview,.pair{grid-template-columns:1fr;gap:12px}main,header div{padding:16px}header b{font-size:18px}
header span,small{font-size:12px}.line{align-items:start;flex-direction:column}section{padding:16px}summary{padding:14px 12px;gap:8px}
summary.precise{display:grid;grid-template-columns:20px 1fr 15px;gap:0 8px}
summary.precise b{grid-area:2/2;max-width:none;text-align:left}summary.precise::after{grid-area:1/3/3}
.overall{font-size:40px}.detail{padding:2px 14px 15px}}
@media print{body{display:none}}
`;
const styleHash = createHash('sha256').update(style).digest('base64');
function response(status,content) {
  const body = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Founder review · TEST</title><style>${style}</style>
    <header><div><b>ReVitalized Academy</b><span>Founder review · TEST</span></div></header>
    <main>${content}</main></html>`;
  return new Response(body,{status,headers:{
    'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store, max-age=0',
    'Netlify-CDN-Cache-Control':'no-store','Referrer-Policy':'no-referrer','Vary':'Authorization, Origin',
    'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow, noarchive',
    'Cross-Origin-Resource-Policy':'same-origin',
    'Content-Security-Policy':"default-src 'none'; style-src 'sha256-" + styleHash +
      "'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  }});
}

function chart(scores) {
  const point = (i,r) => {
    const angle = 2 * Math.PI * i / drivers.length;
    return [136 + r * Math.sin(angle),136 - r * Math.cos(angle)].map(n => n.toFixed(2));
  };
  return `<figure><svg viewBox="0 0 272 272" role="img" aria-label="Driver scores from zero at the center to 100 at the edge. The numbered list below gives exact values.">
    ${each([26,52,78,104],r => `<circle cx="136" cy="136" r="${r}" fill="none" stroke="#c6d9cc"/>`)}
    ${each(drivers,(_,i) => {
      const [x,y] = point(i,124);
      return `<path d="M136 136 L${point(i,104).join(' ')}" stroke="#d3e2da"/>
        <text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" fill="#224d3c" font-size="12">${index(i)}</text>`;
    })}
    <polygon fill="#d0eadd" fill-opacity=".75" stroke="#176849" stroke-width="2"
      points="${drivers.map(([key],i) => point(i,scores.drivers[key].value*1.04).join(',')).join(' ')}"/>
    </svg><figcaption>12 Drivers · 0 to 100</figcaption></figure>`;
}
function schedule(daily) {
  if (!daily) return '';
  return `<h3>End goal</h3><p>${html(daily.endGoal)}</p>
    <h3>P.A.T.H.S. daily regimen</h3><ul>${each(Object.entries(regimen),([key,label]) =>
      `<li><strong>${label}</strong> · ${html(daily.regimen[key])}</li>`)}</ul>
    <h3>Daily tracker</h3><p>${html(daily.tracker)}</p>
    <h3>What to review with your coach</h3><ul>${each(drivers,([key,title]) =>
      `<li><strong>${html(title)}</strong> · ${html(daily.followups[key])}</li>`)}</ul>
    ${each(daily.blocks,block => `<h3>Days ${block.days[0].day}–${block.days.at(-1).day} · ${html(block.title)}</h3>
      <ol start="${block.days[0].day}">${each(block.days,row => `<li>${html(row.guidance)}</li>`)}</ol>`)}`;
}
function render({document:doc,coachingPlan:plan,revision}) {
  const {scores,healthStage,roadmap,presentation} = doc;
  const {directions} = extendedEvidence();
  if (plan.reviews.some(row => row.title !== reviewTitle(row.day))) throw Error('V4_INCOMPLETE');
  return `<div class="line"><strong role="status">Held for Founder review</strong>
    <small>Revision ${revision} · Assessment ${html(doc.sourceRevisions.assessment)} · Intake ${html(doc.sourceRevisions.intake)}</small></div>
    <h1>Vitality Roadmap</h1><p>${html(roadmap.summary)}</p>
    <section class="overview"><div><small>Overall score</small>
      <div class="overall ${precision(scores.overall.value)}"><span data-score="overall">${scores.overall.value}</span><small> / 100</small></div>
      <div class="stage"><small>Health stage</small><strong>${html(healthStage.stage)}</strong>
      <p>${html(healthStage.context)}</p><small>${html(healthStage.priorities.join(' · '))}</small></div></div>
      ${chart(scores)}</section>
    <h2>Strengths</h2>${each(presentation.strengths,row => `<p>${html(row.text)}</p>`)}
    <h2>${html(directions.priorityTitle)}</h2><ol>${each(presentation.priorities,row =>
      `<li><strong>${html(labels[row.driver])}</strong><p>${html(row.reason)}</p></li>` )}</ol>
    <h2>All 12 Drivers</h2>
    ${each(drivers,([key,title],i) => {
      const row = roadmap.drivers[key].sections;
      return `<details><summary class="${precision(scores.drivers[key].value)}"><small>${index(i)}</small><span>${html(title)}</span><b data-score="${key}">${scores.drivers[key].value}</b></summary>
        <div class="detail"><h3>What your answers suggest</h3><p>${html(row.whatYourAnswersSuggest)}</p>
        <h3>Why this matters</h3><p>${html(row.whyThisMatters)}</p>
        <h3>Recommended next steps</h3><ol>${each(row.recommendedNextSteps,x => `<li>${html(x)}</li>`)}</ol></div></details>`;
    })}
    <section class="private"><h2>Private coaching plan</h2><div class="pair">
      ${each(plan.phases,row => `<div><h3>Days ${row.from}–${row.through} · ${html(row.title)}</h3><p>${html(row.guidance)}</p></div>`)}
    </div>${schedule(plan.daily)}<div class="pair">
      ${each(plan.reviews,row => `<div class="review"><h3>Day ${row.day} · ${html(row.title)}</h3><p>${html(row.guidance)}</p></div>`)}
    </div></section>
    <footer>Private TEST draft. Member access, delivery and exports are locked.</footer>`;
}

async function requestBody(request) {
  if (!request.body || Number(request.headers.get('content-length')) > 512) return null;
  const reader = request.body.getReader();
  let bytes = Buffer.alloc(0);
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    if (bytes.length + value.length > 512) { await reader.cancel(); return null; }
    bytes = Buffer.concat([bytes,value]);
  }
  const raw = new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  const body = JSON.parse(raw);
  if (body?.action === 'inbox' && Object.keys(body).length === 1 &&
      (raw.match(/"\s*:/g) || []).length === 1) return body;
  const keys = body?.action === 'generate' ? ['action','reportId'] :
    body?.action === 'read' ? ['action','reportId','revision','documentHash'] : [];
  if (!keys.length || Object.keys(body).length !== keys.length ||
      !keys.every(k => Object.hasOwn(body,k)) || (raw.match(/"\s*:/g) || []).length !== keys.length ||
      typeof body.reportId !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(body.reportId)) return null;
  if (body.action === 'read' && (!Number.isSafeInteger(body.revision) || body.revision < 1 ||
      typeof body.documentHash !== 'string' || !/^[a-f0-9]{64}$/.test(body.documentHash))) return null;
  return body;
}

function createFounderPresentation({origin,...options}) {
  if (options.mode !== 'TEST' || typeof origin !== 'string' ||
      !/^(http:\/\/127\.0\.0\.1:[1-9]\d{0,4}|https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app)$/.test(origin) ||
      new URL(origin).origin !== origin) throw Error('V4_FOUNDER_DENIED');
  const runtime = createFounderRuntime(options);
  return async request => {
    const deny = () => response(403,'<h1>Review unavailable</h1>');
    try {
      const bearer = request.headers.get('authorization') || '';
      if (request.method !== 'POST' || request.url !== origin + '/founder-review/v4' ||
          request.headers.get('origin') !== origin || !/^Bearer [\w.-]{1,8192}$/.test(bearer) ||
          !/^application\/json(?:;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') || '')) return deny();
      const body = await requestBody(request);
      if (!body) return deny();
      const session = bearer.slice(7);
      if (body.action === 'inbox') {
        const reports = await runtime.inbox(session);
        return response(200,reports.length
          ? each(reports,report => '<article>' + render(report) + '</article>')
          : '<h1>Founder review</h1><p>No staged reports.</p>');
      }
      const key = body.action === 'generate' ? await runtime.generate({session,reportId:body.reportId}) :
        {reportId:body.reportId,revision:body.revision,documentHash:body.documentHash};
      return response(200,render(await runtime.read({session,...key})));
    } catch (error) {
      if (/^V4_(CALIBRATION(_SOURCE|_EVIDENCE)?_UNAVAILABLE|CORRECTIONS_UNRESOLVED|STAGE_UNRESOLVED|SCORES_INCOMPLETE|OPENAI_[A-Z_]+|WRITING_[A-Z_]+|MEMBER_[A-Z_]+|INTAKE_INVALID|ASSESSMENT_INVALID|INCOMPLETE)$/.test(error?.message)) {
        return response(409,'<section class="hold"><strong role="status">Roadmap on hold</strong><h1>Review pending</h1><p>The evidence, scoring or generation checks are incomplete. No report is available for this request.</p><small>Member access and delivery remain locked.</small></section>');
      }
      return deny();
    }
  };
}
module.exports = {createFounderPresentation};
