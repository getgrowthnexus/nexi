/**
 * The Nexi team. Every agent is a female persona; Nexi herself leads the team and is the only
 * one the owner talks to directly. Agents writing Roman Urdu use feminine grammar
 * ("main dekh rahi hoon", "maine bhej diya hai").
 */
export type AgentId =
  | "manager"
  | "whatsapp-client"
  | "reply-writer"
  | "guide"
  | "coding"
  | "tester"
  | "youtube"
  | "pc"
  | "doer";

export type AgentProfile = {
  id: AgentId;
  name: string;
  role: string;
  /** First phase in which this agent works. Phase 1 agents are live in the MVP. */
  phase: 1 | 2 | 3 | 4;
  /** Avatar background, as a CSS colour or variable. */
  tone: string;
};

export const TEAM: readonly AgentProfile[] = [
  { id: "manager", name: "Nexi", role: "Team lead", phase: 1, tone: "var(--agent-nexi)" },
  { id: "whatsapp-client", name: "Zen", role: "Client chats", phase: 1, tone: "var(--agent-zen)" },
  { id: "reply-writer", name: "Dona", role: "Writes replies", phase: 1, tone: "var(--agent-dona)" },
  { id: "guide", name: "Betsy", role: "Explains things", phase: 1, tone: "var(--agent-betsy)" },
  { id: "coding", name: "Alice", role: "Code and deploys", phase: 2, tone: "var(--agent-alice)" },
  { id: "tester", name: "Iqra", role: "Checks the work", phase: 2, tone: "var(--agent-iqra)" },
  { id: "youtube", name: "Mahi", role: "YouTube channels", phase: 3, tone: "var(--agent-mahi)" },
  { id: "pc", name: "Laila", role: "Works on your PC", phase: 4, tone: "var(--agent-laila)" },
  { id: "doer", name: "Noor", role: "Everything else", phase: 2, tone: "var(--agent-noor)" },
] as const;

export function agentName(id: string): string {
  return TEAM.find((a) => a.id === id)?.name ?? id;
}
