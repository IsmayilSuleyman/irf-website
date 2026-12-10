import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  BackupError,
  buildBackupFiles,
  parseDestination,
  storeBackup,
  type BackupExport,
} from "@/lib/backup";

const DATA =
  "-- İRF portal data backup. Format 1. Taken 2026-12-10T01:10:03Z.\nbegin;\n" +
  "with ins as (insert into public.orders (id) select id from jsonb_populate_recordset(null::public.orders, '[]'::jsonb) on conflict do nothing returning 1) insert into pg_temp._irf_restore_log select 'public.orders', 2, count(*) from ins;\n" +
  "commit;\nselect 1;\n";
const SCHEMA =
  "-- İRF portal: schema baseline.\nset check_function_bodies = off;\n\n-- Captured: 26 tables, 0 views, 1 sequences, 80 functions, 5 triggers, 32 policies, 5 cron jobs.\n";

const good = (over: Partial<BackupExport> = {}): BackupExport => ({
  skip: false,
  format: 1,
  taken_at: "2026-12-10T01:10:03Z",
  db_bytes: 83_000_000,
  rows: 2,
  statements: 1,
  tables: [{ name: "public.orders", rows: 2 }],
  skipped: ["public.fund_minute_snapshots"],
  warnings: [],
  data_sql: DATA,
  schema_sql: SCHEMA,
  destination: '{"kind":"nowhere"}',
  ...over,
});

describe("buildBackupFiles", () => {
  it("turns a whole export into schema.sql, data.sql and a manifest that describes them", () => {
    const { files, summary } = buildBackupFiles(good());
    expect(files.map((f) => f.path)).toEqual(["schema.sql", "data.sql", "manifest.json"]);
    expect(files[0].content).toBe(SCHEMA);
    expect(files[1].content).toBe(DATA);

    const manifest = JSON.parse(files[2].content);
    expect(manifest.taken_at).toBe("2026-12-10T01:10:03Z");
    expect(manifest.tables).toEqual([{ name: "public.orders", rows: 2 }]);
    expect(manifest.skipped).toEqual(["public.fund_minute_snapshots"]);
    expect(manifest.files["data.sql"]).toEqual({
      bytes: Buffer.byteLength(DATA, "utf8"),
      sha256: createHash("sha256").update(DATA, "utf8").digest("hex"),
    });
    expect(summary).toEqual({
      takenAt: "2026-12-10T01:10:03Z",
      rows: 2,
      tables: 1,
      bytes: Buffer.byteLength(DATA, "utf8") + Buffer.byteLength(SCHEMA, "utf8"),
      warnings: [],
    });
  });

  it("keeps the destination — and its token — out of every file", () => {
    const { files } = buildBackupFiles(
      good({ destination: '{"kind":"x","token":"TOP-SECRET-TOKEN"}' }),
    );
    for (const f of files) expect(f.content).not.toContain("TOP-SECRET-TOKEN");
  });

  // Anything that is not a whole backup must fail loudly instead of
  // replacing a good copy at the destination.
  it.each([
    ["a data script cut off before commit", { data_sql: DATA.split("commit;")[0] }],
    ["an empty data script", { data_sql: "" }],
    ["a missing data script", { data_sql: undefined }],
    ["a schema without its footer", { schema_sql: "-- İRF portal: schema baseline.\n" }],
    ["a missing schema", { schema_sql: undefined }],
    ["no rows", { rows: 0 }],
    ["no tables", { tables: [] }],
    ["an unknown format", { format: 2 }],
    ["no timestamp", { taken_at: undefined }],
  ] as [string, Partial<BackupExport>][])("refuses %s", (_label, over) => {
    expect(() => buildBackupFiles(good(over))).toThrow(BackupError);
  });
});

describe("parseDestination", () => {
  it("reads the Vault secret", () => {
    expect(parseDestination('{"kind":"x","a":1}')).toEqual({ kind: "x", a: 1 });
  });

  it.each([
    ["missing", null],
    ["blank", "  "],
    ["not JSON", "github:owner/repo"],
    ["not an object", '"x"'],
    ["without a kind", '{"repo":"a/b"}'],
  ] as [string, string | null][])("refuses a secret that is %s", (_label, raw) => {
    expect(() => parseDestination(raw)).toThrow(BackupError);
  });

  it("never echoes the secret's content in the error", () => {
    try {
      parseDestination('{"token":"TOP-SECRET-TOKEN"');
      throw new Error("should have thrown");
    } catch (err) {
      expect(String(err)).not.toContain("TOP-SECRET-TOKEN");
    }
  });
});

describe("storeBackup", () => {
  it("fails on a destination kind it has no adapter for", async () => {
    const { files, summary } = buildBackupFiles(good());
    await expect(storeBackup({ kind: "nowhere" }, files, summary)).rejects.toThrow(
      /unknown kind 'nowhere'/,
    );
  });
});
