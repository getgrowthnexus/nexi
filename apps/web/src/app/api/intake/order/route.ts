import { NextResponse, type NextRequest } from "next/server";
import { IntakeSchema, createOrderFromIntake, getDb } from "@nexi/db";
import { intakeAuthorized } from "@/lib/intake-auth";

/**
 * getgrowthnexus.com's server posts each contact or order form here. It is not a browser endpoint:
 * the shared secret NEXI_INTAKE_SECRET must stay on the website's server, never in page code.
 */
export async function POST(req: NextRequest) {
  if (!intakeAuthorized(req.headers.get("authorization"), process.env.NEXI_INTAKE_SECRET)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const parsed = IntakeSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request", issues: parsed.error.issues.map((i) => i.message) }, { status: 400 });
  const r = await createOrderFromIntake(getDb(), parsed.data);
  return NextResponse.json({ orderId: r.id, created: r.created }, { status: r.created ? 201 : 200 });
}
