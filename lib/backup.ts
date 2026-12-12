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

// ---------------------------------------------------------------------------
// Destination: a private GitHub repository, separate from the site's own
// (public) one. The Vault secret reads
//   {"kind":"github","repo":"owner/name","branch":"main","token":"github_pat_…"}
// Every backup is one commit that replaces the three files at the repository
// root, so the newest commit is last night and the history is every night
// before it. Setup and token: supabase/RESTORE.md.
// ---------------------------------------------------------------------------

type GithubDest = { repo: string; branch: string; token: string };

// A value pasted between the angle brackets of an example ("<token>") keeps
// them, and GitHub then answers "Bad credentials" to a token that is right.
// No repository name, token or branch accepted below contains "<" or ">",
// so they are dropped instead of sent.
const plain = (value: unknown): string =>
  typeof value === "string" ? value.replace(/[<>]/g, "").trim() : "";

function githubDest(dest: BackupDestination): GithubDest {
  const repo = plain(dest.repo);
  const token = plain(dest.token);
  const branch = plain(dest.branch) || "main";
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
    throw new BackupError("destination: 'repo' must look like \"owner/name\"");
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(branch)) {
    throw new BackupError("destination: 'branch' is not a plain branch name");
  }
  if (!token) {
    throw new BackupError("destination: 'token' is missing");
  }
  return { repo, branch, token };
}

/** The id git gives a file's content: sha1("blob <byte count>\0" + bytes). */
export function gitBlobSha(content: string): string {
  const bytes = Buffer.from(content, "utf8");
  return createHash("sha1")
    .update(`blob ${bytes.length}\0`)
    .update(bytes)
    .digest("hex");
}

// One GitHub REST call. Errors name the step and GitHub's own message; the
// token travels in a header and never reaches a message.
async function github<T>(
  dest: GithubDest,
  step: string,
  method: "GET" | "POST" | "PATCH",
  path: string,
  body?: unknown,
): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/repos/${dest.repo}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${dest.token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "nightly-backup",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
      cache: "no-store",
    });
  } catch (err) {
    // Only the kind of failure: the error's own text may quote the request.
    const timedOut = err instanceof Error && err.name === "TimeoutError";
    throw new BackupError(
      `github: ${step}: ${timedOut ? "no answer within 20 s" : "GitHub could not be reached"}`,
    );
  }
  const json = (await res.json().catch(() => null)) as
    | (T & { message?: unknown })
    | null;
  if (!res.ok) {
    const message =
      typeof json?.message === "string" ? ` ${json.message.slice(0, 120)}` : "";
    throw new BackupError(`github: ${step}: HTTP ${res.status}${message}`);
  }
  return json;
}

type GitRef = { object?: { sha?: string } };
type GitSha = { sha?: string };
type GitCommit = { sha?: string; tree?: { sha?: string } };
type GitTree = { tree?: { path?: string; sha?: string }[] };

const storeInGithub: Adapter = async (raw, files, summary) => {
  const dest = githubDest(raw);

  // Data must never land in a public repository, whatever the secret says.
  const repo = await github<{ private?: boolean }>(dest, "open the repository", "GET", "");
  if (repo?.private !== true) {
    throw new BackupError(
      "github: the repository is not private; refusing to put the backup there",
    );
  }

  const ref = await github<GitRef>(
    dest,
    `read branch ${dest.branch}`,
    "GET",
    `/git/ref/heads/${dest.branch}`,
  );
  const parent = ref?.object?.sha;
  const parentCommit = parent
    ? await github<GitCommit>(dest, "read the last commit", "GET", `/git/commits/${parent}`)
    : null;
  const baseTree = parentCommit?.tree?.sha;
  if (!parent || !baseTree) {
    throw new BackupError(`github: branch ${dest.branch} could not be read`);
  }

  // Upload each file. GitHub answers with the id it derived from the bytes
  // it stored; it must be the id git derives from the bytes we sent.
  const tree: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];
  for (const f of files) {
    const want = gitBlobSha(f.content);
    const blob = await github<GitSha>(dest, `upload ${f.path}`, "POST", "/git/blobs", {
      content: Buffer.from(f.content, "utf8").toString("base64"),
      encoding: "base64",
    });
    if (blob?.sha !== want) {
      throw new BackupError(`github: ${f.path} was stored with different content`);
    }
    tree.push({ path: f.path, mode: "100644", type: "blob", sha: want });
  }

  const newTree = await github<GitSha>(dest, "create the tree", "POST", "/git/trees", {
    base_tree: baseTree,
    tree,
  });
  const warned = summary.warnings.length
    ? `\n\nWarnings:\n${summary.warnings.map((w) => `- ${w}`).join("\n")}`
    : "";
  const commit = await github<GitSha>(dest, "create the commit", "POST", "/git/commits", {
    message: `Backup ${summary.takenAt}: ${summary.rows} rows, ${summary.tables} tables${
      warned && ", WITH WARNINGS"
    }${warned}`,
    tree: newTree?.sha,
    parents: [parent],
  });
  if (!commit?.sha) {
    throw new BackupError("github: the commit was not created");
  }
  await github(dest, `move branch ${dest.branch}`, "PATCH", `/git/refs/heads/${dest.branch}`, {
    sha: commit.sha,
    force: false,
  });

  // Read back what the branch serves now.
  const head = await github<GitRef>(
    dest,
    `re-read branch ${dest.branch}`,
    "GET",
    `/git/ref/heads/${dest.branch}`,
  );
  if (head?.object?.sha !== commit.sha) {
    throw new BackupError(`github: branch ${dest.branch} does not point at the new commit`);
  }
  const served = await github<GitTree>(dest, "re-read the files", "GET", `/git/trees/${dest.branch}`);
  for (const f of files) {
    const entry = (served?.tree ?? []).find((e) => e.path === f.path);
    if (entry?.sha !== gitBlobSha(f.content)) {
      throw new BackupError(`github: ${f.path} on the branch is not what was sent`);
    }
  }

  return `github:${dest.repo}@${commit.sha.slice(0, 7)}`;
};

// One adapter per destination kind. An adapter stores the files, reads back
// enough to prove the copy is byte-identical, and answers where it put them.
const ADAPTERS: Record<string, Adapter> = { github: storeInGithub };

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
  // Another notice (the rates watchdog) lands on its own page and must not
  // replace a backup banner on the device.
  opts: { url?: string; tag?: string } = {},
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
    url: opts.url ?? "/",
    unread: ctx.unread,
    tag: opts.tag ?? "irf-backup",
  });
  return true;
}
