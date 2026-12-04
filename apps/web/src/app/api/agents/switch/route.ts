import { NextResponse } from "next/server";
import { z } from "zod";
import { auditLog, getDb } from "@nexi/db";
import { applySwitch, MAX_PAUSE_MINUTES, SWITCH_IDS } from "@nexi/shared";
import { agentSwitches } from "@/lib/agent-switches";
import { putSetting } from "@/lib/home-data";
import { getSession } from "@/lib/session";

const Body = z.union([
  z.object({ target: z.enum([...SWITCH_IDS, "all"]), off: z.literal(true), minutes: z.number().int().min(1).max(MAX_PAUSE_MINUTES).nullable() }),
  z.object({ target: z.enum([...SWITCH_IDS, "all"]), off: z.literal(false) }),
]);

/** Turns one agent (or all of them) off for a while, or back on. Returns the saved switches. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  const b = parsed.data;
  const next = applySwitch(await agentSwitches(), b.target, b.off ? { off: true, minutes: b.minutes } : { off: false }, new Date());
  await putSetting("agentSwitches", next);
  await getDb()
    .insert(auditLog)
    .values({ actor: "owner", action: b.off ? "agent.switched_off" : "agent.switched_on", target: b.target, details: b.off ? { minutes: b.minutes } : {} });
  return NextResponse.json({ switches: next });
}
