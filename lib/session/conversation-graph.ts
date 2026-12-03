import type { ConversationTurn, LayoutDocument } from "./conversation-layout";
import type { Topic } from "./topics";
import { parseAssistantMessage } from "@/lib/codex/assistant-message";

export interface GraphTurn {
  turnId: string;
  codexTurnId?: string;
  prompt: string;
  answer: string;
  status?: "running" | "completed" | "failed";
  timestamp?: string;
}

export interface GraphThread {
  threadId: string;
  title?: string;
  topic?: Topic;
  turns: GraphTurn[];
  unavailable?: boolean;
}

export interface GraphHistory {
  rootThreadId: string;
  threads: GraphThread[];
}

export interface GraphLink {
  source: string;
  target: string;
}

export interface GraphEdge extends GraphLink {
  kind: "sequence" | "branch" | "merge";
}

export interface GraphNode {
  id: string;
  threadId: string;
  kind: "root" | "fork" | "turn";
  title?: string;
  turn?: GraphTurn;
  depth: number;
  lane: number;
}

function clip(text: string, limit: number): string {
  return text.length > limit ? text.slice(0, limit) + "…" : text;
}

export function outlineTurn(turn: ConversationTurn): GraphTurn {
  const final = turn.items.findLast((item) => item.type === "agent_message");
  return {
    turnId: turn.id,
    codexTurnId: turn.boundary?.codexTurnId,
    prompt: clip(turn.prompt?.text ?? "", 1200),
    answer: clip(final?.type === "agent_message" ? parseAssistantMessage(final.text).body : "", 1600),
    status: turn.boundary?.status,
    timestamp: turn.timestamp,
  };
}

function nodeId(threadId: string, turn: GraphTurn): string {
  if (turn.codexTurnId) return "turn:" + turn.codexTurnId;
  // Legacy history may have no native turn ID. Include the question and its
  // timestamp so a replacement after rollback does not inherit old links.
  let hash = 2166136261;
  for (const char of (turn.timestamp ?? "") + "\n" + turn.prompt) {
    hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  }
  return "turn:" + threadId + ":" + turn.turnId + ":" + (hash >>> 0).toString(36);
}

function outgoingEdges(edges: GraphLink[]): Map<string, string[]> {
  const outgoing = new Map<string, string[]>();
  for (const edge of edges) {
    const next = outgoing.get(edge.source) ?? [];
    next.push(edge.target);
    outgoing.set(edge.source, next);
  }
  return outgoing;
}

export function blockedMergeSources(target: string, edges: GraphLink[]): Set<string> {
  const outgoing = outgoingEdges(edges);
  const pending = [target];
  const blocked = new Set<string>();
  for (let index = 0; index < pending.length; index++) {
    const id = pending[index];
    if (blocked.has(id)) continue;
    blocked.add(id);
    pending.push(...outgoing.get(id) ?? []);
  }
  for (const edge of edges) if (edge.target === target) blocked.add(edge.source);
  return blocked;
}

export function canMerge(source: string, target: string, edges: GraphLink[]): boolean {
  return !blockedMergeSources(target, edges).has(source);
}

/** Threads arrive parent first. The tree edges own layout lanes. Merges only move nodes forward. */
export function buildConversationGraph(
  history: GraphHistory,
  layouts: ReadonlyMap<string, LayoutDocument>,
  links: GraphLink[],
) {
  const rootId = "root:" + history.rootThreadId;
  const root: GraphNode = {
    id: rootId, threadId: history.rootThreadId, kind: "root",
    title: history.threads.find((thread) => thread.threadId === history.rootThreadId)?.title,
    depth: 0, lane: 0,
  };
  const nodes = new Map([[rootId, root]]);
  const edges: GraphEdge[] = [];
  const treeChildren = new Map<string, string[]>();
  const aliases = new Map<string, Map<string, string>>();
  const sourceThreads = new Map(history.threads.map((thread) => [thread.threadId, thread]));

  function add(node: GraphNode, source: string, kind: "sequence" | "branch") {
    nodes.set(node.id, node);
    edges.push({ source, target: node.id, kind });
    const children = treeChildren.get(source) ?? [];
    children.push(node.id);
    treeChildren.set(source, children);
  }

  for (const thread of history.threads) {
    const { threadId, topic, turns } = thread;
    const lookup = new Map<string, string>();
    aliases.set(threadId, lookup);
    const branchParents = new Map<string, string | null>();
    for (const group of layouts.get(threadId)?.groups ?? []) {
      if (group.type !== "tree") continue;
      const branchTurns = new Map(group.nodes.map((node) => [node.id, node.turnId]));
      for (const node of group.nodes) {
        branchParents.set(node.turnId, (node.parentId && branchTurns.get(node.parentId)) || group.anchorTurnId);
      }
    }

    let previous = rootId;
    const sourceId = topic && "turn:" + topic.parentTurnId;
    const inheritedEnd = topic ? turns.findIndex((turn) => turn.codexTurnId === topic.parentTurnId) : -1;
    let forkCreated = false;
    function addFork() {
      if (!topic || forkCreated) return;
      const id = "fork:" + threadId;
      const anchor = sourceId && nodes.has(sourceId) ? sourceId : previous;
      add({ id, threadId, kind: "fork", title: topic.title, depth: 0, lane: 0 }, anchor, "branch");
      previous = id;
      forkCreated = true;
    }

    for (let index = 0; index < turns.length; index++) {
      const turn = turns[index];
      if (topic && index === inheritedEnd + 1) addFork();
      let id = nodeId(threadId, turn);
      if (topic && index <= inheritedEnd && !turn.codexTurnId) {
        const parent = sourceThreads.get(topic.parentThreadId)?.turns[index];
        if (parent?.prompt === turn.prompt && parent.timestamp === turn.timestamp) {
          id = aliases.get(topic.parentThreadId)?.get(parent.turnId) ?? id;
        }
      }
      if (nodes.has(id)) {
        lookup.set(turn.turnId, id);
        if (!forkCreated) previous = id;
        continue;
      }
      // An inherited turn may survive only in the child after a parent rollback.
      // Keep it addressable in the thread that still contains it.
      const parentTurn = branchParents.get(turn.turnId);
      const isBranch = branchParents.has(turn.turnId) && (parentTurn === null || lookup.has(parentTurn ?? ""));
      const parent = isBranch
        ? (parentTurn === null ? (forkCreated ? "fork:" + threadId : rootId) : lookup.get(parentTurn!)!)
        : previous;
      add({ id, threadId, kind: "turn", turn, depth: 0, lane: 0 }, parent, isBranch ? "branch" : "sequence");
      lookup.set(turn.turnId, id);
      previous = id;
    }
    addFork();
  }

  for (const link of links) {
    if (nodes.get(link.source)?.kind === "turn" && nodes.get(link.target)?.kind === "turn" &&
      canMerge(link.source, link.target, edges)) edges.push({ ...link, kind: "merge" });
  }

  let maxLane = 0;
  const stack = [rootId];
  while (stack.length) {
    const node = nodes.get(stack.pop()!)!;
    const children = treeChildren.get(node.id) ?? [];
    for (let index = children.length - 1; index >= 0; index--) {
      const child = nodes.get(children[index])!;
      child.lane = index === 0 ? node.lane : ++maxLane;
      stack.push(child.id);
    }
  }

  const incoming = new Map([...nodes.keys()].map((id) => [id, 0]));
  const outgoing = outgoingEdges(edges);
  for (const edge of edges) incoming.set(edge.target, incoming.get(edge.target)! + 1);
  const queue = [rootId];
  let maxDepth = 0;
  for (let index = 0; index < queue.length; index++) {
    const node = nodes.get(queue[index])!;
    for (const id of outgoing.get(node.id) ?? []) {
      const next = nodes.get(id)!;
      next.depth = Math.max(next.depth, node.depth + 1);
      maxDepth = Math.max(maxDepth, next.depth);
      const remaining = incoming.get(id)! - 1;
      incoming.set(id, remaining);
      if (!remaining) queue.push(id);
    }
  }

  return { rootId, nodes, edges, maxLane, maxDepth, aliases };
}

export function readGraphLinks(storage: Pick<Storage, "getItem">, key: string): GraphLink[] {
  try {
    const value: unknown = JSON.parse(storage.getItem(key) ?? "null");
    if (!Array.isArray(value)) return [];
    return value.filter((link): link is GraphLink =>
      typeof link?.source === "string" && typeof link?.target === "string" &&
      link.source.length <= 200 && link.target.length <= 200);
  } catch {
    return [];
  }
}
