---
name: planmaxx
description: Invoke only when the user explicitly requests PlanMaxx by name or selects $planmaxx in Codex.
disable-model-invocation: true
---

<!-- planmaxx-managed-skill -->
<planmaxx_skill version="1">
  <task>Run a PlanMaxx review only when the user explicitly invokes it.</task>
  <guard>A mention in instructions, documentation, or a question about PlanMaxx is insufficient. Use the existing installation and current agent configuration.</guard>
  <review>
    <step>Use the existing plan file and preserve its format. If there is no plan file, use the format the user requested. Otherwise prefer a self-contained semantic HTML plan. Use headings for structure, tables or details where useful, and inline styles as needed. Keep scripts and external resources out of new plans.</step>
    <visuals>For a visual decision, include inspectable data beside the reasoning. Use inline SVG or a pre element with data-language="csv", "chart", "obj", or a code language. Escape code as HTML text. In Markdown use a labeled fence. Keep each HTML id or fence caption unique and stable across revisions.</visuals>
    <command>planmaxx review PLAN_FILE</command>
    <step>Replace PLAN_FILE with one quoted path argument. Run from the current project directory. Codex associates the review with its active task when available.</step>
    <step>Run one review per plan in the foreground. Keep waiting on the same process handle until it exits. Reuse the active review URL and process.</step>
    <step>Read stderr for status. After a successful exit, read stdout as one planmaxx_handoff XML document. Follow its task and approved feedback, using the annotated plan as source text. Leave the plan unchanged while the user reviews it.</step>
  </review>
  <runtime>The review must write its bundle and listen on loopback. Ask for only the access this foreground command needs if the sandbox blocks a required write, listener, or app-server startup. For a review run in a host terminal, set CODEX_THREAD_ID to the exact existing thread ID and pass --agent codex. Assisting forks are read-only with network access disabled. Plain review, comments, approval, and handoff stay available without an agent attachment.</runtime>
  <browser>For remote or automated use, pass --no-browser. Open at most one tab in the intended browser. Close and verify any test tab you opened, and leave the reviewer's tabs alone.</browser>
  <outcomes>
    <approved>Continue from the finalized plan and approved feedback.</approved>
    <iterated>Wait while the user reviews the proposal. Applying a proposal updates the review workspace.</iterated>
    <canceled>Stop when PlanMaxx reports review canceled. Cancellation writes no plan and produces no handoff.</canceled>
    <interrupted>If the user still wants review, confirm the old process has exited and run the same command in the foreground to resume. Wait for explicit approval before applying review feedback.</interrupted>
  </outcomes>
  <flags>
    <flag name="--local-bundle">Store PLAN_FILE.planmaxx beside the plan instead of using the default user-scoped bundle.</flag>
    <flag name="--no-browser">Print the review URL for manual opening.</flag>
    <flag name="--save-to-file PATH">Write only the finalized Markdown or HTML source to PATH after approval. The XML handoff still goes to stdout.</flag>
  </flags>
</planmaxx_skill>
