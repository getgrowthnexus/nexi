import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type AgentName = "manager" | "whatsapp-client" | "reply-writer" | "guide";

const cache = new Map<AgentName, string>();

/** The role's system prompt, read from roles/<name>.md. */
export function rolePrompt(agent: AgentName): string {
  let text = cache.get(agent);
  if (!text) {
    text = readFileSync(fileURLToPath(new URL(`./roles/${agent}.md`, import.meta.url)), "utf8");
    cache.set(agent, text);
  }
  return text;
}
