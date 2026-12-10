import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BackupError,
  buildBackupFiles,
  gitBlobSha,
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

// ---------------------------------------------------------------------------
// The private-GitHub destination, against an in-memory stand-in for the
// GitHub REST endpoints it uses. No request leaves the machine.
// ---------------------------------------------------------------------------

const TOKEN = "github_pat_TOP-SECRET-TOKEN";
const DEST = { kind: "github", repo: "someone/irf-backups", token: TOKEN };

const blobSha = (bytes: Buffer) =>
  createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");

type Fault = {
  /** Answer this request with an error, e.g. "GET /git/ref/heads/main". */
  fail?: { on: string; status: number; message: string };
  /** The repository is public. */
  isPublic?: boolean;
  /** GitHub stores other bytes than it was sent for this upload (1-based). */
  corruptUpload?: number;
  /** The branch serves another file under this path. */
  serveOther?: string;
  /** fetch itself rejects with an error of this name. */
  rejectWith?: string;
};

function fakeGithub(fault: Fault = {}) {
  const blobs = new Map<string, Buffer>();
  const trees = new Map<string, Record<string, string>>();
  const commits = new Map<string, { tree: string; parents: string[]; message: string }>();
  let n = 0;
  const id = () => createHash("sha1").update(`object ${++n}`).digest("hex");

  const readme = Buffer.from("# backups\n");
  blobs.set(blobSha(readme), readme);
  const tree0 = id();
  trees.set(tree0, { "README.md": blobSha(readme) });
  const first = id();
  commits.set(first, { tree: tree0, parents: [], message: "Initial commit" });
  const refs: Record<string, string> = { main: first };

  const calls: { method: string; path: string; auth: string | null }[] = [];
  let uploads = 0;

  const answer = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });

  const fetchFake = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const prefix = "https://api.github.com/repos/someone/irf-backups";
    if (!url.startsWith(prefix)) throw new Error(`unexpected request to ${url}`);
    const path = url.slice(prefix.length);
    const method = init?.method ?? "GET";
    const headers = new Headers(init?.headers);
    calls.push({ method, path, auth: headers.get("authorization") });
    if (fault.rejectWith) {
      throw Object.assign(new Error(`request to ${url} with ${TOKEN} failed`), {
        name: fault.rejectWith,
      });
    }
    if (fault.fail && fault.fail.on === `${method} ${path}`) {
      return answer(fault.fail.status, { message: fault.fail.message });
    }
    const body = init?.body ? JSON.parse(String(init.body)) : null;

    if (method === "GET" && path === "") return answer(200, { private: !fault.isPublic });
    if (method === "GET" && path.startsWith("/git/ref/heads/")) {
      const sha = refs[path.slice("/git/ref/heads/".length)];
      return sha ? answer(200, { object: { sha } }) : answer(404, { message: "Not Found" });
    }
    if (method === "GET" && path.startsWith("/git/commits/")) {
      const sha = path.slice("/git/commits/".length);
      return answer(200, { sha, tree: { sha: commits.get(sha)!.tree } });
    }
    if (method === "POST" && path === "/git/blobs") {
      let bytes = Buffer.from(body.content, "base64");
      if (++uploads === fault.corruptUpload) bytes = Buffer.concat([bytes, Buffer.from("?")]);
      blobs.set(blobSha(bytes), bytes);
      return answer(201, { sha: blobSha(bytes) });
    }
    if (method === "POST" && path === "/git/trees") {
      const sha = id();
      const entries = { ...trees.get(body.base_tree)! };
      for (const e of body.tree) entries[e.path] = e.sha;
      trees.set(sha, entries);
      return answer(201, { sha });
    }
    if (method === "POST" && path === "/git/commits") {
      const sha = id();
      commits.set(sha, { tree: body.tree, parents: body.parents, message: body.message });
      return answer(201, { sha });
    }
    if (method === "PATCH" && path.startsWith("/git/refs/heads/")) {
      refs[path.slice("/git/refs/heads/".length)] = body.sha;
      return answer(200, { object: { sha: body.sha } });
    }
    if (method === "GET" && path.startsWith("/git/trees/")) {
      const entries = trees.get(commits.get(refs[path.slice("/git/trees/".length)])!.tree)!;
      return answer(200, {
        tree: Object.entries(entries).map(([p, sha]) => ({
          path: p,
          sha: p === fault.serveOther ? blobSha(Buffer.from("other")) : sha,
        })),
      });
    }
    return answer(404, { message: "Not Found" });
  };

  /** What the branch holds now: the commit, and every file's text. */
  const head = (branch = "main") => {
    const commit = commits.get(refs[branch])!;
    const files: Record<string, string> = {};
    for (const [p, sha] of Object.entries(trees.get(commit.tree)!)) {
      files[p] = blobs.get(sha)!.toString("utf8");
    }
    return { sha: refs[branch], ...commit, files };
  };

  return { fetch: fetchFake as typeof fetch, calls, first, head };
}

describe("gitBlobSha", () => {
  // Reference values from `git hash-object`.
  it.each([
    ["", "e69de29bb2d1d6434b8b29ae775ad8c2e48c5391"],
    ["hello\n", "ce013625030ba8dba906f756967f9e9ca394464a"],
    ["İRF ₼\n", "2b370f4b422c9058d00c75dfa9f3a35fe3a93231"],
  ])("gives %j the id git gives it", (content, sha) => {
    expect(gitBlobSha(content)).toBe(sha);
  });
});

describe("storeBackup to a private GitHub repository", () => {
  afterEach(() => vi.unstubAllGlobals());

  const backup = (over: Partial<BackupExport> = {}) => buildBackupFiles(good(over));

  it("commits the three files on top of what the branch had, and says where", async () => {
    const gh = fakeGithub();
    vi.stubGlobal("fetch", gh.fetch);
    const { files, summary } = backup();

    const where = await storeBackup(DEST, files, summary);

    const head = gh.head();
    expect(where).toBe(`github:someone/irf-backups@${head.sha.slice(0, 7)}`);
    expect(head.parents).toEqual([gh.first]);
    expect(head.message).toBe("Backup 2026-12-10T01:10:03Z: 2 rows, 1 tables");
    expect(head.files).toEqual({
      "README.md": "# backups\n",
      "schema.sql": SCHEMA,
      "data.sql": DATA,
      "manifest.json": files[2].content,
    });
    expect(gh.calls.every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true);
  });

  // Happened on the first setup: the token was pasted between the angle
  // brackets of the example, and a right token would have been refused.
  it("drops angle brackets left around the values from an example", async () => {
    const gh = fakeGithub();
    vi.stubGlobal("fetch", gh.fetch);
    const { files, summary } = backup();

    const where = await storeBackup(
      {
        kind: "github",
        repo: "<someone>/<irf-backups>",
        branch: "<main>",
        token: `<${TOKEN}>`,
      },
      files,
      summary,
    );

    expect(where).toBe(`github:someone/irf-backups@${gh.head().sha.slice(0, 7)}`);
    expect(gh.calls.length).toBeGreaterThan(0);
    expect(gh.calls.every((c) => c.auth === `Bearer ${TOKEN}`)).toBe(true);
  });

  it("keeps every earlier night as history", async () => {
    const gh = fakeGithub();
    vi.stubGlobal("fetch", gh.fetch);
    const night1 = backup();
    await storeBackup(DEST, night1.files, night1.summary);
    const firstBackup = gh.head().sha;

    const night2 = backup({ taken_at: "2026-12-11T01:10:02Z", rows: 3 });
    await storeBackup(DEST, night2.files, night2.summary);

    expect(gh.head().parents).toEqual([firstBackup]);
    expect(gh.head().message).toBe("Backup 2026-12-11T01:10:02Z: 3 rows, 1 tables");
    expect(gh.head().files["manifest.json"]).toBe(night2.files[2].content);
  });

  it("carries the export's warnings into the commit message", async () => {
    const gh = fakeGithub();
    vi.stubGlobal("fetch", gh.fetch);
    const { files, summary } = backup({ warnings: ["auth.users no longer has: is_anonymous"] });

    await storeBackup(DEST, files, summary);

    expect(gh.head().message).toBe(
      "Backup 2026-12-10T01:10:03Z: 2 rows, 1 tables, WITH WARNINGS\n\n" +
        "Warnings:\n- auth.users no longer has: is_anonymous",
    );
  });

  it("refuses a repository that is not private, before sending anything", async () => {
    const gh = fakeGithub({ isPublic: true });
    vi.stubGlobal("fetch", gh.fetch);
    const { files, summary } = backup();

    await expect(storeBackup(DEST, files, summary)).rejects.toThrow(/not private/);
    expect(gh.calls.map((c) => `${c.method} ${c.path}`)).toEqual(["GET "]);
    expect(gh.head().sha).toBe(gh.first);
  });

  // Whatever goes wrong, the run fails with a reason the admin can act on,
  // the token is not in it, and the branch still holds the last good backup.
  it.each([
    [
      "a token GitHub does not accept",
      { fail: { on: "GET ", status: 401, message: "Bad credentials" } },
      /open the repository: HTTP 401 Bad credentials/,
    ],
    [
      "a repository the token cannot see",
      { fail: { on: "GET ", status: 404, message: "Not Found" } },
      /open the repository: HTTP 404 Not Found/,
    ],
    [
      "a repository without a first commit",
      {
        fail: { on: "GET /git/ref/heads/main", status: 409, message: "Git Repository is empty." },
      },
      /read branch main: HTTP 409 Git Repository is empty/,
    ],
    [
      "a token that may not write",
      {
        fail: {
          on: "POST /git/blobs",
          status: 403,
          message: "Resource not accessible by personal access token",
        },
      },
      /upload schema\.sql: HTTP 403 Resource not accessible/,
    ],
    [
      "a branch that moved meanwhile",
      {
        fail: {
          on: "PATCH /git/refs/heads/main",
          status: 422,
          message: "Update is not a fast forward",
        },
      },
      /move branch main: HTTP 422 Update is not a fast forward/,
    ],
    ["an upload stored with other bytes", { corruptUpload: 2 }, /data\.sql was stored with different content/],
    ["no answer in time", { rejectWith: "TimeoutError" }, /open the repository: no answer within 20 s/],
    ["no network", { rejectWith: "TypeError" }, /open the repository: GitHub could not be reached/],
  ] as [string, Fault, RegExp][])("fails loudly on %s", async (_label, fault, reason) => {
    const gh = fakeGithub(fault);
    vi.stubGlobal("fetch", gh.fetch);
    const { files, summary } = backup();

    const err = await storeBackup(DEST, files, summary).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(BackupError);
    expect(String(err)).toMatch(reason);
    expect(String(err)).not.toContain(TOKEN);
    expect(gh.head().sha).toBe(gh.first);
  });

  it("fails when the branch does not serve what was sent", async () => {
    const gh = fakeGithub({ serveOther: "data.sql" });
    vi.stubGlobal("fetch", gh.fetch);
    const { files, summary } = backup();

    await expect(storeBackup(DEST, files, summary)).rejects.toThrow(
      /data\.sql on the branch is not what was sent/,
    );
  });

  it.each([
    ["a repo that is not owner/name", { repo: "irf-backups" }],
    ["a repo with a path in it", { repo: "someone/irf-backups/extra" }],
    ["no token", { token: undefined }],
    ["a blank token", { token: "  " }],
    ["a token that is only the brackets", { token: "<>" }],
    ["a branch with a slash", { branch: "backups/2026" }],
  ] as [string, Record<string, unknown>][])("refuses %s without calling GitHub", async (_label, over) => {
    const gh = fakeGithub();
    vi.stubGlobal("fetch", gh.fetch);
    const { files, summary } = backup();

    const err = await storeBackup({ ...DEST, ...over }, files, summary).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(BackupError);
    expect(String(err)).toMatch(/^Error: destination: /);
    expect(String(err)).not.toContain(TOKEN);
    expect(gh.calls).toEqual([]);
  });
});
