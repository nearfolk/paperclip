-- Additive only. Do not backfill trust, authors, or original revision times.
ALTER TABLE "heartbeat_runs" ADD COLUMN "trust_snapshot" jsonb;
--> statement-breakpoint
ALTER TABLE "issue_comments" ADD COLUMN "source_provenance" jsonb;
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "description_revision_id" uuid;
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "description_revision_number" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "issues" ADD COLUMN "description_provenance" jsonb;
--> statement-breakpoint
CREATE TABLE "issue_description_revisions" (
  "id" uuid PRIMARY KEY,
  "company_id" uuid NOT NULL REFERENCES "companies"("id"),
  "issue_id" uuid NOT NULL REFERENCES "issues"("id") ON DELETE CASCADE,
  "revision_number" integer NOT NULL,
  "body" text,
  "body_sha256" text NOT NULL,
  "source_provenance" jsonb,
  "source_trust" jsonb,
  "record_kind" text DEFAULT 'revision' NOT NULL,
  "observed_at" timestamptz NOT NULL,
  "created_at" timestamptz
);
--> statement-breakpoint
CREATE UNIQUE INDEX "issue_description_revisions_issue_revision_idx" ON "issue_description_revisions" ("issue_id", "revision_number");
--> statement-breakpoint
CREATE FUNCTION paperclip_description_revision_prepare() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p jsonb; changed boolean;
BEGIN
  changed := TG_OP = 'INSERT';
  IF TG_OP = 'UPDATE' THEN changed := NEW.description IS DISTINCT FROM OLD.description; END IF;
  IF NOT changed THEN
    NEW.description_revision_id := OLD.description_revision_id;
    NEW.description_revision_number := OLD.description_revision_number;
    NEW.description_provenance := OLD.description_provenance;
    RETURN NEW;
  END IF;
  p := NEW.description_provenance;
  IF TG_OP = 'UPDATE' AND p IS NOT DISTINCT FROM OLD.description_provenance THEN p := NULL; END IF;
  IF p IS NOT NULL AND (
    p->>'version' IS DISTINCT FROM '1' OR p->>'origin' IS DISTINCT FROM 'native'
    OR p->>'companyId' IS DISTINCT FROM NEW.company_id::text
    OR p->>'issueId' IS DISTINCT FROM NEW.id::text
    OR p->>'sourceKind' IS DISTINCT FROM 'description'
    OR p->>'bodySha256' IS DISTINCT FROM encode(sha256(convert_to(coalesce(NEW.description, ''), 'UTF8')), 'hex')
    OR p->>'sourceId' IS NULL OR p->>'createdAt' IS NULL
  ) THEN RAISE EXCEPTION 'Invalid description provenance binding'; END IF;
  NEW.description_provenance := p;
  NEW.description_revision_id := coalesce((p->>'sourceId')::uuid, gen_random_uuid());
  IF TG_OP = 'INSERT' THEN NEW.description_revision_number := 1;
  ELSE NEW.description_revision_number := OLD.description_revision_number + CASE WHEN OLD.description_revision_number = 0 THEN 2 ELSE 1 END;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER issue_description_revision_prepare BEFORE INSERT OR UPDATE ON issues
FOR EACH ROW EXECUTE FUNCTION paperclip_description_revision_prepare();
--> statement-breakpoint
CREATE FUNCTION paperclip_description_revision_append() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE observed timestamptz := clock_timestamp();
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.description_revision_id IS NOT DISTINCT FROM OLD.description_revision_id THEN RETURN NEW; END IF;
    IF OLD.description_revision_number = 0 THEN
      -- Preserve the last observable legacy bytes without inventing authorship
      -- or a creation time. This is not a historical authenticated revision.
      INSERT INTO issue_description_revisions(id, company_id, issue_id, revision_number,
        body, body_sha256, source_trust, record_kind, observed_at, created_at)
      VALUES (gen_random_uuid(), OLD.company_id, OLD.id, 1, OLD.description,
        encode(sha256(convert_to(coalesce(OLD.description, ''), 'UTF8')), 'hex'), OLD.source_trust,
        'legacy_observation', observed, NULL);
    END IF;
  END IF;
  INSERT INTO issue_description_revisions(id, company_id, issue_id, revision_number,
    body, body_sha256, source_provenance, source_trust, record_kind, observed_at, created_at)
  VALUES (NEW.description_revision_id, NEW.company_id, NEW.id, NEW.description_revision_number,
    NEW.description, encode(sha256(convert_to(coalesce(NEW.description, ''), 'UTF8')), 'hex'),
    NEW.description_provenance, NEW.source_trust, 'revision', observed,
    coalesce((NEW.description_provenance->>'createdAt')::timestamptz, observed));
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER issue_description_revision_append AFTER INSERT OR UPDATE ON issues
FOR EACH ROW EXECUTE FUNCTION paperclip_description_revision_append();
--> statement-breakpoint
CREATE FUNCTION paperclip_description_revision_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  -- Deleting the owning issue may cascade; individual revision edits/deletes may not.
  IF TG_OP = 'DELETE' AND pg_trigger_depth() > 1 THEN RETURN OLD; END IF;
  RAISE EXCEPTION 'Description revisions are append-only';
END $$;
--> statement-breakpoint
CREATE TRIGGER issue_description_revision_immutable BEFORE UPDATE OR DELETE ON issue_description_revisions
FOR EACH ROW EXECUTE FUNCTION paperclip_description_revision_immutable();
--> statement-breakpoint
CREATE FUNCTION paperclip_provenance_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'heartbeat_runs' THEN
    IF OLD.trust_snapshot IS NOT NULL AND NEW.trust_snapshot IS DISTINCT FROM OLD.trust_snapshot THEN
      RAISE EXCEPTION 'Run trust snapshot is immutable';
    END IF;
  ELSE
    IF NEW.source_provenance IS DISTINCT FROM OLD.source_provenance THEN
      RAISE EXCEPTION 'Comment provenance is immutable';
    END IF;
  END IF;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER heartbeat_run_trust_immutable BEFORE UPDATE ON heartbeat_runs
FOR EACH ROW EXECUTE FUNCTION paperclip_provenance_immutable();
--> statement-breakpoint
CREATE TRIGGER issue_comment_provenance_immutable BEFORE UPDATE ON issue_comments
FOR EACH ROW EXECUTE FUNCTION paperclip_provenance_immutable();
