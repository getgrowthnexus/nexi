import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { TEAM, type AgentId } from "@nexi/shared";
import { putSetting } from "@/lib/home-data";
import { getSession } from "@/lib/session";

const agentIds = TEAM.map((a) => a.id) as [AgentId, ...AgentId[]];

const Body = z.object({
  agentVoices: z.partialRecord(z.enum(agentIds), z.string().min(1).max(100)),
  quality: z.enum(["standard", "premium"]),
  cap: z.number().int().min(0).max(5_000_000),
  autoRead: z.boolean(),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.strict().safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { agentVoices, quality, cap, autoRead } = parsed.data;
  await putSetting("agentVoices", agentVoices);
  await putSetting("voiceQuality", quality);
  await putSetting("voiceMonthlyCharCap", cap);
  await putSetting("voiceAutoRead", autoRead);
  return NextResponse.json({ ok: true });
}
