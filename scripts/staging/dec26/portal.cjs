'use strict';

// Extend the member preview in its private staging directory. Keep the normal
// staff auth gates and remove scripts that the isolated build does not ship.
const path = require('node:path');
const assert = require('node:assert/strict');
const production = require('../../../config/production.json');
const manifest = require('../../../config/public-files.json');
const branch = 'codex/rva-dec26-20261226';

function selected(env) {
  return env.CONTEXT === 'deploy-preview' && [env.HEAD,env.BRANCH].includes(branch);
}

function attach({config,read,write,dist}) {
  assert.equal(config.supabaseUrl,'https://ferlxtisjxdvkjkgkqiy.supabase.co');
  assert.equal(config.environment,'staging');
  assert.equal(config.paymentMode,'synthetic');
  assert.notEqual(config.supabaseKey,production.supabaseKey);
  const assets = new Set(['js/supabase.min.js','runtime-config.js','js/environment.js',
    'css/review-standard.css','css/platform-finish.css','js/foundations-pricing.js',
    'member/navigation/local-day.js','assets/images/revitalized-icon-approved.png']);
  for(const file of manifest){
    if(!/^portal\/(?:[\w-]+\.(?:css|js)|affiliate-office\/[\w-]+\.(?:css|mjs))$/.test(file))continue;
    if(/^portal\/portal-(?:invoices|payment-requests|coaching-membership)\.js$/.test(file))continue;
    let data=read(file);
    if(['portal/portal.js','portal/portal-mfa.js'].includes(file)){
      data=data.toString().replace(/const productionOrigins\s*=\s*\[[^\]]+\];/,'const productionOrigins = [];')
        .replaceAll(production.supabaseUrl,config.supabaseUrl)
        .replaceAll(production.supabaseKey,config.supabaseKey)
        .replaceAll(production.appOrigin,config.appOrigin);
    }
    write(file,data);
    assets.add(file);
  }
  const page=read('portal/index.html').toString()
    .replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js','/js/supabase.min.js')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>|<link\b[^>]*>/gi,tag=>{
      const url=tag.match(/\b(?:src|href)="([^"]+)"/)?.[1];
      if(!url)return '';
      const {origin,pathname}=new URL(url,config.appOrigin+'/portal/');
      return origin===config.appOrigin && assets.has(pathname.slice(1)) ? tag : '';
    });
  for(const required of ['supabase.min.js','portal.js','portal-team-calendar.js','portal-coaching.js',
      'portal-health-mission.js','portal-vitality-assessments.js','platform-finish.css'])assert(page.includes(required),required);
  write('portal/index.html',page);
  require('../founder-queue/attach.cjs')(path.resolve(dist));
}

module.exports={selected,attach};
