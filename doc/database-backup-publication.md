# Backup publication and incident recovery

This fork port starts from `nearfolk/paperclip` master
`916c13501f80c7d1d659b89e4a06dc47366aa80f`. Its original writer blob is
`9e3760c7588b0399f1d49c32465e67fc0a644bb6`. It ports only backup publication,
owned cancellation, cursor snapshot, precision, and fixture repairs. It does not
import upstream runtime, schema, idle-backup, or connection-wrapper changes.

Backups use an exclusive private staging directory under the destination. The
writer handles short writes; compression and optional verification finish before
a unique timestamp/UUID `.sql.gz` file becomes visible through a no-clobber hard
link. Archive fsync is required. POSIX directory fsync errors fail publication;
Windows tolerates only unsupported directory flush errors, not archive or I/O
errors. Filesystems must support hard links. Health finds both legacy names and
new UUID names, ignores staging subdirectories, and counts only regular files.
Health freshness alone does not prove restore integrity.

The default backup deadline is 30 minutes. The library accepts `timeoutMs` and
`signal`. Cancellation stops streams and the dump child and terminates only the
invocation's randomly named PostgreSQL sessions for the current user. A control
connection uses bounded connect/query/cleanup limits. The promise settles after
cleanup, so the fork server's existing awaited call retains its in-flight guard.
A verifier receives the cancellation signal and must settle after stopping its
own work. An uncooperative verifier retains the guard rather than allowing overlap.
A cleanup failure remains an error, never success.

The JavaScript fallback reads catalogs and row cursors on one repeatable-read
connection. Temporal values and binary data use PostgreSQL text, preserving
microseconds, timezone offsets, BC dates, infinity, arrays, and NULL. This keeps
the fork's existing schema serializer; it does not add newer upstream serializer
features. The fork's existing connection routing behavior is retained.

## Incident operation

Set `PAPERCLIP_DB_BACKUP_PRESERVE_EXISTING=true` in the approved backup process
environment, or pass `preserveExisting: true` to `runDatabaseBackup`. The incident
override applies to existing scheduled, manual, and CLI callers. It overrides an
explicit false library option. Both successful and failed incident runs preserve
old SQL files, old archives, and old partial directories. Normal retention still
applies outside incident mode after successful publication.

Installation must remain backup-only and coordinated with the incident operator.
Record installed source hashes and save the prior backup modules before replacing
them. Do not replace the runtime checkout or run migrations. Do not overlap an
existing live backup. Configure no-pruning before a single authorized fresh run;
validate its decompressed content and restore it only into an isolated database.
Record counts, foreign keys, indexes, migration history, precision, and recovery
limits. Rollback restores the saved modules under the same restart controls;
retain all archives and partial evidence. Source test results do not authorize
installation, restart, or live database access.

## Focused qualification

From the repository root:

```sh
pnpm exec vitest run --config packages/db/vitest.config.ts packages/db/src/backup-publication.test.ts server/src/__tests__/database-backup-publication-health.test.ts
pnpm exec vitest run --config packages/db/vitest.config.ts packages/db/src/backup-lib.test.ts
pnpm exec tsx packages/db/scripts/backup-publication.mts
```

The publication fixture owns a disposable synthetic PostgreSQL cluster on an
unused port, forces missing pg_dump for fallback coverage, exercises concurrent
writes, timeout/failure followed by success, and preserves historical sentinels.
It tests microsecond-distinct unique timestamps, temporal arrays/BC/infinity,
binary scalars/arrays, and the environment-based incident no-prune path. Dump
success uses a protocol executable; this does not claim real pg_dump execution.
The parent confirms PostgreSQL has stopped before removing fixture files, even
when its worker is killed. Portable persistence tests run on Windows; the
PostgreSQL fixture requires non-root POSIX. Native Windows qualification and
full required CI remain separate gates.
