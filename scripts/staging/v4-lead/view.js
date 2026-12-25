'use strict';
const drivers = document.getElementById('drivers');
const message = document.getElementById('status');
const toggle = document.getElementById('toggle-all');
const printButton = document.getElementById('print');
const icons = [
  ['water','M12 2C10 6 4.5 11.4 4.5 15a7.5 7.5 0 0 0 15 0C19.5 11.4 14 6 12 2ZM8 15a4 4 0 0 0 3.6 4'],
  ['leaf','M5 18C0 9 10 5 21 3c-1 9-2 19-13 17M3 22 16 9M10 15l-.3-5M12 13l5 .4'],
  ['light','M7.5 12a4.5 4.5 0 1 0 9 0 4.5 4.5 0 1 0-9 0M12 1v3m0 16v3M1 12h3m16 0h3M4.2 4.2l2.2 2.2m11.2 11.2 2.2 2.2M4.2 19.8l2.2-2.2M17.6 6.4l2.2-2.2'],
  ['body','M12 8c-10-6-12 7-5 13 1.7 1.4 3.4.2 5 .2s3.3 1.2 5-.2c7-6 5-19-5-13ZM12 8c0-3-1.4-5-3-6M13 6q0-4 6-4-1 4-6 4'],
  ['leaf','M12.5 4a2 2 0 1 1 4 0 2 2 0 1 1-4 0M4 11l4-3h5l3 4h5M13 8l-3 6 5 3v5M10 14l-3 5H2'],
  ['rest','M20 16A9 9 0 0 1 8 3a9.5 9.5 0 1 0 12 13ZM17 2l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z'],
  ['body','M10 2v6c0 1.5 2 2 3 1 9-9 13 12 1 12-5 0-6-3-9 1M7 2v7c0 4-3 4-4 6-1 2-1 4-1 6M18 12q1 5-4 5'],
  ['water','M12 3v18M6 21h12M2 7l10-2 10 2M5 7 1 15q4 5 8 0ZM19 7l-4 8q4 5 8 0ZM1 15h8m6 0h8'],
  ['rest','M12 5C10 0 4 3 5 7c-4 0-4 6-1 7-2 4 2 6 4 5 0 4 4 3 4 0V5c2-5 8-2 7 2 4 0 4 6 1 7 2 4-2 6-4 5 0 4-4 3-4 0M5 7l2 2M19 7l-2 2M12 13l-4-1M12 16l4-2'],
  ['light','M3 10a9 9 0 0 1 16-4l2 3M21 4v5h-5M21 14a9 9 0 0 1-16 4l-2-3M3 20v-5h5M9 12l2 2 4-4'],
  ['leaf','M3 18h18M6 21h12M6 15a6 6 0 0 1 12 0M12 3v3M3 7l2 2M21 7l-2 2M1 14h2M21 14h2'],
  ['light','M4 7l14-4v4M4 7h16a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM21 11h-5a2.5 2.5 0 0 0 0 5h5M16 13.5h.2']
];
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}
function symbol(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS(svg.namespaceURI, 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}
function expand(button, open) {
  button.setAttribute('aria-expanded', String(open));
  document.getElementById(button.getAttribute('aria-controls')).hidden = !open;
}
function allOpen() {
  return !drivers.querySelector('[aria-expanded="false"]');
}
function syncToggle() {
  const open = allOpen();
  toggle.querySelector('span').textContent = open ? 'Collapse all' : 'Expand all';
  toggle.querySelector('path').setAttribute('d', open ? 'M6 3l6 6 6-6M6 21l6-6 6 6' : 'M6 9l6-6 6 6M6 15l6 6 6-6');
}
function createCard({driver, steps}, index) {
  const article = el('article', 'driver');
  const [tone, path] = icons[index];
  article.dataset.tone = tone;
  const title = el('h3');
  const button = el('button');
  button.type = 'button';
  const list = el('ol');
  list.id = 'steps-' + (index + 1);
  list.setAttribute('role', 'list');
  for (const step of steps) list.append(el('li', '', step));
  button.setAttribute('aria-controls', list.id);
  button.setAttribute('aria-expanded', 'true');
  const emblem = el('span', 'emblem');
  emblem.append(symbol(path));
  const name = el('span', 'name');
  name.append(el('span','number','Driver ' + String(index + 1).padStart(2,'0')), el('span','driver-name',driver));
  const chevron = el('span','chevron');
  chevron.append(symbol('M6 9l6 6 6-6'));
  button.append(emblem,name,chevron);
  title.append(button);
  article.append(title,list);
  button.addEventListener('click', () => {
    expand(button, list.hidden);
    syncToggle();
  });
  return article;
}
async function load() {
  const response = await fetch('lead.json', {credentials:'omit', redirect:'error', cache:'no-store'});
  if (!response.ok) throw Error();
  const data = await response.json();
  if (Object.keys(data).join() !== 'drivers' || !Array.isArray(data.drivers)
      || data.drivers.length !== icons.length || new Set(data.drivers.map(row => row.driver)).size !== icons.length
      || !data.drivers.every(row => Object.keys(row).sort().join() === 'driver,steps'
          && typeof row.driver === 'string' && row.driver.trim()
          && Array.isArray(row.steps) && row.steps.length >= 1 && row.steps.length <= 3
          && row.steps.every(step => typeof step === 'string' && step.trim()))) throw Error();
  drivers.replaceChildren(...data.drivers.map(createCard));
  toggle.addEventListener('click', () => {
    const open = !allOpen();
    drivers.querySelectorAll('h3 button').forEach(b => expand(b, open));
    syncToggle();
  });
  printButton.addEventListener('click', () => window.print());
  toggle.disabled = printButton.disabled = false;
  message.hidden = true;
}
load().catch(() => {
  drivers.replaceChildren();
  message.textContent = 'Your next steps are unavailable. Reload this page to try again.';
});
