// Export the website invitation and video poster with the same graphic as the site.
// Run with Node and Playwright from the repository root.
'use strict';
const fs = require('node:fs');
const { chromium } = require('playwright');
function image(name, type = 'png') {
  const bytes = fs.readFileSync('assets/images/' + name);
  return 'data:image/' + type + ';base64,' + bytes.toString('base64');
}
const matrix = image('longevity-matrix-mk11.svg', 'svg+xml');
const logo = image('revitalized-logo-dark-approved-v69.png');
const layout = `
<style>
  body { margin:0; height:100vh; color:#fff7e9; font:38px/1.44 Arial,sans-serif;
    background:radial-gradient(ellipse at 90% 50%,#18704f 0%,#084431 43%,#002d22 87%); }
  header { display:grid; place-items:center; height:227px; background:#fff6e9; border-bottom:4px solid #eac17e;
    border-radius:0 0 52% 52% / 0 0 24% 24%; }
  header img { width:640px }
  .wheel { position:absolute; width:640px; right:41px; top:289px; border-radius:50%;
    outline:3px solid #f0c677; outline-offset:8px; box-shadow:0 26px 45px #001f1680; }
  main { position:absolute; left:55px; top:339px; width:515px; }
  small { display:inline-block; font-size:25px; font-weight:700; color:#f8cf8b; letter-spacing:1.5px;
    border-bottom:3px solid; padding-bottom:12px; }
  h1 { font: bold 112px/.96 Georgia,serif; margin:38px 0; letter-spacing:-4px; }
  em { font-family:Georgia,serif; color:#ffd897 }
  figure { position:absolute; width:640px; right:41px; top:960px; text-align:center; margin:0; }
  footer { position:absolute; bottom:56px; left:55px; right:55px; text-align:center; font-size:69px;
    font-weight:700; padding:22px; background:linear-gradient(165deg,#efb755,#ffdda0,#efb755); color:#082d22;
    border-radius:26px; border:3px solid #fff0b1; box-shadow:0 18px 35px #001f16aa; }
  .video .wheel { width:770px; top:65px; right:74px; }
  .video main { width:700px; top:77px; left:98px; }
  .video main img { width:555px; }
  .video h1 { font-size:122px; margin:36px 0 50px; }
  .video b { display:inline-flex; align-items:center; padding:20px 44px 20px 30px;
    background:#fff6e9; border-radius:70px; color:#063a2a; font-size:44px; }
  .video b::before { content:''; display:block; width:0; height:0; border-block:19px solid transparent;
    border-left:32px solid #0e694e; margin:0 20px 0 10px; }
</style>`;
(async () => {
  const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
  try {
    const page = await browser.newPage();
    async function render(width, height, markup, path) {
      await page.setViewportSize({width,height});
      await page.setContent('<!doctype html>' + layout + markup + '<img class="wheel" src="' + matrix + '">');
      await page.evaluate(() => Promise.all([...document.images].map(img => img.decode())));
      await page.screenshot({path});
    }
    await render(1254, 1254, `
      <header><img src="${logo}"></header>
      <main><small>DISCOVER REVITALIZED ACADEMY</small>
        <h1>A healthier<br>way<br>forward.</h1>
        Personalized coaching.<br>Practical guidance.<br>A clearer place to begin.
      </main>
      <figure><em>Longevity Matrix</em></figure>
      <footer>Click Here to Learn More</footer>`, 'assets/social-share/website.png');
    await render(1600, 900, `
      <body class="video"><main>
        <img src="${image('revitalized-logo-light-approved.png')}">
        <h1>The<br><em>Longevity</em><br>Matrix</h1>
        <b>Watch the overview</b>
      </main>`, 'assets/images/video-thumb-longevity-matrix-mk11.png');
  } finally {
    await browser.close();
  }
})();
