/** Resolve the Codex data directory and interpret its rollout filenames. */

import path from "node:path";
import { homedir } from "node:os";

export function codexHome(): string {
  // Keep this runtime-only so Next does not trace the user's Codex data.
  const env = runtimeEnv("CODEX_HOME");
  if (env?.trim()) return path.resolve(env);
  const userHome = runtimeEnv(process.platform === "win32" ? "USERPROFILE" : "HOME");
  return path.join(userHome || homedir(), ".codex");
}

function runtimeEnv(name: string): string | undefined {
  const value = Reflect.get(process.env, name) as unknown;
  return typeof value === "string" ? value : undefined;
}

export function sessionsRoot(): string {
  return path.join(codexHome(), "sessions");
}

export function archivedSessionsRoot(): string {
  return path.join(codexHome(), "archived_sessions");
}

export function isCompressed(name: string): boolean {
  return name.endsWith(".jsonl.zst");
}

const uuid = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const rolloutName = new RegExp(
  "^rollout-(\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2})-(" + uuid + ")(?:_(" + uuid + "))?\\.jsonl(?:\\.zst)?$", "i",
);

export function parseRolloutFilename(name: string) {
  const match = rolloutName.exec(name);
  if (!match) return null;
  const [, timestamp, threadId, rolloutId = threadId] = match;
  return { threadId: threadId.toLowerCase(), rolloutId: rolloutId.toLowerCase(), timestamp };
}
