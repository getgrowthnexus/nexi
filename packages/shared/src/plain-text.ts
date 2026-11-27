/**
 * Owner rule (2026-11-28): agent text never shows "*" or other markdown marks, on the dashboard, in
 * voices or on WhatsApp. The prompts ask for plain text; this is the code-level guarantee.
 */
export function toPlainText(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      line
        .replace(/^(\s*)[*•]\s+/, "$1- ") // "* item" / "• item" bullets
        .replace(/^\s*#{1,6}\s+/, "") // "## Heading"
        .replace(/^\s*([*_-])\1{2,}\s*$/, "") // "***" / "---" rules
        .replace(/(\*\*|__)(.+?)\1/g, "$2") // **bold** / __bold__
        .replace(/(^|[^\w*])\*(?!\s)([^*\n]+?)\*(?!\w)/g, "$1$2") // *italic*
        .replace(/(^|[^\w])_(?!\s)([^_\n]+?)_(?!\w)/g, "$1$2") // _italic_
        .replace(/`+/g, "") // `code`
        .replace(/\s\*\s/g, " x ") // "5 * 3"
        .replace(/\*/g, ""), // anything left
    )
    .join("\n");
}
