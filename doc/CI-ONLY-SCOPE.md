# CI-only candidate and retained findings

The December 1 scope decision on [LIV-11620](/LIV/issues/LIV-11620#document-plan)
defers the general provenance producer and legacy migration. This change keeps
PR #7 and its existing branch. Base is
`916c13501f80c7d1d659b89e4a06dc47366aa80f`; the last producer checkpoint is
`5cd23beb9` in the same branch history. No existing FAIL is retracted here.

## Scope and exact coupling

All changes under `packages/`, `server/`, and `ui/` are removed from the aggregate
base-to-candidate diff. The database journal, schema and application source match
the base. The producer-only test file and producer additions to redaction tests
are removed with their implementation; they are not counted as passing tests.
Their full reviewed source remains in the producer checkpoint. The design in
`SOURCE-PROVENANCE.md` is explicitly deferred, not a deployed capability.

Retained changes are repository-token authentication, immutable bare-Git scanning,
fail-closed dependency scans, the ordinary CI regression step, and operator-side
release guards and their adversarial evidence. Existing CI jobs and six security
scanners remain. Tests consume synthetic fixtures; those fixtures confer no live
authority.

The scanner paths have no runtime/database dependency. The current operator guard
does: `collectSourceTicket` in `scripts/fork-source-adapter.mjs` reads
`/issues/:id/source-history`; `authenticateRecord` in
`scripts/fork-release-record.mjs` requires write-time `sourceProvenance` and the
corresponding run `trustSnapshot`. `verify` in `scripts/fork-merge-pr.mjs` calls
both. This candidate preserves rejection when that evidence is unavailable.
It is a reviewable CI-only checkpoint, **not an activation-ready candidate**.

CTO owns selection and independent review of a bounded replacement evidence
contract on [LIV-11629](/LIV/issues/LIV-11629). Current roles, issue creator fields,
implementation-authored hashes, and hypothetical receipts cannot substitute for
missing authenticated authority. General provenance rollout is not silently
reintroduced as a prerequisite. The retained dependency is the concrete design
work that remains; aggregate historical gap counts are not an additional gate.

## Finding applicability

The exact ten original verdicts, authors, heads and body hashes remain in
`fork-required-history.json`. The table groups findings only where the affected
code and disposition are identical. Every listed finding still needs the original
reviewer's disposition on the new head.

| Original review / findings | Concrete issue | Retained code and disposition |
| --- | --- | --- |
| LIV-11630 F1 | Mutable PR metadata/file pages certify a different head | `immutable-pr-diff.mjs`, scanner and quality runners retained; event head/base validation, bare Git objects, pinned content reads and final pair check. Original archive reproduces the defect on the original source; current movement/truncation/API regressions retained. |
| LIV-11630 F2 | Dependency fetch/parse failures silently pass | `check-pr-dependencies.mjs` retained; unexpected errors throw, only added-manifest base typed 404 is expected. 403/timeout/malformed/base-missing regressions retained. |
| LIV-11645 F1 | Cross-head verdict classifier misses security FAIL | Canonical record authority and negative source inventory retained; original-author retraction required. Legacy evaluator regressions remain historical coverage, not the active merge path. |
| LIV-11645 F2 | Edited required-team PASS bypasses freshness | `authenticateRecord` rejects edited timestamps/body bindings for every positive record; required verdict declarations and timing remain. |
| LIV-11645 F3 | Factual stale-evidence prose blocks real handoff | No prose positive authorization in the active record path; classification remains explicit and authenticated. A functioning replacement live-evidence path is unresolved, not declared repaired by test fixtures. |
| LIV-11649 F1 | Negated/prospective FAIL retractions accepted | Strict standalone canonical `retract_failure` record and source/head/base binding retained. |
| LIV-11649 F2; LIV-11650 F1/F2; LIV-11651 F1/F2 | Direct/qualified, adjacent old-head and conversational restrictions erased | Negative inventory and per-source findings retained; arbitrary prose cannot grant authority or clear restrictions. Unsafe-rejection regressions retained. |
| LIV-11650 F3 | Required-review description omitted | Full description sources and ancestor histories retained in `snapshotSources`; missing history fails closed. |
| LIV-11650 F4; LIV-11651 F3; LIV-11652 F1 | Conditional/edited/wrong-source clearance restores authority | Canonical immutable `clear_restriction`, source/hash/finding binding, competent actor and fresh five-minute interval retained. |
| LIV-11652 F2/F3; LIV-11655 F1; LIV-11656 F1/F2 | Diagnostic exceptions erase real restrictions or factual text prevents handoff | Active path uses explicit authenticated classification records; old prose exemption evaluator is not called by `verify`. Regression files remain, including negative twins. Live handoff remains unresolved without accepted evidence. |
| LIV-11657 F1 | Prose receipts lack strict record scope and authentication | Strict schema/parser and metadata rejection retained. Installed runtime lacks producer metadata; this is an unresolved activation dependency. |
| LIV-11657 F2 | Implementation-authored historical exemptions substitute for authority | Active record evaluator requires authored classification; no static inventory clears authority. General migration ledger is deferred; minimum negative verdict inventory remains mandatory. |
| LIV-11657 F3 | Offline prose handoff bypasses new contract | `verify` requires recordVersion, exact base/manifest and authenticated record evaluation. Synthetic positive controls do not establish real eligibility. |
| LIV-11662 F1 | Structured FAIL dropped from prior description revision | Correction and `fork-liv11662-regression.test.mjs` retained; negative structured records precede description-positive exclusion. |
| LIV-11662 F2 | Producer accepts mismatched execution root | Producer, API integration and migration removed. Proposed non-applicability by code removal requires original reviewer confirmation; no producer test PASS is claimed for this slice. |

LIV-11630's historical pending-CI observation is not a third scanner defect.
Fresh applicable CI is mandatory. The four reported application failures remain
validation evidence: two branch-containment assertions, duplicate monitor run,
and runtime adoption. Application source now matches base; paired results and
full-suite limitations must be reported rather than waived.

## Installed baseline discovery

The authorized December 1 discovery connected effective process/configuration
bindings to the custodian-attested liveslip.ai cluster. A transaction with
read-only mode `on` measured PostgreSQL 18.1 and collected only engine/identity,
connection metadata, migration ledger and selected schema columns. Detailed
infrastructure identities are retained in the internal evidence artifact rather
than this repository. No application rows or secret values were collected.

All 210 applied migration hashes match installed SQL files. Source journal index
197 is already applied as `0197_decisions_v1.sql`, hash
`65da7612683361ab5c7c8362ffee6e2a863433cc7eda3712b9b8f3fc507c848a`,
database ledger row 196. Journal row IDs and source indices are different
identifiers. The removed `0197_source_provenance.sql` cannot reuse that index.
No provenance, trust-snapshot or description-revision columns were present in the
selected tables. This resolves the collision's installed-baseline evidence;
it does not authorize renumbering, migration or deployment. CTO must accept any
future schema plan separately.

## Review and rollback

Inspect both QA seats' actionable load when updating PR #7. CodexQAEngineer must
own the follow-up because it alone can retract its ten FAILs after verification.
The implementation author cannot issue that verdict. A review-deliverable child
may close on FAIL; a future qualifying PASS requires a separate open operator
gate, reviewer-authored reassignment to CTO, all required exact-head verdicts/CI,
and five full minutes. The guard keeps its bounded old-base missing-key exception,
fresh-master comparison and expected-head merge match. No GitHub approval or
routine board-approval gate is added.

For this CI-only scope, rollback is a reviewed workflow/script revert against the
pre-activation master with a fresh exact-head review. Reverting authentication
restores the known missing-key review failure, so it must be reported as disabled
review automation, not working protection. There is no database rollback or
service restart in this change. CTO owns activation/revert execution; this task
performs neither. Parent scheduling acceptance remains separate.
