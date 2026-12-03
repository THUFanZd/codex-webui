"use client";

import { useRef, useEffect, useState, useMemo, useCallback } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ListChecks, GitBranch } from "lucide-react";
import type { FileChangeItem } from "@/types/api";
import { useActiveSession } from "@/stores/active-session";
import { useConversationLayout } from "@/stores/conversation-layout";
import { emptyLayout, layoutUnits } from "@/lib/session/conversation-layout";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { ConversationTurnCard } from "./ConversationTurnCard";
import { ConversationRegion } from "./ConversationRegion";
import { MessageRangeEditor } from "./MessageRangeEditor";
import { ConversationNav } from "./ConversationNav";
import { TopicTree } from "./TopicControls";
import type { ChatJump } from "./SessionView";

const nativeLayout = emptyLayout();

export function EventTimeline({ onOpenDiff, destination }: { onOpenDiff: (item: FileChangeItem) => void; destination?: ChatJump | null }) {
  const { state } = useActiveSession();
  const layout = useConversationLayout();
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [grouped, setGrouped] = useState(false);
  const handled = useRef<ChatJump | null>(null);
  const [activeAnchor, setActiveAnchor] = useState(-1);
  const scroll = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const previousSession = useRef<string | null>(null);
  const units = useMemo(() => layoutUnits(layout.turns, grouped ? layout.doc : nativeLayout), [layout.turns, layout.doc, grouped]);
  const virtualizer = useVirtualizer({
    count: units.length, getScrollElement: () => scroll.current,
    getItemKey: (index) => units[index].id,
    estimateSize: (index) => units[index]?.kind === "region" && units[index].region.collapsed ? 84 : 220,
    overscan: 5,
  });
  useEffect(() => {
    const changed = previousSession.current !== state.threadId;
    previousSession.current = state.threadId;
    if (changed) following.current = true;
    if ((destination && handled.current !== destination && destination.threadId === state.resumeSessionId) || !following.current) return;
    const frame = requestAnimationFrame(() => { if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; });
    return () => cancelAnimationFrame(frame);
  }, [destination, state.timeline.length, state.threadId, state.resumeSessionId]);
  const anchors = useMemo(() => layout.turns.flatMap((turn, index) => turn.prompt ? [{
    id: turn.id, index, preview: turn.prompt.text.slice(0, 120),
  }] : []), [layout.turns]);
  const jump = useCallback((index: number) => {
    const turn = layout.turns[index];
    if (!turn) return;
    following.current = false;
    if (grouped) layout.openTurn(turn.id);
    const unit = units.findIndex((entry) => entry.kind === "turn" ? entry.turn.id === turn.id : entry.region.nodes.some((node) => node.turnId === turn.id));
    if (unit >= 0) virtualizer.scrollToIndex(unit, { align: "start" });
    window.setTimeout(() => document.getElementById("conversation-" + turn.id)?.scrollIntoView({ block: "nearest" }), 100);
    setActiveAnchor(anchors.findIndex((anchor) => anchor.index === index));
  }, [anchors, grouped, layout, units, virtualizer]);
  useEffect(() => {
    if (!destination || handled.current === destination || grouped) return;
    const threadId = state.resumeSessionId ?? state.threadId;
    if (threadId !== destination.threadId || (state.isReplay && state.status === "running")) return;
    const index = layout.turns.findIndex((turn) => turn.id === destination.turnId);
    if (index < 0) return;
    const frame = requestAnimationFrame(() => {
      handled.current = destination;
      jump(index);
    });
    return () => cancelAnimationFrame(frame);
  }, [destination, grouped, jump, layout.turns, state.isReplay, state.resumeSessionId, state.status, state.threadId]);
  return <div className="relative flex h-full flex-col bg-background">
    <div className="workspace-thread-toolbar flex shrink-0 items-start justify-end gap-2 border-b border-[hsl(var(--border-subtle))] bg-[hsl(var(--surface))] px-4 py-1.5">
      <TopicTree />
      {(layout.doc.groups.length > 0 || grouped) && <button type="button" aria-pressed={grouped}
        onClick={() => setGrouped(!grouped)} className="rounded-md px-2 py-1 text-xs text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--overlay)/0.05)] focus-ring">
        {t(grouped ? "graph.ungrouped" : "graph.grouped")}
      </button>}
      <button disabled={!layout.turns.length || state.status === "running" || !layout.ready}
        onClick={() => { setGrouped(true); setEditing(true); }} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-[hsl(var(--muted-foreground))] hover:bg-[hsl(var(--overlay)/0.05)] disabled:opacity-35 focus-ring">
        <ListChecks className="h-3.5 w-3.5" />{t("org.edit")}
      </button>
    </div>
    <div ref={scroll} data-conversation-scroll onScroll={() => {
      const el = scroll.current;
      if (el) following.current = el.scrollHeight - el.scrollTop - el.clientHeight < 100;
    }} className="min-h-0 flex-1 overflow-y-auto" style={{ overscrollBehavior: "contain" }}>
      <div className="conversation-width relative mx-auto" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((row) => {
          const unit = units[row.index];
          return <div key={row.key} data-index={row.index} ref={virtualizer.measureElement}
            className="conversation-row absolute left-0 top-0 w-full px-3 py-3 sm:px-6" style={{ transform: "translateY(" + row.start + "px)" }}>
            {unit.kind === "region" ? <ConversationRegion region={unit.region} onOpenDiff={onOpenDiff} /> :
              <div id={"conversation-" + unit.turn.id}>
                <ConversationTurnCard turn={unit.turn} onOpenDiff={onOpenDiff} />
                {unit.turn.items.some((item) => item.type === "agent_message") && <div className="mt-1 flex justify-end">
                  <button onClick={() => { setGrouped(true); layout.beginAt(unit.turn.id); document.querySelector<HTMLTextAreaElement>("[data-main-composer]")?.focus(); }}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-[hsl(var(--muted-foreground))] hover:text-[hsl(var(--primary))] focus-ring">
                    <GitBranch className="h-3 w-3" />{t("org.siblings")}
                  </button>
                </div>}
              </div>}
          </div>;
        })}
      </div>
    </div>
    <ConversationNav anchors={anchors} activeIndex={activeAnchor} onJump={jump} />
    {editing && <MessageRangeEditor onClose={() => setEditing(false)} />}
  </div>;
}
