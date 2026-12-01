import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sha256, canonical } from './fork-release-record.mjs';
import { inventorySource, sourceKey } from './fork-release-sources.mjs';

// This inventory is evidence, not an authority registry. It emits no receipts
// and grants no exemptions. Input files are retained separately without edits.
export function buildLedger(snapshots, frozenManifest, supplement) {
  const sources = [];
  for (const { issue, comments } of snapshots) {
    if (!issue.id || !Array.isArray(comments)) throw new Error('Incomplete ledger snapshot');
    const rows = [{ id: issue.id, issueId: issue.id, sourceKind: 'description', revisionId: issue.descriptionRevisionId ?? null,
      body: issue.description ?? '', companyId: issue.companyId, authorAgentId: null,
      authorUserId: null, createdAt: null, updatedAt: null,
      sourceTrust: issue.sourceTrust, sourceProvenance: null }, ...comments];
    for (const source of rows) {
      if (source.issueId !== issue.id || source.companyId !== issue.companyId) throw new Error('Ledger company/source mismatch');
      const findings = inventorySource(source);
      const originalFindings = frozenManifest.rounds.find(r => r.sourceCommentId === source.id)?.findings ?? [];
      const ninthFindings = supplement.sourceCommentId === source.id ? supplement.findings : [];
      if (!findings.length && !originalFindings.length && !ninthFindings.length) continue;
      const missing = [];
      if (!source.sourceProvenance) missing.push('sourceProvenance (write-time resolution)');
      if (!source.authorAgentId && !source.authorUserId) missing.push('actual author');
      if (!source.createdAt || !source.updatedAt) missing.push('creation/update timestamps');
      if (source.sourceKind === 'description' && !source.revisionId) missing.push('descriptionRevisionId and revision author');
      if (source.authorAgentId && !source.createdByRunId) missing.push('createdByRunId');
      sources.push({ source: sourceKey(source), issueId: issue.id, identifier: issue.identifier,
        commentId: source.sourceKind === 'description' ? null : source.id, descriptionRevision: source.revisionId ?? null,
        bodySha256: sha256(source.body), createdAt: source.createdAt, updatedAt: source.updatedAt,
        authorAgentId: source.authorAgentId ?? null, authorUserId: source.authorUserId ?? null,
        nominalOwner: source.authorAgentId ?? source.authorUserId ?? 'CTO must resolve',
        ownerAuthentication: missing.length ? 'UNRESOLVED' : 'not yet verified against actor/run metadata',
        missingFields: missing, findings, originalFindings: [...originalFindings, ...ninthFindings],
        requiredAction: findings.some(f => f.kind === 'failure')
          ? 'Original author must separately retract FAIL on final pair; each restriction still requires classification or competent clearance.'
          : 'Authenticated source author/competent authority must inventory each restriction; actual holds require separate bounded clearance.',
        state: 'effective; no live receipt supplied',
      });
    }
  }
  return { version: 1, kind: 'migration-inventory-not-authority', repository: frozenManifest.repository,
    pr: frozenManifest.pr, base: frozenManifest.base, frozenCorpusSha256: 'd0420f30ef72af53fef66186af3b876c170f22ee683bde421c446712a9366520',
    frozenManifestSha256: sha256(canonical(frozenManifest)), supplement, sources,
    limitations: ['Conservative potential-restriction inventory; no semantic clearance is inferred.',
      'Current descriptions expose no immutable revision/author metadata. UpdatedAt alone is not a description revision.',
      'Absent sourceProvenance cannot be treated as authenticated positive authority.',
      'The producer is undeployed; historical provenance and positive-control migration require real source evidence.'] };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [liveDir, manifestPath, supplementPath, output] = process.argv.slice(2);
  if (!output) throw new Error('Usage: fork-migration-ledger.mjs live-directory frozen-manifest supplement output');
  const snapshots = readdirSync(liveDir).filter(n => /^LIV-\d+\.json$/.test(n)).sort().map(n => ({
    issue: JSON.parse(readFileSync(join(liveDir, n))),
    comments: JSON.parse(readFileSync(join(liveDir, n.replace('.json', '_comments.json')))),
  }));
  const ledger = buildLedger(snapshots, JSON.parse(readFileSync(manifestPath)), JSON.parse(readFileSync(supplementPath)));
  writeFileSync(resolve(output), JSON.stringify(ledger, null, 2) + '\n');
  console.log(`${ledger.sources.length} sources; ${ledger.sources.reduce((n, s) => n + s.findings.length, 0)} potential findings; no authority restored`);
}
