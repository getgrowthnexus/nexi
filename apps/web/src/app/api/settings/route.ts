import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { saveSettings, TONES } from "@/lib/settings-data";
import { isValidTimeZone } from "@/lib/timezones";

const Body = z.object({
  timezone: z.string().refine(isValidTimeZone, "unknown timezone"),
  ownerWhatsappChatId: z.string().trim().max(200),
  nexiTone: z.enum(TONES),
  autoReplies: z.boolean(),
  quietHours: z.object({ on: z.boolean(), from: z.number().int().min(0).max(23), to: z.number().int().min(0).max(23) }).optional(),
});

export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  await saveSettings(parsed.data);
  return NextResponse.json({ ok: true });
}
