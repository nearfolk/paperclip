import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RECORD_SCHEMA, canonical, parseRecord, serializeRecord, authenticateRecord, sha256 } from './fork-release-record.mjs';
import { adaptSourceHistory } from './fork-source-adapter.mjs';
import { evaluateRecordAuthority } from './fork-release-authority.mjs';
import { inventorySource, sourceBinding } from './fork-release-sources.mjs';

const head = 'a'.repeat(40), base = 'b'.repeat(40), manifestDigest = 'c'.repeat(64);
const at = n => new Date(Date.UTC(2026, 10, 25, 12, 0, n)).toISOString();
const common = { version: 1, repository: 'nearfolk/paperclip', pr: 7, head, base, gateIssueId: 'gate', manifestDigest, action: 'protected_merge' };
const needed = ['qa', 'security'].map(role => ({ role, ticketId: 'gate', reviewerId: 'qa' }));
const verdict = role => ({ ...common, kind: 'verdict', role, result: 'PASS', requiredReviews: structuredClone(needed),
  reviewRationale: 'CI and security change; product/design/editorial inapplicable.', mappingDigest: 'd'.repeat(64), bootstrap: true, evidence: 'offline fixture only' });
function fixture() {
  const actors = ['qa', 'cto', 'author', 'ceo'].map(id => ({ id, actorType: 'agent', role: id === 'qa' ? 'engineer' : id, companyId: 'company' }));
  const x = { actors, runs: [], identity: actors[1], nowMs: Date.parse(at(310)),
    contract: { ...common, reviewerId: 'qa', operatorId: 'cto', implementationTicket: 'impl', requiredVerdicts: [], failureHistoryTickets: [], mappingDigest: 'd'.repeat(64), bootstrap: true }, histories: [], required: [] };
  const snapshot = (id, assigneeAgentId) => ({ issue: { id, companyId: 'company', description: '', status: 'in_review', assigneeAgentId, createdByAgentId: assigneeAgentId, createdAt: at(0), updatedAt: at(0) }, comments: [], activity: [], authorityScope: [], historyComplete: true });
  x.snapshot = snapshot('gate', 'cto'); x.snapshot.issue.createdByAgentId = 'qa';
  x.implementation = snapshot('impl', 'author'); x.implementation.issue.description = head;
  x.add = (id, recordOrBody, actorId = 'qa', seconds = 10, issueId = 'gate') => {
    const source = { id, companyId: 'company', issueId, body: typeof recordOrBody === 'string' ? recordOrBody : serializeRecord(recordOrBody),
      authorAgentId: actorId, authorUserId: null, createdByRunId: `run-${id}`, createdAt: at(seconds), updatedAt: at(seconds),
      sourceTrust: null };
    const trustSnapshot = { version: 1, resolverVersion: 1, runId: `run-${id}`, companyId: 'company', agentId: actorId,
      issueId, resolvedAt: at(0), resolution: { kind: 'standard' } };
    source.sourceProvenance = { version: 1, origin: 'native', authorization: { version: 1, kind: 'issue-write', issueId }, companyId: 'company', issueId, sourceId: id, sourceKind: 'comment',
      actorType: 'agent', actorId, actorRole: actors.find(a => a.id === actorId)?.role, runId: source.createdByRunId, createdAt: source.createdAt, bodySha256: sha256(source.body),
      trust: { preset: 'standard', resolverVersion: 1, runSnapshot: trustSnapshot, membershipId: null, membershipRole: null, issueResolution: { kind: 'standard' } } };
    x.runs.push({ id: `run-${id}`, companyId: 'company', agentId: actorId, contextSnapshot: { issueId }, createdAt: at(0), trustSnapshot });
    x.snapshot.comments.push(source); return source;
  };
  x.add('qa-pass', verdict('qa')); x.add('security-pass', verdict('security'));
  x.snapshot.activity.push({ companyId: 'company', entityId: 'gate', actorType: 'agent', actorId: 'qa', action: 'issue.updated', createdAt: at(11), details: { assigneeAgentId: 'cto', _previous: { assigneeAgentId: 'qa' } } });
  return x;
}
test('independent: a structured FAIL in an immutable description must block', () => {
  const x = fixture();
  const s = x.add('description-failure', { ...verdict('qa'), result: 'FAIL' }, 'qa', 1);
  x.snapshot.comments.pop();
  Object.assign(x.snapshot.issue, {descriptionRevisionId: 'current-revision', descriptionRevisionNumber: 2});
  const history = {version: 1, companyId: 'company', issueId: 'gate', description: x.snapshot.issue.description,
    descriptionRevisionId: 'current-revision', descriptionRevisionNumber: 2, revisionCount: 2,
    commentCount: x.snapshot.comments.length, comments: x.snapshot.comments,
    descriptionRevisions: [{id: s.id, companyId: 'company', issueId: 'gate', revisionNumber: 1,
      body: s.body, bodySha256: sha256(s.body), sourceProvenance: null, sourceTrust: null,
      recordKind: 'revision', createdAt: s.createdAt, observedAt: s.createdAt},
      {id: 'current-revision', companyId: 'company', issueId: 'gate', revisionNumber: 2,
       body: x.snapshot.issue.description, bodySha256: sha256(x.snapshot.issue.description), sourceProvenance: null, sourceTrust: null,
       recordKind: 'revision', createdAt: at(2), observedAt: at(2)}]};
  x.snapshot.descriptionSources = adaptSourceHistory(x.snapshot.issue, history).descriptionSources;
  assert.throws(() => evaluateRecordAuthority(x), /FAIL|failure|restriction/i);
});
test('independent: structured comment FAIL remains blocking control', () => {
  const x = fixture();
  x.add('comment-failure', { ...verdict('qa'), result: 'FAIL' }, 'qa', 1).sourceProvenance = null;
  assert.throws(() => evaluateRecordAuthority(x), /Unretracted FAIL/);
});
