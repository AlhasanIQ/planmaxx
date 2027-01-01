import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TopBar } from "../src/components/TopBar";

test("offers an explicit stop action while a restored iteration is running", () => {
  const noop = () => {};
  const html = renderToStaticMarkup(
    <TopBar
      statusLabel="Iterating complete plan…"
      statusKind="busy"
      statusActor="subagent"
      forIterationCount={2}
      privateCount={0}
      attentionCount={0}
      themeMode="system"
      resolvedTheme="light"
      onThemeModeChange={noop}
      currentRevisionId="rev-1"
      agentDisplayName="Claude Code"
      agentAvailable
      onOpenRevisions={noop}
      onCancel={noop}
      onCancelIteration={noop}
      onIterate={noop}
      onFinalize={noop}
      disabled={false}
      iterationRunning
    />,
  );

  expect(html).toContain("Stop iteration");
  expect(html).not.toContain("<span>Iterate</span>");
});
