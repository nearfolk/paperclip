import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, it } from "vitest";
import { inspectDatabaseBackupHealth } from "../services/database-backup-health.js";

it("recognizes unique published names and ignores staged archives and directories", () => {
  const directory = fs.mkdtempSync(path.join(process.env.PAPERCLIP_RUN_SCRATCH_DIR ?? os.tmpdir(), "backup-health-"));
  try {
    const old = "paperclip-20261207-000325.sql.gz";
    const published = "paperclip-20261214-120325-5882f848-feaf-4be0-b137-cf1c31566504.sql.gz";
    fs.writeFileSync(path.join(directory, old), "old archive");
    fs.utimesSync(path.join(directory, old), new Date(0), new Date(0));
    const staging = path.join(directory, ".paperclip-partial-fixture");
    fs.mkdirSync(staging);
    fs.writeFileSync(path.join(staging, "backup.sql.gz"), "unpublished");
    const inspect = () => inspectDatabaseBackupHealth({ enabled: true, backupDir: directory, maxAgeHours: 26 });
    expect(inspect().latestBackup?.name).toBe(old);
    fs.writeFileSync(path.join(directory, published), "published archive");
    fs.mkdirSync(path.join(directory, "not-an-archive.sql.gz"));
    const health = inspect();
    expect(health.latestBackup?.name).toBe(published);
    expect(health.status).toBe("ok");
    expect(health.latestBackup?.sizeBytes).toBe(Buffer.byteLength("published archive"));
  } finally { fs.rmSync(directory, { recursive: true, force: true }); }
});
