import { decodeHTMLAttribute } from "entities";
import { closesFence, fenceMarker, type FenceMarker } from "./fences";
import { Lexer, Tokenizer, Marked, Renderer, type Tokens } from "marked";

const escapeHTML = (raw: string) =>
  raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const escapeRawHTMLText = (raw: string) => escapeHTML(raw).replace(/=/g, "&#61;");

const allowedHrefProtocols = new Set(["http:", "https:", "mailto:"]);

const markdown = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    html({ text }: Tokens.HTML | Tokens.Tag) {
      return escapeRawHTMLText(text);
    },
    link({ href, title, tokens }: Tokens.Link) {
      const label = this.parser.parseInline(tokens);
      const normalizedHref = decodeHTMLAttribute(href).trim();
      if (!safeHref(normalizedHref)) {
        return label;
      }
      const titleAttribute = title ? ` title="${escapeHTML(title)}"` : "";
      const external = /^https?:/i.test(normalizedHref) ? ' target="_blank" rel="noopener noreferrer"' : "";
      return `<a href="${escapeHTML(normalizedHref)}"${titleAttribute}${external}>${label}</a>`;
    },
    image({ text }: Tokens.Image) {
      return escapeHTML(text);
    },
    table(token: Tokens.Table) {
      const table = Renderer.prototype.table.call(this, token);
      return `<div class="markdown-table-scroll" role="region" aria-label="Table" tabindex="0">${table}</div>\n`;
    },
  },
});

// Editor previews use native block structure; review rows keep source lines.
export function renderMarkdownArticle(source: string): string {
  return markdown.parse(source, { async: false });
}

function renderInlineMarkdown(raw: string): string {
  return markdown.parseInline(raw, { async: false });
}

function headingMarkup(level: number, content: string): LineRender {
  return {
    kind: "heading",
    level,
    html: `<h${level}>${renderInlineMarkdown(content)}</h${level}>`,
  };
}

function safeHref(href: string): boolean {
  const trimmed = href.trim();
  if (trimmed === "") {
    return false;
  }
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) {
    return false;
  }
  if (trimmed.startsWith("//")) {
    return false;
  }
  try {
    const url = new URL(trimmed, "http://planmaxx.local");
    if (url.origin === "http://planmaxx.local" && !/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      return true;
    }
    return allowedHrefProtocols.has(url.protocol);
  } catch {
    return false;
  }
}

// Plan is rendered line-by-line so the gutter stays aligned with source. We
// keep this rendering "inline-ish": headings, list markers, code-fence rows
// all get visual treatment but each source line remains its own row, which
// keeps the comment anchor mapping correct.
export interface LineRender {
  kind: "blank" | "heading" | "list" | "code" | "hr" | "quote" | "table-header" | "table-divider" | "table-row" | "text";
  level?: number; // for heading
  indent?: number; // for list
  sourceIndent?: number; // visual-only HTML source indentation
  marker?: string; // for list (e.g., "-", "1.")
  tableStart?: number;
  codeStart?: number;
  codeLanguage?: string;
  codeText?: string;
  html: string; // inner HTML for content area
}

export function renderPlanLines(plan: string): LineRender[] {
  const lines = plan.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === "") {
    lines.pop();
  }
  const source = lines.join("\n") + "\n";
  let sourceOffset = 0;
  let fence: { marker: FenceMarker; start: number; opening: LineRender; body: string[] } | null = null;
  const rendered: LineRender[] = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index];
    const lineOffset = sourceOffset;
    sourceOffset += line.length + 1;
    const candidate = fenceMarker(line);
    if (fence) {
      rendered.push({ kind: "code", codeStart: fence.start, html: escapeHTML(line) });
      if (closesFence(fence.marker, candidate)) {
        fence.opening.codeText = fence.body.join("\n");
        fence = null;
      } else {
        fence.body.push(line);
      }
      continue;
    }
    if (candidate) {
      const opening: LineRender = {
        kind: "code",
        codeStart: index + 1,
        codeLanguage: candidate.info.split(/\s+/, 1)[0] || "Plain text",
        html: escapeHTML(line),
      };
      fence = { marker: candidate, start: index + 1, opening, body: [] };
      rendered.push(opening);
      continue;
    }
    if (line.trim() === "") {
      rendered.push({ kind: "blank", html: "" } satisfies LineRender);
      continue;
    }
    const table = tableAt(lines, index, source, lineOffset);
    if (table) {
      for (const row of table.lines) rendered.push(row);
      for (let row = 1; row < table.consumed; row++) sourceOffset += lines[index + row].length + 1;
      index += table.consumed - 1;
      continue;
    }
    const heading = /^ {0,3}(#{1,6})(?:[ \t]+|$)(.*)$/.exec(line);
    if (heading) {
      rendered.push(headingMarkup(heading[1].length, heading[2].replace(/(?:^|[ \t]+)#+[ \t]*$/, "")));
      continue;
    }
    const next = lines[index + 1];
    if (next && /^ {0,3}(?:=+|-+)[ \t]*$/.test(next)) {
      const [token] = markdown.lexer(line + "\n" + next);
      if (token?.type === "heading" && token.raw.includes("\n")) {
        const { depth, text } = token as Tokens.Heading;
        rendered.push(headingMarkup(depth, text), { kind: "blank", html: "" });
        sourceOffset += next.length + 1;
        index++;
        continue;
      }
    }
    if (/^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) {
      rendered.push({ kind: "hr", html: '<hr class="markdown-rule">' });
      continue;
    }
    const quote = /^ {0,3}>[ \t]?(.*)$/.exec(line);
    if (quote) {
      const inner = renderInlineMarkdown(quote[1]);
      rendered.push({ kind: "quote", html: `<blockquote>${inner}</blockquote>` });
      continue;
    }
    const listMatch = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (listMatch) {
      const indent = listMatch[1].length;
      const marker = listMatch[2];
      const task = /^(\[[ xX]\])(?=\s|$)/.exec(listMatch[3]);
      const rest = task
        ? `<span class="plan-task-marker" role="img" aria-label="${task[1] === "[ ]" ? "Incomplete task" : "Completed task"}" data-checked="${task[1] !== "[ ]"}">${task[1]}</span>${renderInlineMarkdown(listMatch[3].slice(task[1].length))}`
        : renderInlineMarkdown(listMatch[3]);
      const isOrdered = /\d/.test(marker);
      const bullet = isOrdered ? marker : "•";
      const pad = Math.max(0, Math.floor(indent / 2));
      rendered.push({
        kind: "list",
        indent,
        marker,
        html: `<span style="padding-inline-start:${pad * 16}px" class="plan-list-row"><span class="plan-list-marker text-foreground-muted${isOrdered ? "" : " is-bullet"}">${escapeHTML(bullet)}</span><span class="plan-list-content">${rest}</span></span>`,
      } satisfies LineRender);
      continue;
    }
    rendered.push({
      kind: "text",
      html: renderInlineMarkdown(line),
    } satisfies LineRender);
  }
  if (fence) fence.opening.codeText = fence.body.join("\n");
  return rendered;
}

// HTML review interactions use the exact source text. The visual document is
// a separate sandboxed preview, so source rows stay simple and keep the same
// line/character anchor contract as Markdown.
export function renderSourceLines(source: string): LineRender[] {
  const lines = source.split(/\r?\n/);
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  const indents = htmlSourceIndentation(lines);
  return lines.map((line, index) => ({
    kind: line === "" ? "blank" : "code",
    sourceIndent: indents[index],
    html: line === "" ? "" : `<span class="font-mono text-[12.5px]">${escapeHTML(line)}</span>`,
  }));
}

const htmlVoidElements = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link",
  "meta", "param", "source", "track", "wbr",
]);
const htmlRawTextElements = new Set(["script", "style", "textarea", "title"]);

// Beautification remains visual and line preserving. Source characters stay
// untouched so selections and comment anchors continue to address the exact
// reviewed document, while structural rows receive predictable indentation.
export function htmlSourceIndentation(lines: string[]): number[] {
  let depth = 0;
  let rawTextElement: string | null = null;
  return lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return depth;
    if (rawTextElement) {
      const closing = new RegExp(`</${rawTextElement}\\s*>`, "i");
      if (!closing.test(trimmed)) return depth;
      const indent = Math.max(0, depth - (trimmed.startsWith("</") ? 1 : 0));
      depth = Math.max(0, depth - 1);
      rawTextElement = null;
      return indent;
    }

    const leadingClosers = leadingClosingTagCount(trimmed);
    const indent = Math.max(0, depth - leadingClosers);
    let opens = 0;
    let closes = 0;
    const tags = trimmed.matchAll(/<!--[\s\S]*?-->|<![^>]*>|<\?[\s\S]*?\?>|<\/?([a-zA-Z][\w:-]*)(?:\s[^<>]*?)?\/?>/g);
    for (const match of tags) {
      const token = match[0];
      const tag = match[1]?.toLowerCase();
      if (!tag || token.startsWith("<!") || token.startsWith("<?")) continue;
      if (token.startsWith("</")) closes += 1;
      else if (!token.endsWith("/>") && !htmlVoidElements.has(tag)) {
        opens += 1;
        if (
          htmlRawTextElements.has(tag) &&
          !new RegExp(`</${tag}\\s*>`, "i").test(trimmed.slice((match.index ?? 0) + token.length))
        ) {
          rawTextElement = tag;
        }
      }
    }
    depth = Math.max(0, depth + opens - closes);
    return indent;
  });
}

function leadingClosingTagCount(line: string): number {
  let rest = line;
  let count = 0;
  while (true) {
    const match = /^<\/[a-zA-Z][\w:-]*\s*>/.exec(rest);
    if (!match) return count;
    count += 1;
    rest = rest.slice(match[0].length).trimStart();
  }
}

function tableAt(lines: string[], start: number, source: string, offset: number): { consumed: number; lines: LineRender[] } | null {
  const delimiter = lines[start + 1];
  if (!delimiter || !/^[ |:\-]+$/.test(delimiter) || !/[:|]/.test(delimiter)) return null;
  // Verify the prefix without tokenizing the whole document suffix.
  if (markdown.lexer(lines[start] + "\n" + delimiter)[0]?.type !== "table") return null;
  const tokenizer = new Tokenizer();
  new Lexer({ gfm: true, tokenizer });
  const first = tokenizer.table(source.slice(offset));
  if (!first) return null;

  const columns = first.header.length;
  if (columns === 0) return null;
  // Marked includes the table's terminating newline in token.raw when another
  // block follows. Counting raw.split("\n") then mistakes that separator for
  // a table row and drops otherwise-valid tables. GFM tables are one header,
  // one delimiter, and one source line per parsed row.
  const consumed = first.rows.length + 2;
  if (consumed > lines.length - start) return null;

  return {
    consumed,
    lines: [
      { kind: "table-header", tableStart: start + 1, html: tableMarkup(first.header, columns, "header", lines[start]) },
      { kind: "table-divider", tableStart: start + 1, html: tableDividerMarkup(columns, lines[start + 1]) },
      ...first.rows.map((cells: Tokens.TableCell[], rowIndex: number) => ({
        kind: "table-row" as const,
        tableStart: start + 1,
        html: tableMarkup(cells, columns, "body", lines[start + rowIndex + 2]),
      })),
    ],
  };
}

function tableMarkup(cells: Tokens.TableCell[], columns: number, rowKind: "header" | "body", sourceLine: string): string {
  const ranges = tableCellSourceRanges(sourceLine, columns);
  const cellsHTML = cells.map((cell, index) => {
    const alignment = cell.align ? ` is-${cell.align}` : "";
    const range = ranges[index] ?? { start: sourceLine.length, end: sourceLine.length };
    const source = sourceLine.slice(range.start, range.end);
    return `<span class="plan-table-cell${alignment}" data-source-start="${range.start}" data-source-text="${escapeHTML(source)}">${renderInlineMarkdown(cell.text)}</span>`;
  }).join("");
  return tableRowMarkup(cellsHTML, columns, rowKind, sourceLine.length);
}

function tableDividerMarkup(columns: number, sourceLine: string): string {
  const cells = Array.from({ length: columns }, () => "<span class=\"plan-table-divider-cell\" aria-hidden=\"true\"></span>").join("");
  return tableRowMarkup(cells, columns, "divider", sourceLine.length);
}

function tableRowMarkup(cells: string, columns: number, kind: "header" | "body" | "divider", sourceLength: number): string {
  return `<span class="plan-table-row is-${kind}" data-source-length="${sourceLength}" style="grid-template-columns:repeat(${columns}, minmax(9rem, 1fr));min-width:${columns * 9}rem">${cells}</span>`;
}

function tableCellSourceRanges(sourceLine: string, count: number): Array<{ start: number; end: number }> {
  const separators: number[] = [];
  for (let index = 0; index < sourceLine.length; index++) {
    if (sourceLine[index] !== "|") continue;
    let slashes = 0;
    for (let before = index - 1; before >= 0 && sourceLine[before] === "\\"; before--) slashes++;
    if (slashes % 2 === 0) separators.push(index);
  }

  const boundaries = [-1, ...separators, sourceLine.length];
  let segments = boundaries.slice(0, -1).map((boundary, index) => ({
    start: boundary + 1,
    end: boundaries[index + 1],
  }));
  if (segments[0] && sourceLine.slice(segments[0].start, segments[0].end).trim() === "") segments = segments.slice(1);
  if (segments.at(-1) && sourceLine.slice(segments.at(-1)!.start, segments.at(-1)!.end).trim() === "") segments = segments.slice(0, -1);

  return Array.from({ length: count }, (_, index) => {
    const segment = segments[index] ?? { start: sourceLine.length, end: sourceLine.length };
    let start = segment.start;
    let end = segment.end;
    while (start < end && /\s/.test(sourceLine[start])) start++;
    while (end > start && /\s/.test(sourceLine[end - 1])) end--;
    return { start, end };
  });
}

export function planExcerpt(plan: string, startLine: number, endLine: number): string {
  const start = Math.max(1, startLine);
  const end = Math.max(start, endLine);
  return plan.split(/\r?\n/).slice(start - 1, end).join("\n");
}
