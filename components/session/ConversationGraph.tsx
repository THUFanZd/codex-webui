"use client";

import { useEffect, useId, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import useSWR from "swr";
import {
  ArrowDownRight, ArrowUpRight, GitFork, GitMerge, LocateFixed,
  Maximize, Minus, Plus, X,
} from "lucide-react";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { useShowcaseMode } from "@/components/showcase/showcase-context";
import { useActiveSession } from "@/stores/active-session";
import { useConversationLayout } from "@/stores/conversation-layout";
import { useTopics } from "@/stores/topics";
import { readLayout } from "@/lib/session/conversation-layout";
import {
  blockedMergeSources, buildConversationGraph, outlineTurn, readGraphLinks,
  type GraphHistory, type GraphLink, type GraphNode, type GraphTurn,
} from "@/lib/session/conversation-graph";
import { isTopicThreadId } from "@/lib/session/topics";
import type { FileChangeItem } from "@/types/api";
import { Markdown } from "@/components/events/Markdown";
import { ConversationTurnCard } from "./ConversationTurnCard";
import styles from "./ConversationGraph.module.css";

const CARD_W = 210, CARD_H = 86, STEP_X = 267, STEP_Y = 118, PAD = 30;
const EMPTY_LINKS: GraphLink[] = [];
const EMPTY_TURNS: GraphTurn[] = [];

interface Props {
  viewControls: ReactNode;
  onOpenDiff: (item: FileChangeItem) => void;
  onShowTurn: (threadId: string, turnId?: string) => void;
}

async function fetchHistory([url]: [string, number]): Promise<GraphHistory> {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not read the conversation graph");
  return response.json();
}

function position(node: GraphNode) {
  return { x: PAD + node.depth * STEP_X, y: PAD + node.lane * STEP_Y };
}

export function ConversationGraph({ onOpenDiff, onShowTurn, viewControls }: Props) {
  const { t } = useLanguage();
  const showcase = useShowcaseMode();
  const { state } = useActiveSession();
  const layout = useConversationLayout();
  const topics = useTopics();
  const currentThreadId = topics.threadId ?? "new";
  const rootId = topics.tree?.rootThreadId ?? currentThreadId;
  const linkKey = "codex-webui-graph-v1:" + (showcase ? "showcase:" : "") + rootId;
  const { data, error, mutate } = useSWR(
    !showcase && isTopicThreadId(rootId) && (topics.tree?.count ?? 0) > 0 ? ["/api/sessions/" + rootId + "/graph", topics.tree?.count ?? 0] : null,
    fetchHistory,
  );
  const [linkState, setLinkState] = useState<{ key: string; links: GraphLink[] }>({ key: "", links: EMPTY_LINKS });
  const links = linkState.key === linkKey ? linkState.links : EMPTY_LINKS;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [merge, setMerge] = useState<{ target: string; sources: string[] } | null>(null);
  const [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const arrowId = useId();
  const running = state.status === "running" && !state.isReplay;
  const replaying = state.status === "running" && state.isReplay;

  useEffect(() => {
    setLinkState({ key: linkKey, links: readGraphLinks(window.localStorage, linkKey) });
    setSelectedId(null);
    setMerge(null);
    setZoom(1);
    viewport.current?.scrollTo(0, 0);
  }, [linkKey]);

  const liveTurns = useMemo(() => layout.turns.filter((turn) => turn.prompt).map(outlineTurn), [layout.turns]);
  useEffect(() => {
    if (!running && !replaying && state.status !== "idle") void mutate();
  }, [running, replaying, state.status, mutate]);

  const graph = useMemo(() => {
    const threads = data?.rootThreadId === rootId ? [...data.threads] : [{ threadId: rootId, turns: EMPTY_TURNS }];
    const index = threads.findIndex((thread) => thread.threadId === currentThreadId);
    if (index >= 0) {
      if (liveTurns.length && !replaying) threads[index] = {
        ...threads[index], turns: liveTurns, unavailable: false,
      };
    } else {
      const topic = topics.tree?.currentTopic;
      threads.push({ threadId: currentThreadId, topic, title: topic?.title, turns: liveTurns });
    }
    // The existing message organizer stores relationship data by Codex thread.
    const layouts = new Map(threads.map((thread) => [thread.threadId, thread.threadId === currentThreadId || typeof window === "undefined"
      ? layout.doc
      : readLayout(window.localStorage, "codex-webui-layout-v1:" + thread.threadId)]));
    return buildConversationGraph({ rootThreadId: rootId, threads }, layouts, links);
  }, [currentThreadId, data, layout.doc, links, liveTurns, replaying, rootId, topics.tree?.currentTopic]);

  const showTitle = (node: GraphNode) =>
    node.turn?.prompt.trim() || node.title || t(node.kind === "turn" ? "org.turn" : "topic.root");
  const selected = graph.nodes.get(selectedId ?? "") ?? graph.nodes.get(graph.rootId)!;
  const liveNodeId = running ? graph.aliases.get(currentThreadId)?.get(liveTurns.at(-1)?.turnId ?? "") : undefined;
  const focusNodeId = graph.aliases.get(currentThreadId)?.get(liveTurns.at(-1)?.turnId ?? "") ?? graph.rootId;
  const activeTurn = selected.threadId === currentThreadId
    ? layout.turns.find((turn) => turn.id === selected.turn?.turnId) : undefined;
  const selectedText = activeTurn?.prompt?.text || showTitle(selected);
  const width = PAD * 2 + graph.maxDepth * STEP_X + CARD_W;
  const height = PAD * 2 + graph.maxLane * STEP_Y + CARD_H;
  const incoming = graph.edges.filter((edge) => edge.kind === "merge" && edge.target === selected.id);
  const mergeTarget = merge?.target ?? selected.id;
  const blockedSources = useMemo(() => blockedMergeSources(mergeTarget, graph.edges), [mergeTarget, graph.edges]);
  const candidate = (id: string) => graph.nodes.get(id)?.kind === "turn" && !blockedSources.has(id);
  const canStartMerge = selected.kind === "turn" && [...graph.nodes.keys()].some(candidate);

  function scrollToNode(node: GraphNode) {
    const el = viewport.current;
    if (!el) return;
    const { x, y } = position(node);
    el.scrollTo((x + CARD_W / 2) * zoom - el.clientWidth / 2,
      (y + CARD_H / 2) * zoom - el.clientHeight / 2);
  }

  const followed = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!liveNodeId) {
      followed.current = undefined;
      return;
    }
    const node = graph.nodes.get(liveNodeId);
    if (!node || followed.current === liveNodeId) return;
    followed.current = liveNodeId;
    setSelectedId(node.id);
    setMerge(null);
    const el = viewport.current;
    if (el) {
      const { x, y } = position(node);
      el.scrollTo((x + CARD_W / 2) * zoom - el.clientWidth / 2,
        (y + CARD_H / 2) * zoom - el.clientHeight / 2);
    }
  }, [graph.nodes, liveNodeId, zoom]);

  function saveLinks(next: GraphLink[]) {
    setLinkState({ key: linkKey, links: next });
    try { window.localStorage.setItem(linkKey, JSON.stringify(next)); }
    catch { /* The currently open tab retains its links. */ }
  }

  function select(node: GraphNode) {
    if (!merge) {
      setSelectedId(node.id);
      return;
    }
    if (!candidate(node.id)) return;
    setMerge({ ...merge, sources: merge.sources.includes(node.id)
      ? merge.sources.filter((id) => id !== node.id) : [...merge.sources, node.id] });
  }

  function finishMerge() {
    if (!merge || graph.nodes.get(merge.target)?.kind !== "turn") return;
    const additions = merge.sources.filter(candidate)
      .map((source) => ({ source, target: merge.target }));
    if (additions.length) saveLinks([...links, ...additions]);
    setMerge(null);
  }

  function startFollowUp() {
    if (!activeTurn || running || replaying) return;
    const group = layout.doc.groups.find((item) => item.type === "tree" &&
      item.nodes.some((node) => node.turnId === activeTurn.id));
    const parent = group?.nodes.find((node) => node.turnId === activeTurn.id);
    if (group && parent) layout.followUp(group.id, parent.id);
    else layout.beginAt(activeTurn.id);
    document.querySelector<HTMLTextAreaElement>("[data-main-composer]")?.focus();
  }

  function zoomBy(delta: number) {
    const el = viewport.current;
    if (!el) return;
    const next = Math.round(Math.min(1.4, Math.max(0.35, zoom + delta)) * 100) / 100;
    const x = (el.scrollLeft + el.clientWidth / 2) / zoom;
    const y = (el.scrollTop + el.clientHeight / 2) / zoom;
    setZoom(next);
    requestAnimationFrame(() => el.scrollTo(x * next - el.clientWidth / 2, y * next - el.clientHeight / 2));
  }

  function fit() {
    const el = viewport.current;
    if (!el) return;
    setZoom(Math.min(1, Math.max(0.35, Math.min(el.clientWidth / width, el.clientHeight / height))));
    el.scrollTo(0, 0);
  }

  function startPan(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== "mouse" || event.button !== 0 ||
      (event.target as Element).closest("button")) return;
    const el = event.currentTarget;
    drag.current = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture(event.pointerId);
  }
  function pan(event: PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start) return;
    event.currentTarget.scrollLeft = start.left + start.x - event.clientX;
    event.currentTarget.scrollTop = start.top + start.y - event.clientY;
  }
  const stopPan = () => { drag.current = null; };
  const selectCurrent = () => {
    const node = graph.nodes.get(focusNodeId);
    if (node) { setMerge(null); setSelectedId(node.id); scrollToNode(node); }
  };

  return <div className={styles.workspace} data-conversation-graph>
    <section className={styles.graphPanel} aria-label={t("graph.view")}>
      <div className={styles.toolbar}>
        <div className={styles.viewControls}>{viewControls}</div>
        <div className={styles.tools}>
          <button type="button" className={styles.tool} onClick={selectCurrent} title={t("graph.latest")} aria-label={t("graph.latest")}><LocateFixed size={15} /></button>
          <button type="button" className={styles.tool} onClick={fit} title={t("graph.fit")} aria-label={t("graph.fit")}><Maximize size={15} /></button>
          <button type="button" className={styles.tool} onClick={() => zoomBy(-0.1)} aria-label={t("graph.zoomOut")}><Minus size={14} /></button>
          <span className={styles.zoom}>{Math.round(zoom * 100)}%</span>
          <button type="button" className={styles.tool} onClick={() => zoomBy(0.1)} aria-label={t("graph.zoomIn")}><Plus size={14} /></button>
        </div>
      </div>
      <div className={styles.backdrop} aria-hidden="true" />
      <div ref={viewport} className={styles.viewport} onPointerDown={startPan} onPointerMove={pan}
        onPointerUp={stopPan} onLostPointerCapture={stopPan} onPointerCancel={stopPan}>
        <div className={styles.extent} style={{ width: width * zoom, height: height * zoom }}>
          <div className={styles.canvas} style={{ width, height, transform: "scale(" + zoom + ")" }}>
            <svg width={width} height={height} className={styles.edges} aria-hidden="true">
              <defs>
                <marker id={arrowId} markerWidth="10" markerHeight="9" refX="8" refY="4.5" orient="auto" markerUnits="userSpaceOnUse">
                  <path d="M1 1 L8 4.5 L1 8" fill="none" className={styles.arrow} />
                </marker>
              </defs>
              {graph.edges.map((edge) => {
                const from = position(graph.nodes.get(edge.source)!);
                const to = position(graph.nodes.get(edge.target)!);
                const x1 = from.x + CARD_W, y1 = from.y + CARD_H / 2;
                const x2 = to.x - 5, y2 = to.y + CARD_H / 2;
                const corridor = edge.kind === "merge" && x2 - x1 > STEP_X
                  ? y2 + CARD_H / 2 + 12 : y2;
                const exit = x1 + 16;
                const entry = x2 - 16;
                const route = y1 === corridor && corridor === y2
                  ? "M" + x1 + " " + y1 + " H" + x2
                  : "M" + x1 + " " + y1 + " H" + exit + " V" + corridor + " H" + entry + " V" + y2 + " H" + x2;
                return <g key={edge.source + ":" + edge.target + ":" + edge.kind}>
                  <path d={route} className={styles[edge.kind]}
                    markerEnd={edge.kind === "merge" ? "url(#" + arrowId + ")" : undefined}
                    data-edge-kind={edge.kind}
                    data-highlight={edge.target === selected.id || edge.source === selected.id || undefined} />
                  {edge.target === liveNodeId && <path d={route} className={styles.liveRoute} />}
                </g>;
              })}
            </svg>
            {[...graph.nodes.values()].map((node) => {
              const { x, y } = position(node);
              const isLive = node.id === liveNodeId;
              const picked = merge?.sources.includes(node.id);
              return <button key={node.id} type="button" data-graph-node={node.kind} data-node-id={node.id}
                aria-pressed={merge ? !!picked : selected.id === node.id} disabled={!!merge && !candidate(node.id)}
                className={styles.node} data-selected={selected.id === node.id} data-source={picked || undefined}
                data-live={isLive || undefined} onClick={() => select(node)}
                style={{ left: x, top: y, width: CARD_W, height: CARD_H }}>
                <span className={styles.nodeTag}>
                  {node.kind === "fork" ? <GitFork size={13} /> : <span className={styles.point} />}
                  {isLive ? t("org.running") : node.kind === "root" ? t("graph.root") : node.kind === "fork" ? t("graph.topic") : null}
                  {node.turn?.status === "failed" && <span className={styles.failed}>{t("org.failed")}</span>}
                </span>
                <span className={styles.nodeTitle}>{showTitle(node)}</span>
              </button>;
            })}
          </div>
        </div>
      </div>
      <div className={styles.canvasFooter} data-connecting={!!merge || undefined}>
        {merge ? <div className={styles.connectToolbar}>
          <GitMerge size={16} aria-hidden="true" />
          <span>{t("graph.pickSources")}</span>
          <button type="button" className={styles.tool} onClick={() => setMerge(null)}>{t("org.cancel")}</button>
          <button type="button" className={styles.action} disabled={!merge.sources.length} onClick={finishMerge}>
            {t("graph.saveLinks")} ({merge.sources.length})
          </button>
        </div> : <div className={styles.legend}>
          <span><i className={styles.sequenceKey} />{t("graph.flow")}</span>
          <span><i className={styles.branchKey} />{t("graph.branch")}</span>
          <span><i className={styles.mergeKey} />{t("graph.merge")}</span>
        </div>}
      </div>
      {(error || data?.threads.some((thread) => thread.unavailable && thread.threadId !== currentThreadId)) &&
        <button type="button" onClick={() => void mutate()} className={styles.retry}>{t("graph.retry")}</button>}
    </section>

    <aside className={styles.inspector} aria-label={t("graph.details")}>
      <div className={styles.inspectorHead}>
        <span>{t(selected.kind === "turn" ? "graph.question" : selected.kind === "fork" ? "graph.topic" : "graph.root")}</span>
        {selected.id === liveNodeId && <span className={styles.liveText}>{t("org.running")}</span>}
      </div>
      <div className={styles.inspectorBody}>
        <div className={styles.questionSheet}>
          <h2 className={styles.questionTitle} data-long={selectedText.length > 100 || selectedText.includes("\n") || undefined}>
            {selectedText}
          </h2>
          {!!incoming.length && <div className={styles.references}>
            <h3><GitMerge size={13} aria-hidden="true" />{t("graph.mergedFrom")}</h3>
            <ul className={styles.referenceList}>
              {incoming.map((edge) => {
                const node = graph.nodes.get(edge.source)!;
                return <li key={edge.source} className={styles.reference}>
                  <button type="button" className={styles.referenceTitle} onClick={() => { setMerge(null); setSelectedId(node.id); scrollToNode(node); }}>
                    {showTitle(node)}
                  </button>
                  <button type="button" className={styles.tool} aria-label={t("graph.removeLink")}
                    onClick={() => saveLinks(links.filter((link) => link.source !== edge.source || link.target !== edge.target))}><X size={14} /></button>
                </li>;
              })}
            </ul>
          </div>}
        </div>
        {selected.kind === "turn" && <div className={styles.inspectorAnswer}>
          {activeTurn ? <ConversationTurnCard turn={{ ...activeTurn, prompt: activeTurn.prompt?.images?.length ||
            activeTurn.prompt?.attachments?.length ? activeTurn.prompt : undefined }} onOpenDiff={onOpenDiff} />
            : selected.turn?.answer && <section className={styles.answerExcerpt}>
              <h3 className={styles.excerptLabel}>{t("graph.replyExcerpt")}</h3>
              <div className={styles.excerptBody}><Markdown>{selected.turn.answer}</Markdown></div>
            </section>}
        </div>}
      </div>
      <div className={styles.actions}>
        <button type="button" disabled={topics.busy && selected.threadId !== currentThreadId}
          className={styles.action} data-open-chat onClick={() => onShowTurn(selected.threadId, selected.turn?.turnId)}>
          {t("graph.openChat")} <ArrowUpRight size={14} />
        </button>
        {selected.kind !== "turn" && <button type="button" className={styles.action}
          disabled={topics.busy && selected.threadId !== currentThreadId}
          onClick={() => { topics.open(selected.threadId); document.querySelector<HTMLTextAreaElement>("[data-main-composer]")?.focus(); }}>
          {t(selected.threadId === currentThreadId ? "graph.continueChat" : "graph.switchChat")} <ArrowDownRight size={14} />
        </button>}
        {selected.kind === "turn" && <>
          <button type="button" className={styles.action} disabled={!canStartMerge || !!merge || linkState.key !== linkKey}
            onClick={() => setMerge({ target: selected.id, sources: [] })}><GitMerge size={14} />{t("graph.mergeHere")}</button>
          {activeTurn && <button type="button" className={styles.action} disabled={running || replaying}
            onClick={startFollowUp}><ArrowDownRight size={14} />{t("org.follow")}</button>}
        </>}
      </div>
    </aside>
  </div>;
}
