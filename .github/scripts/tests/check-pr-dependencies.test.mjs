import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDependencies, resolveBaseRef } from '../check-pr-dependencies.mjs';

const head = 'a'.repeat(40), base = 'b'.repeat(40);
test('dependency API rejects missing or mutable refs even for an empty inventory', async () => {
  for (const value of [undefined, 'main', 'refs/pull/7/head', 'release/1.2']) {
    await assert.rejects(checkDependencies([], '', 'nearfolk/paperclip', 7, base, () => assert.fail('no fetch'), value));
    await assert.rejects(checkDependencies([], '', 'nearfolk/paperclip', 7, value, () => assert.fail('no fetch'), head));
  }
  assert.equal(await resolveBaseRef(() => assert.fail('no fetch'), '', '', 7, base), base);
});

const manifest = pkg => ({ encoding: 'base64', content: Buffer.from(JSON.stringify(pkg)).toString('base64') });
for (const [name, failure] of [
  ['403', Object.assign(new Error('forbidden'), { status: 403 })],
  ['rate limit', Object.assign(new Error('rate limited'), { status: 429 })],
  ['timeout', new Error('timeout')], ['transport', new Error('connection reset')],
]) {
  for (const side of ['base', 'head']) test(`dependency ${side} ${name} rejects incomplete scan`, async () => {
    await assert.rejects(checkDependencies([{ filename: 'package.json', status: 'added' }], '', 'nearfolk/paperclip', 7, base, async path => {
      if (path.endsWith(`ref=${side === 'base' ? base : head}`)) throw failure;
      return manifest({});
    }, head), error => error === failure);
  });
}
for (const data of [{}, { content: 'not base64!' }, manifest(null), manifest([]), manifest({ dependencies: [] }), { content: Buffer.from('{bad').toString('base64') }]) {
  test(`malformed dependency data fails: ${JSON.stringify(data)}`, async () => {
    await assert.rejects(checkDependencies([{ filename: 'package.json', status: 'modified' }], '', 'nearfolk/paperclip', 7, base, async () => data, head), /Malformed/);
  });
}
test('legitimately new manifest counts all dependencies with pinned head/base', async () => {
  const seen = [];
  const result = await checkDependencies([{ filename: 'new/package.json', status: 'added' }], '', 'nearfolk/paperclip', 7, 'b'.repeat(40), async path => {
    seen.push(path);
    if (path.endsWith('b'.repeat(40))) throw Object.assign(new Error('missing'), { status: 404 });
    return manifest({ dependencies: { newdep: '1' }, optionalDependencies: { opt: '2' } });
  }, 'a'.repeat(40));
  assert.match(result.informational[0], /newdep/); assert.match(result.informational[0], /opt/);
  assert.equal(seen.every(p => !p.includes('refs%2Fpull')), true);
});
test('404 for an existing base or for the candidate is an error', async () => {
  for (const status of ['modified', 'added']) await assert.rejects(checkDependencies([{ filename: 'package.json', status }], '', 'nearfolk/paperclip', 7, base, async () => { throw Object.assign(new Error('missing'), { status: 404 }); }, head));
});
test('manifest paths cannot replace the pinned ref query', async () => {
  const paths = [];
  await checkDependencies([{ filename: 'odd?ref=master&x=#/package.json', status: 'modified' }], '', 'nearfolk/paperclip', 7, 'b'.repeat(40), async path => { paths.push(path); return manifest({}); }, 'a'.repeat(40));
  for (const path of paths) {
    const url = new URL(path, 'https://api.github.com');
    assert.equal(url.searchParams.size, 1);
    assert.match(url.searchParams.get('ref'), /^[ab]{40}$/);
    assert.equal(url.hash, '');
  }
});
