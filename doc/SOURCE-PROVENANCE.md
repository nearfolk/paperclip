> Deferred from the CI-only candidate on 2026-12-01. This document records the
> producer design retained at commit `5cd23beb9`; its runtime/schema implementation
> and producer-only tests are removed from this slice. No migration or deployment
> is authorized. The protected guard still rejects unavailable provenance; this
> deferral does not satisfy or bypass that requirement. See [CI-ONLY-SCOPE.md](CI-ONLY-SCOPE.md).

# Write-time source provenance v1

This is the local implementation of CTO decision
`2b18c6af-5cb7-4873-81b0-348b8f27f6bc` on LIV-11631. It does not deploy the
producer, authenticate historical records, retract a FAIL, or authorize activation.
The runtime prerequisite and historical resolution remain with the CTO on
LIV-11629. The existing PR #7 is the only implementation PR.

## Producer contract

The executable shared types are `packages/shared/src/source-provenance.ts`.
`sourceProvenance` is separate from `sourceTrust`. Existing standard writes keep
`sourceTrust: null`; quarantined/promoted metadata keeps its previous semantics.
Promotion is not native authority. No truthiness caller receives a new standard
object. Issue and pipeline resolver callers retain their quarantine contract.

A provenance object records version, native origin, company and target issue,
source kind (`comment` or `description`), immutable comment/revision ID, SHA-256
of the exact stored UTF-8 body, actual actor type/ID and write-time role, actual
agent run ID, creation time, and the route-authorized issue binding. Null body
hashes as the empty string, with null preserved in the revision body itself.
`onBehalfOfUserId` and derived attribution confer no authority. API requests that
supply producer/author fields are rejected before ordinary validation strips them.

`trust` records resolver version 1, the effective write resolution, a separate
immutable run snapshot for agents, and active membership identity/role for users.
A standard agent write requires a signed run credential, matching running run,
company/agent bindings, an execution-root snapshot, target issue authorization,
and standard execution and current write resolutions. Authorized child creation
may target a different issue from the execution root; the immutable run root
must still match the authenticated run. A mutable policy can narrow trust, but
cannot replace or elevate the stored execution snapshot. User authority requires
an actual authenticated session/board key/cloud user and active membership;
implicit local-board identity does not create authenticated positive evidence.

Runs capture `heartbeat_runs.trust_snapshot` immediately before adapter execution.
It contains the actual run/company/agent/root issue, resolution timestamp,
resolver version and complete resolution result (including source presets and
any boundary or denial). It is separate from mutable wake context, is write-once,
and is not copied to new retry runs. Legacy runs without it remain unknown.
Provenance is produced inside the same transaction as the content insert/update.
Unknown, denied, mismatched, API-key-selected or absent run evidence cannot yield
an affirmative standard envelope. The guard independently checks the run API's
snapshot against the snapshot embedded in the source.

This is server-owned database evidence transported over the authenticated API,
not a portable signed certificate. CLI eligibility never takes provenance from
an uploaded artifact, source body, caller JSON or offline fixture.

## Atomic description revisions

Migration `0197_source_provenance.sql` adds nullable producer columns and an
append-only `issue_description_revisions` table. Database triggers assign each
new description a UUID and monotonically increasing per-issue revision number,
insert its exact body/hash/provenance, and update the current pointer atomically.
The same mechanism covers API creation, child creation, ordinary updates and
direct internal writes. Concurrent updates serialize on the issue row. Identical
text and status/assignment/title-only updates do not mint revisions. Updating a
pointer/provenance alone cannot rewrite the current description identity.

Revision mutation and direct deletion are rejected. Deleting the owning issue
can cascade; the protected collector then fails on the missing required source.
Comment provenance is immutable, including null historical provenance. Edited
or deleted comments cannot regain eligibility by retaining their old envelope;
the collector rejects them as unavailable original history.

There is no migration backfill. An existing issue starts at revision number 0
and a null pointer. On its first actual description change, the trigger preserves
the previous bytes as `legacy_observation`, with an observation time, null original
creation time and null provenance. It then appends the actual new revision. This
observation is negative evidence only and does not authenticate the original
author or earlier history. Internal writes without authenticated route context
also produce revisions with unknown provenance. Same-text reposting does not
manufacture a historical revision or update its provenance.

The migration was generated using Drizzle's custom-migration path: automatic
schema diffing encountered stale preexisting snapshots and proposed unrelated
table changes. No unrelated schema correction or production migration was made.
The migration adds audit history; rollback/restore and prerequisite deployment
must be separately tested and owned by the CTO. No rollback artifact is certified
by these local tests.

## Authenticated read API

Both endpoints apply the existing company and issue read authorization and
quarantine redaction rules:

- `GET /api/issues/:id/description-revisions?after=0&limit=100&through=N` returns
  version 1, company/issue IDs, current pointer/number, fixed `through`, ordered
  revisions, and `nextAfter` (null at the end). Cursors are revision numbers;
  limit is 1–100. An invalid cursor is a 400. Later writes never change the
  contents of an already selected `through` range.
- `GET /api/issues/:id/source-history` reads the issue description, pointer,
  comments and all description revisions in one read-only repeatable-read
  transaction. It returns version 1, company/issue IDs, comment/revision counts
  and complete arrays. It does not silently truncate. This complete snapshot is
  the protected collector's input; a transport/size/API failure blocks it.
  Deleted comments remain tombstones with empty bodies and no presentation or
  metadata. Ordinary comment redaction also applies. Quarantine covers the
  current description, every revision and comments. Redacted evidence cannot
  satisfy the guard's original-byte checks.

Issue GET exposes `descriptionRevisionId`, `descriptionRevisionNumber` and
`descriptionProvenance`; run GET exposes `trustSnapshot`. The shared types and
UI issue client include revision retrieval without introducing a new user flow.

## Protected adapter and retained blockers

`scripts/fork-source-adapter.mjs` validates counts, order, uniqueness, issue/company
bindings, hashes, current pointer/body equality, and immutable comments. It reads
all ancestors as full resources, then repeats the snapshots and compares their
contents. The protected command refreshes the entire evaluation again before
mutation, retaining its final fresh-master check and expected-head merge.
Unknown legacy description authors are never substituted with issue creators.
Every revision's restrictions contribute negative evidence.

The live command uses the structured record evaluator. Legacy prose evaluators
remain only for regression comparison; their exemptions and positive receipts
are not used by the command. The record contract now requires `recordVersion: 1`,
exact `base`, `manifestDigest`, and required-team declarations using `ticketId`.
All issue references in the contract are immutable UUIDs. Every receipt must name
that exact head/base, gate, manifest, action and source/finding binding.

`doc/fork-required-history.json` inventories all nine original FAILs, the LIV-11662 producer FAIL, and their
body hashes and release-blocking finding IDs. It references the unchanged frozen
corpus and ninth supplement. This is minimum negative history, not an exemption
list. Omitting/changing a source blocks the command. The first verdict's F3 is
historical pending-CI evidence, not an extra original code defect; current CI
remains mandatory. New failures in collected histories also block. The digest
used by records is exported as `HISTORY_MANIFEST_DIGEST` by
`scripts/fork-required-history.mjs` (SHA-256 of canonical inventory JSON).

A negative FAIL or restriction needs no standard provenance to remain a blocker.
Positive retractions, classifications and clearances do require authenticated
source/author metadata. The 55 previously inventoried source gaps and 11 missing
description revisions are not repaired by this migration. They remain explicit
in the regenerated ledger. Frozen corpus bytes and old application comparison
logs are preserved; neither offline fixtures nor equal base/candidate failures
constitute acceptance. No fabricated live receipts are posted.

## LIV-11662 producer checkpoint corrections

The structured evaluator now parses every description revision for negative
records. A canonical FAIL remains blocking even without source provenance;
description records cannot supply positive verdicts, retractions or clearances.
The producer requires the immutable execution root to match the persisted run
context before emitting standard provenance. Inconsistent or missing roots
remain unknown; an authorized child target may still differ from that root.
The independent reproductions and child/username controls are retained as
regression tests. The required history inventory now also preserves the
LIV-11662 verdict and both findings. None of the ten FAIL verdicts is retracted
by these author corrections. Historical and deployment prerequisites persist.
