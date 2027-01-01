import { renderPlanLines } from "./src/lib/markdown";

// Measure parsing independently of the browser, syntax highlighting and layout.
const plan = Array.from({ length: 100 }, (_, i) => [
  `## Section ${i}`,
  "Text with **bold** and [a link](https://example.com).",
  "| **Name** | State |",
  "| --- | ---: |",
  "| Item | Ready |",
  "",
].join("\n")).join("\n");
const samples = [];
for (let i = 0; i < 6; i++) {
  const start = performance.now();
  const lines = renderPlanLines(plan);
  const elapsed = performance.now() - start;
  if (lines.length !== 599) throw new Error("Unexpected line count: " + lines.length);
  if (i > 0) samples.push(elapsed);
}
console.log({ samples, medianMs: [...samples].sort((a, b) => a - b)[2] });
