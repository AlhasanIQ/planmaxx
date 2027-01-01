import { memo } from "react";
import type React from "react";
import type { HighlightToken } from "../lib/codeHighlight";

export const RenderedLine = memo(function RenderedLine({
  html, lineNumber, isTableRow, sourceIndent, anchoredThreadId, codeTokens, onFocusThread,
  scrollGroup, scrollLabel, codeWrap,
}: {
  html: string;
  lineNumber?: number;
  isTableRow: boolean;
  sourceIndent?: number;
  anchoredThreadId: string | undefined;
  codeTokens?: HighlightToken[];
  onFocusThread: (threadId: string) => void;
  scrollGroup?: string;
  scrollLabel?: string;
  codeWrap?: boolean;
}) {
  function activate(event: React.MouseEvent) {
    if (!anchoredThreadId || (event.target as Element).closest("a")) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed) return;
    onFocusThread(anchoredThreadId);
  }

  const isProse = codeWrap === undefined && sourceIndent === undefined;
  const className = `line-content${isProse ? " markdown-prose" : ""}${codeWrap === undefined ? "" : codeWrap ? " plan-code is-wrapped" : " plan-code"}`;
  const props = {
    className,
    "data-line-content": lineNumber,
    "data-source-indent": sourceIndent,
    "data-structured-row": isTableRow || undefined,
    "data-document-scroll-group": scrollGroup,
    "aria-label": scrollLabel,
    role: scrollLabel ? "region" : undefined,
    tabIndex: scrollLabel ? 0 : undefined,
    style: sourceIndent ? { paddingLeft: `calc(12px + ${sourceIndent} * 16px)` } : undefined,
    onClick: anchoredThreadId ? activate : undefined,
  };
  if (codeTokens?.length) {
    return (
      <div {...props}>
        {codeTokens.map((token, index) => (
          <span key={index} style={{
            color: token.color,
            fontStyle: (token.fontStyle ?? 0) & 1 ? "italic" : undefined,
            fontWeight: (token.fontStyle ?? 0) & 2 ? 700 : undefined,
            textDecoration: (token.fontStyle ?? 0) & 4 ? "underline" : undefined,
          }}>{token.content}</span>
        ))}
      </div>
    );
  }
  // Only the escaped output from markdown.ts reaches this sink.
  return <div {...props} dangerouslySetInnerHTML={{ __html: html }} />;
});
