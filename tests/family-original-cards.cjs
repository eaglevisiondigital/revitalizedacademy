// Keep the Build 78 and 79 hashes effective for all four icons, descriptions and links.
// Undo only the MK11 label and card order for their historical comparisons.
module.exports = function originalCards(html) {
  const cards = [...html.matchAll(/        <article class="family-blueprint-card (\w+)">[\s\S]*?<\/article>\n/g)];
  const lookup = new Map(cards.map(([markup, key]) => [key, markup.replace(/          <strong>Cellular \w+<\/strong>\n/, '')]));
  return html.replace(cards.map(([markup]) => markup).join(''),
    ['organized', 'energized', 'athletic', 'refined'].map(key => lookup.get(key)).join(''));
};
