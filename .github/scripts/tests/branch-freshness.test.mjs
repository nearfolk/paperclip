import test from 'node:test';
import assert from 'node:assert/strict';
import { refreshFreshness, BASES, refreshEvent } from '../branch-freshness.mjs';
const head = 'a'.repeat(40), base = 'b'.repeat(40), repo = 'nearfolk/paperclip';
function fixture(baseRef = 'master', mutate = () => {}) {
  const statuses = [];
  let reads = 0;
  const fetch = async (path, _token, options) => {
    if (options?.method) { statuses.push(JSON.parse(options.body)); return {}; }
    let value;
    if (path.includes('/pulls/')) value = { state: 'open', head: { sha: head }, base: { sha: base, ref: baseRef, repo: { full_name: repo } } };
    else if (path.includes('/compare/')) value = { base_commit: { sha: base }, behind_by: 0, status: 'ahead' };
    else if (path.includes('/git/ref/')) value = { object: { sha: base } };
    else assert.fail(path);
    mutate(path, value, ++reads);
    return value;
  };
  return { statuses, fetch };
}
for (const ref of BASES) test(`freshness producer binds success to immutable ${ref}`, async () => {
  const x = fixture(ref);
  await refreshFreshness({ repo, token: 'synthetic', number: 7, runId: 123 }, x.fetch);
  assert.deepEqual(x.statuses.map(s => s.state), ['pending', 'success']);
  assert.equal(x.statuses[1].description, `base:${base}`);
});
for (const [name, mutate] of [
  ['behind', (p, v) => { if (p.includes('/compare/')) v.behind_by = 1; }],
  ['malformed comparison', (p, v) => { if (p.includes('/compare/')) delete v.base_commit; }],
  ['head movement', (p, v, n) => { if (n === 3) v.head.sha = base; }],
  ['base movement', (p, v) => { if (p.includes('/git/ref/')) v.object.sha = head; }],
  ['retarget', (p, v, n) => { if (n === 3) v.base.ref = 'other'; }],
  ...['403', '429', 'timeout', 'malformed JSON'].map(error => [error, (p) => { if (p.includes('/compare/')) throw new Error(error); }]),
]) test(`freshness producer fails closed on ${name}`, async () => {
  const x = fixture('master', mutate);
  await assert.rejects(refreshFreshness({ repo, token: 'synthetic', number: 7, runId: 123 }, x.fetch));
  assert.deepEqual(x.statuses.map(s => s.state), ['pending', 'error']);
});
test('base push checks all applicable PRs even if one comparison fails', async () => {
  let failed = false;
  const x = fixture('master', p => { if (!failed && p.includes('/compare/')) { failed = true; throw new Error('behind'); } });
  await assert.rejects(refreshEvent({ GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/master', GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: '123' }, { ref: 'refs/heads/master' }, async (...args) => args[0].includes('/pulls?') ? [{ number: 7, base: { ref: 'master' } }, { number: 8, base: { ref: 'master' } }] : x.fetch(...args)));
  assert.deepEqual(x.statuses.map(s => s.state), ['pending', 'error', 'pending', 'success']);
});
for (const ref of ['refs/heads/candidate', 'refs/tags/master', ...BASES.map(b => `refs/heads/${b}`)]) {
  test(`manual dispatch rejects ${ref} before any API access`, async () => {
    let calls = 0;
    await assert.rejects(refreshEvent({ GITHUB_EVENT_NAME: 'workflow_dispatch', GITHUB_REF: ref,
      GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: '123' }, { ref }, async () => { calls++; return []; }), /Unsupported freshness event/);
    assert.equal(calls, 0);
  });
}
for (const [ref, eventRef] of [
  ['refs/heads/candidate', 'refs/heads/candidate'],
  ['refs/tags/master', 'refs/tags/master'],
  ['refs/heads/MASTER', 'refs/heads/MASTER'],
  ['refs/heads/master', 'refs/heads/candidate'],
  [undefined, 'refs/heads/master'],
  ['refs/heads/master', undefined],
]) test(`base push rejects untrusted or inconsistent ref ${ref}/${eventRef} before API access`, async () => {
  let calls = 0;
  await assert.rejects(refreshEvent({ GITHUB_EVENT_NAME: 'push', GITHUB_REF: ref,
    GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: '123' }, { ref: eventRef }, async () => { calls++; return []; }), /Unsupported freshness push ref/);
  assert.equal(calls, 0);
});
for (const ref of BASES) test(`approved base push ${ref} refreshes applicable PRs`, async () => {
  const x = fixture(ref);
  await refreshEvent({ GITHUB_EVENT_NAME: 'push', GITHUB_REF: `refs/heads/${ref}`,
    GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: '123' }, { ref: `refs/heads/${ref}` },
  async (...args) => args[0].includes('/pulls?') ? [{ number: 7, base: { ref } }] : x.fetch(...args));
  assert.deepEqual(x.statuses.map(s => s.state), ['pending', 'success']);
});
test('PR event still refreshes its immutable pair', async () => {
  const x = fixture();
  await refreshEvent({ GITHUB_EVENT_NAME: 'pull_request_target', GITHUB_REPOSITORY: repo,
    GITHUB_RUN_ID: '123' }, { number: 7 }, x.fetch);
  assert.deepEqual(x.statuses.map(s => s.state), ['pending', 'success']);
});

for (const bad of [null, {}, {number:7}, {number:7,base:{}}, {number:7,base:{ref:null}}, {number:7,base:{ref:42}}, {number:7,base:{ref:''}}, {number:'7',base:{ref:'master'}}, {number:0,base:{ref:'other'}}, {base:{ref:'other'}}]) {
  for (const badPage of [1, 2]) test(`reject malformed inventory on page ${badPage}: ${JSON.stringify(bad)}`, async () => {
    let pages = 0;
    await assert.rejects(refreshEvent({GITHUB_REPOSITORY:repo,GITHUB_RUN_ID:'123',GITHUB_EVENT_NAME:'push',GITHUB_REF:'refs/heads/master'}, {ref:'refs/heads/master'}, async path => {
      assert.match(path, /pulls\?/); pages++;
      return pages === badPage ? [bad] : Array.from({length:100}, (_,i) => ({number:i+1,base:{ref:'other'}}));
    }), /Malformed/);
    assert.equal(pages, badPage);
  });
}
test('complete out-of-scope inventory is safely omitted', async () => {
  let calls = 0;
  await refreshEvent({GITHUB_REPOSITORY:repo,GITHUB_RUN_ID:'123',GITHUB_EVENT_NAME:'push',GITHUB_REF:'refs/heads/master'}, {ref:'refs/heads/master'}, async path => {
    assert.match(path, /pulls\?/); calls++; return [{number:7,base:{ref:'other'}}];
  });
  assert.equal(calls,1);
});
