import "server-only";
import { approvals, clients, getDb } from "@nexi/db";
import { desc, eq, inArray, sql } from "drizzle-orm";
import type { ApprovalView } from "@/components/approval-card";

export async function pendingApprovals(): Promise<ApprovalView[]> {
  const rows = await getDb()
    .select({
      id: approvals.id,
      kind: approvals.kind,
      reason: approvals.reason,
      preview: approvals.preview,
      createdAt: approvals.createdAt,
      clientName: clients.name,
      status: approvals.status,
      lastError: approvals.lastError,
    })
    .from(approvals)
    .leftJoin(clients, eq(clients.id, sql`(${approvals.payload}->>'clientId')::int`))
    .where(inArray(approvals.status, ["pending", "failed"]))
    .orderBy(desc(approvals.createdAt));
  return rows.map((r) => ({ ...r, status: r.status as "pending" | "failed", createdAt: r.createdAt.toISOString() }));
}
