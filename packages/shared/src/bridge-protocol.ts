import { z } from "zod";

/** Messages between the PC bridge and the VPS orchestrator. Anything else is rejected. */

export const WaMessage = z.object({
  id: z.string().min(1),
  chatId: z.string().min(1),
  from: z.string(),
  text: z.string(),
  at: z.string(),
});
export type WaMessage = z.infer<typeof WaMessage>;

export const CodeProjectRef = z.object({
  kind: z.enum(["repo", "pc_git", "pc_folder"]),
  repo: z.string().optional(),
  pcPath: z.string().optional(),
  liveUrl: z.string().optional(),
  deployTarget: z.enum(["vercel", "netlify", "vps", "none"]),
  deployProjectId: z.string().optional(),
});

/** VPS → PC: run one coding task. Credentials are for the bridge's own git/API calls, never for the agents. */
export const CodeRun = z.object({
  type: z.literal("code.run"),
  taskId: z.number().int(),
  project: CodeProjectRef,
  summary: z.string().min(1),
  credentials: z.object({
    github: z.object({ token: z.string().min(1), login: z.string() }).optional(),
    deploy: z.object({ kind: z.enum(["vercel", "netlify"]), token: z.string().min(1) }).optional(),
  }),
});
export type CodeRun = z.infer<typeof CodeRun>;

export const CodeCancel = z.object({ type: z.literal("code.cancel"), taskId: z.number().int() });
export type CodeCancel = z.infer<typeof CodeCancel>;

export const CodeProgress = z.object({
  type: z.literal("code.progress"),
  taskId: z.number().int(),
  agent: z.enum(["alice", "iqra", "bridge"]),
  text: z.string().max(500),
});
export type CodeProgress = z.infer<typeof CodeProgress>;

export const CodeResult = z.object({
  type: z.literal("code.result"),
  taskId: z.number().int(),
  status: z.enum(["done", "done_with_problem", "failed", "needs_ok", "limit", "busy"]),
  summary: z.string(),
  branch: z.string().optional(),
  prUrl: z.string().optional(),
  liveUrl: z.string().optional(),
  backupPath: z.string().optional(),
  attempts: z.number().int(),
  resetAt: z.string().optional(),
  error: z.string().optional(),
});
export type CodeResult = z.infer<typeof CodeResult>;

export const BridgeToVps = z.discriminatedUnion("type", [
  z.object({ type: z.literal("hello"), token: z.string() }),
  z.object({ type: z.literal("wa.incoming"), messages: z.array(WaMessage) }),
  z.object({
    type: z.literal("result"),
    requestId: z.string(),
    ok: z.boolean(),
    data: z.unknown().optional(),
    error: z.string().optional(),
  }),
  CodeProgress,
  CodeResult,
]);
export type BridgeToVps = z.infer<typeof BridgeToVps>;

export const VpsToBridge = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("wa.send"),
    requestId: z.string().min(1),
    chatId: z.string().min(1),
    text: z.string().min(1),
    /** Same key = same message: the bridge sends it once and repeats the first result after that. */
    key: z.string().min(1).max(200).optional(),
  }),
  z.object({ type: z.literal("ping") }),
  CodeRun,
  CodeCancel,
]);
export type VpsToBridge = z.infer<typeof VpsToBridge>;

/** A VPS→bridge request before the server assigns its requestId. */
export type BridgeRequest = { type: "wa.send"; chatId: string; text: string; key?: string };
export type BridgeResult = { ok: boolean; data?: unknown; error?: string };
