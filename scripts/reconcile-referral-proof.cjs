const { readFileSync } = require('node:fs');

const landingPaths = ['/', '/health-hope-live', '/consult.html'];
const rosterSize = 9;
const positionCount = rosterSize * landingPaths.length;
const productionOrigins = new Set([
  'https://revitalizedacademy.com',
  'https://www.revitalizedacademy.com',
]);

function required(condition, message) {
  if (!condition) throw new Error(message);
}

function present(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function readProtectedInput(path, label) {
  try {
    const input = JSON.parse(readFileSync(path, 'utf8'));
    required(Array.isArray(input), `${label} requires a JSON array.`);
    return input;
  } catch {
    throw new Error(`Unable to read ${label} as a JSON array.`);
  }
}

function indexRows(rows, label) {
  const indexed = new Map();
  for (const row of rows) {
    const position = row?.position;
    required(Number.isInteger(position) && position >= 1 && position <= positionCount,
      `${label} has a row outside positions 1 through ${positionCount}.`);
    required(!indexed.has(position), `${label} repeats row ${position}.`);
    indexed.set(position, row);
  }
  return indexed;
}

function approvedUrl(value) {
  if (!present(value)) return null;
  try {
    const url = new URL(value);
    if (productionOrigins.has(url.origin) && !url.username && !url.password && !url.hash) {
      return url;
    }
  } catch {
    return null;
  }
  return null;
}

function checkInventory(inventory) {
  const canonicalUrls = new Set();
  for (const [position, row] of inventory) {
    const url = approvedUrl(row.url);
    const landing = landingPaths[(position - 1) % landingPaths.length];
    required(url && row.expectedPath === landing && present(row.expectedAdvocate)
      && present(row.issuanceStatus) && typeof row.touchRequired === 'boolean',
    `Inventory row ${position} is missing an approved production URL or expected evidence.`);
    required(!canonicalUrls.has(url.href), `Inventory repeats the canonical URL at row ${position}.`);
    canonicalUrls.add(url.href);
  }
}

function assessVisit(position, expected, observed, deployId) {
  required(expected && approvedUrl(observed.visitedUrl)?.href === approvedUrl(expected.url).href,
    `Visit row ${position} has no matching approved canonical URL.`);
  required(observed.surface === 'production' && observed.deployId === deployId
    && present(observed.time) && Number.isFinite(Date.parse(observed.time))
    && present(observed.navigationReceipt),
  `Visit row ${position} has no production receipt for the specified deploy.`);
  required(Array.isArray(observed.statuses) && observed.statuses.length
    && observed.statuses.every(status => Number.isInteger(status)
      && (status === 0 || (status >= 100 && status <= 599))),
  `Visit row ${position} has an invalid navigation status chain.`);

  const final = approvedUrl(observed.finalUrl);
  const finalStatus = observed.statuses.at(-1);
  const failures = [];
  if (finalStatus < 200 || finalStatus >= 300) failures.push('landing-http');
  if (final?.pathname !== expected.expectedPath || !present(observed.landingReceipt)) {
    failures.push('landing-evidence');
  }
  if (observed.advocate !== expected.expectedAdvocate || !present(observed.attributionReceipt)) {
    failures.push('attribution-evidence');
  }
  if (expected.touchRequired && !present(observed.touchReceipt)) {
    failures.push('touch-evidence');
  }
  return { position, disposition: failures.length ? 'failed' : 'passed', failures };
}

function reconcile(inventoryRows, visits, deployId) {
  required(/^[0-9a-f]{24}$/i.test(deployId), 'Supply the exact Netlify deploy ID.');
  const inventory = indexRows(inventoryRows, 'Inventory');
  const attempts = indexRows(visits, 'Visits');
  checkInventory(inventory);

  const rows = Array.from({ length: positionCount }, (_, index) => {
    const position = index + 1;
    if (attempts.has(position)) {
      return assessVisit(position, inventory.get(position), attempts.get(position), deployId);
    }
    const blocker = inventory.has(position) ? 'visit-receipt-missing' : 'approved-inventory-row-missing';
    return { position, disposition: 'unattempted', blocker };
  });
  const passed = rows.filter(row => row.disposition === 'passed').length;
  const failed = rows.filter(row => row.disposition === 'failed').length;
  return { required: positionCount, attempted: passed + failed, passed, failed,
    unattempted: positionCount - passed - failed, rows };
}

if (require.main === module) {
  const [inventoryPath, visitsPath, deployId] = process.argv.slice(2);
  try {
    required(inventoryPath && visitsPath && deployId && process.argv.length === 5,
      'Usage: node scripts/reconcile-referral-proof.cjs INVENTORY_JSON VISITS_JSON DEPLOY_ID');
    const result = reconcile(readProtectedInput(inventoryPath, 'inventory'),
      readProtectedInput(visitsPath, 'visits'), deployId);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.passed === positionCount ? 0 : 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}

module.exports = { reconcile };
