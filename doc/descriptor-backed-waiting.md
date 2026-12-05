# Descriptor-backed waiting

An issue with a persisted `unblockDescriptor` has an unresolved wait. The
assignee and the unblock owner can be different agents. A comment or a successful
run does not resolve that wait.

A status-only PATCH to `blocked` uses the stored descriptor when the request
omits the field. Explicit `null` removes the descriptor from the proposed state;
it cannot satisfy the requirement for a valid blocked disposition. Submitted
owners still pass the existing authorization and company-membership checks.
Retaining an omitted descriptor does not require the assignee to impersonate its
owner or resubmit that owner's identity.

Comment wakes can use the existing bounded interaction path. They keep the issue
blocked, set `dependencyBlockedInteraction`, and do not perform harness checkout.
The descriptor is also checked at queue claim, execution preparation, and final
legacy/native adapter entry. The final check holds the existing issue row lock
through synchronous handoff; descriptor/status UPDATEs acquire the same lock.
The transaction does not await adapter bootstrap or completion. Protected native
restart recovery also waits for this descriptor lock: it can resume after a
contending writer commits only if the resulting issue still permits dispatch.
This intentionally supersedes the earlier lock-free recovery-entry expectation;
the existing chat-admission evidence rules themselves are unchanged. A comment whose
prepared prompt predates a new or changed descriptor is cancelled rather than
executed with stale productive instructions. A fresh comment can use bounded
triage with the current descriptor; cancellation does not generate a new wake.
Direct checkout and stale-checkout adoption cannot clear or bypass the wait.

Generic terminal recovery skips descriptor-backed issues, including legacy rows
whose status was already changed to `in_progress`. This prevents a successful
triage comment from generating another productive-continuation recovery. It does
not rewrite those rows. An authorized caller can restore `blocked` with a
status-only PATCH after installing a verified fix.

To resume work, an authorized caller records the material resolution evidence
and explicitly changes the waiting state. The existing blocked-to-ready update
clears the descriptor. For an inconsistent `in_progress` row, explicitly clear
the descriptor in the authorized update. The normal ownership, dependency,
review, hold, and budget gates still apply. Comment text alone is not an
unblock signal. This change does not add semantic evidence validation.

This patch has no schema migration, new scheduler, or runtime switch. It can
compose with the deterministic progress admission candidate in PR #6: admission
may reject a wake earlier, while these checks preserve the durable wait later.
The stricter gate always wins. The final-dispatch correction overlaps PR #6's
`progress.markInvoked` branch, so the combined patch no longer applies cleanly.
Composition must keep the new `!issueId`-only bypass and retain PR #6's
`progressRunGate`, invocation accounting, and skipped-result accounting. Re-test
the combined head independently before release. This patch does not enable that
candidate or alter its progress tables, event relevance rules, or timer policy.

Review this as a source candidate against the retained review base. The runtime
version string alone does not certify a deployed commit. An immutable deployed
source/artifact mapping and independent review are still required before release.
Rollback is a revert of the source patch; no data migration is required.
