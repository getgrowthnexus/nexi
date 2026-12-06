import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { putSetting } from "@/lib/home-data";
import { TONES } from "@/lib/settings-data";

const Body = z.object({ tone: z.enum(TONES) });

/** The tone switch in the Nexi chat box: changes only Nexi's tone, not the other settings. */
export async function POST(req: NextRequest) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  await putSetting("nexiTone", parsed.data.tone);
  return NextResponse.json({ ok: true });
}
