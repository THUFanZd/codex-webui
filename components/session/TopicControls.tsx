"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronRight, GitFork, Plus } from "lucide-react";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import { TOPIC_TITLE_LIMIT, type TopicAnchor, type TopicNode } from "@/lib/session/topics";
import { useTopics } from "@/stores/topics";

export function AnswerTopics({ turnId }: { turnId: string }) {
  const { t } = useLanguage();
  const { enabled, busy, begin, open, topics, threadId } = useTopics();
  if (!enabled) return null;
  const children = topics.filter((topic) => topic.parentThreadId === threadId && topic.parentTurnId === turnId);

  return (
    <div className="answer-topics flex flex-wrap items-center gap-1.5 pl-11 text-xs">
      {children.map((topic) => (
        <button key={topic.threadId} type="button" disabled={busy} onClick={() => open(topic.threadId)}
          className="inline-flex max-w-full items-center gap-1.5 rounded-md bg-[hsl(var(--primary)/0.08)] px-2 py-1.5 text-[hsl(var(--primary))] disabled:opacity-40 focus-ring">
          <GitFork className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{topic.title}</span>
        </button>
      ))}
      <button type="button" disabled={busy} onClick={() => begin(turnId)}
        className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-[hsl(var(--muted-foreground))] hover:text-foreground disabled:opacity-40 focus-ring">
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />{t("topic.new")}
      </button>
    </div>
  );
}

export function TopicTree() {
  const { t } = useLanguage();
  const { tree, threadId, busy, open } = useTopics();
  if (!tree || (!tree.count && !tree.currentTopic)) return null;

  return (
    <details className="group/topics mr-auto min-w-0 text-xs">
      <summary className="flex w-fit max-w-full cursor-pointer list-none items-center gap-1.5 rounded-md px-2 py-1.5 text-[hsl(var(--muted-foreground))] hover:text-foreground focus-ring [&::-webkit-details-marker]:hidden">
        <ChevronRight className="h-3 w-3 shrink-0 transition-transform group-open/topics:rotate-90" aria-hidden="true" />
        <GitFork className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">
          {t("topic.tree")}{tree.currentTopic && <span className="ml-1.5 text-foreground">· {tree.currentTopic.title}</span>}
        </span>
      </summary>
      <div className="max-h-[35vh] overflow-auto pb-1 pl-2 pt-1">
        <button type="button" aria-current={tree.rootThreadId === threadId ? "page" : undefined}
          disabled={busy} onClick={() => open(tree.rootThreadId)}
          className="topic-tree-link focus-ring">{t("topic.root")}</button>
        <TopicNodes nodes={tree.nodes} threadId={threadId} busy={busy} onOpen={open} />
      </div>
    </details>
  );
}

function TopicNodes({ nodes, threadId, busy, onOpen }: {
  nodes: TopicNode[]; threadId: string | null; busy: boolean; onOpen: (threadId: string) => void;
}) {
  if (!nodes.length) return null;
  return (
    <ul className="ml-2 border-l border-[hsl(var(--border))] pl-2">
      {nodes.map(({ topic, children }) => (
        <li key={topic.threadId}>
          <button type="button" aria-current={topic.threadId === threadId ? "page" : undefined}
            disabled={busy} onClick={() => onOpen(topic.threadId)}
            className="topic-tree-link focus-ring">{topic.title}</button>
          <TopicNodes nodes={children} threadId={threadId} busy={busy} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  );
}

export function TopicDialog() {
  const { anchor, close, create } = useTopics();
  if (!anchor) return null;
  return <NewTopicDialog anchor={anchor} close={close} create={create} />;
}

function NewTopicDialog({ anchor, close, create }: {
  anchor: TopicAnchor; close: () => void; create: (anchor: TopicAnchor, title: string) => Promise<void>;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!title.trim() || saving) return;
    setSaving(true);
    setError("");
    try {
      await create(anchor, title.trim());
      close();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("topic.failed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="topic-dialog-title"
      onCancel={(event) => { event.preventDefault(); if (!saving) close(); }}
      className="m-auto w-[min(440px,calc(100vw-32px))] rounded-xl border border-[hsl(var(--border))] bg-[hsl(var(--surface))] p-0 text-foreground shadow-xl backdrop:bg-black/35">
      <form onSubmit={submit} className="space-y-4 p-5">
        <div>
          <h2 id="topic-dialog-title" className="font-semibold">{t("topic.new")}</h2>
          <p className="mt-1 text-sm text-[hsl(var(--muted-foreground))]">{t("topic.forkHelp")}</p>
        </div>
        <label className="block text-sm font-medium">
          {t("topic.title")}
          <input autoFocus maxLength={TOPIC_TITLE_LIMIT} value={title} onChange={(event) => setTitle(event.target.value)}
            disabled={saving}
            className="mt-1.5 block w-full rounded-md border border-[hsl(var(--border))] bg-background px-3 py-2 focus-ring" />
        </label>
        {error && <p role="alert" className="break-words text-xs text-[hsl(var(--danger))]">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" disabled={saving} onClick={close} className="rounded-md px-3 py-2 text-sm focus-ring">{t("org.cancel")}</button>
          <button type="submit" disabled={saving || !title.trim()}
            className="rounded-md bg-[hsl(var(--primary))] px-3 py-2 text-sm font-medium text-[hsl(var(--primary-foreground))] disabled:opacity-45 focus-ring">
            {t(saving ? "topic.creating" : "topic.create")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
