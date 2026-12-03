"use client";

import { useEffect, useState } from "react";
import { GitBranch, List } from "lucide-react";
import type { FileChangeItem } from "@/types/api";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { useTopics } from "@/stores/topics";
import { ConversationGraph } from "./ConversationGraph";
import { EventTimeline } from "./EventTimeline";

const VIEW_KEY = "codex-webui-session-view";
type Mode = "graph" | "chat";
export interface ChatJump { threadId: string; turnId: string }

export function SessionView({ onOpenDiff }: { onOpenDiff: (item: FileChangeItem) => void }) {
  const { t } = useLanguage();
  const topics = useTopics();
  const [mode, setMode] = useState<Mode>("graph");
  const [jump, setJump] = useState<ChatJump | null>(null);
  useEffect(() => {
    try { if (window.localStorage.getItem(VIEW_KEY) === "chat") setMode("chat"); }
    catch { /* Default to the conversation graph. */ }
  }, []);

  function choose(next: Mode) {
    setMode(next);
    try { window.localStorage.setItem(VIEW_KEY, next); }
    catch { /* Keep the choice in this tab. */ }
  }

  function showTurn(threadId: string, turnId?: string) {
    if (topics.busy && threadId !== topics.threadId) return;
    setJump(turnId ? { threadId, turnId } : null);
    choose("chat");
    topics.open(threadId);
  }

  return <div className="flex h-full flex-col">
    <div className="flex shrink-0 items-center gap-1 border-b border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface))] px-4 py-1.5">
      {(["graph", "chat"] as const).map((view) => (
        <button type="button" key={view} aria-pressed={mode === view} onClick={() => { setJump(null); choose(view); }}
          className={"inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium focus-ring " +
            (mode === view ? "bg-[hsl(var(--primary)/.12)] text-[hsl(var(--primary))]" : "text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--overlay)/.06)]")}>
          {view === "graph" ? <GitBranch size={14} /> : <List size={14} />}{t(view === "graph" ? "graph.view" : "graph.chat")}
        </button>
      ))}
    </div>
    <div className="min-h-0 flex-1">
      {mode === "graph" ? <ConversationGraph onOpenDiff={onOpenDiff} onShowTurn={showTurn} />
        : <EventTimeline onOpenDiff={onOpenDiff} destination={jump} />}
    </div>
  </div>;
}
