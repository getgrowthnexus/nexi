import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { ORDER_STAGES, getDb, linkOrderClient, setOrderStage } from "@nexi/db";
import { getSession } from "@/lib/session";

const Body = z.union([z.object({ stage: z.enum(ORDER_STAGES) }), z.object({ clientId: z.number().int().positive().nullable() })]);

/** Moves an order on the board, or ties it to a client. Both stay inside Nexi; nothing is sent to anyone. */
export async function PATCH(req: NextRequest, ctx: RouteContext<"/api/orders/[id]">) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || !parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const db = getDb();
  const r = "stage" in parsed.data ? await setOrderStage(db, id, parsed.data.stage) : await linkOrderClient(db, id, parsed.data.clientId);
  if (r === "not_found") return NextResponse.json({ error: "not found" }, { status: 404 });
  if (r === "no_client") return NextResponse.json({ error: "no such client" }, { status: 400 });
  return NextResponse.json({ ok: true });
}
