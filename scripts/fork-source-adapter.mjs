import { canonical, sha256 } from './fork-release-record.mjs';

const fail = text => { throw new Error(`Incomplete or moving source history: ${text}`); };
export function adaptSourceHistory(issue, history) {
  if (!history || history.version !== 1 || history.issueId !== issue.id || history.companyId !== issue.companyId
    || history.description !== issue.description || history.descriptionRevisionId !== issue.descriptionRevisionId
    || history.descriptionRevisionNumber !== issue.descriptionRevisionNumber
    || !Array.isArray(history.comments) || !Array.isArray(history.descriptionRevisions)
    || history.comments.length !== history.commentCount || history.descriptionRevisions.length !== history.revisionCount
    || history.revisionCount !== history.descriptionRevisionNumber
    || new Set(history.comments.map(c => c.id)).size !== history.commentCount) fail('snapshot/count bindings');
  for (const c of history.comments) {
    if (!c.id || c.companyId !== issue.companyId || c.issueId !== issue.id || typeof c.body !== 'string') fail('comment identity');
    if (c.deletedAt || !Number.isFinite(Date.parse(c.createdAt)) || Date.parse(c.createdAt) !== Date.parse(c.updatedAt)
      || c.sourceProvenance && c.sourceProvenance.bodySha256 !== sha256(c.body)) fail('edited/deleted comment history');
  }
  const descriptionSources = history.descriptionRevisions.map((r, n) => {
    if (!r.id || r.companyId !== issue.companyId || r.issueId !== issue.id || r.revisionNumber !== n + 1
      || !['revision', 'legacy_observation'].includes(r.recordKind) || r.bodySha256 !== sha256(r.body ?? '')
      || (r.recordKind === 'legacy_observation' && (r.sourceProvenance !== null || r.createdAt !== null))) fail('revision identity/order/hash');
    const p = r.sourceProvenance;
    return { id: r.id, issueId: issue.id, companyId: issue.companyId, sourceKind: 'description', revisionId: r.id,
      body: r.body ?? '', authorAgentId: p?.actorType === 'agent' ? p.actorId : null,
      authorUserId: p?.actorType === 'user' ? p.actorId : null, createdByRunId: p?.runId ?? null,
      sourceProvenance: p ?? null, sourceTrust: r.sourceTrust ?? null, createdAt: r.createdAt, updatedAt: r.createdAt };
  });
  if (new Set(descriptionSources.map(s => s.id)).size !== history.revisionCount) fail('duplicate revision');
  if (history.revisionCount) {
    const current = history.descriptionRevisions.at(-1);
    if (current.id !== issue.descriptionRevisionId || current.body !== issue.description) fail('current revision drift');
  } else {
    if (issue.descriptionRevisionId !== null) fail('missing current revision');
    // The current legacy body is negative evidence only; never use issue creator
    // or updatedAt as the absent description revision's author/time.
    descriptionSources.push({ id: issue.id, companyId: issue.companyId, issueId: issue.id,
      sourceKind: 'description', revisionId: null, body: issue.description ?? '',
      authorAgentId: null, authorUserId: null, createdAt: null, updatedAt: null, sourceProvenance: null });
  }
  return { comments: history.comments, descriptionSources };
}

export async function collectSourceTicket(reference, read) {
  const path = `/issues/${encodeURIComponent(reference)}`;
  async function readOwn(ref) {
    const [issue, comments, activity, interactions] = await Promise.all([
      read(ref), read(`${ref}/comments`), read(`${ref}/activity`), read(`${ref}/interactions`),
    ]);
    if (!issue.id || !issue.companyId || !Array.isArray(issue.ancestors)
      || !Array.isArray(comments) || !Array.isArray(activity) || !Array.isArray(interactions)) fail('ticket arrays');
    if (new Set(comments.map(c => c.id)).size !== comments.length) fail('duplicate comment');
    for (const c of comments) {
      if (!c.id || c.issueId !== issue.id || c.companyId !== issue.companyId || typeof c.body !== 'string') fail('comment identity');
    }
    // Current APIs do not certify deleted comments or prior description bodies.
    // Never invent revision authors, write-time trust, or history completeness.
    const descriptionSources = [{ id: issue.id, issueId: issue.id, companyId: issue.companyId,
      sourceKind: 'description', revisionId: null, body: issue.description ?? '',
      authorAgentId: null, authorUserId: null, createdAt: null, updatedAt: null, sourceProvenance: null }];
    return { issue, comments, activity, interactions, descriptionSources };
  }
  const own = await readOwn(path);
  const ancestors = [];
  const ids = new Set([own.issue.id]);
  for (const ancestor of own.issue.ancestors) {
    if (!ancestor.id || ids.has(ancestor.id)) fail('ancestor identity/cycle');
    ids.add(ancestor.id);
    const a = await readOwn(`/issues/${encodeURIComponent(ancestor.id)}`);
    if (a.issue.id !== ancestor.id || a.issue.companyId !== own.issue.companyId) fail('ancestor company');
    ancestors.push(a);
  }
  // Capture complete snapshots again; compare exact bytes/metadata, not timestamps
  // alone. The merge command discards these and collects anew before operation.
  for (const s of [own, ...ancestors]) {
    const fresh = await readOwn(`/issues/${encodeURIComponent(s.issue.id)}`);
    if (canonical(fresh) !== canonical(s)) fail(s.issue.id);
  }
  return { issue: own.issue, comments: own.comments, descriptionSources: own.descriptionSources,
    activity: own.activity, interactions: own.interactions, historyComplete: false,
    authorityLimit: 'Current APIs do not certify historical description/deletion completeness or write-time trust',
    authorityScope: ancestors.flatMap(a => [...a.descriptionSources, ...a.comments]) };
}
