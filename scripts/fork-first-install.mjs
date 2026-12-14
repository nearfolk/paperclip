import { readFileSync, readdirSync } from 'node:fs';
import { canonical, hash, readTree, readBlob, changedEntries } from '../.github/scripts/immutable-ci-evidence.mjs';
export const INSTALL_BASES = {
  master: { base: '916c13501f80c7d1d659b89e4a06dc47366aa80f', reviewDigest: '1b600922fd0a4a7799503791266f4eb3a08a8fb096e9548168e42a99096ccaee' },
  'review/validated-run-writes-base': { base: '94f4c8a5b56eb848d986bd952119dfc3b19d4caf', reviewDigest: 'a8539be6abee4c493d8a14075a1e1b573ff3650f5f9f40a21f7786f5798119aa' },
  'review/progress-controls-base': { base: '94f4c8a5b56eb848d986bd952119dfc3b19d4caf', reviewDigest: 'a8539be6abee4c493d8a14075a1e1b573ff3650f5f9f40a21f7786f5798119aa' },
};
export const INSTALL_WORKFLOWS = ['.github/workflows/branch-freshness.yml', '.github/workflows/commitperclip-review.yml', '.github/workflows/pr.yml', '.github/workflows/refresh-lockfile.yml'];
const docPaths = ['CI-AUTHENTICATION.md', 'CI-ONLY-CORRECTION.md', 'CI-ONLY-SCOPE.md', 'DEVELOPING.md', 'FORK-RELEASE-RECORD-DRAFT.md', 'FORK-RELEASE.md', 'SOURCE-PROVENANCE.md', 'fork-release-record.schema.json', 'fork-required-history.json'];
const allowed = path => INSTALL_WORKFLOWS.includes(path) || /^\.github\/scripts\/(?:tests\/)?[a-z0-9-]+(?:\.test)?\.mjs$/.test(path)
  || /^scripts\/fork-[a-z0-9-]+(?:\.test)?\.mjs$/.test(path) || /^scripts\/fixtures\/fork-[a-z0-9-]+\.json$/.test(path)
  || docPaths.some(p => path === `doc/${p}`) || path === 'package.json';
const fail = message => { throw new Error(message); };
export function assertInstallContract(c) {
  const p = INSTALL_BASES[c.baseRef], i = c.firstInstall;
  if (!p || !i || i.version !== 1 || i.base !== p.base || c.base !== p.base || i.head !== c.head || i.baseRef !== c.baseRef
    || !/^[a-f0-9]{64}$/.test(i.changesSha256 ?? '') || Object.keys(i).sort().join(',') !== 'base,baseRef,changesSha256,head,version,workflowBlobs'
    || Object.keys(i.workflowBlobs ?? {}).sort().join(',') !== [...INSTALL_WORKFLOWS].sort().join(',')
    || Object.values(i.workflowBlobs).some(s => !/^[a-f0-9]{40}$/.test(s))) fail('Exact per-base first-install contract required');
}
export async function collectInstallation(api, contract) {
  assertInstallContract(contract);
  const { base, head, baseRef } = contract;
  const [before, after] = await Promise.all([readTree(api, base), readTree(api, head)]);
  if (before.some(e => e.path === '.github/workflows/branch-freshness.yml' || e.path === '.github/scripts/branch-freshness.mjs')) fail('Freshness already installed; ordinary gates required');
  const oldReview = await readBlob(api, before.find(e => e.path === '.github/workflows/commitperclip-review.yml'));
  if (hash(oldReview) !== INSTALL_BASES[baseRef].reviewDigest) fail('Unrecognized inherited review workflow');
  const changes = changedEntries(before, after);
  if (!changes.length || changes.some(e => !allowed(e.path) || !e.after || e.after.mode !== '100644' || e.after.type !== 'blob')) fail('First installation contains out-of-scope, deleted or nonregular files');
  // Every changed byte must match this independently reviewed guard checkout.
  // This reads files; it never imports or executes candidate content.
  for (const e of changes) {
    const bytes = await readBlob(api, e.after);
    if (!bytes.equals(readFileSync(new URL(`../${e.path}`, import.meta.url)))) fail(`Installation differs from reviewed source: ${e.path}`);
    if (e.path === 'package.json') {
      const old = JSON.parse((await readBlob(api, e.before)).toString('utf8'));
      const next = JSON.parse(bytes.toString('utf8'));
      for (const [key, value] of Object.entries({ 'merge:pr': 'node scripts/fork-merge-pr.mjs --merge', 'verify:pr-release': 'node scripts/fork-merge-pr.mjs --verify' })) {
        if (next.scripts?.[key] !== value) fail('Unexpected protected command mapping');
        if (Object.hasOwn(old.scripts, key)) next.scripts[key] = old.scripts[key]; else delete next.scripts[key];
      }
      if (canonical(old) !== canonical(next)) fail('Installation changes runtime package configuration');
    }
  }
  // A workflow alone cannot install its producer or scanner dependencies.
  const requiredScripts = readdirSync(new URL('../.github/scripts/', import.meta.url)).filter(p => p.endsWith('.mjs')).map(p => `.github/scripts/${p}`);
  for (const path of requiredScripts) {
    if (!(await readBlob(api, after.find(e => e.path === path))).equals(readFileSync(new URL(`../${path}`, import.meta.url)))) fail('Incomplete reviewed scanner/producer installation');
  }
  const workflowBlobs = {};
  for (const path of INSTALL_WORKFLOWS) {
    const entry = after.find(e => e.path === path);
    if (!(await readBlob(api, entry)).equals(readFileSync(new URL(`../${path}`, import.meta.url)))) fail('Installed workflow differs from reviewed source');
    workflowBlobs[path] = entry.sha;
  }
  const observed = { version: 1, baseRef, base, head, changesSha256: hash(canonical(changes)), workflowBlobs };
  if (canonical(observed) !== canonical(contract.firstInstall)) fail('Installation inventory or workflow blobs changed');
  return { manifest: observed, oldReviewDigest: hash(oldReview), freshnessAbsent: true };
}
export function evaluateInstallation(c, evidence) {
  assertInstallContract(c);
  if (!evidence || evidence.freshnessAbsent !== true || evidence.oldReviewDigest !== INSTALL_BASES[c.baseRef].reviewDigest
    || canonical(evidence.manifest) !== canonical(c.firstInstall)) fail('Verified first-install evidence required');
}
