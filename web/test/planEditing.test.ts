import { expect, test } from "bun:test";
import { applyEdits, escapeHTMLText, markdownBlocks, sourceNewlines } from "../src/lib/planEditing";
import { htmlPreviewDocument } from "../src/lib/htmlPreview";

test("visual edits replace only original HTML text, without reserializing surrounding markup", () => {
  const source = '<!doctype html>\r\n<style>h1{color:green}</style>\r\n<h1 id=title>One &amp; two</h1><p>Hello <em>there</em>!</p><script>hidden()</script>';
  const ranges = new Map<string, { start: number; end: number }>();
  const preview = htmlPreviewDocument(source, "light", { generation: 1, ranges });
  expect(preview).not.toContain("hidden()");
  expect(preview).toContain("plaintext-only");
  expect([...ranges.values()].map(({ start, end }) => source.slice(start, end))).toEqual(["One &amp; two", "Hello ", "there", "!"]);
  const edited = applyEdits(source, [
    { ...ranges.get("3")!, value: "everyone" },
    { ...ranges.get("1")!, value: escapeHTMLText("<three> & four") },
  ]);
  expect(edited).toBe(source.replace("One &amp; two", "&lt;three&gt; &amp; four").replace("there", "everyone"));
});

test("Markdown edits preserve separators, blank lines, nested lists and source newlines", () => {
  const source = "# Team 🌿\r\n\r\n- Review\r\n  - **again**\r\n\r\n---\r\n\r\n# Team 🌿\r\n";
  const blocks = markdownBlocks(source);
  expect(blocks.map(b => b.value)).toEqual(["# Team 🌿", "- Review\n  - **again**", "---", "# Team 🌿"]);
  blocks[3].value = "## Done";
  expect(applyEdits(source, blocks.map(block => ({ ...block, value: sourceNewlines(block.value, source) }))))
    .toBe(source.slice(0, blocks[3].start) + "## Done\r\n");
});

test("reject ambiguous or overlapping edits", () => {
  expect(() => applyEdits("ab", [{ start: 0, end: 2, value: "x" }, { start: 1, end: 2, value: "y" }])).toThrow();
});
