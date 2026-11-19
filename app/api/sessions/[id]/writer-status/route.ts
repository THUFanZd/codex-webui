import { sessionWriterStatus } from "@/lib/codex/session-writer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id } = await params;
  return Response.json(
    { status: await sessionWriterStatus(id) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
