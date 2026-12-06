import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type AgentName = "manager" | "whatsapp-client" | "reply-writer" | "guide" | "youtube";

const cache = new Map<AgentName, string>();

/** Owner rule (2026-11-28), for every role. Code also strips any mark that slips through. */
const PLAIN_TEXT_RULE =
  "Formatting: write plain text only. Never use markdown: no asterisks (*), no bold or italics, no # headings, no backticks. For a list, start lines with a dash and a space. Short lines and blank lines are fine.";

/** The role's system prompt, read from roles/<name>.md, plus the plain-text rule. */
export function rolePrompt(agent: AgentName): string {
  let text = cache.get(agent);
  if (!text) {
    const role = readFileSync(fileURLToPath(new URL(`./roles/${agent}.md`, import.meta.url)), "utf8").trimEnd();
    text = `${role}\n\n${PLAIN_TEXT_RULE}\n`;
    cache.set(agent, text);
  }
  return text;
}
