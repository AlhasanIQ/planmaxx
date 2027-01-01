import { parse, type DefaultTreeAdapterTypes as Tree } from "parse5";
import { closesFence, fenceMarker, type FenceMarker } from "./fences";
import type { Anchor, PlanFormat } from "../types";

export interface Exhibit {
  kind: "chart" | "mesh" | "html" | "svg" | "code" | "markdown";
  language: string;
  title: string;
  identity: string;
  source: string;
  raw: string;
  decoded?: string;
  anchor: Anchor;
}

function kindFor(language: string): Exhibit["kind"] {
  switch (language) {
    case "chart": case "chartjs": case "csv": return "chart";
    case "obj": return "mesh";
    case "html": return "html";
    case "svg": return "svg";
    default: return "code";
  }
}

function markdownParts(text: string) {
  const parts: Exhibit[] = [];
  const lines = text.split("\n");
  let block: { fence: FenceMarker; line: number } | undefined;
  let heading = "";
  function finish(end: number) {
    if (!block || end <= block.line) return;
    const [lang, ...caption] = block.fence.info.split(/\s+/);
    const language = lang.toLowerCase() || "text";
    const source = lines.slice(block.line, end).join("\n");
    const title = caption.join(" ") || heading || language;
    parts.push({ kind: kindFor(language), language, title, identity: language + ":" + title,
      anchor: { startLine: block.line + 1, endLine: end }, source, raw: source });
  }
  lines.forEach((line, index) => {
    const candidate = fenceMarker(line);
    if (block) {
      if (closesFence(block.fence, candidate)) {
        finish(index);
        block = undefined;
      }
    } else if (candidate) {
      block = { fence: candidate, line: index + 1 };
    } else {
      const match = /^ {0,3}#{1,6}\s+(.+)/.exec(line);
      if (match) heading = match[1].trim();
    }
  });
  finish(lines.length - Number(text.endsWith("\n")));
  return parts;
}

const attr = (el: Tree.Element, name: string) => el.attrs.find(a => a.name === name)?.value;
function contents(node: Tree.ChildNode): string {
  if ("value" in node) return node.value;
  return "childNodes" in node ? node.childNodes.map(contents).join("") : "";
}

function htmlParts(text: string) {
  const parts: Exhibit[] = [];
  const tree = parse(text, { sourceCodeLocationInfo: true });
  let heading = "";
  function visit(node: Tree.ChildNode, figure?: Tree.Element) {
    if (!("tagName" in node)) return;
    const tag = node.tagName;
    if (["script", "template", "style", "noscript", "iframe", "object"].includes(tag)) return;
    if (/^h[1-6]$/.test(tag)) heading = contents(node).trim();
    if (tag === "figure") figure = node;
    const loc = node.sourceCodeLocation;
    if (loc && (tag === "svg" || tag === "pre")) {
      const code = node.childNodes.find((child): child is Tree.Element => "tagName" in child && child.tagName === "code");
      const language = tag === "svg" ? "svg" : (attr(node, "data-language") ||
        /(?:^|\s)language-([\w+#-]+)/i.exec(attr(code ?? node, "class") ?? "")?.[1] || "text").toLowerCase();
      const caption = figure?.childNodes.find(child => "tagName" in child && child.tagName === "figcaption");
      const title = attr(node, "aria-label") || attr(node, "title") || (caption && contents(caption).trim()) || heading || language;
      const id = attr(node, "id") || (figure && attr(figure, "id"));
      const raw = text.slice(loc.startOffset, loc.endOffset);
      // A decoded code sample is line-selectable only when each rendered
      // line maps to a single source line. Keep wrappers in Source mode.
      const source = tag === "svg" ? raw : contents(code ?? node);
      const decoded = kindFor(language) === "code" && source.split("\n").length === loc.endLine - loc.startLine + 1
        ? source : undefined;
      parts.push({ kind: kindFor(language), language, title, identity: language + ":" + (id ? "#" + id : title),
        raw, source, decoded,
        anchor: { startLine: loc.startLine, startChar: loc.startCol - 1, endLine: loc.endLine, endChar: loc.endCol - 1 } });
      return;
    }
    for (const child of node.childNodes) visit(child, figure);
  }
  tree.childNodes.forEach(node => visit(node));
  return parts;
}

export function exhibits(plan: string, format: PlanFormat) {
  const text = plan.replace(/\r\n/g, "\n");
  const parts = format === "html" ? htmlParts(text) : markdownParts(text);
  const document: Exhibit = {
    kind: format, language: format, title: "Full document", identity: "document",
    source: text, raw: text, anchor: { startLine: 1, endLine: text.split("\n").length - Number(text.endsWith("\n")) },
  };
  return [document, ...parts];
}

export interface ExhibitPair { before?: Exhibit; after?: Exhibit }

// Pair only unambiguous targets. Reordering or removing a figure must never
// silently compare a reviewer’s selection with the next block on the page.
export function pairExhibits(after: Exhibit[], before: Exhibit[]): ExhibitPair[] {
  function index(items: Exhibit[]) {
    const map = new Map<string, Exhibit | null>();
    for (const item of items) map.set(item.identity, map.has(item.identity) ? null : item);
    return map;
  }
  const old = index(before);
  const current = index(after);
  const paired = new Set<Exhibit>();
  const pairs: ExhibitPair[] = after.map(item => {
    const previous = current.get(item.identity) && old.get(item.identity);
    if (!previous) return { after: item };
    paired.add(previous);
    return { after: item, before: previous };
  });
  for (const item of before) if (!paired.has(item)) pairs.push({ before: item });
  return pairs;
}

export function sourceRange(item: Exhibit, from: number, to: number): Anchor {
  const first = Math.min(from, to);
  const last = Math.max(from, to);
  const anchor: Anchor = { startLine: item.anchor.startLine + first, endLine: item.anchor.startLine + last };
  // An inline HTML block may share its first or final line with other markup.
  const start = first === 0 ? item.anchor.startChar ?? 0 : 0;
  const end = anchor.endLine === item.anchor.endLine ? item.anchor.endChar : undefined;
  if (!start && !end) return anchor;
  const endChar = end ?? item.raw.split("\n")[last].length + (first === last ? start : 0);
  return { ...anchor, startChar: start, endChar };
}
