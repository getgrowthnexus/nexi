import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, MAX_SNOOZE_MINUTES, setMonitorOnly, setSnooze } from "@nexi/db";
import { getSession } from "@/lib/session";

const Body = z.union([
  z.object({ monitorOnly: z.boolean() }),
  z.object({ snoozeMinutes: z.number().int().min(1).max(MAX_SNOOZE_MINUTES).nullable() }),
]);

/** Per-client automation switches: monitor only, and a snooze that ends by itself. */
export async function POST(req: NextRequest, ctx: RouteContext<"/api/clients/[id]/controls">) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const id = Number((await ctx.params).id);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const db = getDb();
  const result = "monitorOnly" in parsed.data ? await setMonitorOnly(db, id, parsed.data.monitorOnly) : await setSnooze(db, id, parsed.data.snoozeMinutes);
  if (result === "not_found") return NextResponse.json({ error: "not found" }, { status: 404 });
  if (result === "bad_duration") return NextResponse.json({ error: "bad request" }, { status: 400 });
  return NextResponse.json({ ok: true });
}
