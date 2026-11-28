import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb, pushSubscriptions } from "@nexi/db";
import { eq } from "drizzle-orm";
import { isPushServiceEndpoint } from "@nexi/shared";
import { getSession } from "@/lib/session";

const Sub = z.object({
  endpoint: z.url().max(1000).refine(isPushServiceEndpoint, "not a browser push service"),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});

/** Saves this device for phone alerts (once per endpoint). */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Sub.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  await getDb()
    .insert(pushSubscriptions)
    .values(parsed.data)
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { keys: parsed.data.keys } });
  return NextResponse.json({ ok: true });
}

/** Stops phone alerts on this device. */
export async function DELETE(req: NextRequest) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = z.object({ endpoint: z.string().max(1000) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  await getDb().delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, parsed.data.endpoint));
  return NextResponse.json({ ok: true });
}
