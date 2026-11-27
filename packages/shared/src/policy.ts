export type ActionKind =
  | "client_reply"
  | "send_file"
  | "payment"
  | "invoice"
  | "delete"
  | "deploy"
  | "youtube_upload"
  | "handoff";

export type ReplyCategory = "simple" | "important";

export type Decision = "auto" | "approval";

/** Owner rule: these always need approval. No setting or flag can change this. */
const ALWAYS_APPROVAL: ReadonlySet<string> = new Set(["payment", "invoice", "send_file", "delete"]);

/** Owner chose to let agents do these on their own. */
const AUTO: ReadonlySet<string> = new Set(["deploy", "youtube_upload", "handoff"]);

export function decide(action: { kind: ActionKind; category?: ReplyCategory }): Decision {
  if (ALWAYS_APPROVAL.has(action.kind)) return "approval";
  if (action.kind === "client_reply") return action.category === "simple" ? "auto" : "approval";
  if (AUTO.has(action.kind)) return "auto";
  return "approval";
}

/**
 * Plain-code safety net on top of the model's "simple" label: any reply that mentions numbers,
 * money, payments, dates, days or links goes to the owner first, whatever the model decided.
 * (Client text can try to talk the model into "simple"; this check cannot be talked into anything.)
 */
const REVIEW_PATTERNS: RegExp[] = [
  /\d/, // prices, percentages, dates, quantities
  /[$€£₹]|\b(rs|pkr|usd|aed|inr|rupees?|dollars?|price|cost|fee|discount|payment|pay|paid|invoice|advance|refund|budget|rate)\b/i,
  /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|pk|net|org|io|app|me)\b/i,
  /\b(today|tomorrow|tonight|aaj|kal|parson|deadline|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december|week|hafte|mahine|month)\b/i,
];

export function needsOwnerReview(text: string): boolean {
  return REVIEW_PATTERNS.some((p) => p.test(text));
}
