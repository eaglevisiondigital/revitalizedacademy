// Only the isolated tracking build includes this adapter. The two existing
// migration fixtures have a separate server-authorized daily summary. They
// cannot access paid Progress, so offer just the score in their own view.
(() => {
  'use strict';
  const env = window.RVA_ENV;
  if (!['staging', 'local'].includes(env?.environment) || env.paymentMode !== 'synthetic' ||
      env.supabaseUrl !== 'https://ferlxtisjxdvkjkgkqiy.supabase.co') return;

  const dashboard = 'justyn_test_member_dashboard';
  async function records(client, day, active) {
    // This RPC supplies the most recent score through the requested day.
    // A null score means there were no earlier records. Keep only changes.
    const rows = [];
    for (let end = Date.parse(day); active(); end -= 4 * 86400000) {
      const batch = await Promise.all(Array.from({ length: 4 }, async (_, i) => {
        const at = new Date(end - i * 86400000).toISOString().slice(0, 10);
        const { data, error } = await client.rpc(dashboard, { p_date: at });
        if (error || data?.date !== at) throw Error('Dated score unavailable');
        return { at, score: data.health_score };
      }));
      for (const row of batch) {
        if (row.score === null) return rows;
        if (!Number.isFinite(row.score) || row.score < 0 || row.score > 100) throw Error('Invalid daily score');
        if (rows.at(-1)?.score === row.score) rows.at(-1).at = row.at;
        else rows.push(row);
      }
    }
    return [];
  }
  window.RVAScoreReview = async client => {
    const allowed = await client.rpc('justyn_test_member_access');
    if (!allowed.error && allowed.data === true) return { dashboard, records };
    return null;
  };
})();
