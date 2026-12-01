import { originalFailureFindingIds } from "./fork-required-history.mjs";
import { sha256 } from './fork-release-record.mjs';

// Historical text supplies only negative evidence. No prose, quoted input,
// lifecycle phrase or implementation-maintained allowlist restores authority.
const denial = /\b(?:do not|don't|must not|mustn't|shall not|may not|cannot|can't|never|refuse to)\b[^.!?;\n]{0,180}\b(?:merge|release|deploy|authorize|approve|publish)\b|\b(?:merge|release|deployment|authorization|approval|authority)\b[^.!?;\n]{0,120}\b(?:prohibited|forbidden|not\s+(?:(?:yet|currently|explicitly)\s+)?(?:permitted|allowed|authorized|approved)|denied|withheld|refused|revoked|withdrawn|void|blocked)\b|\bno\s+(?:merge|release)\s+authority\b|\b(?:withhold|revoke|void|withdraw)\b[^.!?;\n]{0,100}\b(?:authority|approval)\b/gi;
const hold = /\b(?:hold|freeze|frozen)\b/gi;
const requirement = /\b(?:CEO|board)\b[^.!?;\n]{0,160}\b(?:required|only|decision|clearance|authoriz|approv)|\b(?:required|only|without|until)\b[^.!?;\n]{0,160}\b(?:CEO|board)\b/gi;
const failure = /^\s*#{0,6}\s*(?:\*\*)?(?:FAIL|changes requested)\b|\bverdict\s*:\s*(?:\*\*)?FAIL\b/gim;

export function sourceKey(source) {
  return `${source.issueId}/${source.sourceKind === 'description' ? `description:${source.revisionId ?? 'UNKNOWN'}` : source.id}`;
}
export function inventorySource(source) {
  const body = source.body ?? '';
  const prefix = source.sourceKind === 'description' ? source.revisionId ?? `unresolved-${source.issueId}` : source.id;
  const findings = [];
  if (failure.test(body)) for (const id of originalFailureFindingIds(source) ?? [`${prefix}:FAIL`])
    findings.push({ id, kind: 'failure', start: 0, end: body.length, text: body });
  failure.lastIndex = 0;
  let ordinal = 0;
  // Retain individual matches, including adjacent restrictions on the same line.
  // Overlap is conservative: a classification never discards an adjacent match.
  for (const [kind, regex] of [['restriction', denial], ['hold', hold], ['authority', requirement]]) {
    for (const m of body.matchAll(regex)) findings.push({ id: `${prefix}:R${++ordinal}`, kind, start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  return findings;
}

export function sourceBinding(source, findingIds) {
  return { issueId: source.issueId, commentId: source.sourceKind === 'description' ? null : source.id,
    descriptionRevision: source.sourceKind === 'description' ? source.revisionId : null,
    bodySha256: sha256(source.body), findingIds };
}

export function sourceMatches(source, binding) {
  return source.issueId === binding.issueId && sha256(source.body) === binding.bodySha256
    && (source.sourceKind === 'description'
      ? source.revisionId && binding.descriptionRevision === source.revisionId && binding.commentId === null
      : source.id === binding.commentId && binding.descriptionRevision === null);
}

export function classificationAllowed(source, finding, disposition, role) {
  if (disposition === 'live_restriction') return true;
  if (finding.kind !== 'restriction' || ['ceo', 'board'].includes(role)) return false;
  const body = source.body;
  if (disposition === 'diagnostic') {
    // The authenticated source author classifies one quoted input, never the
    // whole report. Every other finding remains separately inventoried.
    return [...body.matchAll(/`[^`\n]+`|"[^"\n]+"|“[^”\n]+”/g)].some(m =>
      m.index < finding.start && m.index + m[0].length > finding.end);
  }
  // A reviewer-only classification must explicitly address the reviewer and
  // delegate activation to the CTO. It cannot exempt a CTO/operator prohibition.
  const lineStart = body.lastIndexOf('\n', finding.start) + 1;
  const lineEnd = body.indexOf('\n', finding.end);
  const line = body.slice(lineStart, lineEnd < 0 ? body.length : lineEnd);
  return /\b(?:reviewer|QA)\b/.test(line) && /\bCTO\b/.test(line)
    && /\b(?:handoff|hand off|assign|activation)\b/i.test(line)
    && !/\b(?:CTO|operator)\s+(?:must not|cannot|shall not|may not|do not)\b/i.test(line);
}
