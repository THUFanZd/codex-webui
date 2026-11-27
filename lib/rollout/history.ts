import type { SessionMeta } from "@/types/api";
import type { RolloutCatalog, RolloutFile } from "./catalog";
import { readFirstLine, readRolloutLines } from "./reader";
import type { RolloutLine, SessionMetaLine } from "./types";

export interface HistoryMeta extends SessionMeta {
  history_base?: unknown;
}

interface HistorySegment {
  file: RolloutFile;
  endByteOffset?: number;
}

export async function* readSessionHistory(
  catalog: RolloutCatalog,
  current: RolloutFile,
  currentHeader?: SessionMetaLine,
): AsyncIterable<RolloutLine> {
  const head = currentHeader ?? await readFirstLine(current.path);
  if (head?.type !== "session_meta" || !head.payload) throw new Error("Session history header is missing");

  const segments: HistorySegment[] = [{ file: current }];
  const seen = new Set([current.rolloutId]);
  let header = head as SessionMetaLine;
  while ((header.payload as HistoryMeta).history_base != null) {
    const base = (header.payload as HistoryMeta).history_base as { thread_id?: unknown; end_byte_offset?: unknown };
    // The wire field is named thread_id, but references a physical rollout ID.
    const id = typeof base.thread_id === "string" ? base.thread_id.toLowerCase() : "";
    const parent = catalog.byRolloutId.get(id);
    const endByteOffset = base.end_byte_offset;
    if (!parent || typeof endByteOffset !== "number" || !Number.isSafeInteger(endByteOffset) ||
      endByteOffset < 0 || seen.has(id)) {
      throw new Error("Could not resolve the retained session history");
    }
    seen.add(id);
    segments.push({ file: parent, endByteOffset });

    const previous = await readFirstLine(parent.path);
    if (previous?.type !== "session_meta" || !previous.payload) {
      throw new Error("An earlier session history segment is unavailable");
    }
    header = previous as SessionMetaLine;
  }

  // Inherited files may belong to the parent of a real fork. Emit the
  // selected thread's metadata exactly once before replaying the old records.
  yield head;
  for (const segment of segments.reverse()) {
    for await (const line of readRolloutLines(segment.file.path, segment.endByteOffset)) {
      if (line.type !== "session_meta") yield line;
    }
  }
}
