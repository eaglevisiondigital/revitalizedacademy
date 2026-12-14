'use strict';

// Patch the locked site's existing MK4 application, preserving its normal
// member path and the stand-alone coach selector.
module.exports = function overlayIntakeLink(filePath, source) {
  if (filePath === 'portal/index.html') {
    const marker = /^  <script defer src="portal-coaching\.js\?v=[^"]+"><\/script>$/gm;
    if (source.match(marker)?.length !== 1 || source.includes('portal-intake.js')) {
      throw Error('Review changed portal coaching entry');
    }
    return source.replace(marker, '$&\n  <script defer src="/portal/portal-intake.js?v=1"></script>');
  }
  if (filePath !== 'member/intake/intake.js') throw Error('Unexpected intake overlay path');
  const marker = "    if(!coach) return show(root,null);\n    const clients = await rpc('clients');";
  if (source.split(marker).length !== 2) throw Error('Review changed MK4 coach entry');
  return source.replace(marker, `    if(!coach) return show(root,null);
    if(location.hash) {
      const match = /^#contact=([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/i.exec(location.hash);
      if(!match) throw Error('Invalid intake target');
      document.querySelector('h1').textContent = 'Client intake';
      return show(root,match[1]);
    }
    const clients = await rpc('clients');`);
};
