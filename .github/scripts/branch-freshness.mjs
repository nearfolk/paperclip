import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ghFetch } from './get-bot-token.mjs';

export const BASES = ['master'];
const sha = value => /^[a-f0-9]{40}$/.test(value ?? '');
export async function refreshFreshness({ repo, token, number, runId }, fetch = ghFetch) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[1-9]\d*$/.test(String(number)) || !/^[1-9]\d*$/.test(String(runId))) throw new Error('Invalid freshness scope');
  const path = `/repos/${repo}`;
  const pr = await fetch(`${path}/pulls/${number}`, token);
  if (pr.state !== 'open' || !BASES.includes(pr.base?.ref) || pr.base?.repo?.full_name !== repo || !sha(pr.head?.sha) || !sha(pr.base?.sha)) throw new Error('Invalid PR freshness pair');
  const head = pr.head.sha, base = pr.base.sha;
  const status = (state, description) => fetch(`${path}/statuses/${head}`, token, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state, context: 'branch-freshness', description, target_url: `https://github.com/${repo}/actions/runs/${runId}` }),
  });
  await status('pending', `base:${base}`);
  try {
    const comparison = await fetch(`${path}/compare/${base}...${head}`, token);
    if (comparison.base_commit?.sha !== base || comparison.behind_by !== 0 || !['ahead', 'identical'].includes(comparison.status)) throw new Error('Base is ahead or comparison incomplete');
    const current = await fetch(`${path}/pulls/${number}`, token);
    const ref = await fetch(`${path}/git/ref/heads/${pr.base.ref}`, token);
    if (current.state !== 'open' || current.head?.sha !== head || current.base?.sha !== base || current.base?.ref !== pr.base.ref || current.base?.repo?.full_name !== repo || ref.object?.sha !== base) throw new Error('Freshness pair moved');
    await status('success', `base:${base}`);
  } catch (error) {
    await status('error', 'Freshness unavailable; rerun after resolving base/head');
    throw error;
  }
}
export async function refreshEvent(env, event, fetch = ghFetch) {
  const repo = env.GITHUB_REPOSITORY, token = env.GH_TOKEN;
  let numbers;
  if (env.GITHUB_EVENT_NAME === 'pull_request_target') numbers = [event.number];
  else {
    // Manual dispatch selects an arbitrary branch/tag for github.sha. It must
    // never execute that ref's script with status-write permission.
    if (env.GITHUB_EVENT_NAME !== 'push') throw new Error('Unsupported freshness event');
    if (!BASES.some(base => env.GITHUB_REF === `refs/heads/${base}`) || event.ref !== env.GITHUB_REF)
      throw new Error('Unsupported freshness push ref');
    const prs = [];
    for (let page = 1; ; page++) {
      const rows = await fetch(`/repos/${repo}/pulls?state=open&per_page=100&page=${page}`, token);
      if (!Array.isArray(rows)) throw new Error('Malformed PR inventory');
      for (const row of rows) {
        if (!row || typeof row !== 'object' || !Number.isSafeInteger(row.number) || row.number < 1 ||
            !row.base || typeof row.base !== 'object' || Array.isArray(row.base) ||
            typeof row.base.ref !== 'string' || !row.base.ref.trim() ||
            /[\s\x00-\x1f\x7f]/.test(row.base.ref)) throw new Error('Malformed PR inventory row');
      }
      prs.push(...rows);
      if (rows.length < 100) break;
      if (page >= 100) throw new Error('PR inventory exceeds bound');
    }
    if (new Set(prs.map(p => p.number)).size !== prs.length) throw new Error('Moving PR inventory');
    numbers = prs.filter(p => BASES.includes(p.base?.ref)).map(p => p.number);
    if (new Set(numbers).size !== numbers.length) throw new Error('Moving PR inventory');
  }
  // One failed PR must not prevent stale siblings from being invalidated.
  const errors = [];
  for (const number of numbers) {
    try { await refreshFreshness({ repo, token, number, runId: env.GITHUB_RUN_ID }, fetch); }
    catch (error) { errors.push(error); }
  }
  if (errors.length) throw new Error('One or more freshness checks failed');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  refreshEvent(process.env, JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8')))
    .catch(() => { console.error('Freshness update failed; no eligibility implied'); process.exitCode = 1; });
}
