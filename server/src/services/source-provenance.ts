import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { Db } from "@paperclipai/db";
import { agents, companyMemberships, heartbeatRuns, projects } from "@paperclipai/db";
import type { RunTrustSnapshot, SourceProvenance } from "@paperclipai/shared";
import { forbidden } from "../errors.js";
import { resolveCoreTrustPreset, type TrustPresetResolution } from "./trust-preset-resolver.js";
import type { SourceTrustIssueContext } from "./source-trust.js";

export type ProvenanceActor = {
  actorType: "agent" | "user";
  actorId: string;
  agentId: string | null;
  runId: string | null;
  actorSource: string;
  /** Set only after the route authorizes this specific issue mutation. */
  authorizedIssueId?: string;
};

export function runTrustSnapshot(input: {
  companyId: string; agentId: string; runId: string; issueId: string | null;
  resolution: TrustPresetResolution;
}): RunTrustSnapshot {
  return { version: 1, resolverVersion: 1, ...input, resolvedAt: new Date().toISOString() };
}

/** Called only with a server-authenticated actor, inside the content transaction.
 * Legacy runs and non-run API keys retain unknown provenance. No policy lookup
 * can reconstruct a historical run's execution trust.
 */
export async function produceSourceProvenance(input: {
  db: Db; issue: SourceTrustIssueContext; actor?: ProvenanceActor;
  sourceKind: "comment" | "description"; sourceId: string;
  body: string | null; createdAt: Date;
}): Promise<SourceProvenance | null> {
  const { db, issue, actor } = input;
  if (!actor) return null;
  const authorized = actor.authorizedIssueId === issue.id;
  let snapshot: RunTrustSnapshot | null = null;
  let membershipId: string | null = null;
  let membershipRole: string | null = null;
  let actorRole: string | null = null;
  const project = issue.projectId ? await db.select({ companyId: projects.companyId, executionWorkspacePolicy: projects.executionWorkspacePolicy })
    .from(projects).where(and(eq(projects.id, issue.projectId), eq(projects.companyId, issue.companyId))).then(rows => rows[0]) : null;
  if (issue.projectId && !project) throw forbidden("Provenance project mismatch");
  let issueResolution = resolveCoreTrustPreset({ companyId: issue.companyId, project,
    issue: { companyId: issue.companyId, executionPolicy: issue.executionPolicy } });
  if (issueResolution.kind === "denied") throw forbidden(issueResolution.detail);
  let preset: SourceProvenance["trust"]["preset"] = "unknown";
  if (actor.actorType === "agent") {
    if (!actor.agentId || actor.actorId !== actor.agentId) throw forbidden("Provenance actor mismatch");
    const agent = await db.select({ id: agents.id, role: agents.role, companyId: agents.companyId, permissions: agents.permissions }).from(agents)
      .where(and(eq(agents.id, actor.agentId), eq(agents.companyId, issue.companyId)))
      .then(rows => rows[0]);
    if (!agent) throw forbidden("Provenance company mismatch");
    actorRole = agent.role;
    // Current restrictions may narrow an executing run; they never reconstruct
    // or elevate the immutable execution-time resolution.
    issueResolution = resolveCoreTrustPreset({ companyId: issue.companyId, agent, project,
      issue: { companyId: issue.companyId, executionPolicy: issue.executionPolicy } });
    if (issueResolution.kind === "denied") throw forbidden(issueResolution.detail);
    if (actor.runId) {
      const run = await db.select().from(heartbeatRuns).where(eq(heartbeatRuns.id, actor.runId)).then(rows => rows[0]);
      if (!run || run.companyId !== issue.companyId || run.agentId !== actor.agentId) throw forbidden("Provenance run mismatch");
      // A caller-selected run header on a long-lived API key is not a run credential.
      if (actor.actorSource === "agent_jwt" && run.status === "running") {
        snapshot = run.trustSnapshot;
        if (snapshot && (snapshot.version !== 1 || snapshot.resolverVersion !== 1
          || snapshot.runId !== run.id || snapshot.agentId !== actor.agentId
          || snapshot.companyId !== issue.companyId
          || !Number.isFinite(Date.parse(snapshot.resolvedAt))
          || Date.parse(snapshot.resolvedAt) > input.createdAt.getTime())) throw forbidden("Invalid run trust snapshot");
        if (snapshot?.resolution.kind === "denied") throw forbidden("Denied run trust snapshot");
        // A run may write an authorized child issue. Bind the target to the
        // route's authorization, while keeping the immutable execution root.
        const executionRoot = run.contextSnapshot?.issueId ?? run.contextSnapshot?.taskId;
        if (authorized && snapshot?.issueId && snapshot.issueId === executionRoot) {
          if (snapshot.resolution.kind === "standard" && issueResolution.kind === "standard") preset = "standard";
          else if (snapshot.resolution.kind === "low_trust_review" || issueResolution.kind === "low_trust_review") preset = "low_trust_review";
        }
      }
    }
  } else {
    if (actor.agentId || actor.runId) throw forbidden("User provenance cannot claim an agent or run");
    const member = await db.select({ id: companyMemberships.id, membershipRole: companyMemberships.membershipRole }).from(companyMemberships)
      .where(and(eq(companyMemberships.companyId, issue.companyId), eq(companyMemberships.principalType, "user"),
        eq(companyMemberships.principalId, actor.actorId), eq(companyMemberships.status, "active")))
      .then(rows => rows[0]);
    if (authorized && member && ["session", "board_key", "cloud_tenant"].includes(actor.actorSource)) {
      membershipId = member.id;
      membershipRole = member.membershipRole;
      actorRole = ["owner", "admin", "operator", "member"].includes(member.membershipRole ?? "") ? "board" : member.membershipRole;
      preset = issueResolution.kind;
    }
  }
  return {
    version: 1, origin: "native",
    authorization: authorized ? { version: 1, kind: "issue-write", issueId: issue.id } : null, companyId: issue.companyId, issueId: issue.id,
    sourceKind: input.sourceKind, sourceId: input.sourceId,
    bodySha256: createHash("sha256").update(input.body ?? "").digest("hex"),
    actorType: actor.actorType, actorId: actor.actorId, actorRole, runId: actor.runId,
    createdAt: input.createdAt.toISOString(),
    trust: { preset, resolverVersion: 1, runSnapshot: snapshot, membershipId, membershipRole, issueResolution },
  };
}
