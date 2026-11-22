import { stat } from "node:fs/promises";
import { AppServerConnection } from "@/lib/codex/app-server";
import { getSessionMeta } from "@/lib/rollout/list";
import { listTopics, saveTopic } from "@/lib/server/topics";
import { isTopicThreadId, TOPIC_TITLE_LIMIT, type Topic } from "@/lib/session/topics";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    return Response.json({ topics: await listTopics() }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Could not read the topic tree" }, { status: 500 });
  }
}

export async function POST(request: Request): Promise<Response> {
  const body = await request.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  const parentThreadId: unknown = body?.parentThreadId;
  const parentTurnId: unknown = body?.parentTurnId;
  if (!isTopicThreadId(parentThreadId) || typeof parentTurnId !== "string" ||
    !/^[a-z0-9_-]{1,128}$/i.test(parentTurnId) || !title || title.length > TOPIC_TITLE_LIMIT) {
    return Response.json({ error: "A source answer and a topic title are required" }, { status: 400 });
  }

  let connection: AppServerConnection | undefined;
  try {
    const source = await getSessionMeta(parentThreadId);
    if (!source) return Response.json({ error: "Source session not found" }, { status: 404 });
    const cwd = source.meta.cwd;
    if (!cwd || !(await stat(cwd).catch(() => null))?.isDirectory()) {
      return Response.json({ error: "The source working directory is unavailable" }, { status: 409 });
    }

    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]);
    signal.throwIfAborted();
    connection = new AppServerConnection(cwd, signal);
    await connection.initialize();
    const fork = await connection.request("thread/fork", {
      threadId: parentThreadId,
      lastTurnId: parentTurnId,
      excludeTurns: true,
      ephemeral: false,
    }) as { thread?: { id?: string; forkedFromId?: string } };
    const thread = fork.thread;
    if (!isTopicThreadId(thread?.id) || thread.id === parentThreadId ||
      thread.forkedFromId !== parentThreadId) {
      throw new Error("Codex did not return a separate fork of the source session");
    }

    // Older servers can ignore an unknown lastTurnId. Verify the actual child
    // boundary before publishing a link that claims to start at this answer.
    const history = await connection.request("thread/turns/list", {
      threadId: thread.id, limit: 1, sortDirection: "desc", itemsView: "notLoaded",
    }) as { data?: Array<{ id?: string; status?: string }> };
    const last = history.data?.[0];
    if (last?.id !== parentTurnId || last.status !== "completed") {
      throw new Error("Codex could not confirm a fork ending at this completed answer");
    }

    const topic: Topic = {
      threadId: thread.id,
      parentThreadId,
      parentTurnId,
      title,
      createdAt: new Date().toISOString(),
    };
    await saveTopic(topic);
    // The Web UI index is authoritative for topic names. Also name the native
    // chat where supported so it is easy to spot in Codex's regular chat list.
    await connection.request("thread/name/set", { threadId: thread.id, name: title }).catch(() => {});
    return Response.json(topic, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not create the topic";
    return Response.json({ error: message }, { status: 502 });
  } finally {
    connection?.kill();
  }
}
