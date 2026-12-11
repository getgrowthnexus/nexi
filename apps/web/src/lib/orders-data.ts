import "server-only";
import { getDb, listOrders } from "@nexi/db";

export type OrderRow = Awaited<ReturnType<typeof listOrders>>[number];

/** Every order for the Orders page. */
export async function loadOrders(): Promise<OrderRow[]> {
  return listOrders(getDb());
}
