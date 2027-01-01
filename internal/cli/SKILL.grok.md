---
name: planmaxx
description: Invoke only when the user explicitly requests PlanMaxx by name or enters /planmaxx.
disable-model-invocation: true
argument-hint: "[plan-file]"
---

<!-- planmaxx-managed-skill -->

# PlanMaxx

Proceed only on an explicit request to use PlanMaxx. A mention in instructions,
documentation, or a question about PlanMaxx is insufficient. Do not install
a skill, edit agent instructions, or change PATH to run a review.

Run one review per plan. Reuse its URL and process while it is active.
For remote or automated use, add `--no-browser` and open at most one tab
in the intended browser. Close any test tab you opened and verify it closed.
Leave the reviewer's own tabs alone.

1. Use the supplied Markdown or HTML plan file. If the plan has no file yet,
   write it to one before starting the review.
2. Run
   `planmaxx review --grok-session-id ${SESSION_ID} <plan-file>`.
   Run it from the current Grok project directory and pass the plan path as
   one quoted argument when using a shell.
   Grok Build substitutes `${SESSION_ID}` with the active session ID when
   invoking the skill. This is invocation-only: do not install or rely on
   hooks, `SessionStart`, or persistent environment variables.
   On finalization, PlanMaxx writes the finalized plan back to that source file
   and prints the approved handoff to stdout. Use
   `--save-to-file /tmp/final-plan.md` to write only the finalized plan content
   to a different file instead.
3. Run the review command in the foreground and wait for it to finish. Never
   launch it as a background task: the blocked foreground command is what keeps
   this agent from changing the plan while the user is still reviewing it.
   If the terminal returns a handle for that foreground process, keep waiting
   on the same handle until it exits.
4. Read stderr for status. Use stdout as the approved handoff only after the
   command exits successfully.

Applying proposals updates PlanMaxx's review state. No plan file is written on
cancel; finalization is the only action that saves the finalized plan.

If PlanMaxx reports `review canceled`, stop even though the command exits
with a nonzero status. If the review is interrupted or fails before an outcome,
do not infer approval, implement comments from the bundle, or edit the source.
If the user still wants the review, confirm the process has exited before
resuming with the same foreground command. Wait for the final handoff.

Outcomes:

- Approved: continue from the reviewed plan and digest.
- Iterated: wait while the user reviews the proposal.
- Canceled: stop; no handoff was produced.

Useful flags:

- Review state defaults to one user-scoped `.planmaxx` bundle. Add
  `--local-bundle` to keep `<plan-file>.planmaxx` beside the plan instead.
- `--no-browser`: print the URL without opening the browser. The browser is
  opened by default.
- `--save-to-file <path>`: write only the finalized Markdown or HTML plan to
  this path instead of the source plan. The handoff still goes to stdout. The
  file is written only after approval; canceling writes no plan file.

The invocation associates the review with this active Grok Build session.
PlanMaxx answers assisted requests in disposable forks with a temporary copy of
this session's workspace at the same relative working directory. Read-only
file tools remain available for `/btw` and iteration, while hooks, shell, edits,
web, memory, subagents, and MCP calls are unavailable. PlanMaxx removes the
temporary child session, home, and workspace afterward. Plain review, comments,
approval, and handoff remain available without host-agent context.
