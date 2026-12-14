#!/usr/bin/env node
import { readTree, changedEntries } from '../.github/scripts/immutable-ci-evidence.mjs';
import { collectInstallation } from './fork-first-install.mjs';
import { verifyLockfilePromotion } from '../.github/scripts/lockfile-promotion.mjs';
import { assertRequiredFailureHistory } from "./fork-required-history.mjs";
import { collectSourceTicket } from "./fork-source-adapter.mjs";
import { evaluateRecordAuthority, snapshotSources } from "./fork-release-authority.mjs";
import { canonical } from "./fork-release-record.mjs";
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseContract, evaluateForkGithub, REPOSITORY } from './fork-gate-policy.mjs';

function command(bin, args, input) {
  try { return execFileSync(bin, args, { encoding: 'utf8', input, timeout: 60_000, maxBuffer: 32 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] }); }
  catch { throw new Error(`${bin} evidence request or operation failed`); }
}
const gh = args => JSON.parse(command('gh', args));
const api = path => gh(['api', `repos/${REPOSITORY}/${path}`]);
function paged(path, key) {
  const pages = gh(['api', '--paginate', '--slurp', `repos/${REPOSITORY}/${path}`]);
  if (!Array.isArray(pages) || !pages.length) throw new Error('Missing paginated evidence');
  if (!key) {
    if (pages.some(p => !Array.isArray(p))) throw new Error('Malformed paginated evidence');
    return pages.flat();
  }
  const count = pages[0].total_count;
  if (!Number.isInteger(count) || pages.some(p => !Array.isArray(p[key]) || p.total_count !== count)) throw new Error('Incomplete or moving paginated evidence');
  const rows = pages.flatMap(p => p[key]);
  if (rows.length !== count || new Set(rows.map(r => r.id)).size !== count) throw new Error('Truncated or duplicate evidence');
  return rows;
}
function content(path, ref) {
  const r = api(`contents/${path}?ref=${ref}`);
  if (r.encoding !== 'base64' || typeof r.content !== 'string') throw new Error('Immutable workflow content unavailable');
  return Buffer.from(r.content, 'base64').toString('utf8');
}
function config() {
  const { PAPERCLIP_API_URL, PAPERCLIP_API_KEY, PAPERCLIP_AGENT_ID } = process.env;
  if (!PAPERCLIP_API_URL || !PAPERCLIP_API_KEY || !PAPERCLIP_AGENT_ID) throw new Error('Authenticated Paperclip operator context required');
  return { url: PAPERCLIP_API_URL.replace(/\/$/, '').replace(/\/api$/, ''), token: PAPERCLIP_API_KEY, operator: PAPERCLIP_AGENT_ID };
}
async function paperclip(path, cfg) {
  // Keep the bearer token off argv and use the same bounded curl path as agents.
  const data = command('curl', ['--fail', '--silent', '--show-error', '--max-time', '30', '--config', '-'],
    `url = ${JSON.stringify(`${cfg.url}/api${path}`)}\nheader = ${JSON.stringify(`Authorization: Bearer ${cfg.token}`)}\n`);
  return JSON.parse(data);
}
export async function ticket(reference, cfg) {
  return collectSourceTicket(reference, path => paperclip(path, cfg));
}
function latestRun(path, head) {
  const runs = paged(`actions/workflows/${path}/runs?head_sha=${head}&per_page=100`, 'workflow_runs')
    .filter(r => r.head_sha === head).sort((a, b) => b.id - a.id);
  if (!runs.length) throw new Error(`No exact-head run: ${path}`);
  return api(`actions/runs/${runs[0].id}`);
}
async function github(contract) {
  const pr = gh(['pr', 'view', String(contract.pr), '--repo', REPOSITORY, '--json', 'state,isDraft,headRefOid,baseRefOid,baseRefName,labels']);
  const base = api(`git/ref/heads/${contract.baseRef}`).object.sha;
  const run = latestRun('pr.yml', contract.head);
  const reviewRun = latestRun('commitperclip-review.yml', contract.head);
  const checks = paged(`commits/${contract.head}/check-runs?per_page=100&filter=latest`, 'check_runs');
  const statuses = paged(`commits/${contract.head}/statuses?per_page=100`);
  return {
    pr, base, statuses, compare: api(`compare/${base}...${contract.head}`),
    workflow: content('.github/workflows/pr.yml', contract.head), run,
    jobs: paged(`actions/runs/${run.id}/attempts/${run.run_attempt}/jobs?per_page=100`, 'jobs'),
    reviewRun, reviewJobs: paged(`actions/runs/${reviewRun.id}/attempts/${reviewRun.run_attempt}/jobs?per_page=100`, 'jobs'),
    reviewLog: contract.bootstrap ? command('gh', ['run', 'view', String(reviewRun.id), '--repo', REPOSITORY, '--log-failed']) : '',
    oldReview: contract.bootstrap ? content('.github/workflows/commitperclip-review.yml', base) : '',
    installation: contract.bootstrap ? await collectInstallation(api, contract) : null,
    checks, reviews: paged(`pulls/${contract.pr}/reviews?per_page=100`), contract,
  };
}
export async function verify(args, cfg = config()) {
  const snapshot = await ticket(args.qaTicket, cfg);
  const contract = parseContract(snapshot.issue, args.head, args.pr);
  if (contract.recordVersion !== 1 || !/^[a-f0-9]{40}$/.test(contract.base ?? '')
    || !/^[a-f0-9]{64}$/.test(contract.manifestDigest ?? '')
    || contract.requiredVerdicts.some(v => !v.ticketId || !v.reviewerId || v.role !== 'team'))
    throw new Error('Authenticated record contract required');
  const identity = await paperclip('/agents/me', cfg);
  if (identity.id !== cfg.operator || !Array.isArray(identity.chainOfCommand)) throw new Error('Operator identity unavailable');
  const agents = await paperclip(`/companies/${encodeURIComponent(identity.companyId)}/agents`, cfg);
  if (!Array.isArray(agents)) throw new Error('Actor roster unavailable');
  const actorFields = list => list.map(a => ({ id: a.id, role: a.role, companyId: a.companyId, actorType: 'agent' })).sort((a, b) => a.id.localeCompare(b.id));
  const actors = actorFields(agents);
  const [histories, required, implementation] = await Promise.all([
    Promise.all(contract.failureHistoryTickets.map(ref => ticket(ref, cfg))),
    Promise.all(contract.requiredVerdicts.map(v => ticket(v.ticketId, cfg))),
    ticket(contract.implementationTicket, cfg),
  ]);
  assertRequiredFailureHistory(contract, histories);
  if ([snapshot, implementation, ...histories, ...required].some(s => s.historyComplete !== true))
    throw new Error('Supported current issue/comments/activity/interactions APIs cannot certify historical completeness; protected activation remains blocked');
  const sources = [snapshot, implementation, ...histories, ...required].flatMap(snapshotSources);
  const runs = await Promise.all([...new Set(sources.map(s => s.createdByRunId).filter(Boolean))]
    .map(id => paperclip(`/heartbeat-runs/${encodeURIComponent(id)}`, cfg)));
  // Board authority comes from explicit write-time membership evidence, never
  // onBehalfOfUserId or a user name in the comment body.
  for (const s of sources) if (s.authorUserId && s.sourceProvenance?.actorType === 'user'
    && s.sourceProvenance.actorId === s.authorUserId && s.sourceProvenance.companyId === identity.companyId
    && s.sourceProvenance.actorRole === 'board' && ['owner', 'admin', 'operator', 'member'].includes(s.sourceProvenance.trust?.membershipRole)
    && s.sourceProvenance.trust?.membershipId) {
    if (!actors.some(a => a.id === s.authorUserId && a.actorType === 'user'))
      actors.push({ id: s.authorUserId, actorType: 'user', role: 'board', companyId: identity.companyId });
  }
  const qa = evaluateRecordAuthority({ snapshot, identity, actors, runs, contract, histories, required, implementation, nowMs: Date.now() });
  // Actor/run metadata is authenticated too and must remain coherent during collection.
  if (canonical(actorFields(agents)) !== canonical(actorFields(await paperclip(`/companies/${encodeURIComponent(identity.companyId)}/agents`, cfg))))
    throw new Error('Actor roster changed');
  for (const run of runs) {
    const fresh = await paperclip(`/heartbeat-runs/${encodeURIComponent(run.id)}`, cfg);
    if (canonical([fresh.agentId, fresh.companyId, fresh.trustSnapshot, fresh.contextSnapshot?.issueId ?? fresh.contextSnapshot?.taskId])
      !== canonical([run.agentId, run.companyId, run.trustSnapshot, run.contextSnapshot?.issueId ?? run.contextSnapshot?.taskId]))
      throw new Error('Run authority metadata changed');
  }
  const state = await github(contract);
  // A lockfile-only release uses the same authenticated QA, timing and operator path.
  // The manifest binds the exact independently reviewed generator/artifact receipt.
  const changed = changedEntries(await readTree(api, contract.base), await readTree(api, contract.head));
  if (changed.some(f => f.path === 'pnpm-lock.yaml') || contract.lockfilePromotion != null) {
    const receipt = await verifyLockfilePromotion({ repo: REPOSITORY, number: contract.pr, head: contract.head, base: contract.base,
      fetchFromGitHub: path => gh(['api', path.slice(1)]) });
    if (!contract.lockfilePromotion || canonical(receipt) !== canonical(contract.lockfilePromotion)) throw new Error('Lockfile release receipt mismatch');
  }
  if (state.base !== contract.base || state.pr.baseRefOid !== contract.base) throw new Error('Receipt base is not the fresh applicable base');
  const evaluation = evaluateForkGithub(state);
  return { qa, contract, state, evaluation };
}
export function parseArgs(argv) {
  if (!['--verify', '--merge'].includes(argv[0])) throw new Error('Choose --verify or --merge');
  const args = { mode: argv[0] };
  for (let i = 1; i < argv.length; i += 2) {
    const field = { '--pr': 'pr', '--head': 'head', '--qa-ticket': 'qaTicket' }[argv[i]];
    if (!field || args[field] || !argv[i + 1]) throw new Error('Unknown, repeated or missing argument');
    args[field] = argv[i + 1];
  }
  if (!/^[1-9]\d*$/.test(args.pr ?? '') || !/^[a-f0-9]{40}$/.test(args.head ?? '') || !args.qaTicket) throw new Error('PR, full head and QA ticket required');
  return args;
}
export async function main(argv = process.argv.slice(2), dependencies = {}) {
  const args = parseArgs(argv);
  const verifyNow = dependencies.verify ?? verify;
  const run = dependencies.command ?? command;
  // Timing preflight is discarded. Never reuse a pre-wait authorization snapshot.
  await verifyNow(args);
  let result = await verifyNow(args);
  if (args.mode === '--merge') {
    const quote = `Designated QA verdict from ${args.qaTicket}, ${result.qa.passAt}:\n\n${result.qa.passComment.body.split('\n').map(l => `> ${l}`).join('\n')}`;
    run('gh', ['pr', 'comment', args.pr, '--repo', REPOSITORY, '--body-file', '-'], quote);
    // Re-read tickets, ancestors, handoff, CI and applicable base after the comment write.
    result = await verifyNow(args);
    const latest = JSON.parse(run('gh', ['api', `repos/${REPOSITORY}/git/ref/heads/${result.contract.baseRef}`]));
    if (latest.object.sha !== result.state.base) throw new Error('Applicable base moved immediately before merge');
    const finalPr = JSON.parse(run('gh', ['api', `repos/${REPOSITORY}/pulls/${args.pr}`]));
    if (finalPr.state !== 'open' || finalPr.head?.sha !== args.head || finalPr.base?.ref !== result.contract.baseRef || finalPr.base?.sha !== result.state.base)
      throw new Error('PR pair moved immediately before merge');
    run('gh', ['pr', 'merge', args.pr, '--repo', REPOSITORY, '--admin', '--squash', '--match-head-commit', args.head]);
  }
  console.log(`Fork gate ${args.mode === '--merge' ? 'merge submitted' : 'verified'} at ${args.head}; eligible ${result.qa.eligibleAt}; freshness: dedicated status and immutable applicable-base comparison; bootstrap: ${result.contract.bootstrap}`);
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main().catch(() => {
  console.error('Protected fork activation failed. No eligibility can be inferred. Inspect the failing evidence with read-only tools.');
  process.exitCode = 1;
});
