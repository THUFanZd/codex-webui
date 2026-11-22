"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import useSWR from "swr";
import { useShowcaseMode } from "@/components/showcase/showcase-context";
import { useReplayStream } from "@/hooks/useReplayStream";
import { buildTopicTree, isTopicThreadId, type Topic, type TopicAnchor } from "@/lib/session/topics";
import { useActiveSession } from "./active-session";

const TOPICS_URL = "/api/topics";
const EMPTY: Topic[] = [];

async function fetchTopics(url: string): Promise<{ topics: Topic[] }> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load topics");
  return response.json();
}

function useTopicController() {
  const showcase = useShowcaseMode();
  const { state } = useActiveSession();
  const { replay } = useReplayStream();
  const { data, mutate } = useSWR(showcase ? null : TOPICS_URL, fetchTopics);
  const [anchor, setAnchor] = useState<TopicAnchor | null>(null);
  const topics = data?.topics ?? EMPTY;
  const threadId = state.resumeSessionId ?? state.threadId;
  const parentThreadId = state.resumeSessionId;
  const enabled = !showcase && isTopicThreadId(parentThreadId);
  const busy = state.status === "running";
  const tree = useMemo(() => threadId ? buildTopicTree(threadId, topics) : null, [threadId, topics]);

  function begin(parentTurnId: string) {
    if (enabled && !busy && parentThreadId) setAnchor({ parentThreadId, parentTurnId });
  }

  async function create(source: TopicAnchor, title: string) {
    const response = await fetch(TOPICS_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...source, title }),
    });
    const result = await response.json();
    if (!response.ok) {
      void mutate();
      throw new Error(result.error || "Could not create the topic");
    }
    const topic = result as Topic;
    void mutate((current) => ({
      topics: [...(current?.topics ?? []).filter((entry) => entry.threadId !== topic.threadId), topic],
    }), { revalidate: true });
  }

  function open(thread: string) {
    if (!busy && thread !== threadId) void replay(thread);
  }

  return { anchor, begin, close: () => setAnchor(null), create, open, enabled, busy, threadId, topics, tree };
}

type TopicController = ReturnType<typeof useTopicController>;
const TopicContext = createContext<TopicController | null>(null);

export function TopicProvider({ children }: { children: ReactNode }) {
  const controller = useTopicController();
  return <TopicContext.Provider value={controller}>{children}</TopicContext.Provider>;
}

export function useTopics(): TopicController {
  const controller = useContext(TopicContext);
  if (!controller) throw new Error("TopicProvider is required");
  return controller;
}
