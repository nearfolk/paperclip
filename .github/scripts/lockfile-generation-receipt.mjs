import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { BASES, REPO, canonical, hash } from './immutable-ci-evidence.mjs';
export function generationReceipt(env, tree, lockfile) {
  if (env.GITHUB_REPOSITORY !== REPO || !BASES.some(b => env.GITHUB_REF === `refs/heads/${b}`)
    || !/^[a-f0-9]{40}$/.test(env.GITHUB_SHA ?? '') || !/^[1-9]\d*$/.test(env.GITHUB_RUN_ID ?? '')
    || !/^[1-9]\d*$/.test(env.GITHUB_RUN_ATTEMPT ?? '')) throw new Error('Invalid generation identity');
  return { version: 1, repository: REPO, baseRef: env.GITHUB_REF.slice(11), base: env.GITHUB_SHA,
    runId: Number(env.GITHUB_RUN_ID), runAttempt: Number(env.GITHUB_RUN_ATTEMPT),
    inputTreeSha256: hash(canonical(tree)), lockfileSha256: hash(lockfile) };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const raw = execFileSync('git', ['ls-tree', '-r', '-z', process.env.GITHUB_SHA], { encoding: 'utf8' });
  const tree = raw.slice(0, -1).split('\0').map(line => {
    const m = /^(\d{6}) (blob|commit) ([a-f0-9]{40})\t([\s\S]+)$/.exec(line);
    if (!m) throw new Error('Invalid generation input tree');
    return { mode: m[1], type: m[2], sha: m[3], path: m[4] };
  }).sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  writeFileSync('generation.json', canonical(generationReceipt(process.env, tree, readFileSync('pnpm-lock.yaml'))) + '\n');
}
