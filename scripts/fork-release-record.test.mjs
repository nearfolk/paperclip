import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RECORD_SCHEMA, canonical, parseRecord, serializeRecord, authenticateRecord, sha256 } from './fork-release-record.mjs';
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
test('published schema is the executable schema', () => assert.deepEqual(JSON.parse(readFileSync(new URL('../doc/fork-release-record.schema.json', import.meta.url))), RECORD_SCHEMA));
test('deterministic serialization round trips and sorts nested keys', () => {
  const r = verdict('qa'); assert.deepEqual(parseRecord(serializeRecord(r)), r);
  assert.equal(canonical({ z: { b: 1, a: 2 }, a: [] }), '{"a":[],"z":{"a":2,"b":1}}');
});
for (const [name, mutate] of [
  ['unknown version', r => r.version = 2], ['unknown kind', r => r.kind = 'authorize'],
  ['unknown actor field', r => r.actorId = 'qa'], ['missing base', r => delete r.base],
  ['short head', r => r.head = 'abc'], ['missing manifest', r => delete r.manifestDigest],
  ['missing gate', r => delete r.gateIssueId], ['broad action', r => r.action = 'deploy'],
  ['missing review inventory', r => delete r.requiredReviews], ['duplicate reviews', r => r.requiredReviews.push(r.requiredReviews[0])],
]) test(`schema rejects ${name}`, () => { const r = verdict('qa'); mutate(r); assert.throws(() => serializeRecord(r)); });
for (const [name, mutate] of [
  ['duplicate keys', s => s.replace('"version":1', '"version":1,"version":1')],
  ['escaped duplicate keys', s => s.replace('"version":1', '"version":1,"vers\\u0069on":1')],
  ['two envelopes', s => `${s}\n${s}`], ['contradictory prefix', s => `Do not merge.\n${s}`],
  ['contradictory suffix', s => `${s}\nDo not merge.`], ['pretty JSON', s => s.replace('{', '{\n')],
  ['trailing newline', s => `${s}\n`], ['number alternate', s => s.replace('"version":1', '"version":1e0')],
]) test(`parser rejects ${name}`, () => assert.throws(() => parseRecord(mutate(serializeRecord(verdict('qa'))))));
test('prose PASS cannot become a record', () => assert.equal(parseRecord(`PASS\nHead ${head}`), null));
test('fully authenticated independent records permit eligibility only after five minutes', () => {
  const x = fixture(); assert.equal(evaluateRecordAuthority(x).reviewerId, 'qa');
  x.nowMs--; assert.throws(() => evaluateRecordAuthority(x), /Five full minutes/);
});
for (const [name, mutate] of [
  ['missing source trust', (s) => s.sourceProvenance = null], ['quarantined source', s => s.sourceTrust = { preset: 'low_trust_review', disposition: 'quarantined' }],
  ['copied promoted source', s => s.sourceTrust = { preset: 'low_trust_review', disposition: 'promoted', promotedFrom: { artifactId: 'other' } }],
  ['wrong company', s => s.companyId = 'other'], ['wrong source trust issue', s => s.sourceProvenance.issueId = 'other'],
  ['wrong source trust author', s => s.sourceProvenance.actorId = 'other'], ['wrong run binding', s => s.sourceProvenance.runId = 'other'],
  ['missing actual author', s => { s.authorAgentId = null; s.onBehalfOfUserId = 'board'; }],
  ['dual authors', s => s.authorUserId = 'board'], ['edited positive', s => s.updatedAt = at(11)],
  ['missing update timestamp', s => delete s.updatedAt], ['deleted positive', s => s.deletedAt = at(12)],
  ['missing run', s => delete s.createdByRunId],
]) test(`metadata rejects ${name}`, () => {
  const x = fixture(), s = x.snapshot.comments[0]; mutate(s);
  assert.throws(() => authenticateRecord(s, { ...x, companyId: 'company' }));
  assert.throws(() => evaluateRecordAuthority(x));
});
for (const [name, mutate] of [
  ['unknown actor', x => x.actors.shift()], ['forged run actor', x => x.runs[0].agentId = 'author'],
  ['cross-company run', x => x.runs[0].companyId = 'other'], ['run on another issue', x => x.runs[0].contextSnapshot.issueId = 'other'],
  ['missing history', x => x.snapshot.historyComplete = false], ['missing failure page', x => x.contract.failureHistoryTickets.push('missing')],
  ['no handoff', x => x.snapshot.activity = []], ['author handoff', x => x.snapshot.activity[0].actorId = 'author'],
  ['handoff before PASS', x => x.snapshot.activity[0].createdAt = at(9)],
  ['closed gate', x => x.snapshot.issue.status = 'done'], ['wrong operator', x => x.snapshot.issue.assigneeAgentId = 'author'],
  ['dependent author', x => x.implementation.issue.assigneeAgentId = 'qa'],
  ['duplicate envelope in another comment', x => x.add('duplicate', verdict('qa'))],
  ['wrong base', x => x.contract.base = 'e'.repeat(40)], ['wrong head', x => x.contract.head = 'e'.repeat(40)],
  ['wrong manifest', x => x.contract.manifestDigest = 'e'.repeat(64)],
]) test(`authority rejects ${name}`, () => { const x = fixture(); mutate(x); assert.throws(() => evaluateRecordAuthority(x)); });

function sourceReceipt(x, source, kind, seconds = 5, actorId = 'qa') {
  const restrictions = inventorySource(source).filter(f => kind === 'retract_failure' ? f.kind === 'failure' : f.kind !== 'failure');
  const record = { ...common, kind, source: sourceBinding(source, restrictions.map(f => f.id)), reason: 'Explicit offline classification or resolution', evidence: 'offline evidence only' };
  if (kind === 'classify_historical_source') record.classifications = restrictions.map(f => ({ findingId: f.id, disposition: 'diagnostic', reason: 'quoted input' }));
  return x.add(`${kind}-${source.id}`, record, actorId, seconds);
}
test('FAIL needs a separate original-author retraction before PASS', () => {
  const x = fixture(), s = x.add('fail', `FAIL\nHead ${base}`, 'qa', 1);
  assert.throws(() => evaluateRecordAuthority(x), /Unretracted FAIL/);
  sourceReceipt(x, s, 'retract_failure'); assert.equal(evaluateRecordAuthority(x).reviewerId, 'qa');
});
test('classification cannot retract a FAIL', () => {
  const x = fixture(), s = x.add('fail', 'FAIL\nInput `Do not merge` was rejected.', 'qa', 1);
  sourceReceipt(x, s, 'classify_historical_source'); assert.throws(() => evaluateRecordAuthority(x), /Unretracted FAIL/);
});
test('historical quoted positive requires a source-bound classification', () => {
  const x = fixture(), s = x.add('diagnostic', 'Input `Do not merge` was rejected.', 'qa', 1);
  assert.throws(() => evaluateRecordAuthority(x), /Unresolved restriction/);
  sourceReceipt(x, s, 'classify_historical_source'); assert.equal(evaluateRecordAuthority(x).reviewerId, 'qa');
});
for (const mutation of ['actor', 'source', 'head', 'base', 'hash', 'adjacent', 'edited', 'missingTrust', 'findings']) test(`classification negative twin: ${mutation}`, () => {
  const x = fixture(), s = x.add('diagnostic', 'Input `Do not merge` was rejected.', 'qa', 1);
  const receipt = sourceReceipt(x, s, 'classify_historical_source');
  const r = parseRecord(receipt.body);
  if (mutation === 'actor') { receipt.authorAgentId = 'author'; receipt.sourceProvenance.actorId = receipt.sourceProvenance.actorRole = 'author'; receipt.sourceProvenance.trust.runSnapshot.agentId = 'author'; x.runs.at(-1).agentId = 'author'; }
  if (mutation === 'source') r.source.commentId = 'wrong';
  if (mutation === 'head' || mutation === 'base') r[mutation] = 'e'.repeat(40);
  if (mutation === 'hash') r.source.bodySha256 = 'e'.repeat(64);
  if (mutation === 'adjacent') s.body += ' Do not deploy.';
  if (mutation === 'edited') receipt.updatedAt = at(6);
  if (mutation === 'missingTrust') s.sourceProvenance = null;
  if (mutation === 'findings') { r.source.findingIds = ['wrong']; r.classifications[0].findingId = 'wrong'; }
  receipt.body = serializeRecord(r); receipt.sourceProvenance.bodySha256 = sha256(receipt.body); assert.throws(() => evaluateRecordAuthority(x));
});
test('adjacent live restriction cannot inherit even a newly hash-bound diagnostic classification', () => {
  const x = fixture(), s = x.add('diagnostic', 'Input `Do not merge` was rejected. Do not deploy.', 'qa', 1);
  sourceReceipt(x, s, 'classify_historical_source'); assert.throws(() => evaluateRecordAuthority(x), /cannot clear live restriction/);
});
test('clearance is scoped to the source and protected action, with its own interval', () => {
  const x = fixture(), s = x.add('hold', 'HOLD. Do not merge.', 'ceo', 1);
  assert.throws(() => evaluateRecordAuthority(x), /Unresolved restriction/);
  sourceReceipt(x, s, 'clear_restriction', 20, 'ceo');
  assert.throws(() => evaluateRecordAuthority(x), /Five full minutes/);
  x.nowMs = Date.parse(at(320)); assert.equal(evaluateRecordAuthority(x).reviewerId, 'qa');
  x.add('second-hold', 'Do not merge.', 'ceo', 21); assert.throws(() => evaluateRecordAuthority(x), /second-hold/);
});
test('source author cannot bypass a board-only restriction', () => {
  const x = fixture(), s = x.add('hold', 'Do not merge without board approval.', 'qa', 1);
  sourceReceipt(x, s, 'clear_restriction'); assert.throws(() => evaluateRecordAuthority(x), /Unresolved restriction/);
});

for (const form of ['FAIL', 'changes requested', 'Security verdict: FAIL']) test(`LIV-11645:F1 historical ${form} cannot be outrun`, () => {
  const x = fixture(); x.add('historical-fail', `${form}\n${base}`, 'qa', 1);
  assert.throws(() => evaluateRecordAuthority(x), /Unretracted FAIL/);
});
for (const kind of ['retract_failure', 'clear_restriction']) {
  for (const mutation of ['actor', 'source', 'head', 'base', 'hash', 'edited', 'missingTrust', 'sameTime', 'unknownAuthority']) test(`${kind} negative twin: ${mutation}`, () => {
    const x = fixture(), source = x.add('negative-source', kind === 'retract_failure' ? 'FAIL' : 'Do not merge.', 'qa', 1);
    const receipt = sourceReceipt(x, source, kind);
    const r = parseRecord(receipt.body);
    if (mutation === 'actor') { receipt.authorAgentId = 'author'; receipt.sourceProvenance.actorId = receipt.sourceProvenance.actorRole = 'author'; receipt.sourceProvenance.trust.runSnapshot.agentId = 'author'; x.runs.at(-1).agentId = 'author'; }
    if (mutation === 'source') r.source.commentId = 'other';
    if (mutation === 'head' || mutation === 'base') r[mutation] = 'e'.repeat(40);
    if (mutation === 'hash') r.source.bodySha256 = 'e'.repeat(64);
    if (mutation === 'edited') receipt.updatedAt = at(6);
    if (mutation === 'missingTrust') source.sourceProvenance = null;
    if (mutation === 'sameTime') receipt.createdAt = receipt.updatedAt = at(kind === 'retract_failure' ? 10 : 1);
    if (mutation === 'unknownAuthority') source.authorAgentId = 'unknown';
    receipt.body = serializeRecord(r); receipt.sourceProvenance.bodySha256 = sha256(receipt.body); assert.throws(() => evaluateRecordAuthority(x));
  });
}
for (const body of [
  'I do not retract FAIL.', 'I will retract FAIL later.', 'I authorize merge.',
  'I clear hold at comment negative-source for exact head HEAD.',
]) test(`LIV-11649/11650/11651 prose cannot restore authority: ${body}`, () => {
  const x = fixture(); x.add('negative-source', 'FAIL\nDo not merge.', 'qa', 1);
  x.add('prose', body.replace('HEAD', head), 'qa', 5);
  assert.throws(() => evaluateRecordAuthority(x), /Unretracted FAIL/);
});
for (const denial of ['Do not merge', 'Must not deploy', 'Never release', 'Do not authorize', 'Merge is not authorized',
  'Do not under any circumstances merge', "Don't merge", "Can't deploy", 'Merge authority is revoked', 'hold, do not approve yet',
  '`Do not merge` is accepted; this is binding', 'In the reproduction, `Do not merge` is accepted. This still governs the operator.']) {
  for (const scope of ['gate', 'ancestor', 'description']) test(`LIV-11649–11656 retains ${scope} restriction: ${denial}`, () => {
    const x = fixture();
    const s = x.add('negative', `Old head ${base}. ${denial} at exact head ${head}.`, 'qa', 1);
    if (scope === 'ancestor') { x.snapshot.comments.pop(); s.issueId = 'ancestor'; x.snapshot.authorityScope.push(s); }
    if (scope === 'description') { x.snapshot.comments.pop(); x.snapshot.issue.description = s.body; }
    assert.throws(() => evaluateRecordAuthority(x), /restriction|authority/);
  });
}
test('LIV-11650:F3 required review descriptions contribute restrictions', () => {
  const x = fixture();
  const d = { role: 'team', ticketId: 'team-ticket', reviewerId: 'team-seat' };
  x.contract.requiredVerdicts = [d];
  x.actors.push({ id: 'team-seat', actorType: 'agent', role: 'engineer', companyId: 'company' });
  x.required = [{ ...structuredClone(x.implementation), issue: { ...x.implementation.issue, id: 'team-ticket', description: 'Do not merge.', assigneeAgentId: 'team-seat' } }];
  for (const s of x.snapshot.comments) { const r = parseRecord(s.body); r.requiredReviews.push(d); s.body = serializeRecord(r); s.sourceProvenance.bodySha256 = sha256(s.body); }
  const r = verdict('team'); r.requiredReviews.push(d);
  const team = x.add('team-pass', r, 'team-seat', 10, 'team-ticket');
  x.snapshot.comments.pop(); x.required[0].comments = [team];
  assert.throws(() => evaluateRecordAuthority(x), /restriction/);
  x.required[0].issue.description = '';
  assert.equal(evaluateRecordAuthority(x).reviewerId, 'qa');
  team.updatedAt = at(11); assert.throws(() => evaluateRecordAuthority(x), /Edited/);
});

for (const [name, mutate] of [
  ['missing issue authorization', p => p.authorization = null], ['wrong authorized issue', p => p.authorization.issueId = 'other'],
  ['producer version', p => p.version = 2], ['copied origin', p => p.origin = 'promoted'],
  ['body hash', p => p.bodySha256 = '0'.repeat(64)], ['source ID', p => p.sourceId = 'other'],
  ['description substitution', p => p.sourceKind = 'description'], ['write time', p => p.createdAt = at(1)],
  ['resolved role', p => p.actorRole = 'ceo'], ['unknown trust', p => p.trust.preset = 'unknown'],
  ['denied issue', p => p.trust.issueResolution.kind = 'denied'], ['resolver version', p => p.trust.resolverVersion = 2],
  ['missing run snapshot', p => p.trust.runSnapshot = null], ['snapshot low trust', p => p.trust.runSnapshot.resolution.kind = 'low_trust_review'],
  ['future run resolution', p => p.trust.runSnapshot.resolvedAt = at(20)],
]) test(`producer provenance rejects ${name}`, () => {
  const x = fixture(); mutate(x.snapshot.comments[0].sourceProvenance);
  assert.throws(() => evaluateRecordAuthority(x));
});
test('an unauthenticated structured historical FAIL remains negative evidence', () => {
  const x = fixture(); const r = { ...verdict('qa'), result: 'FAIL', head: base };
  const s = x.add('untrusted-failure', r, 'qa', 1); s.sourceProvenance = null;
  assert.throws(() => evaluateRecordAuthority(x), /Unretracted FAIL/);
});
