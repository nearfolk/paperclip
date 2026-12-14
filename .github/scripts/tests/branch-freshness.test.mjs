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
  await assert.rejects(refreshEvent({ GITHUB_EVENT_NAME: 'push', GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: '123' }, {}, async (...args) => args[0].includes('/pulls?') ? [{ number: 7, base: { ref: 'master' } }, { number: 8, base: { ref: 'master' } }] : x.fetch(...args)));
  assert.deepEqual(x.statuses.map(s => s.state), ['pending', 'error', 'pending', 'success']);
});
