'use strict';

// Insert inside the existing access gate. Session checks, login, and denied
// states stay visible as before. The browser can fetch the image during auth.
function applyDashboardSplash(html) {
  const gates = [
    '<section id="portal-view" class="portal-view office-shell hidden">',
    '<div class="member-home" id="client-workspace" hidden>',
  ];
  const matches = gates.filter(gate => html.includes(gate));
  if (matches.length !== 1 || html.split(matches[0]).length !== 2 ||
      html.split('</head>').length !== 2 || html.includes('dashboard-splash')) {
    throw Error('Review the dashboard access gate before applying the splash');
  }
  const gate = matches[0];
  return html
    .replace('</head>', '  <link rel="stylesheet" href="/css/dashboard-splash.css?v=1">\n</head>')
    .replace(gate, gate + `
      <div class="rva-dashboard-splash" aria-hidden="true">
        <img src="/assets/images/revitalized-logo-light-approved.png" alt="" width="0" height="0">
      </div>`);
}

module.exports = { applyDashboardSplash };
