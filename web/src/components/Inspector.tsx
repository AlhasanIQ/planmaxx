import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Code2, Eye, EyeOff, MessageSquarePlus, WrapText, X } from "lucide-react";
import { type Exhibit, exhibits, pairExhibits, sourceRange } from "../lib/exhibits";
import { htmlPreviewDocument } from "../lib/htmlPreview";
import { renderMarkdownArticle } from "../lib/markdown";
import { anchorLabel } from "../lib/anchors";
import type { HighlightToken } from "../lib/codeHighlight";
import type { Anchor, ChangeView, PlanFormat, ThreadIntent } from "../types";
import { MeshView } from "./MeshView";
import { ChartView } from "./ChartView";

interface Props {
  currentRevisionId: string;
  source: string;
  change?: ChangeView | null;
  format: PlanFormat;
  theme: "light" | "dark";
  openingLine: number;
  disabled: boolean;
  onClose: () => void;
  onCreate: (anchor: Anchor, body: string, selected: string, intent: ThreadIntent) => Promise<boolean>;
}

const kinds = { chart: "Chart", mesh: "3D model", html: "HTML", svg: "SVG", markdown: "Markdown", code: "Code" };
type Target = { anchor: Anchor; note: string };

export default function Inspector({ currentRevisionId, source, change, format, theme, openingLine, disabled, onClose, onCreate }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const revisionId = change?.targetId ?? currentRevisionId;
  const openedRevision = useRef(revisionId);
  const current = change?.after.text ?? source;
  const previous = change?.before.text;
  const pairs = useMemo(() => pairExhibits(
    exhibits(current, format),
    previous === undefined ? [] : exhibits(previous, format),
  ), [current, previous, format]);
  const [index, setIndex] = useState(() => {
    if (openingLine) return Math.max(0, pairs.findIndex(({ after }) => after?.anchor.startLine === openingLine + 1));
    if (change) return 0;
    const graphic = pairs.findIndex(({ after }, i) => i > 0 && after?.kind !== "code");
    return graphic > 0 ? graphic : pairs.length > 1 ? 1 : 0;
  });
  const [prior, setPrior] = useState(false);
  const [raw, setRaw] = useState(false);
  const [target, setTarget] = useState<Target>();
  const [draft, setDraft] = useState<Target>();
  const [body, setBody] = useState("");
  const [privateNote, setPrivateNote] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");
  const [posting, setPosting] = useState(false);
  const [discard, setDiscard] = useState(false);
  const pair = pairs[index] ?? pairs[0];
  const before = !pair.after || (prior && Boolean(pair.before));
  const item = (before ? pair.before : pair.after)!;
  const code = raw || item.kind === "code";
  const observe = useCallback((note: string) => setTarget({ anchor: item.anchor, note }), [item]);
  const historical = change?.mode === "revision" && change.targetId !== currentRevisionId;
  const stale = openedRevision.current !== revisionId;
  const readOnly = before || historical || stale || disabled;
  const canComment = !readOnly && (index !== 0 || Boolean(target));
  const active = draft ?? target;
  const field = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    const viewport = window.visualViewport;
    function fit() {
      el.style.setProperty("--available-height", (viewport?.height ?? window.innerHeight) + "px");
      el.style.setProperty("--viewport-top", (viewport?.offsetTop ?? 0) + "px");
    }
    fit();
    viewport?.addEventListener("resize", fit);
    viewport?.addEventListener("scroll", fit);
    return () => {
      viewport?.removeEventListener("resize", fit);
      viewport?.removeEventListener("scroll", fit);
      el.close();
    };
  }, []);

  function select(next: number, previous = false) {
    if (next === index && previous === before) return;
    setSaved("");
    setIndex(next);
    setPrior(previous);
    setTarget(undefined);
    if (next !== index) setRaw(false);
  }

  function close() {
    if (posting) return;
    if (!draft) return onClose();
    if (discard) return setDiscard(false);
    if (body.trim()) return setDiscard(true);
    cancel();
  }

  function cancel() {
    setDiscard(false);
    setPrivateNote(false);
    setDraft(undefined);
    setBody("");
    setError("");
  }

  async function submit() {
    if (!draft || posting || !body.trim() || readOnly) return;
    setPosting(true);
    const prefix = [index !== 0 ? item.title.slice(0, 160) : "", draft.note].filter(Boolean).join(" · ");
    const message = prefix ? prefix + "\n" + body.trim() : body.trim();
    // The source anchor is authoritative. Avoid duplicating large mesh data
    // or decoded HTML in a thread's selected-text field.
    const ok = await onCreate(draft.anchor, message, "", privateNote ? "private" : "instruction");
    setPosting(false);
    if (ok) {
      setSaved(privateNote ? "Private note saved" : "Feedback added");
      cancel();
    } else {
      setError("Could not save feedback. Your draft is still here.");
    }
  }

  const hint = stale ? "Revision changed. Reopen the inspector to comment." : before || historical ? "Earlier version · read only" : disabled ? "Review is busy" : code ? "Tap a line number, then another to select a range."
    : item.kind === "chart" ? "Select a data point to include its values."
    : item.kind === "mesh" ? "Drag to orbit. Comments include this view."
    : item.kind === "markdown" ? "Switch to Source to comment on a line."
    : "Select text or tap an element to comment.";
  return <dialog ref={dialog} className="inspector" aria-label="Inspect document"
    onCancel={event => { event.preventDefault(); close(); }}>
    <header className="inspect-header">
      <div className="inspect-title">
        <small>{kinds[item.kind]} · {index + 1} of {pairs.length}</small>
        <strong>{item.title}</strong>
        {pairs.length > 1 && <>
          <ChevronDown size={16} />
          <select aria-label="Choose content" disabled={Boolean(draft)} value={index} onChange={e => select(Number(e.target.value))}>
            {pairs.map(({ before, after }, i) => {
              const entry = (after ?? before)!;
              return <option key={i} value={i}>{entry.title} · {entry.language} · L{entry.anchor.startLine}
                {change && (!after ? " (earlier only)" : !before ? " (current only)" : after.raw !== before.raw ? " (changed)" : "")}</option>;
            })}
          </select>
        </>}
      </div>
      {pairs.length > 1 && <div className="inspect-switch">
        <button aria-label="Previous content" disabled={!index || Boolean(draft)} onClick={() => select(index - 1)}><ChevronLeft size={18} /></button>
        <button aria-label="Next content" disabled={index === pairs.length - 1 || Boolean(draft)} onClick={() => select(index + 1)}><ChevronRight size={18} /></button>
      </div>}
      <button aria-label={draft ? "Cancel comment" : "Close inspector"} onClick={close}><X size={20} /></button>
    </header>
    <div className="inspect-tools">
      {change && <div className="inspect-switch" role="group" aria-label="Compare versions">
        <button disabled={!pair.before || Boolean(draft)} aria-pressed={before} onClick={() => select(index, true)}>Before</button>
        <button disabled={!pair.after || Boolean(draft)} aria-pressed={!before} onClick={() => select(index)}>{change.mode === "proposal" ? "Proposed" : "After"}</button>
      </div>}
      <span>{anchorLabel(item.anchor)}</span>
      {(item.kind !== "code" || item.decoded !== undefined) && <button className="inspect-mode" disabled={Boolean(draft)} onClick={() => { setRaw(!raw); setTarget(undefined); }}>
        {raw ? <><Eye size={15} /> Preview</> : <><Code2 size={15} /> Source</>}
      </button>}
    </div>
    <div className="inspect-stage" key={index} {...(draft ? { inert: "" } : {})}>
      {code ? <CodeView key={String(before) + String(raw)} decoded={!raw && item.decoded !== undefined} item={item} theme={theme} onPick={anchor => setTarget({ anchor, note: "" })} />
        : item.kind === "chart" ? <ChartView source={item.source} previous={!before ? pair.before?.source : undefined} onObservation={observe} />
        : item.kind === "mesh" ? <MeshView source={item.source} onObservation={observe} />
        : item.kind === "markdown" ? <MarkdownPreview text={item.source} />
        : <Frame item={item} theme={theme} onPick={setTarget} />}
    </div>
    <footer className="inspect-foot">
      <div className="inspect-context">
        <div>{readOnly || !active ? hint : <><strong>{anchorLabel(active.anchor)}</strong> {active.note}</>}</div>
        {!draft && !readOnly && <button className="btn btn-primary" disabled={!canComment} onClick={() => {
          setSaved("");
          setDraft(target ?? { anchor: item.anchor, note: "" });
          requestAnimationFrame(() => field.current?.focus());
        }}><MessageSquarePlus size={16} /> Comment</button>}
      </div>
      {saved && <div className="inspect-saved" role="status">{saved} <button onClick={onClose}>View discussion</button></div>}
      {draft && (discard ? <div className="inspect-actions">
        <strong>Discard comment?</strong>
        <button onClick={() => setDiscard(false)}>Keep writing</button>
        <button onClick={cancel}>Discard</button>
      </div> : <form onSubmit={event => { event.preventDefault(); void submit(); }}>
        <textarea ref={field} autoFocus rows={3} aria-label="Inspector comment" value={body} disabled={posting}
          onChange={event => setBody(event.target.value)} placeholder="What should change, and why?" />
        {error && <p role="alert">{error}</p>}
        <div className="inspect-actions">
          <button type="button" aria-pressed={privateNote} disabled={posting} onClick={() => setPrivateNote(!privateNote)}>
            <EyeOff size={15} /> Private
          </button>
          <button type="button" onClick={close}>Cancel</button>
          <button className="btn btn-primary" disabled={posting || !body.trim() || readOnly}>{privateNote ? "Save note" : "Add feedback"}</button>
        </div>
      </form>)}
    </footer>
  </dialog>;
}

function MarkdownPreview({ text }: { text: string }) {
  const html = useMemo(() => renderMarkdownArticle(text), [text]);
  return <article className="inspect-markdown markdown-prose markdown-article"
    onClick={e => { if ((e.target as Element).closest("a")) e.preventDefault(); }}
    dangerouslySetInnerHTML={{ __html: html }} />;
}

function Frame({ item, theme, onPick }: { item: Exhibit; theme: Props["theme"]; onPick: (target: Target) => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => htmlPreviewDocument(item.source, theme), [item.source, theme]);
  useEffect(() => {
    function receive(event: MessageEvent) {
      const msg = event.data;
      if (event.source !== frame.current?.contentWindow || msg?.type !== "planmaxx:preview-selection" || !msg.anchor) return;
      const a: Anchor = msg.anchor;
      const line = item.anchor.startLine - 1;
      const anchor = item.raw !== item.source ? item.anchor : {
        startLine: a.startLine + line, endLine: a.endLine + line,
        startChar: (a.startChar ?? 0) + (a.startLine === 1 ? item.anchor.startChar ?? 0 : 0),
        endChar: (a.endChar ?? 0) + (a.endLine === 1 ? item.anchor.startChar ?? 0 : 0),
      };
      onPick({ anchor, note: String(msg.selectedText || "").trim().slice(0, 120) });
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [item, onPick]);
  return <iframe title="Rendered inspection" sandbox="allow-scripts" srcDoc={html} ref={frame} />;
}

function CodeView({ item, decoded, theme, onPick }: { decoded: boolean; item: Exhibit; theme: Props["theme"]; onPick: (anchor: Anchor) => void }) {
  const [start, setStart] = useState<number>();
  const [end, setEnd] = useState<number>();
  const [page, setPage] = useState(0);
  const [wrap, setWrap] = useState(true);
  const [tokens, setTokens] = useState<HighlightToken[][]>();
  const content = decoded ? item.decoded! : item.raw;
  const lines = useMemo(() => content.replace(/\n$/, "").split("\n"), [content]);
  useEffect(() => {
    let active = true;
    if (content.length > 200000) return;
    import("../lib/codeHighlight").then(m => m.highlightSnippet(content,
      !decoded && item.source !== item.raw ? "html" : item.language, theme))
      .then(result => { if (active) setTokens(result); }).catch(() => {});
    return () => { active = false; };
  }, [item, content, decoded, theme]);
  const pageSize = 250;
  const offset = pageSize * page;
  return <div className="inspect-code">
    <div className="inspect-code-tools">
    {lines.length > pageSize && <select aria-label="Show lines" value={page} onChange={e => setPage(Number(e.target.value))}>
      {Array.from({ length: Math.ceil(lines.length / pageSize) }, (_, i) =>
        <option key={i} value={i}>Lines {item.anchor.startLine + i * pageSize}–{item.anchor.startLine + Math.min(lines.length, (i + 1) * pageSize) - 1}</option>)}
    </select>}
    <button className="inspect-wrap" aria-pressed={wrap} onClick={() => setWrap(!wrap)}><WrapText size={15} /> Wrap</button>
    </div>
    <div key={page} className="inspect-list" data-wrap={wrap}>
      {lines.slice(offset, offset + pageSize).map((line, local) => {
        const i = offset + local;
        const num = item.anchor.startLine + i;
        const selected = start !== undefined && i >= Math.min(start, end ?? start) && i <= Math.max(start, end ?? start);
        return <div className="inspect-line" key={i} data-selected={selected}>
          <button aria-label={`Select line ${num}`} aria-pressed={selected} onClick={() => {
            const first = start === undefined || end !== undefined ? i : start;
            setStart(first);
            setEnd(first === i ? undefined : i);
            onPick(sourceRange(item, first, i));
          }}>{num}</button>
          <code>{tokens?.[i]?.length ? tokens[i].map((token, j) => <span key={j} style={{ color: token.color }}>{token.content}</span>) : line}</code>
        </div>;
      })}
    </div>
  </div>;
}
