/** Stream JSONL and Zstandard-compressed rollout records. */

import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { Readable, Transform, pipeline } from "node:stream";
import { Decompress } from "fzstd";
import type { RolloutLine } from "./types";
import { isCompressed } from "./paths";

export type RolloutSource = string | AsyncIterable<RolloutLine>;

/** Read an exact prefix of the decoded file, regardless of compression or Unicode. */
async function* readPrefix(source: Readable, remaining: number): AsyncIterable<Buffer> {
  try {
    if (remaining === 0) return;
    for await (const chunk of source) {
      const bytes = chunk as Buffer;
      if (bytes.length >= remaining) {
        if (bytes[remaining - 1] !== 10) throw new Error("Session history cutoff splits a JSONL record");
        yield bytes.subarray(0, remaining);
        return;
      }
      remaining -= bytes.length;
      yield bytes;
    }
    throw new Error("Session history ends before its saved cutoff");
  } finally {
    source.destroy();
  }
}

export async function* readRolloutLines(filePath: string, endByteOffset?: number): AsyncIterable<RolloutLine> {
  const source = isCompressed(filePath) ? createZstdDecompressStream(filePath) : createReadStream(filePath);
  const stream = endByteOffset === undefined ? source : Readable.from(readPrefix(source, endByteOffset));
  const lines = createInterface({ input: stream, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      try {
        const record = JSON.parse(line);
        if (record && typeof record === "object" && typeof record.type === "string") yield record as RolloutLine;
      } catch { /* Skip malformed lines in older rollouts. */ }
    }
  } finally {
    lines.close();
    stream.destroy();
    source.destroy();
  }
}

export async function readFirstLine(filePath: string): Promise<RolloutLine | null> {
  try {
    for await (const line of readRolloutLines(filePath)) return line;
  } catch { /* The file may have moved or become unreadable. */ }
  return null;
}

/** Close the underlying stream as soon as a suitable preview is available. */
export async function readLinesUntil(
  source: RolloutSource,
  predicate: (line: RolloutLine, index: number) => boolean,
  maxLines = 200,
): Promise<RolloutLine[]> {
  const collected: RolloutLine[] = [];
  for await (const line of typeof source === "string" ? readRolloutLines(source) : source) {
    collected.push(line);
    if (predicate(line, collected.length) || collected.length >= maxLines) break;
  }
  return collected;
}

function createZstdDecompressStream(filePath: string): Readable {
  const decoder = new Decompress();
  const out = new Transform({
    transform(chunk, _encoding, callback) {
      try {
        decoder.push(new Uint8Array(chunk));
        callback();
      } catch (error) { callback(error as Error); }
    },
    flush(callback) {
      try {
        decoder.push(new Uint8Array(0), true);
        callback();
      } catch (error) { callback(error as Error); }
    },
  });
  decoder.ondata = (data: Uint8Array) => { out.push(Buffer.from(data)); };
  pipeline(createReadStream(filePath, { highWaterMark: 16 * 1024 }), out, () => {});
  return out;
}
