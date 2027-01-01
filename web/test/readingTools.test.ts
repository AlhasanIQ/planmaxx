import { describe, expect, test } from "bun:test";
import { htmlPreviewBridgeScript } from "../src/lib/htmlPreviewBridge";
import { findReadingMatches, matchOffsets, readingStats, stepReadingMatch } from "../src/components/ReadingTools";

describe("reading tools", () => {
  test("estimates reading time from document words", () => {
    expect(readingStats("# Café\n[Roll-out](https://example.org)")).toEqual({ words: 2, minutes: 1 });
    expect(readingStats("<h1>Review plan</h1><script>ignored()</script>")).toEqual({ words: 2, minutes: 1 });
    expect(readingStats("word ".repeat(226))).toEqual({ words: 226, minutes: 2 });
    expect(readingStats("# ")).toEqual({ words: 0, minutes: 0 });
  });

  test("counts repeated literal matches in document order and normalizes the query", () => {
    const lines = [
      { target: 7, text: "café [beta] café [beta]" },
      { target: 9, text: "a café [beta] here" },
      { target: 10, text: "café beta" },
    ];
    expect(findReadingMatches(lines, "  CAFE\u0301   [Beta] ").map(hit => hit.target)).toEqual([7, 7, 9]);
    expect(findReadingMatches(lines, "\n ")).toEqual([]);
    expect(findReadingMatches(lines, "absent")).toEqual([]);
  });

  test("selects individual repeated occurrences and maps collapsed source text", () => {
    expect(findReadingMatches([{ target: 3, text: "find find" }], "find")[1]).toEqual({ target: 3, start: 5, end: 9 });
    expect(matchOffsets("Cafe\u0301   beta", 5, 9)).toEqual([8, 12]);
  });

  test("wraps through matches and handles a shortened result list", () => {
    expect(stepReadingMatch(0, -1, 3)).toBe(2);
    expect(stepReadingMatch(2, 1, 3)).toBe(0);
    expect(stepReadingMatch(8, -1, 3)).toBe(1);
    expect(stepReadingMatch(0, 1, 0)).toBe(0);
  });
});

test("ships a self-contained HTML preview find bridge", () => {
  const listeners = new Map<string, (event: { source: unknown; data: unknown }) => void>();
  const posted: unknown[] = [];
  const parent = { postMessage: (data: unknown) => posted.push(data) };
  const body = { contains: () => true };
  const paragraph = { parentElement: body, closest: () => null };
  const inline = { parentElement: paragraph, closest: () => null };
  const nodes = [
    { nodeType: 3, data: "Café ", length: 5, parentElement: paragraph, parentNode: paragraph },
    { nodeType: 3, data: "review", length: 6, parentElement: inline, parentNode: inline },
  ];
  const bounds: unknown[] = [];
  const rect = { left: 30, top: 40, right: 60, bottom: 55 };
  const document = {
    body,
    addEventListener: () => {},
    createTreeWalker: () => {
      let index = 0;
      return {
        nextNode: () => index < nodes.length
          ? { data: `planmaxx-text:${index}:0:1:1`, nextSibling: nodes[index++] }
          : null,
      };
    },
    createRange: () => ({
      selectNodeContents: () => {},
      startContainer: nodes[0],
      setStart(node: typeof nodes[number], offset: number) {
        this.startContainer = node;
        bounds[0] = [node, offset];
      },
      setEnd: (...args: unknown[]) => { bounds[1] = args; },
      getClientRects: () => [rect],
      getBoundingClientRect: () => rect,
    }),
  };
  const window = {
    innerHeight: 300,
    innerWidth: 300,
    addEventListener: (event: string, callback: (event: { source: unknown; data: unknown }) => void) => listeners.set(event, callback),
  };
  const startBridge = new Function(
    "window", "parent", "document", "Node", "NodeFilter", "requestAnimationFrame", "getComputedStyle", htmlPreviewBridgeScript,
  );
  startBridge(window, parent, document, { TEXT_NODE: 3 }, { SHOW_COMMENT: 128 }, () => 1, (element: unknown) => ({
    display: element === inline ? "inline" : "block",
    visibility: "visible",
    opacity: "1",
  }));
  expect(posted).toEqual([{ type: "planmaxx:preview-ready" }]);

  const data = { type: "planmaxx:preview-find", open: true, query: "CAFE\u0301 review", position: 0, request: 5 };
  listeners.get("message")?.({ source: {}, data });
  expect(posted).toHaveLength(1);
  listeners.get("message")?.({ source: parent, data });
  expect(posted[1]).toEqual({ type: "planmaxx:preview-find-result", request: 5, count: 1 });
  expect(bounds).toEqual([[nodes[0], 0], [nodes[1], 6]]);
  listeners.get("message")?.({ source: parent, data: { ...data, open: false, request: 6 } });
  expect(posted[2]).toEqual({ type: "planmaxx:preview-find-result", request: 6, count: 0 });
});
