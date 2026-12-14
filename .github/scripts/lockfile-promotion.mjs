import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ghFetch } from './get-bot-token.mjs';
import { assertCurrentPair } from './immutable-pr-diff.mjs';
import { BASES, REPO, canonical, hash, readTree, readBlob, changedEntries } from './immutable-ci-evidence.mjs';
export const GENERATOR_FILES = {
  '.github/workflows/refresh-lockfile.yml': '31e5c0c53088220130aa51fa26fa05fda873d89cb24df9e9574a2a04f5b8e4d0',
  '.github/scripts/lockfile-generation-receipt.mjs': '1de648ea47c2335ee3e0412fdca96ab8ad1041fc22ef5fc5fb7bffa1092ec04a',
  '.github/scripts/immutable-ci-evidence.mjs': '368178d61e49963c7cd7ca362d4e4694fc555c7fea9f3fc12022c33556246e85',
};
const fail = message => { throw new Error(message); };
export async function pages(api, path, key) {
  let count, rows = [];
  for (let page = 1; page <= 1000; page++) {
    const r = await api(`${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
    if (!Number.isSafeInteger(r.total_count) || r.total_count < 0 || !Array.isArray(r[key])
      || (count !== undefined && count !== r.total_count)) fail('Incomplete or moving artifact/run pages');
    count = r.total_count; rows.push(...r[key]);
    if (rows.length >= count || r[key].length < 100) {
      if (rows.length !== count || new Set(rows.map(r => r.id)).size !== count) fail('Truncated or duplicate artifact/run pages');
      return rows;
    }
  }
  fail('Artifact/run pagination bound exceeded');
}
export function verifyGenerator({ run, artifact, base, baseRef }) {
  if (run.path !== '.github/workflows/refresh-lockfile.yml' || !['push', 'workflow_dispatch'].includes(run.event)
    || run.repository?.full_name !== REPO || run.head_repository?.full_name !== REPO
    || run.head_sha !== base || run.head_branch !== baseRef || run.status !== 'completed' || run.conclusion !== 'success'
    || !Number.isSafeInteger(run.id) || run.id <= 0 || !Number.isSafeInteger(run.run_attempt) || run.run_attempt <= 0) fail('Untrusted or unsuccessful generator run');
  if (!Number.isSafeInteger(artifact.id) || artifact.id <= 0 || artifact.expired !== false
    || artifact.name !== `lockfile-${base}-${run.id}-${run.run_attempt}`
    || artifact.workflow_run?.id !== run.id || artifact.workflow_run?.head_sha !== base
    || artifact.workflow_run?.head_branch !== baseRef) fail('Artifact run/base/attempt mismatch');
  if (!/^sha256:[a-f0-9]{64}$/.test(artifact.digest ?? '')) fail('Artifact digest unavailable');
}
export function verifyArtifact({ run, artifact, base, baseRef, tree, lockfile, files }) {
  verifyGenerator({ run, artifact, base, baseRef });
  if (Object.keys(files).sort().join(',') !== 'generation.json,pnpm-lock.yaml') fail('Unexpected artifact inventory');
  const receipt = JSON.parse(files['generation.json'].toString('utf8'));
  const expected = { version: 1, repository: REPO, base, baseRef, runId: run.id, runAttempt: run.run_attempt,
    inputTreeSha256: hash(canonical(tree)), lockfileSha256: hash(lockfile) };
  if (files['generation.json'].toString('utf8') !== canonical(expected) + '\n' || canonical(receipt) !== canonical(expected)
    || !Buffer.from(files['pnpm-lock.yaml']).equals(lockfile)) fail('Artifact input/hash/bytes mismatch');
  return { ...expected, artifactId: artifact.id, artifactDigest: artifact.digest };
}
// Download the immutable artifact without executing or extracting candidate files.
// gh handles GitHub's authenticated redirect; unzip streams only two fixed names.
export async function downloadArtifact(artifact, token, execute = execFileSync) {
  const dir = mkdtempSync(join(tmpdir(), 'lockfile-artifact-'));
  try {
    const archive = execute('gh', ['api', `repos/${REPO}/actions/artifacts/${artifact.id}/zip`], {
      env: token ? { ...process.env, GH_TOKEN: token } : process.env, timeout: 30_000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (artifact.digest !== `sha256:${hash(archive)}`) fail('Artifact archive digest mismatch');
    const path = join(dir, 'artifact.zip'); writeFileSync(path, archive);
    const unzip = args => execute('unzip', args, { timeout: 10_000, maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
    // Remove only unzip's final line delimiter. Whitespace is part of a member
    // name, including a name made entirely of spaces; never trim the inventory.
    const entries = unzip(['-Z1', path]).toString('utf8').split('\n');
    if (entries.pop() !== '' || entries.length !== 2
      || entries.sort()[0] !== 'generation.json' || entries[1] !== 'pnpm-lock.yaml') fail('Unexpected or duplicate archive entries');
    return Object.fromEntries(['generation.json', 'pnpm-lock.yaml'].map(name => [name, unzip(['-p', path, name])]));
  } catch { fail('Lockfile artifact download or validation failed'); }
  finally { rmSync(dir, { recursive: true, force: true }); }
}
export async function verifyLockfilePromotion({ token, repo, number, head, base, fetchFromGitHub = ghFetch, download = downloadArtifact }) {
  if (repo !== REPO) fail('Lockfile promotion is restricted to the company repository');
  const api = path => fetchFromGitHub(`/repos/${repo}/${path}`, token);
  const pr = await assertCurrentPair(fetchFromGitHub, token, repo, number, head, base);
  const baseRef = pr.base.ref;
  if (!BASES.includes(baseRef) || (await api(`git/ref/heads/${baseRef}`)).object?.sha !== base) fail('Lockfile base is not current');
  const [tree, candidate] = await Promise.all([readTree(api, base), readTree(api, head)]);
  const diff = changedEntries(tree, candidate);
  if (diff.length !== 1 || diff[0].path !== 'pnpm-lock.yaml' || !diff[0].before || !diff[0].after) fail('Promotion must change only the existing lockfile');
  for (const [path, expected] of Object.entries(GENERATOR_FILES)) {
    if (hash(await readBlob(api, tree.find(e => e.path === path))) !== expected) fail('Generator is not installed at the immutable base');
  }
  const runs = await pages(api, `actions/workflows/refresh-lockfile.yml/runs?head_sha=${base}`, 'workflow_runs');
  const selected = runs.filter(r => r.head_sha === base && r.head_branch === baseRef).sort((a, b) => b.id - a.id)[0];
  if (!selected) fail('No repository-owned generator run for this base');
  const run = await api(`actions/runs/${selected.id}`);
  const artifacts = await pages(api, `actions/runs/${run.id}/artifacts`, 'artifacts');
  const matches = artifacts.filter(a => a.name === `lockfile-${base}-${run.id}-${run.run_attempt}`);
  if (matches.length !== 1) fail('Generator artifact missing or ambiguous');
  const artifact = matches[0];
  verifyGenerator({ run, artifact, base, baseRef });
  const lockfile = await readBlob(api, diff[0].after);
  const receipt = verifyArtifact({ run, artifact, base, baseRef, tree, lockfile, files: await download(artifact, token) });
  if (canonical(await api(`actions/runs/${run.id}`)) !== canonical(run)
    || canonical(await api(`actions/artifacts/${artifact.id}`)) !== canonical(artifact)) fail('Generator evidence changed during verification');
  if (canonical(await pages(api, `actions/workflows/refresh-lockfile.yml/runs?head_sha=${base}`, 'workflow_runs')) !== canonical(runs)) fail('Generator run inventory changed');
  if ((await api(`git/ref/heads/${baseRef}`)).object?.sha !== base) fail('Generation base moved');
  const final = await assertCurrentPair(fetchFromGitHub, token, repo, number, head, base);
  if (final.base.ref !== baseRef) fail('Promotion base retargeted');
  return receipt;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  verifyLockfilePromotion({ token: process.env.GH_TOKEN, repo: process.env.GH_REPO, number: process.env.PR_NUMBER,
    head: process.env.PR_HEAD_SHA, base: process.env.PR_BASE_SHA }).then(r => console.log(JSON.stringify(r))).catch(() => {
    console.error('Manual or unverified pnpm-lock.yaml change rejected. CI artifact promotion evidence is required.'); process.exitCode = 1;
  });
}
