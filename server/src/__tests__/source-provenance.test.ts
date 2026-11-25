import os from "node:os";
import { instanceSettingsService } from "../services/instance-settings.js";
import { randomUUID } from "node:crypto";
import express from "express";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import { agents, companies, companyMemberships, createDb, heartbeatRuns, issues, issueComments, issueDescriptionRevisions } from "@paperclipai/db";
import { actorMiddleware } from "../middleware/auth.js";
import { errorHandler } from "../middleware/index.js";
import { createLocalAgentJwt } from "../agent-auth-jwt.js";
import { agentRoutes } from "../routes/agents.js";
import { activityRoutes } from "../routes/activity.js";
import { issueRoutes } from "../routes/issues.js";
import { produceSourceProvenance, runTrustSnapshot } from "../services/source-provenance.js";
import { resolveCoreTrustPreset } from "../services/trust-preset-resolver.js";
import { resolveActorSourceTrustForIssue, buildPromotedSourceTrust } from "../services/source-trust.js";
import { getEmbeddedPostgresTestSupport, startEmbeddedPostgresTestDatabase } from "./helpers/embedded-postgres.js";
import type { StorageService } from "../storage/types.js";

const support = await getEmbeddedPostgresTestSupport();
const suite = support.supported ? describe.sequential : describe.skip;
if (!support.supported) console.warn(`Provenance database tests unavailable: ${support.reason}`);
// These imports execute the real guard used by the CLI, not a mirrored validator.
const { authenticateRecord, sha256, serializeRecord, parseRecord } = await import("../../../scripts/fork-release-record.mjs");
const { collectSourceTicket } = await import("../../../scripts/fork-source-adapter.mjs");

suite("write-time provenance API and immutable description history", () => {
  let temp: Awaited<ReturnType<typeof startEmbeddedPostgresTestDatabase>>;
  let db: ReturnType<typeof createDb>;
  let app: ReturnType<typeof express>;
  let companyId: string, agentId: string, issueId: string, runId: string, token: string;
  beforeAll(async () => {
    vi.stubEnv("PAPERCLIP_AGENT_JWT_SECRET", "isolated-test-provenance-secret");
    temp = await startEmbeddedPostgresTestDatabase("paperclip-provenance-");
    db = createDb(temp.connectionString);
    companyId = randomUUID(); agentId = randomUUID(); issueId = randomUUID(); runId = randomUUID();
    await db.insert(companies).values({ id: companyId, name: "Provenance test", issuePrefix: "PRV" });
    await db.insert(agents).values({ id: agentId, companyId, name: "Author", role: "engineer", adapterType: "process", permissions: {} });
    await db.insert(heartbeatRuns).values({ id: runId, agentId, companyId, status: "running", contextSnapshot: { issueId } });
    await db.update(heartbeatRuns).set({ trustSnapshot: runTrustSnapshot({ companyId, agentId, runId, issueId,
      resolution: resolveCoreTrustPreset({ companyId }) }) }).where(eq(heartbeatRuns.id, runId));
    await db.insert(issues).values({ id: issueId, companyId, title: "Evidence", description: "Initial bytes", status: "todo", assigneeAgentId: agentId, checkoutRunId: runId, executionRunId: runId });
    token = createLocalAgentJwt(agentId, companyId, "process", runId)!;
    app = express(); app.use(express.json()); app.use(actorMiddleware(db, { deploymentMode: "authenticated" }));
    app.use("/api", issueRoutes(db, { provider: "local_disk", putFile: vi.fn(), getObject: vi.fn(), headObject: vi.fn(), deleteObject: vi.fn() } as StorageService));
    app.use("/api", activityRoutes(db));
    app.use("/api", agentRoutes(db));
    app.use(errorHandler);
  }, 30_000);
  afterAll(async () => { await temp?.cleanup(); vi.unstubAllEnvs(); }, 30_000);
  const get = (path: string) => request(app).get(`/api${path}`).set("Authorization", `Bearer ${token}`);
  const post = (body: object) => request(app).post(`/api/issues/${issueId}/comments`).set("Authorization", `Bearer ${token}`).send(body);
  const patch = (body: object) => request(app).patch(`/api/issues/${issueId}`).set("Authorization", `Bearer ${token}`).send(body);
  const actor = () => ({ actorType: "agent" as const, actorId: agentId, agentId, runId, actorSource: "agent_jwt", authorizedIssueId: issueId });
  async function context() { return (await db.select().from(issues).where(eq(issues.id, issueId)))[0]!; }
  async function authContext() {
    const runResponse = await get(`/heartbeat-runs/${runId}`);
    expect(runResponse.status).toBe(200);
    const runs = [runResponse.body];
    return { companyId, runs, actors: [{ id: agentId, actorType: "agent", role: "engineer", companyId }], nowMs: Date.now() + 1000 };
  }
  it("writes through authenticated HTTP and authenticates actual API bytes in the guard", async () => {
    const offlineRecord = { version: 1, kind: "verdict", repository: "nearfolk/paperclip", pr: 7,
      head: "a".repeat(40), base: "b".repeat(40), gateIssueId: issueId, manifestDigest: "c".repeat(64),
      action: "protected_merge", role: "qa", result: "PASS", requiredReviews: [],
      reviewRationale: "Isolated test only", mappingDigest: "d".repeat(64), bootstrap: true, evidence: "offline test" };
    const res = await post({ body: serializeRecord(offlineRecord) });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(parseRecord(res.body.body)).toEqual(offlineRecord);
    expect(res.body.sourceTrust).toBeNull();
    expect(res.body.sourceProvenance).toMatchObject({ version: 1, origin: "native", actorId: agentId, runId, sourceId: res.body.id,
      bodySha256: sha256(res.body.body), trust: { preset: "standard" } });
    expect(authenticateRecord(res.body, await authContext()).actorId).toBe(agentId);
    const snapshot = await collectSourceTicket(issueId, async (path: string) => {
      const r = await get(path); expect(r.status, JSON.stringify(r.body)).toBe(200); return r.body;
    });
    expect(snapshot.historyComplete).toBe(true);
    expect(authenticateRecord(snapshot.comments.find((c: any) => c.id === res.body.id), await authContext()).actorId).toBe(agentId);
  });
  it("captures the actual actor on native issue creation without treating its creator as later revision author", async () => {
    const res = await request(app).post(`/api/companies/${companyId}/issues`).set("Authorization", `Bearer ${token}`)
      .send({ title: "Created over API", description: "Created bytes", assigneeAgentId: agentId, status: "todo" });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(res.body.descriptionRevisionNumber).toBe(1);
    expect(res.body.descriptionProvenance).toMatchObject({ actorId: agentId, runId, trust: { preset: "standard" },
      authorization: { issueId: res.body.id } });
  });
  it("independent: native child API binds the actual authorized child and root", async () => {
    const r = await request(app).post(`/api/issues/${issueId}/children`).set("Authorization", `Bearer ${token}`)
      .send({ title: "Independent child", description: "Child bytes", assigneeAgentId: agentId, status: "todo" });
    expect(r.status, JSON.stringify(r.body)).toBe(201);
    const child = r.body.issue ?? r.body;
    expect(child.descriptionProvenance).toMatchObject({ actorId: agentId, runId,
      authorization: { issueId: child.id }, trust: { preset: "standard", runSnapshot: { issueId } } });
  });
  it("independent: complete source history preserves username redaction", async () => {
    const settings = instanceSettingsService(db);
    await settings.updateGeneral({ censorUsernameInLogs: true });
    try {
      const username = os.userInfo().username;
      const [c] = await db.insert(issueComments).values({ companyId, issueId, authorAgentId: agentId,
        body: `/Users/${username}/private-review-path` }).returning();
      const h = await get(`/issues/${issueId}/source-history`);
      expect(h.status).toBe(200);
      expect(h.body.comments.find((row: any) => row.id === c.id).body).not.toContain(username);
    } finally { await settings.updateGeneral({ censorUsernameInLogs: false }); }
  });
  it("independent: producer must not mark a mismatched execution root standard", async () => {
    const id = randomUUID();
    await db.insert(heartbeatRuns).values({ id, companyId, agentId, status: "running", contextSnapshot: { issueId },
      trustSnapshot: runTrustSnapshot({ companyId, agentId, runId: id, issueId: randomUUID(),
        resolution: resolveCoreTrustPreset({ companyId }) }) });
    const p = await produceSourceProvenance({ db, issue: await context(), actor: { ...actor(), runId: id },
      sourceKind: "comment", sourceId: randomUUID(), body: "Mismatched root", createdAt: new Date() });
    expect(p?.trust.preset).not.toBe("standard");
  });
  it("rejects client provenance and author overrides before schema stripping", async () => {
    for (const field of ["sourceProvenance", "createdByRunId", "authorAgentId", "descriptionRevisionId", "provenanceActor"]) {
      expect((await post({ body: "spoof", [field]: "forged" })).status).toBe(400);
      expect((await patch({ description: "spoof", [field]: "forged" })).status).toBe(400);
    }
  });
  it("rejects a mismatched signed run/header and another company before writing", async () => {
    const mismatch = await request(app).post(`/api/issues/${issueId}/comments`).set("Authorization", `Bearer ${token}`)
      .set("X-Paperclip-Run-Id", randomUUID()).send({ body: "spoof" });
    expect(mismatch.status).toBe(422);
    const [other] = await db.insert(companies).values({ name: "Other", issuePrefix: "OTH" }).returning();
    const [otherIssue] = await db.insert(issues).values({ companyId: other.id, title: "Other" }).returning();
    expect([403, 404]).toContain((await get(`/issues/${otherIssue.id}/source-history`)).status);
    expect([403, 404]).toContain((await get(`/issues/${otherIssue.id}/description-revisions`)).status);
    expect([403, 404]).toContain((await request(app).post(`/api/issues/${otherIssue.id}/comments`)
      .set("Authorization", `Bearer ${token}`).send({ body: "spoof" })).status);
  });
  it("appends real description actors atomically; status/title-only and same text do not mint revisions", async () => {
    const before = await context();
    const updated = await patch({ description: "New description bytes" });
    expect(updated.status, JSON.stringify(updated.body)).toBe(200);
    const current = await context();
    expect(current.descriptionRevisionNumber).toBe(before.descriptionRevisionNumber + 1);
    expect(current.descriptionProvenance).toMatchObject({ actorId: agentId, runId, sourceId: current.descriptionRevisionId });
    const r = await get(`/issues/${issueId}/description-revisions?limit=1`);
    expect(r.body.nextAfter).toBe(1);
    const next = await get(`/issues/${issueId}/description-revisions?after=1&through=${current.descriptionRevisionNumber}`);
    expect(next.body.revisions[0].sourceProvenance.actorId).toBe(agentId);
    expect(next.body.nextAfter).toBeNull();
    const snapshot = await collectSourceTicket(issueId, async (path: string) => (await get(path)).body);
    expect(authenticateRecord(snapshot.descriptionSources.at(-1), await authContext()).actorId).toBe(agentId);
    expect((await patch({ title: "Changed title", description: current.description })).status).toBe(200);
    expect((await context()).descriptionRevisionId).toBe(current.descriptionRevisionId);
  });
  it("serializes concurrent descriptions and rolls back content and history together", async () => {
    const before = await context();
    const responses = await Promise.all([patch({ description: "Concurrent A" }), patch({ description: "Concurrent B" })]);
    expect(responses.map(r => r.status)).toEqual([200, 200]);
    const current = await context();
    expect(current.descriptionRevisionNumber).toBe(before.descriptionRevisionNumber + 2);
    const rows = await db.select().from(issueDescriptionRevisions).where(eq(issueDescriptionRevisions.issueId, issueId));
    expect(new Set(rows.map(r => r.revisionNumber)).size).toBe(rows.length);
    await expect(db.transaction(async tx => {
      await tx.update(issues).set({ description: "Must roll back" }).where(eq(issues.id, issueId));
      throw new Error("injected rollback");
    })).rejects.toThrow("injected rollback");
    expect((await context()).description).toBe(current.description);
    expect((await context()).descriptionRevisionNumber).toBe(current.descriptionRevisionNumber);
    await expect(db.update(issueDescriptionRevisions).set({ body: "tamper" }).where(eq(issueDescriptionRevisions.issueId, issueId))).rejects.toThrow();
    await expect(db.delete(issueDescriptionRevisions).where(eq(issueDescriptionRevisions.issueId, issueId))).rejects.toThrow();
  });
  it("retains unknown legacy bytes without inventing an author or original time", async () => {
    // Build a pre-migration row in an isolated transaction by disabling only the
    // local fixture triggers, then re-enable before exercising the real write.
    const id = randomUUID();
    await db.transaction(async tx => {
      await tx.execute(sql`ALTER TABLE issues DISABLE TRIGGER issue_description_revision_prepare`);
      await tx.execute(sql`ALTER TABLE issues DISABLE TRIGGER issue_description_revision_append`);
      await tx.insert(issues).values({ id, companyId, title: "Legacy", description: "HOLD: original historical bytes" });
      await tx.execute(sql`ALTER TABLE issues ENABLE TRIGGER issue_description_revision_prepare`);
      await tx.execute(sql`ALTER TABLE issues ENABLE TRIGGER issue_description_revision_append`);
    });
    await db.update(issues).set({ description: "New internal bytes" }).where(eq(issues.id, id));
    const rows = await db.select().from(issueDescriptionRevisions).where(eq(issueDescriptionRevisions.issueId, id)).orderBy(issueDescriptionRevisions.revisionNumber);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ body: "HOLD: original historical bytes", recordKind: "legacy_observation", createdAt: null, sourceProvenance: null });
    expect(rows[1].sourceProvenance).toBeNull();
  });
  it("does not reconstruct legacy run trust from current permissions", async () => {
    const [legacy] = await db.insert(heartbeatRuns).values({ companyId, agentId, status: "running", contextSnapshot: { issueId } }).returning();
    const p = await produceSourceProvenance({ db, issue: await context(), actor: { ...actor(), runId: legacy.id },
      sourceKind: "comment", sourceId: randomUUID(), body: "legacy", createdAt: new Date() });
    expect(p?.trust.preset).toBe("unknown");
    const apiKey = await produceSourceProvenance({ db, issue: await context(), actor: { ...actor(), actorSource: "agent_key" },
      sourceKind: "comment", sourceId: randomUUID(), body: "key", createdAt: new Date() });
    expect(apiKey?.trust.preset).toBe("unknown");
  });
  it("requires actual active user membership and never on-behalf-of attribution", async () => {
    const user = "member-test";
    const input = { db, issue: await context(), actor: { actorType: "user" as const, actorId: user, agentId: null, runId: null, actorSource: "session", authorizedIssueId: issueId },
      sourceKind: "comment" as const, sourceId: randomUUID(), body: "user", createdAt: new Date() };
    expect((await produceSourceProvenance(input))?.trust.preset).toBe("unknown");
    await db.insert(companyMemberships).values({ companyId, principalType: "user", principalId: user, status: "active", membershipRole: "owner" });
    expect((await produceSourceProvenance(input))?.trust.preset).toBe("standard");
    await expect(produceSourceProvenance({ ...input, actor: { ...input.actor, runId } })).rejects.toThrow();
  });
  it("retains low-trust quarantine after mutable permissions change; promotion stays distinct", async () => {
    const lowRun = randomUUID();
    const policy = { authorizationPolicy: { trustPreset: "low_trust_review", trustBoundary: { mode: "low_trust_review", companyId, rootIssueId: issueId } } };
    const resolution = resolveCoreTrustPreset({ companyId, issue: { companyId, executionPolicy: policy } });
    await db.insert(heartbeatRuns).values({ id: lowRun, companyId, agentId, status: "running", contextSnapshot: { issueId },
      trustSnapshot: runTrustSnapshot({ companyId, agentId, runId: lowRun, issueId, resolution }) });
    const lowActor = { ...actor(), runId: lowRun };
    expect(await resolveActorSourceTrustForIssue({ db, issue: await context(), actor: lowActor })).toMatchObject({ disposition: "quarantined", preset: "low_trust_review" });
    expect(await resolveActorSourceTrustForIssue({ db, issue: await context(), actor: actor() })).toBeNull();
    const promotion = buildPromotedSourceTrust({ sourceIssueId: issueId, sourceArtifactId: randomUUID(), sourceArtifactKind: "comment", promotedByActorType: "agent", promotedByActorId: agentId });
    expect(promotion).toMatchObject({ preset: "low_trust_review", disposition: "promoted" });
    await expect(db.update(heartbeatRuns).set({ trustSnapshot: null }).where(eq(heartbeatRuns.id, lowRun))).rejects.toThrow();
  });
  it("redacts quarantined current descriptions, revisions and comments in complete history", async () => {
    const sourceTrust = { preset: "low_trust_review" as const, disposition: "quarantined" as const, sourceIssueId: issueId };
    const [quarantined] = await db.insert(issues).values({ companyId, title: "Quarantined source", description: "untrusted description bytes", sourceTrust }).returning();
    await db.insert(issueComments).values({ companyId, issueId: quarantined.id, authorAgentId: agentId, body: "untrusted comment bytes", sourceTrust });
    const history = await get(`/issues/${quarantined.id}/source-history`);
    expect(history.status).toBe(200);
    expect(history.body.commentCount).toBe(1);
    expect(history.body.revisionCount).toBe(1);
    expect(JSON.stringify(history.body)).not.toContain("untrusted description bytes");
    expect(JSON.stringify(history.body)).not.toContain("untrusted comment bytes");
    const revisions = await get(`/issues/${quarantined.id}/description-revisions`);
    expect(revisions.status).toBe(200);
    expect(JSON.stringify(revisions.body)).not.toContain("untrusted description bytes");
  });
  it("rejects edited positive bytes and immutable provenance rewrites", async () => {
    const res = await post({ body: "Original" }); expect(res.status).toBe(201);
    await db.update(issueComments).set({ body: "Edited" }).where(eq(issueComments.id, res.body.id));
    const history = await get(`/issues/${issueId}/source-history`);
    const edited = history.body.comments.find((c: any) => c.id === res.body.id);
    expect(() => authenticateRecord(edited, { companyId, actors: [{ id: agentId, actorType: "agent", role: "engineer", companyId }], runs: [], nowMs: Date.now() })).toThrow();
    await expect(db.update(issueComments).set({ sourceProvenance: null }).where(eq(issueComments.id, res.body.id))).rejects.toThrow();
  });
});
