import { readRolloutCatalog, type RolloutCatalog, type RolloutFile } from "@/lib/rollout/catalog";
import { readSessionHistory } from "@/lib/rollout/history";
import { replayRollout } from "@/lib/rollout/replay";
import { loadSessionIndex } from "@/lib/rollout/session-index";
import { listTopics } from "@/lib/server/topics";
import { conversationTurns } from "@/lib/session/conversation-layout";
import { outlineTurn, type GraphThread } from "@/lib/session/conversation-graph";
import { buildTopicTree, isTopicThreadId, type TopicNode } from "@/lib/session/topics";
import type { TimelineEntry, TurnEntry } from "@/stores/active-session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function readTurns(catalog: RolloutCatalog, file: RolloutFile, signal: AbortSignal) {
  const entries: TimelineEntry[] = [];
  let boundary: TurnEntry | undefined;
  let lastAnswer: number | null = null;
  for await (const event of replayRollout(readSessionHistory(catalog, file), signal)) {
    if (event.type === "turn.started") {
      boundary = { kind: "turn", id: "boundary-" + entries.length,
        codexTurnId: event.turnId, status: "running" };
      entries.push(boundary);
      lastAnswer = null;
    } else if (event.type === "turn.completed") {
      if (boundary) boundary.status = "completed";
      lastAnswer = null;
    } else if (event.type === "item.completed") {
      const { item, timestamp } = event;
      if (item.type === "user_message") lastAnswer = null;
      // Retain only prompts, the last answer per turn, and any leading item
      // needed to match the question indices of the full timeline.
      if (item.type !== "user_message" && item.type !== "agent_message" && entries.some((entry) => entry.kind === "item")) continue;
      const entry: TimelineEntry = { kind: "item", id: item.id, item, timestamp };
      if (item.type === "agent_message" && lastAnswer !== null) {
        entries[lastAnswer] = entry;
      } else {
        if (item.type === "agent_message") lastAnswer = entries.length;
        entries.push(entry);
      }
    }
  }
  signal.throwIfAborted();
  return conversationTurns(entries).filter((turn) => turn.prompt).map((turn) => {
    const outline = outlineTurn(turn);
    if (outline.status === "running") outline.status = "completed";
    return outline;
  });
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isTopicThreadId(id)) return Response.json({ error: "Session not found" }, { status: 404 });
  const catalog = readRolloutCatalog();
  const [topics, titles] = await Promise.all([listTopics(), loadSessionIndex()]);
  const tree = buildTopicTree(id, topics);
  const rootThreadId = tree.rootThreadId;
  const threads: GraphThread[] = [{
    threadId: rootThreadId,
    title: titles.get(rootThreadId) ?? catalog.titles.get(rootThreadId),
    turns: [],
  }];

  function addTopics(nodes: TopicNode[]) {
    for (const { topic, children } of nodes) {
      threads.push({ threadId: topic.threadId, title: topic.title, topic, turns: [] });
      addTopics(children);
    }
  }
  addTopics(tree.nodes);

  for (const thread of threads) {
    const file = catalog.byThreadId.get(thread.threadId);
    try {
      request.signal.throwIfAborted();
      if (!file) thread.unavailable = true;
      else thread.turns = await readTurns(catalog, file, request.signal);
    } catch (error) {
      if (request.signal.aborted) throw error;
      thread.unavailable = true;
    }
  }

  return Response.json({ rootThreadId, threads }, { headers: { "Cache-Control": "no-store" } });
}
