import "server-only";
import { approvals, clients, getDb, messages } from "@nexi/db";
import { desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { ApprovalView } from "@/components/approval-card";
import type { NeedsOwnerView } from "@/components/needs-owner-card";

export async function pendingApprovals(): Promise<ApprovalView[]> {
  const rows = await getDb()
    .select({
      id: approvals.id,
      kind: approvals.kind,
      reason: approvals.reason,
      preview: approvals.preview,
      createdAt: approvals.createdAt,
      // YouTube comment cards have no client: show the viewer's name.
      clientName: sql<string | null>`coalesce(${clients.name}, ${approvals.payload}->>'author')`,
      status: approvals.status,
      lastError: approvals.lastError,
      snoozedUntil: approvals.snoozedUntil,
    })
    .from(approvals)
    .leftJoin(
      clients,
      eq(clients.id, sql`(${approvals.payload}->>'clientId')::int`),
    )
    .where(inArray(approvals.status, ["pending", "failed"]))
    .orderBy(desc(approvals.createdAt));
  return rows.map((r) => ({
    ...r,
    status: r.status as "pending" | "failed",
    createdAt: r.createdAt.toISOString(),
    snoozedUntil: r.snoozedUntil?.toISOString() ?? null,
  }));
}

/** Client messages Nexi gave up on: the owner answers them by hand, then clears them. */
export async function needsOwner(): Promise<NeedsOwnerView[]> {
  const rows = await getDb()
    .select({
      id: messages.id,
      body: messages.body,
      receivedAt: messages.receivedAt,
      clientName: clients.name,
    })
    .from(messages)
    .leftJoin(clients, eq(clients.id, messages.clientId))
    .where(isNotNull(messages.needsOwnerSince))
    .orderBy(desc(messages.receivedAt));
  return rows.map((r) => ({ ...r, receivedAt: r.receivedAt.toISOString() }));
}
