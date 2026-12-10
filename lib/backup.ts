import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendPushAll, type StoredSub } from "@/lib/push";

// Daily database backup, app side. The database builds the backup itself
// (public.backup_export: a restore script plus the schema of that day, see
// supabase/migrations/20261210140000_backup_export.sql). This module only
// checks that what arrived is a whole backup, hands it to the destination,
// and proves the destination holds exactly those bytes. Restore steps:
// supabase/RESTORE.md.

/** What public.backup_export() answers. */
export type BackupExport = {
  skip?: boolean;
  last_ok_at?: string | null;
  format?: number;
  taken_at?: string;
  db_bytes?: number;
  rows?: number;
  statements?: number;
  tables?: { name: string; rows: number }[];
  skipped?: string[];
  warnings?: string[];
  data_sql?: string;
  schema_sql?: string;
  /** The Vault secret 'backup-destination', verbatim (JSON). */
  destination?: string | null;
};

export type BackupFile = { path: string; content: string };

export type BackupSummary = {
  takenAt: string;
  rows: number;
  tables: number;
  bytes: number;
  warnings: string[];
};

/** Where a backup goes: `kind` picks the adapter, the rest is the adapter's. */
export type BackupDestination = { kind: string } & Record<string, unknown>;

type Adapter = (
  dest: BackupDestination,
  files: BackupFile[],
  summary: BackupSummary,
) => Promise<string>;

/**
 * An error whose message is safe to store and show to the admin: it never
 * carries the destination's token or any row of data.
 */
export class BackupError extends Error {}

const sha256 = (s: string) =>
  createHash("sha256").update(s, "utf8").digest("hex");

/**
 * Turns the export into the files of one backup, refusing anything that is
 * not a whole backup — an empty or cut-off export must fail loudly, never
 * replace a good copy.
 */
export function buildBackupFiles(exp: BackupExport): {
  files: BackupFile[];
  summary: BackupSummary;
} {
  const data = exp.data_sql ?? "";
  const schema = exp.schema_sql ?? "";
  if (exp.format !== 1) {
    throw new BackupError(`export: unknown format ${String(exp.format)}`);
  }
  if (
    !data.startsWith("-- İRF portal data backup.") ||
    !data.includes("\ncommit;\n")
  ) {
    throw new BackupError("export: the data script is missing or cut off");
  }
  if (
    !schema.startsWith("-- İRF portal: schema baseline.") ||
    !/\n-- Captured: \d+ tables/.test(schema)
  ) {
    throw new BackupError("export: the schema script is missing or cut off");
  }
  const tables = exp.tables ?? [];
  const rows = exp.rows ?? 0;
  if (tables.length === 0 || rows <= 0 || !exp.taken_at) {
    throw new BackupError("export: no tables or no rows");
  }

  const warnings = exp.warnings ?? [];
  const manifest = {
    format: 1,
    taken_at: exp.taken_at,
    rows,
    statements: exp.statements ?? null,
    db_bytes: exp.db_bytes ?? null,
    tables,
    skipped: exp.skipped ?? [],
    warnings,
    files: {
      "schema.sql": {
        bytes: Buffer.byteLength(schema, "utf8"),
        sha256: sha256(schema),
      },
      "data.sql": {
        bytes: Buffer.byteLength(data, "utf8"),
        sha256: sha256(data),
      },
    },
    restore:
      "Run schema.sql on an empty database, then data.sql. Steps: supabase/RESTORE.md in the site repository.",
  };

  return {
    files: [
      { path: "schema.sql", content: schema },
      { path: "data.sql", content: data },
      { path: "manifest.json", content: `${JSON.stringify(manifest, null, 2)}\n` },
    ],
    summary: {
      takenAt: exp.taken_at,
      rows,
      tables: tables.length,
      bytes: manifest.files["schema.sql"].bytes + manifest.files["data.sql"].bytes,
      warnings,
    },
  };
}

/** Reads the Vault secret 'backup-destination'. */
export function parseDestination(raw: string | null | undefined): BackupDestination {
  if (!raw || !raw.trim()) {
    throw new BackupError(
      "destination: the Vault secret 'backup-destination' is not set",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new BackupError(
      "destination: the Vault secret 'backup-destination' is not valid JSON",
    );
  }
  const kind = (parsed as { kind?: unknown } | null)?.kind;
  if (typeof parsed !== "object" || parsed === null || typeof kind !== "string") {
    throw new BackupError("destination: 'kind' is missing");
  }
  return parsed as BackupDestination;
}

// One adapter per destination kind. An adapter stores the files, reads back
// enough to prove the copy is byte-identical, and answers where it put them.
const ADAPTERS: Record<string, Adapter> = {};

export async function storeBackup(
  dest: BackupDestination,
  files: BackupFile[],
  summary: BackupSummary,
): Promise<string> {
  const adapter = ADAPTERS[dest.kind];
  if (!adapter) {
    throw new BackupError(`destination: unknown kind '${dest.kind}'`);
  }
  return adapter(dest, files, summary);
}

/**
 * Pushes a notice to the admin's devices. The subscriptions come from the
 * cron-secret-gated admin_push_context, never from a user-callable surface.
 * Answers whether anything was sent.
 */
export async function pushAdminNotice(
  supabase: SupabaseClient,
  title: string,
  body: string,
): Promise<boolean> {
  const secret = process.env.PAYMENT_REMINDER_SECRET;
  if (!secret) return false;
  const { data, error } = await supabase.rpc("admin_push_context", {
    p_secret: secret,
  });
  const ctx = (data ?? {}) as { unread?: number; subs?: StoredSub[] };
  const subs = ctx.subs ?? [];
  if (error || subs.length === 0) return false;
  await sendPushAll(subs, {
    title,
    body,
    url: "/",
    unread: ctx.unread,
    tag: "irf-backup",
  });
  return true;
}
