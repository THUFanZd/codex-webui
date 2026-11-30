"use client";

/**
 * useExecStream — POST /api/exec，解析 SSE 流，dispatch 到 active-session reducer。
 *
 * 调用方负责构造 ExecRequest，hook 内部管理 AbortController。
 * 返回 { run, abort, isRunning }。
 */

import { useCallback, useState } from "react";
import type { BlockedSessionStatus, ExecRequest } from "@/types/api";
import { useActiveSession } from "@/stores/active-session";
import { consumeSseStream } from "./sse-client";
import {
  abortActiveStream,
  claimActiveStream,
  isActiveStream,
  releaseActiveStream,
} from "./stream-controller";
import { fetchUsageSnapshot } from "./useUsageRefresh";

import { formatUserMessageForDisplay } from "@/lib/codex/user-message";

let pendingUserMessageCounter = 0;

function pendingUserMessageId(): string {
  return `pending-user-${Date.now()}-${pendingUserMessageCounter++}`;
}

interface ExecCallbacks {
  onTurnStarted?: () => void;
  onSessionBlocked?: (status: BlockedSessionStatus) => void;
}

function blockedSessionStatus(code: unknown): BlockedSessionStatus | undefined {
  if (code === "session_writer_busy") return "busy";
  if (code === "session_archived") return "archived";
}

export function useExecStream() {
  const { state, dispatch, dispatchEvent } = useActiveSession();
  const { status, isReplay, error: previousError } = state;
  const [isRunning, setIsRunning] = useState(false);

  const run = useCallback(
    async (req: ExecRequest, callbacks?: ExecCallbacks) => {
      const controller = new AbortController();
      claimActiveStream(controller);
      let streamedSessionId = req.resumeSessionId;
      let turnStarted = false;
      let blocked: BlockedSessionStatus | undefined;
      const pendingId = pendingUserMessageId();

      // 新会话从空状态开始；续接会话保留已回放的历史时间线。
      // 两种情况都在请求发出前进入 running，避免 app-server 初始化期间退回欢迎页。
      dispatch({ type: "START_EXECUTION", resumeSessionId: req.resumeSessionId ?? null });
      // app-server 的实时通知不保证回传用户输入；先本地显示，避免在启动期间遗漏本轮消息。
      dispatch({
        type: "ADD_PENDING_USER_MESSAGE",
        item: { id: pendingId, type: "user_message", text: formatUserMessageForDisplay(req.prompt) },
        timestamp: new Date().toISOString(),
      });

      setIsRunning(true);

      try {
        const response = await fetch("/api/exec", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(req),
          signal: controller.signal,
        });

        if (!response.ok) {
          const err = await response.json().catch(() => ({ error: "request failed" }));
          blocked = blockedSessionStatus(err.code);
          if (blocked) return;
          dispatchEvent({
            type: "error",
            message: err.error || `HTTP ${response.status}`,
          });
          return;
        }

        await consumeSseStream(
          response,
          (event) => {
            if (!isActiveStream(controller) || controller.signal.aborted) return;
            if (event.type === "error" && !turnStarted) {
              blocked = blockedSessionStatus(event.code);
              if (blocked) return;
            }
            if (event.type === "turn.started" && !turnStarted) {
              turnStarted = true;
              callbacks?.onTurnStarted?.();
            }
            if (event.type === "thread.started") {
              streamedSessionId = event.thread_id;
              // 新会话的首轮完成后也应能直接续接；ephemeral 会话没有可恢复的 rollout。
              if (!req.ephemeral) {
                dispatch({ type: "SET_RESUME", sessionId: event.thread_id });
              }
            }
            if (event.type === "item.completed" && event.item.type === "user_message") {
              dispatchEvent({ ...event, item: { ...event.item, text: formatUserMessageForDisplay(event.item.text) } });
            } else dispatchEvent(event);
          },
          controller.signal,
        );

        // exec 的公开 JSON 流不含底层 token_count；结束后从 rollout 补齐权威快照。
        if (streamedSessionId && !blocked && !controller.signal.aborted) {
          try {
            const snapshot = await fetchUsageSnapshot(streamedSessionId, controller.signal);
            dispatchEvent({ type: "usage.updated", snapshot });
          } catch {
            // rollout 可能仍在落盘；顶部刷新按钮可稍后重试。
          }
        }
      } catch (err) {
        if (controller.signal.aborted) {
          if (isActiveStream(controller)) dispatch({ type: "ABORT" });
        } else {
          dispatchEvent({
            type: "error",
            message: err instanceof Error ? err.message : String(err),
          });
        }
      } finally {
        if (!turnStarted && isActiveStream(controller)) {
          dispatch({
            type: "DISCARD_PENDING_SEND",
            id: pendingId,
            restore: blocked ? { status, isReplay, error: previousError } : undefined,
          });
          if (blocked) callbacks?.onSessionBlocked?.(blocked);
        }
        setIsRunning(false);
        releaseActiveStream(controller);
      }
    },
    [dispatch, dispatchEvent, status, isReplay, previousError],
  );

  const abort = useCallback(() => {
    abortActiveStream();
  }, []);

  return { run, abort, isRunning };
}
