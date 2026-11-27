import type { NextRequest } from "next/server";
import { chatAfter, latestBrief, liveStatus } from "@/lib/home-data";
import { getSession } from "@/lib/session";

const POLL_MS = 2000;

/**
 * Server-Sent Events for Home: new chat lines, live status, and the brief when it changes.
 * Polls the database; the orchestrator writes, this only reads.
 */
export async function GET(req: NextRequest) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return new Response("unauthorized", { status: 401 });

  let lastChatId = Number(req.nextUrl.searchParams.get("after") ?? 0) || 0;
  let lastBriefAt = req.nextUrl.searchParams.get("briefAt") ?? "";
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: string, data: unknown) => {
        if (!closed) controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      const close = () => {
        if (closed) return;
        closed = true;
        clearInterval(timer);
        try {
          controller.close();
        } catch {
          // already closed by the runtime when the browser went away
        }
      };
      const push = async () => {
        if (closed) return;
        try {
          const lines = await chatAfter(lastChatId);
          if (lines.length) {
            lastChatId = lines[lines.length - 1]!.id;
            send("chat", lines);
          }
          send("status", await liveStatus());
          const brief = await latestBrief();
          if (brief && brief.createdAt !== lastBriefAt) {
            lastBriefAt = brief.createdAt;
            send("brief", brief);
          }
        } catch {
          close();
        }
      };
      const timer = setInterval(push, POLL_MS);
      req.signal.addEventListener("abort", close);
      await push();
    },
  });

  return new Response(stream, {
    headers: { "content-type": "text/event-stream", "cache-control": "no-cache, no-transform", connection: "keep-alive" },
  });
}
