# Draft record contract implementation

This is incomplete implementation work under compatibility decision v1, revision
`4ee71d83-6244-4671-b3f6-a414e2708c11`. It is not an eligible candidate, a live
receipt, a replacement decision, or an activation instruction. The producer/adapter continuation is documented in
[SOURCE-PROVENANCE.md](SOURCE-PROVENANCE.md). The protected command now uses the
record evaluator; historical authority and full corpus migration remain unresolved. All nine independent FAILs remain effective.

## Record encoding

`scripts/fork-release-record.mjs` exports the executable schema, validator,
serializer and parser. `fork-release-record.schema.json` is the same schema for
external inspection; a test enforces equality. A record is a whole standalone
comment: an opening `fork-release-record` Markdown fence, one canonical JSON
line, and a closing fence. There is no surrounding prose or trailing newline.
Object keys sort lexicographically at every nesting level; arrays preserve
their declared order. Primitive values use JavaScript JSON serialization.
Parsing must reproduce the exact original bytes. Duplicate keys, escaped
duplicate keys, alternate number encodings, multiple envelopes, unknown fields,
unknown versions/kinds and missing fields are rejected.

Every kind binds repository, PR, exact head/base, gate issue, manifest digest and
the single action `protected_merge`. Deployment and publication are separate
actions that this draft cannot authorize. Verdicts separately declare QA,
security or team role, PASS/FAIL, the full required-review inventory, applicability
rationale, mapping digest, bootstrap mode and evidence. Source actions bind an
exact issue and either comment or description revision, whole-body SHA-256,
finding IDs, evidence and reason. The three source actions are distinct:

- `retract_failure`: original author, after the source and before QA PASS.
- `clear_restriction`: competent source authority, limited to the named findings.
- `classify_historical_source`: whole restriction inventory with a disposition
  for each finding. It cannot retract a FAIL or silently remove adjacent text.

`scripts/fork-release-sources.mjs` inventories potential negative evidence with
source offsets. The draft deliberately makes no prose positive receipt and has
no historical comment allowlist. It is conservative, including ambiguous text;
the generated ledger is not an automatic semantic classification.

`scripts/fork-release-authority.mjs` exercises the planned contract with offline
snapshots: company and actor identity, run binding, immutable positive timestamps,
complete-history marker, source/body/finding/action matching, independent roles,
actual assignment activity, and five full minutes after the latest qualifying
positive. The new collector proves retrieval completeness and checks drift using the
versioned source-history API; the producer has not been deployed. Existing
CI/scanner checks and final protected merge operations are retained.

## Concrete source-authentication blocker

The live source inventory captured on 2026-11-25 contains **55** relevant source
records with `sourceTrust: null`. Eleven descriptions also lack an immutable
description revision and revision-author identity. Ten description records have
no creation run attribution. These fields are not filled from prose, GitHub
login, Git author, `onBehalfOfUserId`, offline fixtures or implementation claims.

Examples:

- CTO continuation, issue `2656fdf9-7b4a-4fd7-915f-3c6c40df4426`, comment
  `43376727-9fe6-4451-9693-80fe22d98dd5`: null `sourceTrust`.
- Ninth verdict, comment `922fa9a1-e9b8-4ca7-b383-25b618e9194a`: null
  `sourceTrust`. Its original-author FAIL remains effective.
- Activation parent `defadd3b-d3f3-458b-9e59-283722c4eea4`: description revision
  and authenticated revision-author fields are unavailable.

The existing `server/src/services/source-trust.ts` resolver explicitly returns
null for standard-trust writers. Reposting the same decision alone does not
solve this. The authenticated CTO continuation run
`7f1aba63-5e9e-4be9-96f9-4aefd482b069` also has no explicit `executionPolicy`,
`trustPreset` or `sourceTrust` in its context snapshot. `updatedAt` is not a
description revision: unrelated status/assignment writes also change it.

CTO scoped the producer/adapter correction in revision
`2b18c6af-5cb7-4873-81b0-348b8f27f6bc`; its local implementation is documented above.
Historical source resolution and live prerequisite rollout remain CTO-owned. No trust fallback or metadata backfill has been performed. The
offline tests now use the real producer shape, including an isolated authenticated
API-to-guard test. The running server does not yet emit that envelope. This is a test interface, not a
claim that a live positive is currently obtainable.

## Evidence and remaining work

The frozen eight-source archive remains byte-for-byte unchanged, SHA-256
`d0420f30ef72af53fef66186af3b876c170f22ee683bde421c446712a9366520`.
The ninth evidence archive is an append-only supplement, SHA-256
`d00ff7046fd5174b4be5be5f92dddf88c390a89d454143ba243e717d6f8d3ac6`.
The evidence artifact includes the original archives, live source snapshots,
generated source ledger, draft mapping, commands, logs and digests. Regenerate
the inventory with `scripts/fork-migration-ledger.mjs`; its output never grants
authority.

Four bounded paired application runs compare base
`916c13501f80c7d1d659b89e4a06dc47366aa80f` with reviewed starting head
`d0eb0dc7775ca3e9788f990f87ea65e16457ac59`. The baseline is a temporary Git archive,
not a second implementation branch. Both sides use the same dependency install
and command/environment. Application/package source and the lockfile are equal;
workspace dependency links may resolve those unchanged candidate packages.
The exact logs and hashes remain in the artifact.

| Case | Base | Starting candidate | Conclusion |
| --- | --- | --- | --- |
| Path assertion at workspace reuse | FAIL | FAIL | Both expect `/tmp`; actual provider path is `/private/tmp`. |
| Path assertion at finalization | FAIL | FAIL | Same path canonicalization mismatch. |
| Duplicate monitor run | PASS isolated | PASS isolated | Earlier full-run failure remains unexplained; unresolved gate. |
| Runtime adoption mismatch | FAIL | FAIL | Both report adopted=0 instead of 1; cause unresolved. |

These are bounded comparisons, not a full-suite PASS or a blanket baseline-only
waiver. They must be bound to the eventual final candidate after source equality
is verified. No full unchanged application suite was repeated for this draft.

Still required: CTO resolution of historical metadata and trusted prerequisite
rollout, complete source-authenticated historical positive-control migration,
independent final-candidate review, fresh CI for any pushed head, and CTO-owned
recoverability. The producer, complete-history collector, record evaluator wiring,
and original sub-finding inventory are implemented locally; this is a producer
checkpoint, not a corrected eligible release candidate. New application changes
require fresh paired comparisons; the starting-head results above are historical
evidence only. All nine FAILs and activation restrictions remain effective.
