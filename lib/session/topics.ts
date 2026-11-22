export interface Topic {
  threadId: string;
  parentThreadId: string;
  parentTurnId: string;
  title: string;
  createdAt: string;
}

export type TopicAnchor = Pick<Topic, "parentThreadId" | "parentTurnId">;
export const TOPIC_TITLE_LIMIT = 100;

export function isTopicThreadId(id: unknown): id is string {
  return typeof id === "string" && id.length === 36 && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
}

export interface TopicNode {
  topic: Topic;
  children: TopicNode[];
}

export function buildTopicTree(threadId: string, topics: Topic[]) {
  const byThread = new Map(topics.map((topic) => [topic.threadId, topic]));
  const byParent = new Map<string, Topic[]>();
  for (const topic of byThread.values()) {
    const siblings = byParent.get(topic.parentThreadId) ?? [];
    siblings.push(topic);
    byParent.set(topic.parentThreadId, siblings);
  }

  let rootThreadId = threadId;
  const ancestors = new Set<string>();
  while (byThread.has(rootThreadId) && !ancestors.has(rootThreadId)) {
    ancestors.add(rootThreadId);
    rootThreadId = byThread.get(rootThreadId)!.parentThreadId;
  }

  const visited = new Set([rootThreadId]);
  function descend(parentThreadId: string): TopicNode[] {
    const nodes: TopicNode[] = [];
    for (const topic of byParent.get(parentThreadId) ?? []) {
      if (visited.has(topic.threadId)) continue;
      visited.add(topic.threadId);
      nodes.push({ topic, children: descend(topic.threadId) });
    }
    return nodes;
  }

  const nodes = descend(rootThreadId);
  return { rootThreadId, nodes, count: visited.size - 1, currentTopic: byThread.get(threadId) };
}
