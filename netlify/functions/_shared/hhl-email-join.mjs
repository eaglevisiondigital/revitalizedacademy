// Fragments stay out of HTTP logs. GET and prefetch alone never mark anyone present.
import {createHash} from 'node:crypto';

const tokenPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\.[0-9a-f]{64}$/;
export const isJoinToken = token => typeof token === 'string' && tokenPattern.test(token);

export function joinPage() {
  const script = `
    const token = location.hash.slice(1);
    history.replaceState(null, '', location.pathname);
    const button = document.getElementById('join'), status = document.getElementById('status');
    if (!token) {
      status.textContent = 'Use the private link in your latest registration email.';
      button.disabled = true;
    }
    button.onclick = async () => {
      button.disabled = true;
      status.textContent = 'Checking your registration…';
      try {
        const response = await fetch(location.pathname, {method:'POST', cache:'no-store',
          headers:{'Content-Type':'application/json'}, body:JSON.stringify({token})});
        const data = await response.json();
        if (response.ok && data.preview === true) {
          status.textContent = 'Checked in from your email link. The test preview stops before opening Zoom.';
          button.hidden = true;
          return;
        }
        if (!response.ok || !data.join_url) throw Error();
        location.replace(data.join_url);
      } catch {
        status.textContent = 'Check-in is unavailable. Use the latest email link within 30 minutes of the start time.';
        button.disabled = false;
      }
    };`;
  const digest = createHash('sha256').update(script).digest('base64');
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Join Health &amp; Hope Live</title>
    <style>
      @font-face{font-family:"Noto Sans";src:url(/assets/fonts/noto-sans/noto-sans-latin-wght-normal.woff2) format("woff2");font-weight:100 900}
      body{margin:0;display:grid;place-content:center;min-height:100svh;background:linear-gradient(145deg,#073D27,#0B5136);font:1rem/1.6 "Noto Sans",sans-serif;color:#073D27}
      main{max-width:28rem;padding:2rem;margin:1rem;background:#FCFBF5;border-radius:1.25rem;box-shadow:0 .2rem 0 #C9A24B}
      img{width:9rem}h1{line-height:1.2}button{font:inherit;font-weight:700;color:#FCFBF5;background:#073D27;padding:.65rem 1.25rem;border:none;border-radius:2rem;cursor:pointer}
      button:disabled{opacity:.7}
    </style></head><body><main>
    <img src="/assets/images/revitalized-logo-dark-approved-v69.png" alt="ReVitalized Academy">
    <h1>Health &amp; Hope Live</h1>
    <p id="status" role="status">Use this private link to check in and join Zoom. Check-in opens 30 minutes before the session and closes when it ends.</p>
    <button id="join">Check in and join Zoom</button>
    </main><script>${script}</script></body></html>`, {headers:{
      'Content-Type':'text/html; charset=utf-8', 'Cache-Control':'private, no-store',
      'Referrer-Policy':'no-referrer', 'X-Robots-Tag':'noindex', 'X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':`default-src 'none'; base-uri 'none'; frame-ancestors 'none'; script-src 'sha256-${digest}'; connect-src 'self'; img-src 'self'; font-src 'self'; style-src 'unsafe-inline'`,
    }});
}
