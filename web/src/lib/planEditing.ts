import { Lexer } from "marked";

export type Edit = { start: number; end: number; value: string };

export function applyEdits(source: string, edits: Edit[]) {
  let result = "";
  let offset = 0;
  for (const { start, end, value } of [...edits].sort((a, b) => a.start - b.start)) {
    if (start < offset || start > end || end > source.length) throw new Error("Invalid source range");
    result += source.slice(offset, start) + value;
    offset = end;
  }
  return result + source.slice(offset);
}

export function sourceNewlines(value: string, source: string) {
  return source.includes("\r\n") ? value.replace(/\r?\n/g, "\r\n") : value;
}

export function escapeHTMLText(text: string) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

// Marked normalizes newlines. Translate its block positions back to original
// offsets and keep separators outside editable blocks. Fall back to one block
// if the lexer transformed the source instead of exposing its exact ranges.
export function markdownBlocks(source: string): Edit[] {
  const normalized = source.replace(/\r\n?/g, "\n");
  const blocks: Edit[] = [];
  let offset = 0;
  let originalOffset = 0;
  function advance(to: number) {
    while (offset < to) {
      if (source[originalOffset] === "\r" && source[originalOffset + 1] === "\n") originalOffset++;
      offset++;
      originalOffset++;
    }
    return originalOffset;
  }
  for (const token of Lexer.lex(normalized)) {
    if (!token.raw.trim()) continue;
    const value = token.raw.replace(/\n+$/, "");
    const start = normalized.indexOf(value, offset);
    if (start === -1) return [{ start: 0, end: source.length, value: normalized }];
    blocks.push({ start: advance(start), end: advance(start + value.length), value });
  }
  return blocks;
}
