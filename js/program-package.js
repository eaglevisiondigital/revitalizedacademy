// Update the published cards and the enrollment comparison without changing their offers.
(() => {
  'use strict';
  const env = window.RVA_ENV;
  if (!env?.supabaseUrl || !env.supabaseKey) return;

  function updateCard(card, {description, inclusions}) {
    // Null preserves each page's original copy. Empty values explicitly remove it.
    const best = card.querySelector('.ra85-best, .ra93-program-best');
    if (best && typeof description === 'string') {
      if (!description.trim()) best.remove();
      else {
        best.replaceChildren(best.querySelector('strong'), ' ' + description);
        best.style.overflowWrap = 'anywhere';
        best.style.whiteSpace = 'pre-line';
      }
    }
    const list = card.querySelector('.ra85-benefits, .ra93-program-list');
    if (!list || !Array.isArray(inclusions) || !inclusions.every(item => typeof item === 'string')) return;
    if (!inclusions.length) {
      card.querySelector('.ra85-card-section-label')?.remove();
      list.remove();
      card.querySelector('.ra85-right')?.remove();
      return;
    }
    list.style.overflowWrap = 'anywhere';
    list.replaceChildren(...inclusions.map(item => {
      const li = document.createElement('li');
      li.textContent = item;
      return li;
    }));
  }

  // Only the anonymous, public copy endpoint is needed. Keep the page usable offline.
  fetch(env.supabaseUrl + '/rest/v1/rpc/public_program_packages', {
    headers: {apikey: env.supabaseKey},
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer'
  }).then(response => response.ok ? response.json() : null).then(rows => {
    if (!Array.isArray(rows)) return;
    // enrollment88-family.js creates the existing comparison cards before this deferred script.
    for (const card of document.querySelectorAll('#programs article[id], #ra93-program-comparison [data-ra93-plan]')) {
      const code = card.dataset.ra93Plan || card.id;
      const row = rows.find(item => item?.program_code === code);
      if (!row) continue;
      if (code !== 'holistic-foundations') updateCard(card, row);
      else if (window.RVAFoundationsPricing?.catalogCopy) updateCard(card, window.RVAFoundationsPricing.catalogCopy(row));
    }
  }).catch(() => {});
})();
