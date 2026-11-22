import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { codexHome } from "@/lib/rollout/paths";
import { isTopicThreadId, type Topic } from "@/lib/session/topics";

function topicsDirectory(): string {
  return path.join(codexHome(), "codex-webui", "topics");
}

export async function listTopics(): Promise<Topic[]> {
  const directory = topicsDirectory();
  let names: string[];
  try {
    names = await readdir(directory);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }

  const topics = await Promise.all(names.filter((name) => name.endsWith(".json") &&
    isTopicThreadId(name.slice(0, -5))).map(async (name) => {
    try {
      const topic: Topic & { version: number } = JSON.parse(
        await readFile(path.join(directory, name), "utf8"),
      );
      if (!topic || topic.version !== 1 || topic.threadId + ".json" !== name ||
        !isTopicThreadId(topic.parentThreadId) || topic.threadId === topic.parentThreadId ||
        typeof topic.parentTurnId !== "string" || typeof topic.title !== "string" ||
        typeof topic.createdAt !== "string") return null;
      return topic;
    } catch (error) {
      if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }));
  return topics.filter((topic) => topic !== null).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function saveTopic(topic: Topic): Promise<void> {
  const directory = topicsDirectory();
  await mkdir(directory, { recursive: true });
  // One atomic file per Codex fork keeps unrelated creations independent.
  const staging = path.join(directory, topic.threadId + ".pending");
  await writeFile(staging, JSON.stringify({ version: 1, ...topic }) + "\n", { encoding: "utf8", flag: "wx" });
  await rename(staging, path.join(directory, topic.threadId + ".json"));
}
