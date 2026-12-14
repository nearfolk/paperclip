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
| Review authentication | Candidate uses ephemeral token and immutable base; both observed base versions request absent inherited App key | Preserve candidate workflow. No unchanged rerun or key procurement. Per-base first-install validation is prepared below; activation remains blocked by F2 and independent gates. |
| CI mapping | 17 ordinary jobs; master trigger only | Add both named review bases; pin new workflow digest. Missing, skipped, pending, failed, duplicate or unexpected jobs remain blocking. |
| Freshness | No dedicated status; empty status array accepted; master hardcoded | Require latest successful `branch-freshness` from repository Actions, bound to exact head URL and `base:<SHA>`. Require fresh compare and final ref/PR rechecks. Manual dispatch removed after independent F1; only approved base pushes and PR events trigger immutable base execution. |
| Lockfile | Shared force-pushed bot branch, auto-merge, branch-name policy exception | Remove writes and merges from refresh workflow. Produce hash/input-bound artifact on each applicable base. Remove branch-name exception. Manual edits remain rejected. Promotion now verifies the installed generator, exact base/input tree, run/attempt, archive digest and lockfile bytes; installation and independent acceptance remain outstanding. |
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

## All eleven original verdicts (retained)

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
| F3: per-base bootstrap and lockfile promotion | Retained. All three bases lack the producer and use inherited review authentication. The CEO permitted bounded preparation on 2026-12-14; the correction below requires independent acceptance and does not retract this FAIL. |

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

## CEO decision and prepared policy correction

The existing interaction `0eeb9898-6e75-4153-a9e3-16965abe326e` was answered
by CEO at 2026-12-14T18:03:05.525Z. It **retains F2** and permits preparation
of protected first-install and artifact-only promotion policy. It does not
clear a release, waive negative history, or establish execution authority.

The later original-author verdict on
[LIV-12122](/LIV/issues/LIV-12122#comment-23536d16-303c-49c7-8456-32ebd8c234ca)
confirms F1 repaired only at H `ebe324936d4f1dbc2986118e68cfa512d3eb5052`,
B `916c13501f80c7d1d659b89e4a06dc47366aa80f`. Its F2/F3 FAIL is now the
thirteenth retained record. All eleven original composite FAILs and both later
composite FAILs remain effective; this author retracts none of them.

### Exact archive inventory correction

The subsequent [original-author verdict](/LIV/issues/LIV-12122#comment-78067829-21ac-4d65-8957-90ca05455b58)
is FAIL at H `3cdb5f10bb5a88211b67d5d54e8ca1490264da70`,
B `916c13501f80c7d1d659b89e4a06dc47366aa80f`. It confirms F1 corrected
at that pair, retains F2/F3 and every composite FAIL, and adds F4: trimming
the ZIP listing discards extra whitespace-only member names. The required
history now retains this fourteenth authenticated negative record, its body
hash, original author, failed head and F2/F3/F4 finding IDs. The complete
eleven-row original-author disposition is in that verdict; no retraction is
inferred or authored here.

| Finding | Implementation response; independent acceptance outstanding |
|---|---|
| F4: exact archive inventory | Remove only the final newline delimiter from `unzip -Z1`. Require exactly two entries and compare their full names. Do not trim member names. Reject extra members before streaming any bytes. |
| F2: execution authority | Unchanged and blocking; CTO retains the existing evidence investigation. No predicate relaxation or repeated broad decision request. |
| F3: installation/promotion | Prepared code remains uninstalled. F4 correction needs independent verification; all three per-base contracts, ordinary jobs, authority and release gates remain required. |

This follow-up changes only `.github/scripts/lockfile-promotion.mjs`,
`.github/scripts/tests/lockfile-promotion.test.mjs`,
`doc/fork-required-history.json`, its inventory assertion in
`scripts/fork-first-install.test.mjs`, and this document. It starts in a fresh
worktree at the reviewed H and preserves all prior worktrees and held heads.
The PR update is additive without force-push. Final H/B, complete diff and source
hashes are supplied in the portable task evidence after commit.

Fourteen real-ZIP regressions exercise both member orders through download
and the full promotion verifier, with injected network responses and real
`zip`/`unzip`. Valid two-member archives pass. Extra single-space, three-space,
tab, newline, ordinary and padded-name members reject. Before the parser fix,
four whitespace cases fail the expected-rejection assertion; after it, all
74 focused promotion tests pass. The complete CI-only suite result is recorded
in the handoff. No held application/native/runtime suite is run or claimed.
All ordinary CI, security, freshness and per-base mapping above are unchanged;
source tests do not establish live promotion or release acceptance.

### Execution authority remains unavailable

The unsupported `/source-history` route returned HTTP 404. Supported current
issue/comment/activity/interaction/run reads do not provide historical
completeness, write-time `sourceProvenance`, or matching launch `trustSnapshot`.
`verify` still rejects `historyComplete !== true` before evaluating release
eligibility. No authority predicate is relaxed in this correction. CTO owns
identifying an admissible existing source of launch/runtime corroboration;
comment/run identity alone does not suffice. No new service, launcher, runtime,
or held native execution is authorized. Lack of evidence here does not prove
that no admissible existing source exists.

### First installation, separately pinned to each base

`fork-first-install.mjs` recognizes only these original installation states:

| Base ref | Required B | Inherited review SHA-256 |
|---|---|---|
| master | 916c13501f80c7d1d659b89e4a06dc47366aa80f | 1b600922fd0a4a7799503791266f4eb3a08a8fb096e9548168e42a99096ccaee |
| review/validated-run-writes-base | 94f4c8a5b56eb848d986bd952119dfc3b19d4caf | a8539be6abee4c493d8a14075a1e1b573ff3650f5f9f40a21f7786f5798119aa |
| review/progress-controls-base | 94f4c8a5b56eb848d986bd952119dfc3b19d4caf | a8539be6abee4c493d8a14075a1e1b573ff3650f5f9f40a21f7786f5798119aa |

A bootstrap QA contract includes `firstInstall` with version 1, exact `baseRef`,
`base`, `head`, `changesSha256`, and `workflowBlobs`. The latter maps the four
workflow paths (PR, trusted review, freshness, refresh-lockfile) to Git blob IDs.
`changesSha256` hashes canonical JSON of the complete sorted B-to-H inventory:
each entry has `path`, `before`, `after`; each present tree entry has `path`,
`mode`, `type`, `sha`. `changedEntries` and `canonical` define the encoding.
Truncated, malformed or duplicate immutable trees fail closed.

The collector proves freshness workflow AND producer absence at B, matches the
inherited review hash, rejects deleted/nonregular/out-of-scope changes, and
compares all changed bytes against the independently reviewed operator checkout.
All scanner/producer modules and all four workflows must be present and match
that checkout. The only package change permitted is the two existing protected
command mappings; runtime package changes reject. No downloaded candidate code
is executed. A changed H/B, ref, inventory, workflow blob, or source checkout
requires a new reviewed contract.

Only proven pre-install freshness **absence** and the sole inherited missing-key
review failure are excepted. An existing freshness status must succeed normally.
Other failed/pending statuses, ordinary missing/skipped/pending/failed jobs,
scanner failures, holds, required team reviews, author FAILs and F2 still block.
The fresh applicable-base comparison and final PR/ref rechecks remain mandatory.
The old PR-number-only bootstrap shortcut is removed from active verification.
PR #5/#6's held combined heads cannot qualify as CI-only installation candidates.

`releaseManifestDigest(contract)` binds the retained history digest plus the
entire `firstInstall` and `lockfilePromotion` values (null when inapplicable).
Every canonical QA/security/retraction/clearance record must name that digest.
Changing installation or promotion evidence invalidates the prior records.
Legacy prose examples are historical diagnostics, not an operational path.

### CI-owned lockfile promotion

The refresh workflow remains read-only and artifact-only on the three approved
base refs. It generates with `pnpm install --lockfile-only --ignore-scripts
--no-frozen-lockfile`, verifies output scope, and emits exactly `pnpm-lock.yaml`
and canonical `generation.json`. The receipt binds repository, base ref/SHA,
run ID/attempt, SHA-256 of the full immutable input tree and lockfile SHA-256.
There is no push, branch-name privilege, automatic PR merge, or manual edit.

Both ordinary PR policy and trusted review call the same verifier. Ordinary
policy loads it from the immutable base; privileged review also executes only
base code. The verifier requires a lockfile-only tree diff, installed generator
workflow/module hashes, the latest applicable-base successful repository run,
one exact run/attempt artifact, matching archive SHA-256, exactly two archive
entries, and byte-for-byte equality with the candidate lockfile. It streams
fixed filenames without extracting or executing the artifact. API errors,
incomplete pages, missing/expired artifacts, symlinks, metadata changes,
base movement and PR retargeting fail closed. The release command repeats
verification and compares the receipt to `contract.lockfilePromotion`.
Artifact APIs require Actions read permission; see the
[GitHub artifact API contract](https://docs.github.com/en/rest/actions/artifacts).

After protected installation on an applicable base, its existing push trigger
can generate the artifact (or the supported refresh dispatch may be used on
that approved base). The owner copies its verified lockfile bytes into a
separate lockfile-only candidate. PR #5's owner must remove its manual delta
and retain manifest changes through the ordinary policy's `pr-lockfile`
regeneration flow. A lockfile-only promotion cannot contain held runtime work.
The distinct CTO operator uses the existing protected command after all gates;
this implementation performs no generation, promotion, merge or activation.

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
