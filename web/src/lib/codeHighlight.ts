import { closesFence, fenceMarker, type FenceMarker } from "./fences";
import { createHighlighterCore } from "@shikijs/core";
import { createJavaScriptRegexEngine } from "@shikijs/engine-javascript";
import typescript from "@shikijs/langs/typescript";
import javascript from "@shikijs/langs/javascript";
import json from "@shikijs/langs/json";
import bash from "@shikijs/langs/bash";
import go from "@shikijs/langs/go";
import python from "@shikijs/langs/python";
import yaml from "@shikijs/langs/yaml";
import sql from "@shikijs/langs/sql";
import html from "@shikijs/langs/html";
import css from "@shikijs/langs/css";
import markdown from "@shikijs/langs/markdown";
import diff from "@shikijs/langs/diff";
import dockerfile from "@shikijs/langs/dockerfile";
import toml from "@shikijs/langs/toml";
import githubLight from "@shikijs/themes/github-light";
import githubDark from "@shikijs/themes/github-dark";

export interface HighlightToken {
  content: string;
  color?: string;
  fontStyle?: number;
}

interface CodeBlock {
  language: string;
  startLine: number;
  lines: string[];
}

const highlighter = createHighlighterCore({
  engine: createJavaScriptRegexEngine(),
  langs: [
    ...typescript,
    ...javascript,
    ...json,
    ...bash,
    ...go,
    ...python,
    ...yaml,
    ...sql,
    ...html,
    ...css,
    ...markdown,
    ...diff,
    ...dockerfile,
    ...toml,
  ],
  themes: [githubLight, githubDark],
});

export function codeBlocks(plan: string): CodeBlock[] {
  const blocks: CodeBlock[] = [];
  const lines = plan.split(/\r?\n/);
  let open: { fence: FenceMarker; block: CodeBlock } | null = null;
  for (let index = 0; index < lines.length; index++) {
    const candidate = fenceMarker(lines[index]);
    if (open) {
      if (closesFence(open.fence, candidate)) {
        blocks.push(open.block);
        open = null;
      } else {
        open.block.lines.push(lines[index]);
      }
    } else if (candidate) {
      open = {
        fence: candidate,
        block: { language: candidate.info.split(/\s+/, 1)[0] || "text", startLine: index + 2, lines: [] },
      };
    }
  }
  if (open) {
    if (lines.at(-1) === "") open.block.lines.pop();
    blocks.push(open.block);
  }
  return blocks;
}

export async function highlightCodeBlocks(
  plan: string,
  theme: "light" | "dark",
): Promise<Map<number, HighlightToken[]>> {
  const highlighted = new Map<number, HighlightToken[]>();
  const shikiTheme = theme === "dark" ? "github-dark" : "github-light";

  await Promise.all(codeBlocks(plan).map(async (block) => {
    try {
      const result = (await highlighter).codeToTokens(block.lines.join("\n"), {
        lang: block.language,
        theme: shikiTheme,
      });
      result.tokens.forEach((tokens, index) => {
        highlighted.set(block.startLine + index, tokens.map(({ content, color, fontStyle }) => ({ content, color, fontStyle })));
      });
    } catch {
      // An unknown fence language should remain readable as plain code.
    }
  }));

  return highlighted;
}

export async function highlightHTMLSource(
  source: string,
  theme: "light" | "dark",
): Promise<Map<number, HighlightToken[]>> {
  const highlighted = new Map<number, HighlightToken[]>();
  const shikiTheme = theme === "dark" ? "github-dark" : "github-light";
  try {
    const result = (await highlighter).codeToTokens(source, {
      lang: "html",
      theme: shikiTheme,
    });
    result.tokens.forEach((tokens, index) => {
      highlighted.set(index + 1, tokens.map(({ content, color, fontStyle }) => ({ content, color, fontStyle })));
    });
  } catch {
    // Exact escaped source remains available while the highlighter loads or
    // if a future grammar rejects otherwise-reviewable input.
  }
  return highlighted;
}

export async function highlightSnippet(source: string, language: string, theme: "light" | "dark") {
  const lang = language === "svg" ? "html" : language;
  const result = (await highlighter).codeToTokens(source, {
    lang, theme: theme === "dark" ? "github-dark" : "github-light",
  });
  return result.tokens;
}
