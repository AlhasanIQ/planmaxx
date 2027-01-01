import { expect, test } from "bun:test";
import { renderPlanLines } from "../src/lib/markdown";
import { highlightCodeBlocks } from "../src/lib/codeHighlight";

test("keeps exact table row and escaped cell offsets across consecutive blocks", () => {
  const lines = renderPlanLines("| Name | Value |\r\n| --- | ---: |\r\n| A | x\\|y |\r\n# Heading\r\n| B | Value |\r\n| --- | --- |\r\n| C | ok |");
  expect(lines.map((line) => line.tableStart)).toEqual([1, 1, 1, undefined, 5, 5, 5]);
  expect(lines[2].html).toContain('data-source-start="6" data-source-text="x\\|y">x|y');
});

test("captures literal code content and preserves embedded shorter fences", () => {
  const lines = renderPlanLines("````md\n  # & code\n```\n\n````\n- next");
  expect(lines[0]).toMatchObject({ codeStart: 1, codeLanguage: "md", codeText: "  # & code\n```\n" });
  expect(lines[1].html).toBe("  # &amp; code");
  expect(lines[4].codeStart).toBe(1);
  expect(lines[5].kind).toBe("list");
  expect(renderPlanLines("~~~text\nunfinished")[0].codeText).toBe("unfinished");
});

test("distinguishes task state while preserving the visible content and marker offsets", () => {
  const lines = renderPlanLines("- [ ] Run **build**\n  1. [X] Ship\n- [x]ylophone");
  expect(lines[0].html).toContain('data-checked="false">[ ]</span> Run <strong>build</strong>');
  expect(lines[1].html).toContain('data-checked="true">[X]</span> Ship');
  expect(lines[2].html).not.toContain("plan-task-marker");
});

test("isolates external links and rejects encoded protocol delimiters", () => {
  const [line] = renderPlanLines("[bad](java&Tab;script&colon;alert(1)) [web](https://example.com) [local](#review)");
  expect(line.html).toContain('href="https://example.com" target="_blank" rel="noopener noreferrer"');
  expect(line.html).toContain('href="#review">local');
  expect(line.html.match(/<a /g)).toHaveLength(2);
});

test("gives every wide table row the same column tracks, including short rows", () => {
  const identifier = "very-long-unbroken-identifier-".repeat(12);
  const lines = renderPlanLines([
    "| First | Second | Third | Fourth | Fifth | Sixth | Seventh | Eighth |",
    "| --- | --- | --- | --- | --- | --- | --- | --- |",
    "| `" + identifier + "` | **Next** |",
    "| Last |",
    "",
    "After the table",
  ].join("\n"));
  expect(lines.map(({ tableStart }) => tableStart)).toEqual([1, 1, 1, 1, undefined, undefined]);
  for (const line of lines.slice(0, 4)) {
    expect(line.html).toContain('grid-template-columns:repeat(8, minmax(9rem, 1fr));min-width:72rem');
    expect(line.html.match(/class="plan-table-(?:cell|divider-cell)/g)).toHaveLength(8);
  }
  expect(lines[2].html).toContain("<code>" + identifier + "</code>");
  expect(lines[2].html).toContain("<strong>Next</strong>");
});

test("retains exact code text after highlighting", async () => {
  const code = "\t  const name = '∆';  ";
  const plan = "~~~typescript linenos\r\n" + code + "\r\n\r\n~~~~\r\n";
  const lines = renderPlanLines(plan);
  expect(lines[0].codeText).toBe(code + "\n");
  expect(lines[1].html).toBe("\t  const name = &#39;∆&#39;;  ");
  const tokens = await highlightCodeBlocks(plan, "light");
  expect(tokens.get(2)?.map(({ content }) => content).join("")).toBe(code);
  expect(tokens.has(4)).toBe(false);
});
