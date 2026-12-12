/** Audit-log rows turned into one plain sentence each, for the Activity page. */
export type ActivityRow = { id: number; actor: string; action: string; target: string | null; details: Record<string, unknown> | null; at: string };
export type ActivityGroup = "clients" | "coding" | "you" | "agents";
export type ActivityIcon = "message" | "pen" | "send" | "eye" | "card" | "check" | "x" | "code" | "alert" | "power" | "folder" | "key" | "money" | "spark";
export type ActivityLine = { text: string; group: ActivityGroup; icon: ActivityIcon; tone: "calm" | "good" | "bad" };
/** Names looked up for targets: message id, approval id and task id to who or what. */
export type ActivityNames = { message?: Record<string, string>; approval?: Record<string, string>; task?: Record<string, string> };

const AGENT_NAMES: Record<string, string> = {
  manager: "Nexi",
  "whatsapp-client": "Zen",
  "reply-writer": "Dona",
  guide: "Betsy",
  coding: "Alice",
  tester: "Iqra",
  zen: "Zen",
  dona: "Dona",
  alice: "Alice",
  brief: "the daily brief",
  youtube: "Mahi",
  all: "every agent",
};

function duration(minutes: unknown): string {
  if (typeof minutes !== "number") return "until you turn it on";
  if (minutes % 1440 === 0) return `for ${minutes / 1440} ${minutes === 1440 ? "day" : "days"}`;
  if (minutes % 60 === 0) return `for ${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`;
  return `for ${minutes} minutes`;
}

export function describeActivity(r: ActivityRow, names: ActivityNames): ActivityLine | null {
  const t = r.target ?? "";
  const client = names.message?.[t] ?? "a client";
  const card = names.approval?.[t] ?? `card ${t}`;
  const task = names.task?.[t] ? `“${names.task[t]}”` : `task ${t}`;
  const who = r.actor === "owner" ? "You" : (AGENT_NAMES[r.actor] ?? r.actor);
  const line = (text: string, group: ActivityGroup, icon: ActivityIcon, tone: ActivityLine["tone"] = "calm"): ActivityLine => ({ text, group, icon, tone });

  switch (r.action) {
    case "agent.ok":
      return null; // every agent run: too many to be useful
    case "whatsapp.received":
      return line(`${client} sent a message`, "clients", "message");
    case "whatsapp.analyzed":
      return line(`Zen read ${client}'s message`, "clients", "eye");
    case "whatsapp.reply_drafted":
      return line(`Dona drafted a reply for ${client}`, "clients", "pen");
    case "whatsapp.sent":
      return r.details?.auto ? line(`A reply to ${client} went out by itself`, "clients", "send", "good") : line(`A reply to ${client} was sent`, "clients", "send", "good");
    case "whatsapp.not_read":
      return line(`${client}'s message was saved, Zen is off`, "clients", "power");
    case "whatsapp.not_drafted":
      return line(`No draft for ${client} (${r.details?.reason === "dona_off" ? "Dona is off" : "automation paused for this client"})`, "clients", "power");
    case "whatsapp.superseded":
      return null; // one reply covers a burst; the newer message tells the story
    case "whatsapp.gave_up":
      return line(`Nexi handed ${client}'s message to you`, "clients", "alert", "bad");
    case "order.received":
      return line(`A new ${r.details?.kind === "order" ? "order" : "enquiry"} came in from the website`, "clients", "message");
    case "order.welcome_drafted":
      return line("Nexi drafted a WhatsApp welcome for a website lead", "clients", "pen");
    case "order.welcome_sent":
      return line("A WhatsApp welcome went to a website lead", "clients", "send", "good");
    case "whatsapp.owner_answered":
      return line(`You answered ${client} yourself`, "you", "check", "good");
    case "approval.created":
      return line(`New card for you: ${card}`, "clients", "card");
    case "approval.approved":
      return line(`You approved the card for ${card}`, "you", "check", "good");
    case "approval.rejected":
      return line(`You rejected the card for ${card}`, "you", "x");
    case "approval.undone":
      return line(`You took back the card for ${card} with Undo`, "you", "x");
    case "approval.snoozed":
      return line(`You put the card for ${card} off for later`, "you", "card");
    case "approval.woken":
      return line(`You brought back the card for ${card}`, "you", "card");
    case "approval.retried":
      return line(`You retried the card for ${card}`, "you", "check");
    case "approval.execute_failed":
      return line(`The card for ${card} could not be carried out`, "clients", "alert", "bad");
    case "coding.task_created":
      return line(`New coding task ${task}`, "coding", "code");
    case "coding.dispatched":
    case "coding.started":
      return line(`Alice started ${task}`, "coding", "code");
    case "coding.done":
      return line(`Alice finished ${task}`, "coding", "check", "good");
    case "coding.done_with_problem":
      return line(`Alice finished ${task}, Iqra still found problems`, "coding", "alert", "bad");
    case "coding.failed":
      return line(`Alice could not finish ${task}`, "coding", "alert", "bad");
    case "coding.cancel":
      return line(`You cancelled ${task}`, "you", "x");
    case "coding.retry":
      return line(`You retried ${task}`, "you", "code");
    case "code_project.learned":
      return line(`Nexi saved a new project`, "coding", "folder");
    case "code_project.edited":
      return line(`You edited a project`, "you", "folder");
    case "code_project.removed":
      return line(`You removed a project`, "you", "folder");
    case "integration.added":
      return line(`You connected an account`, "you", "key");
    case "integration.removed":
      return line(`You removed an account`, "you", "key");
    case "agent.switched_off":
      return line(`You turned ${AGENT_NAMES[t] ?? t} off ${duration(r.details?.minutes)}`, "you", "power");
    case "agent.switched_on":
      return line(`You turned ${AGENT_NAMES[t] ?? t} back on`, "you", "power", "good");
    case "agent.error":
      return line(`${who} hit an error`, "agents", "alert", "bad");
    case "agent.paused":
      return line(`${who} reached the usage limit and is resting`, "agents", "alert", "bad");
    case "youtube.ideas_ready":
      return line(`Mahi found ${String(r.details?.count ?? "new")} video ideas for ${String(r.details?.channel ?? "a channel")}`, "agents", "spark", "good");
    case "youtube.script_ready":
      return line(`Mahi finished the script “${String(r.details?.title ?? "")}”`, "agents", "pen", "good");
    case "youtube.failed":
      return line(`Mahi could not finish a ${r.details?.kind === "script" ? "script" : "list of ideas"}`, "agents", "alert", "bad");
    case "youtube.connected":
      return line(`You connected YouTube (${String(r.details?.channels ?? "")})`, "you", "key", "good");
    case "youtube.comments_drafted":
      return line(`Mahi drafted ${String(r.details?.drafted ?? "")} comment replies for ${String(r.details?.channel ?? "a channel")}`, "agents", "pen");
    case "youtube.comment_replied":
      return line(`A YouTube comment reply was posted`, "agents", "send", "good");
    case "youtube.requested":
      return line(
        r.details?.kind === "script" ? `Nexi asked Mahi for the script “${String(r.details?.title ?? "")}”` : `Nexi asked Mahi for video ideas for ${String(r.details?.channel ?? "a channel")}`,
        "agents",
        "spark",
      );
    case "youtube.channel_added":
      return line(`You added the channel ${String(r.details?.name ?? "")} to Studio`, "you", "folder");
    case "client.monitor_only_on":
      return line(`You set a client to monitor only`, "you", "eye");
    case "client.monitor_only_off":
      return line(`You turned drafts back on for a client`, "you", "pen");
    case "client.snoozed":
      return line(`You snoozed a client`, "you", "power");
    case "client.snooze_ended":
      return line(`You ended a client's snooze`, "you", "power", "good");
    case "client.approvals_rejected":
      return line(`You rejected ${String(r.details?.count ?? "")} cards for one client`.replace("  ", " "), "you", "x");
  }
  if (r.action.startsWith("invoice.")) return line(`Invoice marked ${r.action.slice(8)}`, "you", "money");
  return line(`${who}: ${r.action.replace(/[._]/g, " ")}`, r.actor === "owner" ? "you" : "agents", "spark");
}

/** Newest day first, items keep their order; days are YYYY-MM-DD in the owner's timezone. */
export function groupByDay<T extends { at: string }>(items: T[], tz: string): { day: string; items: T[] }[] {
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" });
  const days: { day: string; items: T[] }[] = [];
  for (const it of items) {
    const day = fmt.format(new Date(it.at));
    const last = days.at(-1);
    if (last?.day === day) last.items.push(it);
    else days.push({ day, items: [it] });
  }
  return days;
}
