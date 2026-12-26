'use strict';
// Exercise the deployed Community UI. Like community-wins-browser.cjs, this
// substitutes a fixture client for Supabase. No hosted account or write is used.
const assert = require('node:assert/strict');
const { join } = require('node:path');

function simulatedMember() {
  const id = n => '10000000-0000-4000-a000-' + String(n).padStart(12, '0');
  const person = id(2);
  const space = {space_id:id(1), name:'Walking group', space_type:'community',
    membership_role:'member', membership_status:'active', posting_mode:'members'};
  const comments = [];
  const post = {id:id(3), post_id:id(3), author_name:'Sam', author_user_id:id(4),
    space_id:space.space_id, space_name:space.name, post_type:'discussion',
    body:'Would anyone like to walk together on Saturday morning?',
    created_at:new Date(Date.now()-3600000).toISOString(), reaction_count:3, comment_count:0};
  const portrait = person + '/' + id(5) + '.jpg';
  const supabaseUrl = window.RVA_ENV.supabaseUrl;
  function from(table) {
    const sets = {
      my_community_spaces:[space], my_community_feed:[post], community_posts:[post],
      community_comments:comments, my_community_comments:comments, community_reactions:[],
      client_access:[{user_id:person, contact_id:id(22), status:'active'}],
    };
    let result = sets[table] || [], single = false;
    const chain = {
      select() { return chain; },
      order() { return chain; },
      eq(k,v) { result=result.filter(row=>row[k]===v); return chain; },
      neq(k,v) { result=result.filter(row=>row[k]!==v); return chain; },
      in(k,values) { result=result.filter(row=>values.includes(row[k])); return chain; },
      limit(n) { result=result.slice(0,n); return chain; },
      maybeSingle() { single=true; return chain; },
      upsert(entry) {
        if (table!=='community_comments' || entry.post_id!==post.post_id ||
            entry.author_user_id!==person || entry.author_name || entry.status!=='published') {
          throw Error('Unexpected simulated comment');
        }
        comments.unshift({...entry, author_name:'Casey', created_at:new Date().toISOString()});
        return chain;
      },
      then(resolve) { resolve({data:single ? result[0] : result, count:result.length, error:null}); },
    };
    return chain;
  }
  const user = {id:person};
  const client = {
    from, supabaseUrl,
    auth:{
      getUser:async()=>({data:{user}}),
      getSession:async()=>({data:{session:{user,access_token:'simulated'}}}),
      onAuthStateChange:()=>{},
    },
    async rpc(name, args) {
      if (name==='member_paid_access_allowed') return {data:true};
      if (name==='get_visible_member_profile_photos' && args.p_user_ids.includes(person)) {
        return {data:[{user_id:person,object_path:portrait}]};
      }
      return {data:[]};
    },
    storage:{from:bucket=>({
      async createSignedUrls(paths, seconds) {
        if (bucket!=='member-profile-photos' || seconds!==300 || paths[0]!==portrait) {
          throw Error('Unexpected simulated portrait');
        }
        return {data:[{path:portrait, signedUrl:supabaseUrl+'/storage/v1/object/sign/'+bucket+'/'+portrait+'?token=simulated'}]};
      },
    })},
  };
  window.supabase = {createClient:()=>client};
}

module.exports = async function ({browser,origin,out}) {
  const page = await browser.newPage({viewport:{width:390,height:900}, locale:'en-US', serviceWorkers:'block'});
  try {
    const preview = new URL(origin).origin;
    const avatar = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">' +
      '<rect width="120" height="120" fill="#b8dcbd"/><circle cx="60" cy="51" r="32" fill="#593725"/>' +
      '<path d="M12 120Q16 80 60 80Q104 80 108 120" fill="#134b3d"/><circle cx="60" cy="56" r="24" fill="#f3b98d"/>' +
      '<path d="M35 53Q34 23 61 26Q85 30 85 52Q65 49 59 37Q51 48 35 53" fill="#593725"/>' +
      '<circle cx="51" cy="55" r="2.5"/><circle cx="69" cy="55" r="2.5"/>' +
      '<path d="M52 65Q60 73 68 65" stroke="#763c30" fill="none" stroke-width="3"/></svg>';
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin===preview && url.pathname==='/js/supabase.min.js') {
        return route.fulfill({contentType:'application/javascript',body:'('+simulatedMember.toString()+')();'});
      }
      if (url.origin==='https://ferlxtisjxdvkjkgkqiy.supabase.co' &&
          url.pathname.startsWith('/storage/v1/object/sign/member-profile-photos/') && url.search==='?token=simulated') {
        return route.fulfill({contentType:'image/svg+xml', body:avatar});
      }
      if (url.origin!==preview || !['GET','HEAD'].includes(route.request().method())) return route.abort();
      return route.continue();
    });
    const response = await page.goto(preview+'/member/community/');
    assert.equal(response.status(),200);
    const post = page.locator('article').filter({hasText:'walk together on Saturday morning'});
    await post.getByRole('button',{name:/Comments/}).click();
    await post.getByText('No comments yet.').waitFor();
    const message = 'I can join at eight. See you by the library!';
    await post.getByLabel('Your comment').fill(message);
    await post.getByRole('button',{name:'Post comment'}).click();
    await post.getByText('Comment posted.',{exact:true}).waitFor();
    const comment = post.locator('.community-comment-list li').filter({hasText:message});
    const heading = comment.locator('.community-comment-byline');
    assert.equal(await heading.locator('strong').textContent(),'Casey');
    const image = heading.locator('img');
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(photo=>photo.decode());
    assert(await image.evaluate(photo=>photo.naturalWidth===120 && photo.complete));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await page.screenshot({path:join(out,'simulated-c4-comment.png'),animations:'disabled'});
  } finally {
    await page.close();
  }
};
