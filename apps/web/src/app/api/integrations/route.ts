import { NextResponse } from "next/server";
import { z } from "zod";
import { auditLog, encrypt, getDb, integrations, SecretKeyMissingError } from "@nexi/db";
import { getSession } from "@/lib/session";
import { INTEGRATION_KINDS, listIntegrations, verifyToken } from "@/lib/integrations";

const Add = z.object({
  kind: z.enum(INTEGRATION_KINDS),
  label: z.string().trim().min(1).max(60),
  token: z.string().trim().min(10).max(400),
});

export async function GET() {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ accounts: await listIntegrations() });
}

/** Adds a GitHub, Vercel or Netlify account. The token is checked with the provider, then stored encrypted. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session?.twoFactorVerified) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Add.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const { kind, label, token } = parsed.data;

  let login: string | null;
  try {
    login = await verifyToken(kind, token);
  } catch {
    return NextResponse.json({ error: "provider_unreachable" }, { status: 502 });
  }
  if (login === null) return NextResponse.json({ error: "token_rejected" }, { status: 400 });

  let secretEnc: string;
  try {
    secretEnc = encrypt(token);
  } catch (err) {
    if (err instanceof SecretKeyMissingError) return NextResponse.json({ error: "encryption_key_missing" }, { status: 503 });
    throw err;
  }
  const db = getDb();
  const [row] = await db.insert(integrations).values({ kind, label, login, secretEnc, last4: token.slice(-4) }).returning({ id: integrations.id });
  await db.insert(auditLog).values({ actor: "owner", action: "integration.added", target: String(row!.id), details: { kind, label, login } });
  return NextResponse.json({ id: row!.id });
}
