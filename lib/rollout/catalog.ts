import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { archivedSessionsRoot, codexHome, isCompressed, parseRolloutFilename, sessionsRoot } from "./paths";

export interface RolloutFile {
  threadId: string;
  rolloutId: string;
  timestamp: string;
  path: string;
  mtimeMs: number;
  size: number;
}

export interface RolloutCatalog {
  byRolloutId: Map<string, RolloutFile>;
  byThreadId: Map<string, RolloutFile>;
  titles: Map<string, string>;
}

interface StateRow {
  id: string;
  rollout_path: string;
  title: string | null;
}

interface ReadOnlyDatabase {
  prepare(sql: string): { all(...ids: string[]): StateRow[] };
  close(): void;
}

function readStateRows(ids: string[]): StateRow[] {
  if (!ids.length) return [];
  // Node 18 remains usable. When node:sqlite is available, the state DB
  // distinguishes a committed replacement from a newer, orphaned file.
  const getBuiltin = Reflect.get(process, "getBuiltinModule") as ((name: string) => unknown) | undefined;
  const filename = path.join(codexHome(), "state_5.sqlite");
  if (!getBuiltin || !existsSync(filename)) return [];
  let db: ReadOnlyDatabase | undefined;
  try {
    const sqlite = getBuiltin("node:sqlite") as {
      DatabaseSync: new (path: string, options: { readOnly: boolean }) => ReadOnlyDatabase;
    } | undefined;
    if (!sqlite) return [];
    db = new sqlite.DatabaseSync(filename, { readOnly: true });
    const rows: StateRow[] = [];
    for (let start = 0; start < ids.length; start += 500) {
      const batch = ids.slice(start, start + 500);
      rows.push(...db.prepare(
        "SELECT id, rollout_path, title FROM threads WHERE id IN (" + batch.map(() => "?").join(", ") + ")",
      ).all(...batch));
    }
    return rows;
  } catch {
    return [];
  } finally {
    db?.close();
  }
}

function scan(dir: string, files: Map<string, RolloutFile>, threadId?: string): void {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { scan(full, files, threadId); continue; }
    if (!entry.isFile()) continue;

    const parsed = parseRolloutFilename(entry.name);
    if (!parsed || (threadId && parsed.threadId !== threadId)) continue;
    const existing = files.get(parsed.rolloutId);
    // Plain and compressed copies represent the same physical rollout ID.
    if (existing && (!isCompressed(existing.path) || isCompressed(full))) continue;
    try {
      const stat = statSync(full);
      files.set(parsed.rolloutId, { ...parsed, path: full, mtimeMs: stat.mtimeMs, size: stat.size });
    } catch { /* Codex can move or compress a file while listing it. */ }
  }
}

export function readRolloutCatalog(threadId?: string): RolloutCatalog {
  const byRolloutId = new Map<string, RolloutFile>();
  scan(sessionsRoot(), byRolloutId, threadId);
  scan(archivedSessionsRoot(), byRolloutId, threadId);

  const byThreadId = new Map<string, RolloutFile>();
  for (const file of byRolloutId.values()) {
    const existing = byThreadId.get(file.threadId);
    // File creation order, unlike mtime, is stable when Codex compresses an ancestor.
    if (!existing || file.timestamp > existing.timestamp ||
      (file.timestamp === existing.timestamp && file.rolloutId > existing.rolloutId)) {
      byThreadId.set(file.threadId, file);
    }
  }

  const titles = new Map<string, string>();
  for (const row of readStateRows([...byThreadId.keys()])) {
    const threadId = row.id.toLowerCase();
    const indexed = parseRolloutFilename(path.basename(row.rollout_path || ""));
    const current = indexed && byRolloutId.get(indexed.rolloutId);
    if (current?.threadId === threadId) byThreadId.set(threadId, current);
    if (row.title?.trim()) titles.set(threadId, row.title);
  }
  return { byRolloutId, byThreadId, titles };
}

export function isSessionArchived(threadId: string): boolean {
  // Most sessions are active. Only resolve the canonical rollout when an
  // archive exists, so the composer can poll without indexing every session.
  const archives = new Map<string, RolloutFile>();
  scan(archivedSessionsRoot(), archives, threadId);
  if (!archives.size) return false;
  const file = readRolloutCatalog(threadId).byThreadId.get(threadId);
  return !!file && archives.get(file.rolloutId)?.path === file.path;
}
