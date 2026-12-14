# Bounded CI correction and unresolved activation constraints

This correction is for liveslip.ai's company-owned fork. It does not resume held
native/runtime work. Source changes and synthetic tests are not deployed safeguards.

## Pinned observations and preservation

Fresh GitHub reads on 2026-12-14:

| PR | Head | Base ref | Base SHA |
|---|---|---|---|
| #7 | ab37abdb9db0aceac4238ea5afcb8a17d0354c02 | master | 916c13501f80c7d1d659b89e4a06dc47366aa80f |
| #5 | 8f56cf2b3dc9d5c6ca9aab216c3a4a718a9d0e45 | review/validated-run-writes-base | 94f4c8a5b56eb848d986bd952119dfc3b19d4caf |
| #6 | ec2139af0cdedfa9d7d4d2ec800b885c5250ad28 | review/progress-controls-base | 94f4c8a5b56eb848d986bd952119dfc3b19d4caf |

The existing #7 aggregate diff has no changes under `server/`, `packages/` or
`ui/`. Reuse is limited to an additive fast-forward CI-only commit from that
exact head in a fresh worktree. No original checkout, archive, dirty file or
held implementation branch is reset or replaced. #5/#6 remain with their owners.
The final head and full diff are recorded in the task evidence after commit.

## Retained defect matrix

| Control | Measured baseline | This correction / remaining acceptance |
|---|---|---|
| Immutable scanner | Snapshot checks and bare Git complete inventory already present | Preserve six scanners. Reject non-UTF-8 Git output instead of lossy decoding. Exercise >3000 files, rename as add/delete, binary text, malformed binary, attributes and no candidate execution. |
| Dependency caller | Orchestrator pinned; exported/standalone callers allowed mutable refs and supplied file list | Require exact H/B even for empty inventories. CLI collects its own immutable inventory and checks current pair before reporting. Typed added-file-only 404 handling stays intact. |
| Quality reporting | Pair checked before comment pagination | Recheck after pagination, immediately before a write. |
| Review authentication | Candidate uses ephemeral token and immutable base; both observed base versions request absent inherited App key | Preserve candidate workflow. No unchanged rerun or key procurement. Bootstrap remains blocked as described below. |
| CI mapping | 17 ordinary jobs; master trigger only | Add both named review bases; pin new workflow digest. Missing, skipped, pending, failed, duplicate or unexpected jobs remain blocking. |
| Freshness | No dedicated status; empty status array accepted; master hardcoded | Require latest successful `branch-freshness` from repository Actions, bound to exact head URL and `base:<SHA>`. Require fresh compare and final ref/PR rechecks. Manual dispatch removed after independent F1; only approved base pushes and PR events trigger immutable base execution. |
| Lockfile | Shared force-pushed bot branch, auto-merge, branch-name policy exception | Remove writes and merges from refresh workflow. Produce hash/input-bound artifact on each applicable base. Remove branch-name exception. Manual edits remain rejected. Promotion is blocked pending an explicit narrow policy adjustment. |
| Current authority | Unsupported `/source-history` plus unavailable historical trust metadata | Read issue/comments/activity/interactions twice, including ancestors. Preserve unknown-author negative description evidence. Report `historyComplete:false`; do not fabricate revision, author, timestamp or trust. Existing protected guard still rejects. |
| Negative history | Ten manifest verdicts | Add missing eleventh original verdict, retaining all prior records, body hashes and finding IDs. No retraction is authored by implementation. |

## Actual CI mapping

The immutable `.github/workflows/pr.yml` digest in `fork-gate-policy.mjs` binds:

- `policy` (includes manual-lockfile rejection and focused CI/guard tests).
- `Typecheck + Release Registry`.
- `General tests (server (1/3))`, `(2/3)`, `(3/3)`.
- `General tests (workspaces-a)` and `(workspaces-b)`.
- `Build` and aggregate `verify`.
- `Verify serialized server suites (1/4)` through `(4/4)`.
- `Canary Dry Run`.
- `e2e shard (1/2)`, `(2/2)` and aggregate `e2e`.

All 17 must succeed in the latest run/current attempt at H. Aggregates do not
replace shards. Manifest changes regenerate `pr-lockfile` in policy; downstream
jobs consume that artifact. The privileged `review` job and exact-head
`security-review` also remain required. Neutral security flags need independent
security disposition. `Storybook visual regression` may be skipped only without
the `storybook-visual` label; other failed/pending checks block. The freshness
check job itself does not substitute for its dedicated status. Activating on
master does not activate either review base. A differing workflow digest must
be independently mapped; this patch supplies no generic digest exemption.

## All eleven original verdicts

All records below were checked against authenticated current comment reads:
body SHA-256 and original author match. All are authored by CodexQAEngineer
`20eba31f-3d03-440b-b2be-5bf89a9b0230`. Current implementation disposition for
every row is **retained, unretracted, awaiting original-author exact-head
reconciliation**. A prior bounded PASS does not retract a FAIL.

| Original ticket | Verdict comment | Findings retained |
|---|---|---|
| LIV-11630 | 154795a9-79ab-40a7-94c1-bdfefb398979 | F1–F2; F3 remains informational |
| LIV-11645 | 8d1a7383-181b-41af-aa71-e311925c9447 | F1–F3 |
| LIV-11649 | 6bb56af6-7b8f-49f0-a110-740cd8761fa1 | F1–F2 |
| LIV-11650 | 6b3d84d1-674a-42bc-bc8a-17e5dfda4d4b | F1–F4 |
| LIV-11651 | e43e35be-d07b-4f63-9b7b-da80fb043553 | F1–F3 |
| LIV-11652 | 42b740be-ad53-4360-90cd-fd3ef64aa0ed | F1–F3 |
| LIV-11655 | fab868a4-8abb-4c55-8050-bbe982f55d07 | F1 |
| LIV-11656 | d00495b7-0443-4131-839e-05dd017a7930 | F1–F2 |
| LIV-11657 | 922fa9a1-e9b8-4ca7-b383-25b618e9194a | F1–F3 |
| LIV-11662 | 57a2081d-0f43-4842-b9e6-68ce0a1b7e68 | F1–F2; removed producer is not a producer PASS |
| LIV-11669 | e4bf0dc3-adc5-4837-8685-37e81ce2e402 | activation authority blocker; stable inventory key `activation-authority` |

The last comment has no numbered F labels; its inventory key identifies its
explicit activation blocker, not an invented original-author finding number.
All original comment bodies remain authoritative.

## Independent findings and dispatch correction

The completed independent QA/security findings review on
[LIV-12121](/LIV/issues/LIV-12121#comment-428907d6-6b81-4c40-8f42-d611b33fbb20)
is **FAIL** at H `0a5e7b69cbbbd16af899b955d3ed9d57565987c3`,
B `916c13501f80c7d1d659b89e4a06dc47366aa80f`. Completion of that findings
deliverable is not a release handoff. Its original author explicitly retained
all eleven composite FAILs. The required-history manifest now preserves this
twelfth FAIL, with its original comment hash and all three findings.

| Finding | Current author disposition; independent re-review required |
|---|---|
| F1: manual freshness dispatch executes the selected branch/tag with status-write permission | Remove `workflow_dispatch` from the workflow and reject it in `refreshEvent` before API access. Push events require an exact approved branch ref matching the event payload. Retain immutable checkout. Tests reject candidate branches, tags (including a tag named master), case variants, missing refs and mismatched refs with zero API calls; all three approved base pushes and PR events still refresh. |
| F2: live authority unavailable | Retained. The existing selected live re-attestation contract is direction, not an implemented positive path. The precise missing fact is launch-bound evidence that each receipt's authenticated execution was authorized and outside low-trust/review-contained promotion. Current run identity/configuration cannot establish that fact. No replacement attestation mechanism or repeated broad design decision is introduced. |
| F3: per-base bootstrap and lockfile promotion | Retained. All three bases lack the producer and use inherited review authentication. Protected installation and run/base/hash-bound artifact promotion remain with CTO under the existing pending policy interaction. |

The original-author reconciliation at that measured H verified the immutable
scanner/dependency corrections and negative authority rejection coverage. It
retained the operational handoff/authority constraints. The removed producer
finding remains non-applicable to this bounded diff, not a producer PASS.
The complete eleven-row disposition remains in the linked original verdict;
none is retracted or promoted to acceptance for the new head by this document.

This follow-up is additive in a second fresh worktree from the measured H. It
preserves both original worktrees and the earlier CI-only candidate. No manual
dispatch is needed or supported. After protected installation, approved base
pushes and normal PR events maintain freshness; this source change does not
install itself or supply a missing live status.

## Exact unsupported predicates and smallest decisions

1. **Current authority.** CTO's supported-route probe received HTTP 404
   `API route not found` for `/api/issues/9d1f3008-5330-4dd9-a60d-bcb002347bc2/source-history`.
   `/activity` returns an array. This patch does not call the unsupported route.
   Fresh original-comment/run reads succeed: comment
   `e4bf0dc3-adc5-4837-8685-37e81ce2e402` binds author/company/issue to run
   `ac372398-9f4c-4da4-a599-05d892ea1c45`; run agent and company match. Neither
   comment `sourceProvenance` nor run `trustSnapshot` is present.
   `evaluateRecordAuthority` requires `historyComplete === true`;
   `authenticateRecord` requires write-time provenance and the matching trust
   snapshot. Current APIs cannot prove those predicates. The guard blocks
   before eligibility. The [selected CI-only evidence contract](/LIV/issues/LIV-11629#document-ci-only-evidence-contract)
   already describes a single-release live path; do not request that broad
   choice again. Its required launch-bound authorization/trust fact is still
   unavailable from these current reads, and its positive path is not
   implemented here. CTO must resolve that concrete evidence constraint within
   the current scope. The existing policy interaction remains pending; no
   duplicate decision request is created. Do not manufacture fields or build a
   new provenance/runtime service.
2. **Bootstrap.** Old bases cannot run a freshness producer that is not installed.
   The old missing-App-key exception only covers PR #7/master at the recorded
   base, and does not waive freshness. Fresh source reads are not a protected
   promotion path. Smallest decision: CTO must define a separately gated initial
   installation for the freshness producer and trusted review files on each of
   the three exact base refs. No raw merge or direct base write is performed.
   #5/#6 cannot borrow #7's exception. A changed base invalidates old evidence.
3. **Lockfile promotion.** The supported ordinary policy rejects a PR diff
   containing manually committed `pnpm-lock.yaml`: `Do not commit pnpm-lock.yaml
   in pull requests. CI owns lockfile updates.` Current refresh's force push and
   auto-merge violate the protected operator path; neither was dispatched.
   Generation is now artifact-only. Smallest policy adjustment: permit an
   independently reviewed, CI-generated lockfile-only candidate bound to a
   workflow run, immutable generation base and artifact hash, then route it
   through the same QA/operator/wait/expected-head command. Branch names alone
   must never grant that exception. This candidate does not implement or claim
   that unresolved promotion predicate. #5's owner must remove its manual delta
   and use the policy regeneration artifact, preserving their other changes.

These are specific policy/authority constraints, not a routine board approval
request. Independent review may reject the proposal. No release is authorized
by the implementation author.

## Protected activation, handoff and rollback

CTO `459e6e2e-5f42-4fa1-a1df-bf56d31e1bba` remains the distinct operator;
the existing integration/activation owner retains that work. First complete
bounded independent findings review. The findings child may finish `done` with
an adverse verdict; this is not a release handoff. Once all constraints and
original FAILs are resolved, use a separate open release gate assigned to the
qualified QA seat. Its exact-head PASS is followed by reviewer-to-CTO assignment
on that same open `in_review` gate. If the control plane rejects that lifecycle,
record the exact rejection; do not mark a closed review child as an open gate.
Wait five full minutes after the latest qualifying PASS/clearance, reread all
sources/holds/team verdicts and required CI, then use the protected expected-head
command. Shared GitHub credentials do not prove independent identity.

Before each base activation, record its fresh ref SHA, trusted review/workflow
blob hashes, candidate H, mapped ordinary workflow digest, and operator gate.
Stop on any mismatch. Apply only the reviewed CI paths through the protected
operator path. Repeat independently for both review bases; no silent retarget,
force push, cherry-pick into held feature branches, native build or deployment.

If an activated CI change fails, stop further propagation. Prepare an ordinary
revert commit of the recorded CI activation commit on that same base, retaining
history and restoring the recorded workflow bytes. Review the revert at its own
H/B and use the same protected gates. Do not delete histories, reset refs or
reactivate unsafe auto-merge. If reverting freshness itself prevents the
protected path, stop and return that exact constraint to CTO. Until bootstrap
is defined, neither activation nor rollback is claimed executable.

## Verification boundaries

Run the full focused CI-only suite:

```sh
node --test .github/scripts/tests/*.test.mjs scripts/fork-*.test.mjs
```

It covers real immutable Git objects, malformed and oversized/truncated evidence,
API errors, all required shards, authority rejection, original retractions,
4:59 versus 5:00, final ref movement and expected-head merge invocation with
injected commands. No live merge is executed. Full application typecheck/build/
runtime suites are not run in this bounded task: held native/runtime execution
is expressly excluded. This prevents a claim that the whole repository or
release is complete. Fresh remote CI and independent exact-head verdicts remain
acceptance gates.
