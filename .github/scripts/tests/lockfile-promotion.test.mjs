import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyArtifact, verifyLockfilePromotion, downloadArtifact, GENERATOR_FILES, pages } from '../lockfile-promotion.mjs';
import { generationReceipt } from '../lockfile-generation-receipt.mjs';
import { BASES, REPO, canonical, hash, readTree, readBlob } from '../immutable-ci-evidence.mjs';
const base = 'b'.repeat(40), head = 'a'.repeat(40);
function fixture(baseRef = 'master') {
  const blobs = new Map();
  const blob = (path, bytes) => {
    bytes = Buffer.from(bytes); const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
    blobs.set(sha, { sha, content: bytes.toString('base64'), size: bytes.length, encoding: 'base64' });
    return { path, mode: '100644', type: 'blob', sha };
  };
  const tree = Object.keys(GENERATOR_FILES).map(p => blob(p, readFileSync(new URL(`../../../${p}`, import.meta.url))));
  tree.push(blob('pnpm-lock.yaml', 'old lockfile'));
  tree.sort((a,b) => a.path < b.path ? -1 : 1);
  const lockfile = Buffer.from('generated lockfile\n');
  const candidate = tree.map(e => e.path === 'pnpm-lock.yaml' ? blob(e.path, lockfile) : e);
  const run = { id: 20, run_attempt: 1, path: '.github/workflows/refresh-lockfile.yml', event: 'push',
    repository: { full_name: REPO }, head_repository: { full_name: REPO }, head_sha: base, head_branch: baseRef, status: 'completed', conclusion: 'success' };
  const artifact = { id: 30, expired: false, digest: `sha256:${'e'.repeat(64)}`, name: `lockfile-${base}-20-1`, workflow_run: { id: 20, head_sha: base, head_branch: baseRef } };
  const env = { GITHUB_REPOSITORY: REPO, GITHUB_REF: `refs/heads/${baseRef}`, GITHUB_SHA: base, GITHUB_RUN_ID: '20', GITHUB_RUN_ATTEMPT: '1' };
  const receipt = generationReceipt(env, tree, lockfile);
  const files = { 'pnpm-lock.yaml': lockfile, 'generation.json': Buffer.from(canonical(receipt) + '\n') };
  const pr = { state: 'open', head: { sha: head }, base: { sha: base, ref: baseRef, repo: { full_name: REPO } } };
  const calls = [];
  const x = { tree, candidate, run, artifact, files, lockfile, base, baseRef, pr, calls, blobs };
  const fetchFromGitHub = async url => {
    calls.push(url); const p = url.replace(`/repos/${REPO}/`, '');
    let r;
    if (p === 'pulls/7') r = x.pr;
    else if (p === `git/ref/heads/${baseRef}`) r = { object: { sha: x.base } };
    else if (p === `git/commits/${base}`) r = { sha: base, tree: { sha: 'c'.repeat(40) } };
    else if (p === `git/commits/${head}`) r = { sha: head, tree: { sha: 'd'.repeat(40) } };
    else if (p.startsWith('git/trees/')) { const b = p.includes('c'.repeat(40)); r = { sha: (b ? 'c' : 'd').repeat(40), truncated: false, tree: b ? x.tree : x.candidate }; }
    else if (p.startsWith('git/blobs/')) r = blobs.get(p.slice(10));
    else if (p.startsWith('actions/workflows/')) r = { total_count: 1, workflow_runs: [x.run] };
    else if (p === 'actions/runs/20') r = x.run;
    else if (p.startsWith('actions/runs/20/artifacts')) r = { total_count: 1, artifacts: [x.artifact] };
    else if (p === 'actions/artifacts/30') r = x.artifact;
    else assert.fail(`Unexpected API ${p}`);
    return structuredClone(r);
  };
  x.fetchFromGitHub = fetchFromGitHub;
  x.verify = (fetcher = fetchFromGitHub) => verifyLockfilePromotion({ repo: REPO, number: 7, head, base, fetchFromGitHub: fetcher, download: async () => x.files });
  return x;
}
for (const baseRef of BASES) test(`artifact-bound lockfile promotion succeeds at ${baseRef}`, async () => {
  const x = fixture(baseRef); const r = await x.verify(); assert.equal(r.lockfileSha256, hash(x.lockfile)); assert.equal(r.baseRef, baseRef);
});
for (const [name, mutate] of [
  ['failed run', x => x.run.conclusion = 'failure'], ['pending run', x => x.run.status = 'in_progress'],
  ['skipped run', x => x.run.conclusion = 'skipped'], ['wrong event', x => x.run.event = 'pull_request'],
  ['wrong workflow', x => x.run.path = 'other.yml'], ['wrong run head', x => x.run.head_sha = head],
  ['fork source', x => x.run.head_repository.full_name = 'other/repo'], ['wrong repository', x => x.run.repository.full_name = 'other/repo'],
  ['wrong ref', x => x.run.head_branch = 'other'], ['wrong attempt', x => x.run.run_attempt = 2],
  ['expired artifact', x => x.artifact.expired = true], ['wrong artifact run', x => x.artifact.workflow_run.id = 99],
  ['wrong artifact base', x => x.artifact.workflow_run.head_sha = head], ['wrong artifact ref', x => x.artifact.workflow_run.head_branch = 'other'],
  ['wrong artifact name', x => x.artifact.name = 'chore/refresh-lockfile'],
  ['different bytes', x => x.files['pnpm-lock.yaml'] = Buffer.from('manual edit')],
  ['extra archive entry', x => x.files['../escape'] = Buffer.from('untrusted')],
  ['missing receipt', x => delete x.files['generation.json']], ['bad receipt', x => x.files['generation.json'] = Buffer.from('{')],
  ['edited receipt', x => x.files['generation.json'] = Buffer.from(x.files['generation.json'].toString().replace(base, head))],
  ['missing generator', x => x.tree.shift()], ['symlink output', x => x.candidate.find(e => e.path === 'pnpm-lock.yaml').mode = '120000'],
  ['changed input', x => x.candidate[0] = { ...x.candidate[0], sha: head }],
  ['deleted lockfile', x => x.candidate = x.candidate.filter(e => e.path !== 'pnpm-lock.yaml')],
  ['already identical', x => x.candidate = x.tree], ['base moved', x => x.base = head], ['retarget', x => x.pr.base.ref = 'other'],
]) test(`promotion rejects ${name}`, async () => { const x = fixture(); mutate(x); await assert.rejects(x.verify()); });
for (const status of [401,403,404,429,500]) test(`API ${status} cannot authorize artifact promotion`, async () => {
  const x = fixture(); await assert.rejects(x.verify(async p => { if (p.includes('/artifacts')) throw Object.assign(new Error('API failed'), { status }); return x.fetchFromGitHub(p); }));
});
for (const field of ['inputTreeSha256','lockfileSha256','runId','runAttempt','base','baseRef','repository']) test(`receipt rejects mismatched ${field}`, () => {
  const x = fixture(), r = JSON.parse(x.files['generation.json']); r[field] = 'wrong'; x.files['generation.json'] = Buffer.from(canonical(r)+'\n');
  assert.throws(() => verifyArtifact(x));
});
for (const endpoint of ['actions/runs/20', 'actions/artifacts/30', 'git/ref/heads/master', 'pulls/7']) test(`movement on second ${endpoint} read rejects`, async () => {
  const x = fixture(); let seen = 0;
  await assert.rejects(x.verify(async p => { const r = await x.fetchFromGitHub(p); if (p.endsWith(endpoint) && ++seen === (endpoint === 'actions/artifacts/30' ? 1 : 2)) {
    if (endpoint === 'pulls/7') r.head.sha = base;
    else if (endpoint.startsWith('git/')) r.object.sha = head;
    else r.status = 'changed';
  } return r; }));
});
for (const mutation of ['count', 'duplicate', 'malformed']) test(`artifact pagination rejects ${mutation}`, async () => {
  await assert.rejects(pages(async () => mutation === 'count' ? { total_count: 2, artifacts: [{ id: 1 }] }
    : mutation === 'duplicate' ? { total_count: 2, artifacts: [{ id: 1 }, { id: 1 }] } : { total_count: 1, artifacts: {} }, 'artifacts', 'artifacts'));
});
test('generator digests match reviewed source bytes', () => {
  for (const [p, d] of Object.entries(GENERATOR_FILES)) assert.equal(hash(readFileSync(new URL(`../../../${p}`, import.meta.url))), d);
});
for (const mutate of [r => r.truncated = true, r => r.tree.push(r.tree[0]), r => r.sha = head]) test(`immutable tree rejects ${mutate}`, async () => {
  const x = fixture(); await assert.rejects(readTree(async p => { const r = await x.fetchFromGitHub(`/repos/${REPO}/${p}`); if (p.startsWith('git/trees/')) mutate(r); return r; }, base));
});
test('blob bytes must match their Git object hash', async () => {
  const x = fixture(), entry = x.tree[0]; x.blobs.get(entry.sha).content = Buffer.from('forged').toString('base64');
  await assert.rejects(readBlob(p => x.fetchFromGitHub(`/repos/${REPO}/${p}`), entry));
});
for (const variant of ['valid', 'wrong digest', 'duplicate entry', 'path traversal', 'download error', 'unzip error']) test(`archive handling: ${variant}`, async () => {
  const archive = Buffer.from('fixture archive');
  const artifact = { id: 30, digest: `sha256:${hash(archive)}` };
  if (variant === 'wrong digest') artifact.digest = `sha256:${'0'.repeat(64)}`;
  const execute = (bin, args, options) => {
    assert.equal(options.stdio[0], 'ignore');
    if (bin === 'gh') {
      assert.deepEqual(args, ['api', `repos/${REPO}/actions/artifacts/30/zip`]);
      if (variant === 'download error') throw new Error('timeout');
      return archive;
    }
    assert.equal(bin, 'unzip');
    if (variant === 'unzip error') throw new Error('bad archive');
    if (args[0] === '-Z1') return Buffer.from('generation.json\npnpm-lock.yaml\n' +
      (variant === 'duplicate entry' ? 'pnpm-lock.yaml\n' : variant === 'path traversal' ? '../escape\n' : ''));
    assert.equal(args[0], '-p'); assert.ok(['generation.json','pnpm-lock.yaml'].includes(args[2]));
    return Buffer.from('only data');
  };
  if (variant === 'valid') assert.deepEqual(Object.keys(await downloadArtifact(artifact, undefined, execute)).sort(), ['generation.json','pnpm-lock.yaml']);
  else await assert.rejects(downloadArtifact(artifact, undefined, execute));
});

// Real ZIPs exercise enumeration and the complete promotion path. Only network
// responses are injected; zip creation and every unzip call use the real tools.
for (const extra of [null, ' ', '   ', '\t', '\n', 'extra.txt', 'generation.json ']) {
  for (const position of ['first', 'last']) test(`real ZIP inventory ${JSON.stringify(extra)} ${position}`, async () => {
    const x = fixture();
    const dir = mkdtempSync(join(tmpdir(), 'lockfile-zip-test-'));
    try {
      const names = ['generation.json', 'pnpm-lock.yaml'];
      if (extra !== null) {
        x.files[extra] = Buffer.from('unexpected member');
        if (position === 'first') names.unshift(extra); else names.push(extra);
      } else if (position === 'first') names.reverse();
      for (const name of names) writeFileSync(join(dir, name), x.files[name]);
      const path = join(dir, 'fixture.zip');
      execFileSync('zip', ['-q', path, '--', ...names], { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] });
      const archive = readFileSync(path);
      x.artifact.digest = `sha256:${hash(archive)}`;
      let streamed = 0;
      const execute = (bin, args, options) => {
        if (bin === 'gh') {
          assert.deepEqual(args, ['api', `repos/${REPO}/actions/artifacts/30/zip`]);
          return archive;
        }
        assert.equal(bin, 'unzip');
        if (args[0] === '-p') streamed++;
        return execFileSync(bin, args, options);
      };
      const download = (artifact, token) => downloadArtifact(artifact, token, execute);
      const promote = () => verifyLockfilePromotion({ repo: REPO, number: 7, head, base,
        fetchFromGitHub: x.fetchFromGitHub, download });
      if (extra === null) {
        assert.deepEqual(await download(x.artifact), x.files);
        assert.equal((await promote()).lockfileSha256, hash(x.lockfile));
        assert.equal(streamed, 4);
      } else {
        await assert.rejects(download(x.artifact), /download or validation failed/);
        await assert.rejects(promote(), /download or validation failed/);
        assert.equal(streamed, 0, 'reject inventory before streaming member bytes');
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
}
