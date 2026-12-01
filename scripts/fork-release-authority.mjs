import { canonical, parseRecord, authenticateRecord, sha256 } from './fork-release-record.mjs';
import { sourceKey, inventorySource, sourceMatches, classificationAllowed } from './fork-release-sources.mjs';

const fail = message => { throw new Error(message); };
const time = value => { const n = Date.parse(value); if (!Number.isFinite(n)) fail('Missing authority timestamp'); return n; };
const same = (a, b) => canonical(a) === canonical(b);
const author = s => s.authorAgentId ? `agent:${s.authorAgentId}` : s.authorUserId ? `user:${s.authorUserId}` : null;

export function snapshotSources(snapshot) {
  const i = snapshot.issue;
  return [
    ...(snapshot.descriptionSources ?? [{ id: i.id, issueId: i.id, companyId: i.companyId,
      body: i.description ?? '', sourceKind: 'description', revisionId: null,
      authorAgentId: null, authorUserId: null, sourceProvenance: null,
      createdAt: null, updatedAt: null }]),
    ...snapshot.comments, ...snapshot.authorityScope,
  ];
}

export function evaluateRecordAuthority({ snapshot, identity, actors, runs, contract, histories, required, implementation, nowMs }) {
  if (!Number.isFinite(nowMs)) fail('Missing evaluation time');
  const companyId = snapshot.issue.companyId;
  if (!companyId || identity.companyId !== companyId || identity.role !== 'cto'
    || identity.id !== contract.operatorId || snapshot.issue.assigneeAgentId !== identity.id
    || snapshot.issue.status !== 'in_review' || snapshot.issue.assigneeUserId) fail('Named authenticated CTO must own the open handoff');
  const implAuthor = implementation.issue.assigneeAgentId;
  if (!implAuthor || implAuthor === contract.reviewerId || implAuthor === identity.id) fail('Implementation, reviewer and operator must be distinct');
  if (implementation.issue.id !== contract.implementationTicket
    || !snapshotSources(implementation).some(s => s.body.includes(contract.head))) fail('Implementation does not identify the candidate');
  if (histories.length !== contract.failureHistoryTickets.length || required.length !== contract.requiredVerdicts.length) fail('Incomplete declared histories');
  histories.forEach((h, n) => { if (h.issue.id !== contract.failureHistoryTickets[n]) fail('Wrong failure history issue'); });
  required.forEach((h, n) => { if (h.issue.id !== contract.requiredVerdicts[n].ticketId) fail('Wrong team history issue'); });
  const allSnapshots = [snapshot, implementation, ...histories, ...required];
  const sources = new Map();
  for (const s of allSnapshots) {
    if (s.historyComplete !== true || s.issue.companyId !== companyId || !Array.isArray(s.activity)
      || !Array.isArray(s.comments) || !Array.isArray(s.authorityScope)) fail(`Incomplete authority history: ${s.issue.id}`);
    if (s.comments.some(c => c.issueId !== s.issue.id)) fail(`Misbound comment history: ${s.issue.id}`);
    for (const source of snapshotSources(s)) {
      if (source.companyId !== companyId || !source.issueId || typeof source.body !== 'string') fail('Incomplete source identity/body');
      const key = sourceKey(source);
      if (sources.has(key) && !same(sources.get(key), source)) fail(`Moving authority source: ${key}`);
      sources.set(key, source);
    }
  }
  const ctx = { companyId, actors, runs, nowMs };
  const receipts = [];
  const raw = [];
  const duplicates = new Set();
  for (const source of sources.values()) {
    const record = parseRecord(source.body);
    if (!record) { raw.push(source); continue; }
    // A negative record remains a blocker without positive authority metadata.
    if (record.kind === 'verdict' && record.result === 'FAIL') {
      raw.push({ ...source, body: `FAIL\n${source.body}`, recordBody: source.body });
      continue;
    }
    // Every immutable revision preserves negative records. Description records
    // cannot supply positive verdicts, retractions or clearances.
    if (source.sourceKind === 'description') { raw.push(source); continue; }
    const actor = authenticateRecord(source, ctx);
    // Old records never restore current eligibility. Retain an old FAIL below.
    const current = ['repository', 'pr', 'head', 'base', 'manifestDigest'].every(k => record[k] === contract[k])
      && record.gateIssueId === snapshot.issue.id;
    if (!current) {
      if (record.kind === 'verdict' && record.result === 'FAIL') raw.push({ ...source, body: `FAIL\n${source.body}`, recordBody: source.body });
      continue;
    }
    const key = `${source.issueId}:${record.kind}:${record.role ?? ''}:${record.source ? canonical(record.source) : ''}`;
    if (duplicates.has(key)) fail(`Duplicate positive authority record: ${key}`);
    duplicates.add(key);
    receipts.push({ source, record, ...actor });
    if (record.kind === 'verdict' && record.result === 'FAIL') fail(`Current FAIL: ${source.id}`);
  }
  const needed = [
    { role: 'qa', ticketId: snapshot.issue.id, reviewerId: contract.reviewerId },
    { role: 'security', ticketId: snapshot.issue.id, reviewerId: contract.reviewerId },
    ...contract.requiredVerdicts,
  ];
  const passes = needed.map(declaration => {
    if (declaration.reviewerId === implAuthor || declaration.reviewerId === identity.id) fail('Dependent verdict author');
    const r = receipts.find(r => r.record.kind === 'verdict' && r.record.result === 'PASS'
      && r.record.role === declaration.role && r.source.issueId === declaration.ticketId && r.actorId === declaration.reviewerId);
    if (!r || r.record.mappingDigest !== contract.mappingDigest || r.record.bootstrap !== contract.bootstrap
      || !same(r.record.requiredReviews, needed)) fail(`Missing authenticated exact-pair ${declaration.role} PASS and required-review declaration`);
    const assigned = allSnapshots.find(s => s.issue.id === declaration.ticketId);
    if (!assigned || !(assigned.issue.createdByAgentId === declaration.reviewerId
      || assigned.issue.assigneeAgentId === declaration.reviewerId
      || assigned.activity.some(e => e.action === 'issue.updated' && e.details?.assigneeAgentId === declaration.reviewerId && time(e.createdAt) <= r.at))) fail('Reviewer assignment unavailable');
    return r;
  });
  const qa = passes[0];
  let latest = Math.max(...passes.map(r => r.at));
  const used = new Set(passes);
  for (const source of raw) {
    const original = source.recordBody ? { ...source, body: source.recordBody } : source;
    const findings = inventorySource(source);
    if (!findings.length) continue;
    // Negative evidence remains effective even when its author/trust is unknown.
    const candidates = receipts.filter(r => r.record.source && sourceMatches(original, r.record.source));
    const sourceActor = actors.find(a => `${a.actorType}:${a.id}` === author(source) && a.companyId === companyId);
    const competent = r => {
      if (!sourceActor) return false;
      try { authenticateRecord(original, ctx); } catch { return false; }
      const role = sourceActor.role;
      if (role === 'board' || findings.some(f => f.kind === 'authority' && /\bboard\b/i.test(f.text))) return r.role === 'board';
      if (role === 'ceo' || findings.some(f => f.kind === 'authority' && /\bCEO\b/.test(f.text))) return ['ceo', 'board'].includes(r.role);
      return `${r.actorType}:${r.actorId}` === author(source) || ['ceo', 'board'].includes(r.role);
    };
    const afterSource = r => r.at > time(source.updatedAt) && r.at > time(source.createdAt);
    const failures = findings.filter(f => f.kind === 'failure');
    if (failures.length) {
      const r = candidates.find(r => r.record.kind === 'retract_failure'
        && competent(r) && `${r.actorType}:${r.actorId}` === author(source) && afterSource(r) && r.at < qa.at
        && same([...r.record.source.findingIds].sort(), failures.map(f => f.id).sort()));
      if (!r) fail(`Unretracted FAIL: ${sourceKey(source)}`);
      used.add(r); latest = Math.max(latest, r.at);
    }
    const restrictions = findings.filter(f => f.kind !== 'failure');
    const classification = candidates.find(r => r.record.kind === 'classify_historical_source' && competent(r) && afterSource(r)
      && same([...r.record.source.findingIds].sort(), restrictions.map(f => f.id).sort()));
    if (classification) { used.add(classification); latest = Math.max(latest, classification.at); }
    for (const finding of restrictions) {
      const classificationEntry = classification?.record.classifications.find(c => c.findingId === finding.id);
      if (classificationEntry && classificationEntry.disposition !== 'live_restriction') {
        if (!classificationAllowed(source, finding, classificationEntry.disposition, sourceActor?.role)) fail(`Classification cannot clear live restriction: ${finding.id}`);
        continue;
      }
      const clear = candidates.find(r => r.record.kind === 'clear_restriction' && competent(r) && afterSource(r)
        && r.record.source.findingIds.includes(finding.id)
        && r.record.source.findingIds.every(id => restrictions.some(f => f.id === id)));
      if (!clear) fail(`Unresolved restriction/authority: ${sourceKey(source)} ${finding.id}; owner ${author(source) ?? 'UNKNOWN'}`);
      used.add(clear); latest = Math.max(latest, clear.at);
    }
  }
  // A receipt for another source, incomplete inventory, or unknown actor is an
  // error, never a generic authorization that can clear some other denial.
  for (const r of receipts) if (!used.has(r)) fail(`Unused or mismatched authority record: ${r.source.id}`);
  const handoff = snapshot.activity.find(e => e.companyId === companyId && e.entityId === snapshot.issue.id
    && e.actorType === 'agent' && e.actorId === contract.reviewerId && e.action === 'issue.updated'
    && e.details?.assigneeAgentId === identity.id && e.details?._previous?.assigneeAgentId === contract.reviewerId
    && time(e.createdAt) >= Math.max(...passes.map(r => r.at)));
  if (!handoff) fail('Authenticated reviewer-to-CTO assignment required');
  if (nowMs < latest + 300_000) fail('Five full minutes have not elapsed since the latest PASS/clearance/classification');
  return { reviewerId: contract.reviewerId, passComment: qa.source, passAt: qa.source.createdAt,
    eligibleAt: new Date(latest + 300_000).toISOString(), historyDigest: sha256(canonical([...sources])) };
}
