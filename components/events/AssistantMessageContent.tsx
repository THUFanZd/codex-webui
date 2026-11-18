"use client";

import { ChevronRight } from "lucide-react";
import { useLanguage } from "@/components/i18n/LanguageProvider";
import type { AssistantMessageDisplay } from "@/lib/codex/assistant-message";
import { Markdown } from "./Markdown";

export function AssistantMessageContent({ message }: { message: AssistantMessageDisplay }) {
  const { t } = useLanguage();
  const { body, memory } = message;

  return (
    <>
      <Markdown>{body}</Markdown>
      {memory && (memory.references.length > 0 || memory.threadIds.length > 0) && (
        <details className="group/memory mt-2 pr-6 text-xs text-[hsl(var(--muted-foreground))]">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded px-1 py-0.5 hover:text-foreground focus-ring [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden="true" className="h-3 w-3 transition-transform group-open/memory:rotate-90" />
            {t("message.memorySources")}
          </summary>
          <div className="ml-1 mt-1 space-y-2 border-l border-[hsl(var(--overlay)/0.15)] pl-3 [overflow-wrap:anywhere]">
            {memory.references.length > 0 && (
              <ul className="space-y-1.5">
                {memory.references.map(({ location, note }, index) => (
                  <li key={index}>
                    <code className="text-foreground">{location}</code>
                    {note && <p className="mt-0.5">{note}</p>}
                  </li>
                ))}
              </ul>
            )}
            {memory.threadIds.length > 0 && (
              <div>
                <div>{t("message.memoryThreads")}</div>
                <ul className="mt-0.5 font-mono">
                  {memory.threadIds.map((id) => <li key={id}>{id}</li>)}
                </ul>
              </div>
            )}
          </div>
        </details>
      )}
    </>
  );
}
