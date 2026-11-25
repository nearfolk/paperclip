import { pgTable, uuid, text, integer, timestamp, jsonb, uniqueIndex } from "drizzle-orm/pg-core";
import type { SourceProvenance, SourceTrustMetadata } from "@paperclipai/shared";
import { companies } from "./companies.js";
import { issues } from "./issues.js";

export const issueDescriptionRevisions = pgTable("issue_description_revisions", {
  id: uuid("id").primaryKey(),
  companyId: uuid("company_id").notNull().references(() => companies.id),
  issueId: uuid("issue_id").notNull().references(() => issues.id, { onDelete: "cascade" }),
  revisionNumber: integer("revision_number").notNull(),
  body: text("body"),
  bodySha256: text("body_sha256").notNull(),
  sourceProvenance: jsonb("source_provenance").$type<SourceProvenance | null>(),
  sourceTrust: jsonb("source_trust").$type<SourceTrustMetadata | null>(),
  recordKind: text("record_kind").notNull().default("revision"),
  observedAt: timestamp("observed_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }),
}, (table) => ({
  issueRevisionIdx: uniqueIndex("issue_description_revisions_issue_revision_idx").on(table.issueId, table.revisionNumber),
}));
