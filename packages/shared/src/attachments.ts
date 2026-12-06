/** Marks where an attached file starts inside an owner chat message (the web chat shows a chip instead). */
export const ATTACH_MARK = "\n\n[Attached file: ";
/** Text files only, so Nexi can read them. */
export const MAX_ATTACH_BYTES = 60_000;

/** The owner's own text and the names of any attached files. */
export function splitAttachments(body: string): { text: string; files: string[] } {
  const parts = body.split(ATTACH_MARK);
  return { text: parts[0]!.trim(), files: parts.slice(1).map((p) => p.slice(0, p.indexOf("]")).trim()) };
}

/** A message with attached files cut down to their names (for chat history, so files go to Nexi once). */
export function withoutAttachments(body: string): string {
  const { text, files } = splitAttachments(body);
  return files.length ? `${text} (attached: ${files.join(", ")})` : body;
}

/** Adds files to a message in the shape splitAttachments reads. */
export function withAttachments(text: string, files: { name: string; content: string }[]): string {
  return text.trim() + files.map((f) => `${ATTACH_MARK}${f.name.replace(/\]/g, ")")}]\n${f.content}`).join("");
}
