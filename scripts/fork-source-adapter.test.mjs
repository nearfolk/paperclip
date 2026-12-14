import test from 'node:test';
import assert from 'node:assert/strict';
import { adaptSourceHistory, collectSourceTicket } from './fork-source-adapter.mjs';
import { sha256 } from './fork-release-record.mjs';

function fixture() {
  const at = '2026-11-25T12:00:00Z';
  const issue = { id: 'issue', companyId: 'company', ancestors: [], description: 'current', descriptionRevisionId: 'r2', descriptionRevisionNumber: 2 };
  const history = { version: 1, issueId: issue.id, companyId: issue.companyId, description: issue.description,
    descriptionRevisionId: issue.descriptionRevisionId, descriptionRevisionNumber: 2, commentCount: 1, revisionCount: 2,
    comments: [{ id: 'c1', companyId: 'company', issueId: 'issue', body: 'FAIL old head', createdAt: at, updatedAt: at, sourceProvenance: null }],
    descriptionRevisions: ['Do not merge', 'current'].map((body, n) => ({ id: `r${n+1}`, companyId: 'company', issueId: 'issue',
      revisionNumber: n+1, body, bodySha256: sha256(body), recordKind: 'revision', createdAt: at, sourceProvenance: null })) };
  const responses = { '/issues/issue': issue, '/issues/issue/comments': history.comments, '/issues/issue/activity': [], '/issues/issue/interactions': [] };
  return { issue, history, responses, read: async p => { assert.ok(p in responses, p); return structuredClone(responses[p]); } };
}
test('supported current APIs retain negative evidence without claiming historical completeness', async () => {
  const x = fixture(), s = await collectSourceTicket('issue', x.read);
  assert.equal(s.historyComplete, false);
  assert.equal(s.descriptionSources[0].body, 'current');
  assert.equal(s.descriptionSources[0].authorAgentId, null);
  assert.equal(s.comments[0].body, 'FAIL old head');
});
for (const [name, mutate] of [
  ['absent producer version', x => delete x.history.version],
  ['truncated comments', x => x.history.comments = []],
  ['truncated revisions', x => x.history.descriptionRevisions.pop()],
  ['duplicate revision', x => x.history.descriptionRevisions[1].id = 'r1'],
  ['unordered revision', x => x.history.descriptionRevisions.reverse()],
  ['wrong hash', x => x.history.descriptionRevisions[0].body += ' tampered'],
  ['cross-company revision', x => x.history.descriptionRevisions[0].companyId = 'elsewhere'],
  ['cross-issue comment', x => x.history.comments[0].issueId = 'elsewhere'],
  ['current body drift', x => x.issue.description += ' changed'],
  ['current pointer drift', x => x.issue.descriptionRevisionId = 'r3'],
  ['edited comment', x => x.history.comments[0].updatedAt = '2026-11-25T12:01:00Z'],
  ['deleted comment', x => x.history.comments[0].deletedAt = '2026-11-25T12:01:00Z'],
  ['forged legacy creation time', x => x.history.descriptionRevisions[0].recordKind = 'legacy_observation'],
]) test(`adapter rejects ${name}`, async () => {
  const x = fixture(); mutate(x);
  assert.throws(() => adaptSourceHistory(x.issue, x.history));

});
test('unknown legacy current description never borrows creator or issue timestamps', () => {
  const x = fixture();
  Object.assign(x.issue, { descriptionRevisionId: null, descriptionRevisionNumber: 0, createdByAgentId: 'cto', createdAt: '2026-01-01T00:00:00Z' });
  Object.assign(x.history, { descriptionRevisionId: null, descriptionRevisionNumber: 0, revisionCount: 0, descriptionRevisions: [] });
  const [s] = adaptSourceHistory(x.issue, x.history).descriptionSources;
  assert.equal(s.authorAgentId, null); assert.equal(s.createdAt, null); assert.equal(s.revisionId, null);
});
for (const resource of ['comments', 'activity', 'interactions', 'issue']) test(`collector rejects movement in ${resource} across reads`, async () => {
  const x = fixture(), counts = new Map();
  await assert.rejects(collectSourceTicket('issue', async p => {
    const c = (counts.get(p) ?? 0) + 1; counts.set(p, c);
    const value = await x.read(p);
    if (c > 1 && p.endsWith(`/${resource}`)) {
      if (Array.isArray(value)) value.push({ id: 'new-record' });
      else value.changed = true;
    }
    return value;
  }), /moving source history/);
});
for (const resource of ['comments', 'activity', 'interactions', 'issue']) test(`collector fails on unavailable ${resource}`, async () => {
  const x = fixture();
  await assert.rejects(collectSourceTicket('issue', async p => {
    if (p.endsWith(`/${resource}`)) throw new Error('403/timeout/transport');
    return x.read(p);
  }));
});
test('collector validates current ancestor descriptions and company bindings', async () => {
  const x = fixture(), a = fixture();
  x.issue.ancestors = [{ id: 'ancestor' }];
  a.issue.id = a.history.issueId = 'ancestor';
  a.history.comments[0].issueId = 'ancestor';
  for (const r of a.history.descriptionRevisions) r.issueId = 'ancestor';
  // Explicit routes keep references unambiguous.
  x.responses['/issues/ancestor'] = a.issue; x.responses['/issues/ancestor/comments'] = a.history.comments;
  x.responses['/issues/ancestor/activity'] = []; x.responses['/issues/ancestor/interactions'] = [];
  const s = await collectSourceTicket('issue', x.read);
  assert.equal(s.authorityScope.length, 2);
  assert.equal(s.authorityScope[0].body, 'current');
  a.history.comments[0].companyId = 'other';
  await assert.rejects(collectSourceTicket('issue', x.read), /comment identity/);

});

test('unsupported source-history is never requested and existing authority predicates remain closed', async () => {
  const x = fixture();
  const s = await collectSourceTicket('issue', async path => {
    assert.equal(path.includes('source-history'), false);
    return x.read(path);
  });
  assert.equal(s.historyComplete, false);
  assert.match(s.authorityLimit, /write-time trust/);
});
