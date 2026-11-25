/** Server-owned write-time evidence. Null means unknown, never standard. */
export interface RunTrustSnapshot {
  version: 1;
  resolverVersion: 1;
  companyId: string;
  agentId: string;
  runId: string;
  issueId: string | null;
  resolvedAt: string;
  resolution: {
    kind: "standard" | "low_trust_review" | "denied";
    [key: string]: unknown;
  };
}

export interface SourceProvenance {
  version: 1;
  origin: "native";
  authorization: { version: 1; kind: "issue-write"; issueId: string } | null;
  companyId: string;
  issueId: string;
  sourceKind: "comment" | "description";
  sourceId: string;
  bodySha256: string;
  actorType: "agent" | "user";
  actorId: string;
  actorRole: string | null;
  runId: string | null;
  createdAt: string;
  trust: {
    preset: "standard" | "low_trust_review" | "unknown";
    resolverVersion: 1;
    runSnapshot: RunTrustSnapshot | null;
    membershipId: string | null;
    membershipRole: string | null;
    issueResolution: Record<string, unknown>;
  };
}

export interface IssueDescriptionRevision {
  id: string;
  companyId: string;
  issueId: string;
  revisionNumber: number;
  body: string | null;
  bodySha256: string;
  sourceProvenance: SourceProvenance | null;
  sourceTrust: import("./trust-policy.js").SourceTrustMetadata | null;
  recordKind: "revision" | "legacy_observation";
  observedAt: Date;
  createdAt: Date | null;
}
