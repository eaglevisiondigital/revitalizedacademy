import { review, selectedPosts, sample, maxBytes } from './import.mjs';

const byId = name => document.getElementById(name);
const destination = {
  actor: 'c26a3720-2819-4907-b03d-ccbab5b290d9',
  group: {space_id:'aa48f2e7-5190-47e5-83d0-f3d55b974d03', space_type:'community',
    membership_status:'active', posting_mode:'members', membership_role:'member'},
};
const node = (tag, text) => {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
};
const announce = text => { byId('status').textContent = text; };
const selected = () => Array.from(byId('rows').querySelectorAll('input:checked'), el => Number(el.value));
let generation = 0, pending = [], feed = [];

function refresh() {
  const count = selected().length;
  byId('import').disabled = !count || !byId('permission').checked;
  byId('import').textContent = count ? 'Import ' + count + ' into preview' : 'Import into preview';
}
function resetReview() {
  generation++;
  pending = [];
  byId('file').value = '';
  byId('review').hidden = true;
  byId('rows').replaceChildren();
  byId('permission').checked = false;
  refresh();
}
async function load(file) {
  resetReview();
  byId('clear').hidden = false;
  announce('Checking posts…');
  const current = generation;
  try {
    if (file && (file.size > maxBytes || !/\.csv$/i.test(file.name))) throw Error('Choose a CSV of 1 MB or less.');
    let raw = sample;
    if (file) {
      try { raw = new TextDecoder('utf-8', {fatal:true}).decode(await file.arrayBuffer()); }
      catch { throw Error('The file could not be read. Save it as UTF-8 CSV.'); }
    }
    const rows = await review(raw, destination, feed);
    if (current !== generation) return;
    pending = rows;
    let ready = 0;
    for (const row of rows) {
      if (!row.entry) {
        byId('rows').append(node('p', 'Post ' + row.number + ' skipped · ' + row.reason));
        continue;
      }
      ready++;
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.value = String(row.number);
      const text = node('span', row.entry.body);
      text.prepend(node('strong', 'Post ' + row.number + ' · ID ' + row.source));
      label.append(checkbox, text);
      byId('rows').append(label);
    }
    byId('count').textContent = ready + ' eligible · ' + (rows.length - ready) + ' skipped';
    byId('review').hidden = false;
    byId('confirm').hidden = !ready;
    announce(ready ? 'Select each win you want to preview.' : 'No new eligible posts.');
  } catch (error) {
    if (current === generation) announce(error.message);
  }
}
byId('file').onchange = event => { if (event.target.files.length) void load(event.target.files[0]); };
byId('sample').onclick = () => void load();
byId('rows').onchange = () => { byId('permission').checked = false; refresh(); };
byId('permission').onchange = refresh;
byId('import').onclick = () => {
  const posts = selectedPosts(pending, selected(), byId('permission').checked);
  feed = [...posts, ...feed];
  resetReview();
  byId('feed').replaceChildren(...feed.map(post => {
    const card = document.createElement('article');
    card.append(node('small', 'CLIENT WIN'), node('strong', 'Preview host · Saturday Walks'), node('p', post.body));
    return card;
  }));
  byId('wins').hidden = false;
  announce('Added ' + posts.length + ' to the preview. ' + feed.length + ' total.');
  byId('status').focus();
};
function clear() {
  resetReview();
  feed = [];
  byId('feed').replaceChildren();
  byId('clear').hidden = byId('wins').hidden = true;
  announce('Preview cleared.');
}
byId('clear').onclick = clear;
window.addEventListener('pagehide', clear);
