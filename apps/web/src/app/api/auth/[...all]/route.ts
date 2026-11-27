import { createHash, timingSafeEqual } from "node:crypto";
import { toNextJsHandler } from "better-auth/next-js";
import { NextResponse } from "next/server";
import { getAuth } from "@/lib/auth";

const handlers = toNextJsHandler((req: Request) => getAuth().handler(req));

function sameSecret(a: string, b: string) {
  return timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());
}

export const GET = handlers.GET;

/**
 * With NEXI_SETUP_TOKEN set (production), creating the owner account needs that code, so nobody
 * who finds the new site before the owner can claim it.
 */
export async function POST(req: Request) {
  const required = process.env.NEXI_SETUP_TOKEN;
  if (required && new URL(req.url).pathname.endsWith("/sign-up/email")) {
    const given = req.headers.get("x-nexi-setup-token") ?? "";
    if (!given || !sameSecret(given, required)) {
      return NextResponse.json({ message: "A valid setup code is required" }, { status: 403 });
    }
  }
  return handlers.POST(req);
}
