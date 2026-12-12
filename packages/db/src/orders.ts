import { asc, desc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "./client";
import { auditLog } from "./schema/agents";
import { approvals } from "./schema/approvals";
import { clients } from "./schema/crm";
import { ORDER_STAGES, orders } from "./schema/orders";

export type OrderStage = (typeof ORDER_STAGES)[number];

const trimmed = (max: number) => z.string().trim().min(1).max(max);

/** What getgrowthnexus.com sends when someone fills the contact or order form. */
export const IntakeSchema = z
  .object({
    name: trimmed(200),
    email: z.string().trim().email().max(320).optional(),
    phone: z.string().trim().regex(/^\+?[0-9 ()-]{6,24}$/).optional(),
    message: z.string().trim().max(5000).optional(),
    service: trimmed(200).optional(),
    budget: z.coerce.number().nonnegative().max(1_000_000).optional(),
    currency: z.string().trim().regex(/^[A-Z]{3}$/).optional(),
    kind: z.enum(["lead", "order"]).default("lead"),
    ref: trimmed(200).optional(),
  })
  .refine((v) => v.email || v.phone, { message: "email or phone is required" });

export type Intake = z.infer<typeof IntakeSchema>;

/**
 * Saves a website submission as a new order at stage "inquiry". A submission whose ref was already
 * saved returns the existing order, so the website can safely retry.
 */
export async function createOrderFromIntake(db: Db, input: Intake): Promise<{ id: number; created: boolean }> {
  if (input.ref) {
    const [found] = await db.select({ id: orders.id }).from(orders).where(eq(orders.externalRef, input.ref));
    if (found) return { id: found.id, created: false };
  }
  const title = input.service ? `${input.service} for ${input.name}` : `${input.kind === "order" ? "Order" : "Enquiry"} from ${input.name}`;
  const inserted = await db
    .insert(orders)
    .values({
      title: title.slice(0, 300),
      stage: "inquiry",
      source: "website",
      contactName: input.name,
      contactEmail: input.email ?? null,
      contactPhone: input.phone ?? null,
      message: input.message ?? null,
      service: input.service ?? null,
      price: input.budget !== undefined ? input.budget.toFixed(2) : null,
      currency: input.currency ?? "USD",
      externalRef: input.ref ?? null,
    })
    .onConflictDoNothing({ target: orders.externalRef })
    .returning({ id: orders.id });
  if (!inserted.length && input.ref) {
    // Two copies of the same submission raced; the other one won.
    const [found] = await db.select({ id: orders.id }).from(orders).where(eq(orders.externalRef, input.ref));
    return { id: found!.id, created: false };
  }
  const id = inserted[0]!.id;
  await db.insert(auditLog).values({ actor: "website", action: "order.received", target: String(id), details: { kind: input.kind } });
  await draftLeadWelcome(db, id, input);
  return { id, created: true };
}

/**
 * The WhatsApp chat id for a phone number typed on the website, or null when the number does not
 * carry its country code (a local "0300..." number could be any country, so nothing is guessed).
 */
export function leadWhatsAppChat(phone: string | null | undefined): string | null {
  if (!phone) return null;
  // "+44 (0)20 ..." style: the "(0)" is only dialled inside the country.
  const v = phone.trim().replace(/\(0\)/g, "");
  let digits = v.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (!v.startsWith("+") && (digits.startsWith("0") || digits.length < 11)) return null;
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) return null;
  return `${digits}@s.whatsapp.net`;
}

/** The first WhatsApp message to a new website lead, in the owner's voice. The owner can edit it on the card. */
export function leadWelcomeText(name: string, service?: string | null): string {
  const first = name.trim().split(/\s+/)[0] || name.trim();
  const about = service ? ` about ${service}` : "";
  return `Hi ${first}, thank you for contacting Growth Nexus${about}. I have your request and will get back to you shortly with the next steps. If you have any details or examples to share, you can send them here.`;
}

/**
 * A new website lead with a WhatsApp-ready number gets a welcome draft as an approval card
 * (kind lead_welcome). Nothing is sent until the owner approves it on Home.
 */
async function draftLeadWelcome(db: Db, orderId: number, input: Intake) {
  const chatId = leadWhatsAppChat(input.phone);
  if (!chatId) return;
  const text = leadWelcomeText(input.name, input.service);
  await db.insert(approvals).values({
    kind: "lead_welcome",
    payload: { orderId, chatId, text, author: input.name },
    preview: text,
    reason: input.service ? `New website enquiry for ${input.service}. Approve to send this welcome on WhatsApp.` : "New website enquiry. Approve to send this welcome on WhatsApp.",
  });
  await db.insert(auditLog).values({ actor: "website", action: "order.welcome_drafted", target: String(orderId), details: {} });
}

/** Moves an order to another stage on the board. */
export async function setOrderStage(db: Db, id: number, stage: OrderStage, now = new Date()): Promise<"ok" | "not_found"> {
  const rows = await db.update(orders).set({ stage, updatedAt: now }).where(eq(orders.id, id)).returning({ id: orders.id });
  if (!rows.length) return "not_found";
  await db.insert(auditLog).values({ actor: "owner", action: "order.stage", target: String(id), details: { stage } });
  return "ok";
}

/** Ties an order to a client, or unties it with null. */
export async function linkOrderClient(db: Db, id: number, clientId: number | null, now = new Date()): Promise<"ok" | "not_found" | "no_client"> {
  if (clientId !== null) {
    const [c] = await db.select({ id: clients.id }).from(clients).where(eq(clients.id, clientId));
    if (!c) return "no_client";
  }
  const rows = await db.update(orders).set({ clientId, updatedAt: now }).where(eq(orders.id, id)).returning({ id: orders.id });
  if (!rows.length) return "not_found";
  await db.insert(auditLog).values({ actor: "owner", action: "order.client", target: String(id), details: { clientId } });
  return "ok";
}

/** Every order with its client's name, newest first inside each stage. */
export async function listOrders(db: Db) {
  return db
    .select({
      id: orders.id,
      title: orders.title,
      stage: orders.stage,
      source: orders.source,
      contactName: orders.contactName,
      contactEmail: orders.contactEmail,
      contactPhone: orders.contactPhone,
      message: orders.message,
      service: orders.service,
      price: orders.price,
      currency: orders.currency,
      dueAt: orders.dueAt,
      createdAt: orders.createdAt,
      clientId: orders.clientId,
      clientName: clients.name,
    })
    .from(orders)
    .leftJoin(clients, eq(orders.clientId, clients.id))
    .orderBy(asc(orders.stage), desc(orders.createdAt));
}
