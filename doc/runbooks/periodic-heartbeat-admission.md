# Periodic heartbeat admission

`runtimeConfig.heartbeat.skipTimerWhenNoActionableWork` is an opt-in gate for
unscoped timer wakes. An assigned `todo` or `in_progress` row is necessary but
not sufficient: the existing dependency-readiness service must report it ready,
its execution stage must not be pending, and no subtree pause hold may apply.
User-assigned and hidden tasks are excluded. Workspace-finalization barriers
remain part of dependency readiness. The check reads compact control-plane state,
not task prose or model output.

Admission runs before session-history hydration. The same policy is checked when
a queued timer is claimed, before execution hydration, and immediately before
adapter dispatch. A timer disabled while queued is also cancelled. Persisted
configuration and dependency state are read again at these boundaries; there is
no in-memory suppression cache to lose on restart. A dependency change during
hydration can incur that preparation work, but the final check prevents the model
call when it observes the change. This is not an atomic lock spanning external
model execution; work that changes after the final check follows normal runtime
cancellation and dependency controls.

Skipped enqueue attempts keep a wake-request audit receipt and advance the timer
baseline. They create no heartbeat run. Obsolete queued or pre-dispatch timers
become cancelled with `heartbeat_timer_no_actionable_work` or
`heartbeat_disabled`. This cancellation does not start an immediate recovery run. Its status update
matches the observed run status, so a stale queued-run check cannot overwrite
a different claimant or finalizer.

Assignment, comment, dependency-resolution and manual wakes keep their existing
admission and authorization checks. The timer policy does not suppress those
events. It does not bypass dependency or pause gates. Routine schedule triggers
are a separate control surface; disabling an agent timer does not disable a
routine. Non-model service health endpoints and checks are unchanged.

## Supported containment and rollback

Read the owner's complete agent configuration through the API. Merge only
`runtimeConfig.heartbeat.enabled=false` and
`runtimeConfig.heartbeat.wakeOnDemand=true`, preserving every other field, then
PATCH that configuration with the genuine run header. Record the echoed state
and the activity receipt. Do not substitute a redacted configuration for the
full owner read. Read configuration again before rollback and reverse only the
intended booleans; do not restore a stale entire configuration.

Keep timers disabled until the exact integrated source has passed independent
QA and CI and an authorized operator has deployed it. No schema change or data
migration is needed for this patch. Code rollback uses the previous certified
runtime artifact with timer containment retained. Do not replace a newer running
runtime with an older repository baseline merely because the patch was reviewed
on that baseline.

## Task-bound attribution

Use an actual assigned-task wake and its injected credentials and run ID for
issue updates. The server must derive the author and persisted run attribution.
A run header alone does not establish source-task identity. An unscoped timer
run is not converted into a task-bound run by this admission gate. Never invent
source-task, author or run fields to get past attribution checks. Verify the
returned and persisted `authorAgentId` and `createdByRunId` for the assigned
agent's own real run. Another agent's successful comment is not equivalent proof.

## Verification

From `server/`, run:

```sh
pnpm exec vitest run src/__tests__/heartbeat-stale-queue-invalidation.test.ts
pnpm exec vitest run src/__tests__/heartbeat-dependency-scheduling.test.ts
```

The focused suite uses a disposable PostgreSQL database and a mocked adapter.
It spies on instruction reads and history hydration for repeated unchanged
blocked work, recreates the service to check restart behavior, resumes obsolete
queued timers, and adds a dependency during instruction hydration. It also checks
event/manual admission with periodic execution disabled. A skipped database suite
is not acceptance evidence. Never provide production database credentials to
these tests.
