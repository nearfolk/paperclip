import { createHash } from 'node:crypto';

export const sha256 = value => createHash('sha256').update(value).digest('hex');
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  if (value === undefined || typeof value === 'number' && !Number.isFinite(value)) throw new Error('Non-JSON value');
  return JSON.stringify(value);
}

const text = { type: 'string', minLength: 1 };
const id = { type: 'string', pattern: '^[a-zA-Z0-9_:-]+$' };
const sha = { type: 'string', pattern: '^[0-9a-f]{40}$' };
const digest = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const array = (items, minItems = 0) => ({ type: 'array', items, minItems, uniqueItems: true });
const object = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const reviewSchema = object({ role: { enum: ['qa', 'security', 'team'] }, ticketId: id, reviewerId: id });
const sourceSchema = object({
  issueId: id, commentId: { anyOf: [id, { type: 'null' }] },
  descriptionRevision: { anyOf: [id, { type: 'null' }] }, bodySha256: digest,
  findingIds: array(id, 1),
});
const common = {
  version: { const: 1 }, kind: text, repository: { const: 'nearfolk/paperclip' },
  pr: { type: 'integer', minimum: 1 }, head: sha, base: sha, gateIssueId: id,
  manifestDigest: digest, action: { const: 'protected_merge' },
};
export const RECORD_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'fork-release-record v1',
  oneOf: [
    object({ ...common, kind: { const: 'verdict' }, role: { enum: ['qa', 'security', 'team'] },
      result: { enum: ['PASS', 'FAIL'] }, requiredReviews: array(reviewSchema),
      reviewRationale: text, mappingDigest: digest, bootstrap: { type: 'boolean' }, evidence: text }),
    object({ ...common, kind: { const: 'retract_failure' }, source: sourceSchema, evidence: text, reason: text }),
    object({ ...common, kind: { const: 'clear_restriction' }, source: sourceSchema, evidence: text, reason: text }),
    object({ ...common, kind: { const: 'classify_historical_source' }, source: sourceSchema,
      classifications: array(object({ findingId: id, disposition: { enum: ['diagnostic', 'reviewer_only', 'live_restriction'] }, reason: text }), 1),
      evidence: text, reason: text }),
  ],
};

// The same schema drives runtime validation and the published JSON artifact.
export function matchesSchema(value, schema) {
  if (schema.oneOf) return schema.oneOf.filter(s => matchesSchema(value, s)).length === 1;
  if (schema.anyOf) return schema.anyOf.some(s => matchesSchema(value, s));
  if ('const' in schema && value !== schema.const) return false;
  if (schema.enum && !schema.enum.includes(value)) return false;
  if (!schema.type) return true;
  if (schema.type === 'null') return value === null;
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    return schema.required.every(k => Object.hasOwn(value, k))
      && Object.keys(value).every(k => Object.hasOwn(schema.properties, k) && matchesSchema(value[k], schema.properties[k]));
  }
  if (schema.type === 'array') return Array.isArray(value) && value.length >= schema.minItems
    && value.every(v => matchesSchema(v, schema.items)) && new Set(value.map(canonical)).size === value.length;
  if (schema.type === 'integer') return Number.isSafeInteger(value) && value >= schema.minimum;
  if (typeof value !== schema.type) return false;
  return (!schema.minLength || value.trim().length >= schema.minLength) && (!schema.pattern || new RegExp(schema.pattern).test(value));
}

export function validateRecord(record) {
  if (!matchesSchema(record, RECORD_SCHEMA)) throw new Error('fork-release-record schema mismatch');
  if (record.source && Boolean(record.source.commentId) === Boolean(record.source.descriptionRevision)) throw new Error('Exactly one source comment or description revision is required');
  if (record.classifications && (new Set(record.classifications.map(c => c.findingId)).size !== record.classifications.length
    || canonical([...record.source.findingIds].sort()) !== canonical(record.classifications.map(c => c.findingId).sort()))) throw new Error('Classification must inventory each source finding exactly once');
  return record;
}
export function serializeRecord(record) {
  return `\`\`\`fork-release-record\n${canonical(validateRecord(record))}\n\`\`\``;
}
export function parseRecord(body) {
  if (typeof body !== 'string' || !body.includes('```fork-release-record')) return null;
  const m = /^```fork-release-record\n([^\n]+)\n```$/.exec(body);
  if (!m) throw new Error('fork-release-record must be a standalone canonical envelope');
  let record;
  try { record = JSON.parse(m[1]); } catch { throw new Error('Malformed fork-release-record JSON'); }
  // Comparing original bytes rejects duplicate (including escaped) keys, alternate
  // numeric encodings, extra envelopes, surrounding prose and noncanonical JSON.
  if (serializeRecord(record) !== body) throw new Error('Noncanonical or duplicate fork-release-record keys');
  return record;
}

export function immutableTime(source) {
  const created = Date.parse(source.createdAt);
  if (!Number.isFinite(created) || typeof source.updatedAt !== 'string' || Date.parse(source.updatedAt) !== created) throw new Error(`Edited or missing immutable timestamps: ${source.id}`);
  return created;
}

export function authenticateRecord(source, { companyId, actors, runs, nowMs }) {
  const fail = field => { throw new Error(`Unresolved authority metadata ${source.issueId}/${source.id}: ${field}`); };
  if (!source.id || source.companyId !== companyId || !source.issueId || source.deletedAt) fail('company/issue/id/deletedAt');
  const at = immutableTime(source);
  if (at > nowMs) fail('createdAt in future');
  // onBehalfOfUserId and derived author fields deliberately confer no authority.
  if (Boolean(source.authorAgentId) === Boolean(source.authorUserId)) fail('actual author');
  const type = source.authorAgentId ? 'agent' : 'user';
  const actorId = source.authorAgentId ?? source.authorUserId;
  const actor = actors.find(a => a.id === actorId && a.actorType === type && a.companyId === companyId);
  if (!actor || !actor.role) fail('actor resolution');
  const p = source.sourceProvenance;
  if (!p || p.version !== 1 || p.origin !== 'native' || source.sourceTrust != null
    || p.authorization?.version !== 1 || p.authorization.kind !== 'issue-write' || p.authorization.issueId !== source.issueId
    || p.companyId !== companyId || p.issueId !== source.issueId
    || p.sourceKind !== (source.sourceKind === 'description' ? 'description' : 'comment')
    || p.sourceId !== (source.revisionId ?? source.id) || p.bodySha256 !== sha256(source.body)
    || p.actorType !== type || p.actorId !== actorId || p.actorRole !== actor.role || p.createdAt !== source.createdAt
    || p.trust?.preset !== 'standard' || p.trust.resolverVersion !== 1
    || p.trust.issueResolution?.kind !== 'standard') fail('sourceProvenance binding/trust');
  if (type === 'agent') {
    if (!source.createdByRunId || p.runId !== source.createdByRunId || p.trust.membershipId !== null) fail('provenance run/author binding');
    const run = runs.find(r => r.id === source.createdByRunId);
    const snapshot = p.trust.runSnapshot;
    if (!run || run.agentId !== actorId || run.companyId !== companyId
      || !snapshot || snapshot.version !== 1 || snapshot.resolverVersion !== 1
      || snapshot.runId !== run.id || snapshot.agentId !== actorId || snapshot.companyId !== companyId
      || !snapshot.issueId || snapshot.issueId !== (run.contextSnapshot?.issueId ?? run.contextSnapshot?.taskId) || snapshot.resolution?.kind !== 'standard'
      || canonical(snapshot) !== canonical(run.trustSnapshot)) fail('createdByRunId trust snapshot attribution');
    if (!Number.isFinite(Date.parse(run.createdAt)) || Date.parse(run.createdAt) > at
      || !Number.isFinite(Date.parse(snapshot.resolvedAt)) || Date.parse(snapshot.resolvedAt) < Date.parse(run.createdAt)
      || Date.parse(snapshot.resolvedAt) > at) fail('run timestamp');
  } else if (actor.role !== 'board' || p.runId !== null || p.trust.runSnapshot !== null
    || !p.trust.membershipId || !['owner', 'admin', 'operator', 'member'].includes(p.trust.membershipRole)) fail('user authority');
  return { actorId, actorType: type, role: actor.role, at };
}
