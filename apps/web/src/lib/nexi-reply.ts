import { toPlainText } from "@nexi/shared";

export type ReplyBlock =
  | { type: "text"; text: string }
  | { type: "list"; title: string | null; items: string[]; decision: boolean };

const BULLET = /^\s*-\s+/;
/** Nexi's heading for things only the owner can decide ("Aap ka decision chahiye"). */
const DECISION = /decision|faisla|aap ka jawab/i;

/**
 * Nexi answers in plain text: paragraphs, and short lists under a one-line title. This turns that
 * text into blocks the chat can lay out (the decision list gets its own highlighted card).
 */
export function parseNexiReply(raw: string): ReplyBlock[] {
  const blocks: ReplyBlock[] = [];
  for (const chunk of toPlainText(raw).split(/\n\s*\n/)) {
    const lines = chunk.split("\n").filter((l) => l.trim());
    if (!lines.length) continue;
    const firstBullet = lines.findIndex((l) => BULLET.test(l));
    // A list: bullets from the first or second line (a one-line title above them).
    if (firstBullet === 0 || firstBullet === 1) {
      const title = firstBullet === 1 ? lines[0]!.trim() : null;
      const items: string[] = [];
      for (const line of lines.slice(firstBullet)) {
        if (BULLET.test(line)) items.push(line.replace(BULLET, "").trim());
        else if (items.length) items[items.length - 1] += ` ${line.trim()}`;
      }
      blocks.push({ type: "list", title, items, decision: !!title && DECISION.test(title) });
    } else {
      blocks.push({ type: "text", text: lines.map((l) => l.trim()).join("\n") });
    }
  }
  return blocks;
}
