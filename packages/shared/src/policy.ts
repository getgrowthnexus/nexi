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
