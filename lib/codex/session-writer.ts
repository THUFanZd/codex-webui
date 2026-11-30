import { open } from "node:fs/promises";
import path from "node:path";
import { isSessionArchived } from "@/lib/rollout/catalog";
import { codexHome } from "@/lib/rollout/paths";
import type { SessionWriterStatus } from "@/types/api";

const threadIdPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function isSessionWriterConflict(error: unknown): boolean {
  return error instanceof Error && /\balready has an active writer\b/i.test(error.message);
}

export function isArchivedSessionError(error: unknown): boolean {
  return error instanceof Error && /\b(?:session|thread) [\da-f-]+ is archived\b/i.test(error.message);
}

export async function sessionWriterStatus(id: string): Promise<SessionWriterStatus> {
  if (!threadIdPattern.test(id)) return "unknown";
  if (isSessionArchived(id.toLowerCase())) return "archived";
  if (process.platform !== "win32") return "unknown";

  // Windows enforces the byte-range lock even against a read on an empty file.
  // Reading detects the actual lock without creating or acquiring one. POSIX
  // locks are advisory, so on those systems Codex's resume response is decisive.
  let file;
  try {
    file = await open(path.join(codexHome(), "thread-writer-locks", id.toLowerCase() + ".lock"), "r");
    await file.read(Buffer.alloc(1), 0, 1, 0);
    return "available";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return "available";
    if (code === "EBUSY") return "busy";
    return "unknown";
  } finally {
    await file?.close().catch(() => {});
  }
}
