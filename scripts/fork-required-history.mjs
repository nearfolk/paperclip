import { readFileSync } from 'node:fs';
import { canonical, sha256 } from './fork-release-record.mjs';
export const REQUIRED_HISTORY = JSON.parse(readFileSync(new URL('../doc/fork-required-history.json', import.meta.url)));
export const HISTORY_MANIFEST_DIGEST = sha256(canonical(REQUIRED_HISTORY));

// Minimum negative evidence, never an exemption or an implementation-authored
// clearance. New failures found in any collected history are required as well.
export function releaseManifestDigest(contract) {
  return sha256(canonical({ history: HISTORY_MANIFEST_DIGEST, firstInstall: contract.firstInstall ?? null, lockfilePromotion: contract.lockfilePromotion ?? null }));
}
export function assertRequiredFailureHistory(contract, histories) {
  if (!Number.isSafeInteger(contract.pr) || contract.pr <= 0 || contract.manifestDigest !== releaseManifestDigest(contract))
    throw new Error('Required evidence inventory digest mismatch');
  for (const f of REQUIRED_HISTORY.failures) {
    const history = histories.find(h => h.issue.id === f.issueId);
    const c = history?.comments.find(c => c.id === f.commentId);
    if (!c || c.issueId !== f.issueId || c.authorAgentId !== f.authorAgentId || c.deletedAt
      || !c.body.includes(f.failedHead) || sha256(c.body) !== f.bodySha256)
      throw new Error(`Missing or changed original FAIL history: ${f.issueId}/${f.commentId}`);
  }
}
export function originalFailureFindingIds(source) {
  const f = REQUIRED_HISTORY.failures.find(f => f.issueId === source.issueId && f.commentId === source.id
    && f.bodySha256 === sha256(source.body));
  return f?.findingIds ?? null;
}
