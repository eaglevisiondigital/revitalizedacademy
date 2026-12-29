import assert from 'node:assert/strict';
import {containsLessonText} from './guard.mjs';
import {readFileSync, readdirSync, realpathSync} from 'node:fs';
import {resolve, relative} from 'node:path';
import {fileURLToPath} from 'node:url';

// Exhaustive list for this isolated deploy only. Adding an asset, redirect,
// second function, direct member page or edge handler requires a new review.
const expectedAssets = [
  '_headers',
  'assets/images/revitalized-logo-dark-approved-v69.png',
  'member/billing/index.html',
  'pay/nmi-card.js',
  'portal/membership-billing/index.html',
  'recovery-proof.json',
  'recovery-ui/recovery.css',
  'recovery-ui/recovery.js'
].sort();
const functionsPath = fileURLToPath(new URL('../functions/', import.meta.url));
const edgePath = fileURLToPath(new URL('../../library-preview/empty/', import.meta.url));

function inventory(path) {
  const root = resolve(path);
  assert.equal(realpathSync(root), root);
  const files = [];
  for (const entry of readdirSync(root, {recursive: true, withFileTypes: true})) {
    if (entry.isDirectory()) continue;
    assert(entry.isFile(), 'Only ordinary files permitted on the recovery preview');
    files.push(relative(root, resolve(entry.parentPath, entry.name)));
  }
  return files.sort();
}

// Recheck the actual output tree after all assets and manifests have been
// generated. Unknown /member/* and /api/* URLs have no published fallback.
export function assertPreviewBoundary(path) {
  assert.deepEqual(inventory(functionsPath), ['recovery.mjs']);
  assert.deepEqual(inventory(edgePath), ['.gitkeep']);
  assert.deepEqual(inventory(path), expectedAssets);
  for (const name of expectedAssets) {
    if (name.endsWith('.png')) continue;
    const text = readFileSync(resolve(path, name), 'utf8');
    assert(!containsLessonText(text), 'Academy exercise found in a public asset');
    assert(!/\b(?:RVA_BILLING_PREVIEW_SUPABASE_SERVICE_ROLE_KEY|RVA_RECOVERY456_[A-Z_]+|rva_recovery456(?:_decision)?|proof_run|proof_digest|proofRun|proof_allowed|policy_digest|rva_recovery26|readAcademy|academyOperations)\b/.test(text),
      'Server-only code must stay out of the static billing shell');
  }
}
