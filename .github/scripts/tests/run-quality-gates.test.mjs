import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findExistingComment } from '../run-quality-gates.mjs';

test('findExistingComment: paginates until it finds the commitperclip comment', async () => {
  const seenPaths = [];
  const comment = await findExistingComment(async (path) => {
    seenPaths.push(path);
    if (path.endsWith('page=1')) {
      return Array.from({ length: 100 }, (_, index) => ({
        id: index + 1,
        user: { login: 'someone-else' },
        body: 'unrelated',
      }));
    }
    if (path.endsWith('page=2')) {
      return [{
        id: 200,
        user: { login: 'commitperclip[bot]' },
        body: 'Looks good.\n\n— commitperclip',
      }];
    }
    return [];
  }, 'token', 'paperclipai/paperclip', 6469);

  assert.equal(comment.id, 200);
  assert.deepEqual(seenPaths, [
    '/repos/paperclipai/paperclip/issues/6469/comments?per_page=100&page=1',
    '/repos/paperclipai/paperclip/issues/6469/comments?per_page=100&page=2',
  ]);
});

test('findExistingComment: returns null when no signed comment exists', async () => {
  const comment = await findExistingComment(async () => ([
    {
      id: 1,
      user: { login: 'commitperclip[bot]' },
      body: 'Unsigned status update',
    },
  ]), 'token', 'paperclipai/paperclip', 6469);

  assert.equal(comment, null);
});


test('repository bot updates its signed comment but ignores unsigned and user-spoofed comments', async () => {
  const result = await findExistingComment(async () => [
    { id: 1, user: { login: 'someone-else' }, body: '— commitperclip' },
    { id: 2, user: { login: 'github-actions[bot]' }, body: 'unrelated workflow' },
    { id: 3, user: { login: 'github-actions[bot]' }, body: 'Quality status — commitperclip' },
  ], 'token', 'nearfolk/paperclip', 6);
  assert.equal(result.id, 3);
});

const { runQualityGates } = await import('../run-quality-gates.mjs');
test('quality runner rejects movement during comment pagination before writing a result', async () => {
  const head = 'a'.repeat(40), base = 'b'.repeat(40), repo = 'nearfolk/paperclip';
  let paged = false, writes = 0;
  const fetch = async (path, _token, options) => {
    if (options?.method) { writes++; return {}; }
    if (path.endsWith('/pulls/7')) return { state: 'open', number: 7, body: '', title: 'fix: test', user: { login: 'author' }, head: { sha: paged ? 'c'.repeat(40) : head }, base: { sha: base, ref: 'master', repo: { full_name: repo } } };
    if (path.includes('/comments?')) {
      paged = true;
      return path.endsWith('page=1') ? Array.from({ length: 100 }, (_, id) => ({ id, user: { login: 'other' }, body: '' })) : [];
    }
    assert.fail(path);
  };
  await assert.rejects(runQualityGates({ GH_TOKEN: 'synthetic', GH_REPO: repo, PR_NUMBER: 7, PR_HEAD_SHA: head, PR_BASE_SHA: base }, fetch, async () => []), /stale/);
  assert.equal(writes, 0);
});

for (const ref of ['candidate', undefined]) test(`quality report rejects same-SHA ref ${ref} after pagination`, async () => {
  const head = 'a'.repeat(40), base = 'b'.repeat(40), repo = 'nearfolk/paperclip';
  let paged = false, writes = 0;
  const fetch = async (path, token, options) => {
    if (options?.method) { writes++; return {}; }
    if (path.endsWith('/pulls/7')) return {state:'open',number:7,body:'',title:'fix: test',user:{login:'author'},head:{sha:head},base:{sha:base,ref:paged?ref:'master',repo:{full_name:repo}}};
    if (path.includes('/comments?')) { paged = true; return []; }
    assert.fail(path);
  };
  await assert.rejects(runQualityGates({ GH_TOKEN:'synthetic',GH_REPO:repo,PR_NUMBER:7,PR_HEAD_SHA:head,PR_BASE_SHA:base }, fetch, async () => []), /stale/);
  assert.equal(writes,0);
});
