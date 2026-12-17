'use strict';
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');
const { render, bunnyEmbed, youtubeEmbed, requestPlayback } = require('../member/courses/lesson/player.js');
const media = '00000000-0000-4000-8000-000000000123';
const origin = 'https://iframe.mediadelivery.net';
const expires = Math.floor(Date.now()/1000)+600;
const signed = origin + '/embed/838059/'+media+'?token='+'a'.repeat(64)+'&expires='+expires;
const tick = () => new Promise(resolve => setImmediate(resolve));

test('course recordings use the Academy library for complete IDs only and retain YouTube', () => {
  assert.equal(bunnyEmbed(media,signed), signed+'&autoplay=false&preload=true');
  for(const url of [undefined,signed.replace('838059','999999'),signed.replace(media,media.replace('123','999')),
    signed.replace(origin,origin+'.evil.invalid'),signed.replace('https://','http://'),
    signed.replace(String(expires),'1000000000'), signed.split('?')[0], signed.replace('token=', 'token=no')]) {
    assert.equal(bunnyEmbed(media,url),null);
  }
  for (const input of [null, '', media+'/child', 'https://bad.invalid/'+media, media+'?v=x', '../'+media]) {
    assert.equal(bunnyEmbed(input, signed), null);
  }
  assert.match(youtubeEmbed('https://youtu.be/G2g3MhR7z2w'), /^https:\/\/www\.youtube-nocookie\.com\/embed\//);
  assert.equal(youtubeEmbed('https://youtube.com.bad.invalid/watch?v=G2g3MhR7z2w'),null);
});

function lesson(t, savePlayback) {
  const {window} = new JSDOM('<main></main>', { url:'https://example.invalid/' });
  t.after(() => window.close());
  const main = window.document.querySelector('main');
  const stop = render(main, { media_url:media, playback_seconds:42, lesson_title:'Training',
    content_html:'<p>Teaching</p><script>unsafe()</script><iframe src="https://other.invalid"></iframe>'
  }, { signedPlayback:signed, savePlayback });
  const frame = main.querySelector('iframe');
  assert.equal(main.querySelectorAll('iframe').length,1);
  assert.equal(main.querySelectorAll('script').length,0);
  const commands = [];
  const sender = frame.contentWindow;
  sender.postMessage = (message,target) => {
    assert.equal(target,origin);
    commands.push(JSON.parse(message));
  };
  function send(event,value,overrides) {
    window.dispatchEvent(new window.MessageEvent('message',{
      source:sender, origin, data:JSON.stringify({context:'player.js',event,value}), ...overrides,
    }));
  }
  return { main, frame, commands, send, stop };
}

test('resume sends a seek only after the expected frame and origin signal readiness', async t => {
  const saves = [];
  const { main, frame, commands, send, stop } = lesson(t, seconds => saves.push(seconds));
  assert.equal(new URL(frame.src).searchParams.get('t'),'42');
  assert.equal(main.querySelector('.rva-course-position').textContent,'Saved position 0:42');
  send('ready',null,{source:null});
  send('ready',null,{origin:'https://other.invalid'});
  send('ready',null,{data:'{invalid'});
  assert.equal(commands.length,0);
  send('ready');
  send('ready');
  assert.deepEqual(commands.filter(c=>c.method==='setCurrentTime').map(c=>c.value),[42]);
  send('timeupdate',{seconds:0});
  send('pause');
  send('play');
  for (const seconds of [-2,null,'7',2147483648]) send('timeupdate',{seconds});
  send('timeupdate',{seconds:12},{origin:'https://other.invalid'});
  send('pause');
  await tick();
  assert.deepEqual(saves,[]);
  send('play');
  send('timeupdate',{seconds:47.9});
  send('pause');
  await tick();
  stop(true);
  send('play');
  send('timeupdate',{seconds:54});
  send('pause');
  await tick();
  assert.deepEqual(saves,[47]);
});

test('a pending save cannot overtake a deliberate rewind and failures retry on pause', async t => {
  let release;
  const saves = [];
  const { main, send, stop } = lesson(t, seconds => {
    saves.push(seconds);
    if (saves.length===1) return new Promise(resolve=>{release=resolve;});
    if (saves.length===2) throw new Error('Synthetic network failure');
  });
  send('ready');
  for (const seconds of [48,66,30]) {
    send('play');
    send('timeupdate',{seconds});
    send('pause');
  }
  assert.deepEqual(saves,[48]);
  release();
  await tick();
  assert.deepEqual(saves,[48,30]);
  assert.match(main.querySelector('[role=status]').textContent,/could not be saved/);
  send('play');
  send('pause');
  await tick();
  assert.deepEqual(saves,[48,30,30]);
  assert.equal(main.querySelector('[role=status]').textContent,'');
  stop(false);
});

test('missing signature keeps the written material but offers no unsigned recording', t => {
  const {window} = new JSDOM('<main></main>', {url:'https://example.invalid/'});
  t.after(()=>window.close());
  const main = window.document.querySelector('main');
  for (const media_url of [media, signed, 'https://vz-f19810ae-101.b-cdn.net/'+media+'/playlist.m3u8']) {
    render(main, {media_url, written_content:'Lesson text'});
    assert.equal(main.querySelector('iframe,a'),null);
    assert.match(main.querySelector('[role=status]').textContent,/temporarily unavailable/);
    assert.match(main.textContent,/Lesson text/);
  }
});

test('member session goes only to the same-origin TEST signer and never contains a supplied media ID', async () => {
  let requests = 0;
  const env={projectRef:'ferlxtisjxdvkjkgkqiy', paymentMode:'synthetic'};
  const window = {RVA_ENV:env, async fetch(url,opts) {
    requests++;
    assert.equal(url,'/.netlify/functions/course-playback');
    assert.equal(opts.headers.Authorization,'Bearer session-token');
    assert.equal(opts.mode,'same-origin');
    assert.equal(opts.redirect,'error');
    assert.deepEqual(JSON.parse(opts.body), {enrollment:'e',lesson:'l'});
    return Response.json({url:signed});
  }};
  const client = {auth:{getSession:async()=>({data:{session:{access_token:'session-token'}}})}};
  assert.equal(await requestPlayback(window,client,'e','l',()=>true),signed);
  assert.equal(await requestPlayback(window,client,'e','l',()=>false),null);
  env.projectRef='voalfpxiyznnqfcqcymd';
  assert.equal(await requestPlayback(window,client,'e','l',()=>true),null);
  assert.equal(requests,1);
});
