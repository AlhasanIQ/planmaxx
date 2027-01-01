import { describe, expect, test } from "bun:test";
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
