"use client";

import { Terminal, ArrowRight } from "lucide-react";
import { useConfig } from "@/hooks/useConfig";
import { useExecStream } from "@/hooks/useExecStream";
import { useLanguage } from "@/components/i18n/LanguageProvider";

export function EmptyState() {
  const { prefs } = useConfig();
  const { run } = useExecStream();
  const { t } = useLanguage();
  const examples = [t("empty.example1"), t("empty.example2"), t("empty.example3"), t("empty.example4")];

  const sendExample = (prompt: string) => {
    if (!prefs?.cwd) return;
    run({
      prompt,
      cwd: prefs.cwd,
      model: prefs.model,
      effort: prefs.effort,
      sandbox: prefs.sandbox,
      approvalPolicy: prefs.approvalPolicy,
      collaborationMode: prefs.collaborationMode ?? "default",
      skipGitRepoCheck: true,
    });
  };

  return (
    <div className="workspace-welcome">
      <div className="workspace-welcome-content">
        <div className="workspace-welcome-scene">
          <span className="workspace-emblem workspace-welcome-icon" aria-hidden="true"><Terminal size={17} /></span>
          <h1>Codex Web UI</h1>
          <p>{t("empty.description")}</p>
        </div>
        {!prefs?.cwd ? (
          <div className="workspace-welcome-required">{t("empty.setCwd")}</div>
        ) : (
          <div className="workspace-welcome-options">
            {examples.map((ex) => (
              <button key={ex} onClick={() => sendExample(ex)} className="workspace-welcome-option focus-ring">
                <span>{ex}</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
