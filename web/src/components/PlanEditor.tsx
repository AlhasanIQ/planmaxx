import { Bold, Italic, Code, Check, Code2, Columns2, FilePenLine, PenLine, X } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import { htmlPreviewDocument } from "../lib/htmlPreview";
import { renderMarkdownArticle } from "../lib/markdown";
import { applyEdits, escapeHTMLText, markdownBlocks, sourceNewlines, type Edit } from "../lib/planEditing";
import type { PlanFormat } from "../types";
import "./plan-editor.css";

interface Props {
  plan: string;
  revisionId: string;
  format: PlanFormat;
  theme: "dark" | "light";
  onClose: () => void;
  onSaved: (revisionId: string) => void;
}

type Mode = "visual" | "split" | "source";

export function PlanEditor({ plan, format, revisionId, theme, onClose, onSaved }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const source = useRef<HTMLTextAreaElement>(null);
  const [mode, setMode] = useState<Mode>("visual");
  const sourceOpened = useRef(false);
  const [draft, setDraft] = useState(plan);
  const [base, setBase] = useState({ text: plan, generation: 0 });
  const [error, setError] = useState("");
  const [discard, setDiscard] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updating, setUpdating] = useState(false);
  const changed = draft !== plan;
  const canSave = !saving && changed && Boolean(draft.trim());
  const isHTML = format === "html";
  const label = isHTML ? "HTML" : "Markdown";

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  useEffect(() => {
    if (!changed) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  useEffect(() => {
    const field = source.current;
    if (!field || sourceOpened.current || mode === "visual") return;
    sourceOpened.current = true;
    if (mode === "split" && isHTML) {
      const body = /<body(?:\s[^>]*)?>/i.exec(field.value);
      if (body) {
        const lines = field.value.slice(0, body.index).split("\n").length;
        field.scrollTop = Math.max(0, field.scrollHeight - (field.value.split("\n").length - lines + 3) * parseFloat(getComputedStyle(field).lineHeight));
      }
    }
  }, [mode, isHTML]);

  // Only source edits rebuild the preview. Visual edits retain the browser's
  // selection and undo stack, even with both panes visible.
  useEffect(() => {
    if (!updating) return;
    const timer = setTimeout(() => {
      setBase(previous => ({ text: draft, generation: previous.generation + 1 }));
      setUpdating(false);
    }, 180);
    return () => clearTimeout(timer);
  }, [updating, draft]);

  function close() {
    if (saving) return;
    if (changed) setDiscard(true);
    else onClose();
  }

  async function save() {
    if (!canSave) return;
    setError("");
    setSaving(true);
    try {
      const revision = await api.editPlan(revisionId, draft);
      onSaved(revision.id);
    } catch (failure) {
      setSaving(false);
      setError(failure instanceof Error ? failure.message : "Could not save this revision.");
    }
  }

  function formatSelection(tag: string, delimiter: string) {
    const field = source.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end, value } = field;
    const open = isHTML ? `<${tag}>` : delimiter;
    const close = isHTML ? `</${tag}>` : delimiter;
    const selected = value.slice(start, end);
    const remove = value.slice(0, start).endsWith(open) && value.slice(end).startsWith(close);
    const from = remove ? start - open.length : start;
    const to = remove ? end + close.length : end;
    const replacement = remove ? selected : open + selected + close;
    field.focus();
    field.setSelectionRange(from, to);
    // Native insertion keeps formatting commands in the textarea undo stack.
    if (!document.execCommand("insertText", false, replacement)) {
      field.setRangeText(replacement, from, to);
      setDraft(sourceNewlines(field.value, plan));
      setUpdating(true);
    }
    const offset = remove ? from : from + open.length;
    field.setSelectionRange(offset, offset + selected.length);
  }

  function selectSource(start: number, end: number) {
    const field = source.current;
    if (mode !== "split" || !field) return;
    const before = draft.slice(0, start).replace(/\r\n/g, "\n");
    field.setSelectionRange(before.length, before.length + draft.slice(start, end).replace(/\r\n/g, "\n").length);
    const lineHeight = parseFloat(getComputedStyle(field).lineHeight);
    field.scrollTop = Math.max(0, (before.split("\n").length - 1) * lineHeight - field.clientHeight / 3);
  }

  return (
    <dialog className="plan-editor" aria-label="Edit plan" ref={dialog}
      onCancel={event => { event.preventDefault(); if (discard) setDiscard(false); else close(); }}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          if (!discard) void save();
        }
      }}>
      <header>
        <h2><FilePenLine size={18} /> Edit plan <small>{revisionId}</small></h2>
        <div className="editor-modes" role="group" aria-label="Editor view">
          {([["visual", "Visual", PenLine], ["split", "Split", Columns2], ["source", "Source", Code2]] as const)
            .map(([id, text, Icon]) => <button key={id} type="button" aria-pressed={mode === id} onClick={() => setMode(id)}>
              <Icon size={15} /> {text}
            </button>)}
        </div>
        <button type="button" className="btn btn-ghost" onClick={close} disabled={saving} aria-label="Close editor"><X size={17} /></button>
      </header>
      <div className="editor-panes" data-mode={mode} {...(saving || discard ? { inert: "" } : {})}>
        <section hidden={mode === "source"} className="editor-visual" {...(updating ? { inert: "" } : {})}>
          <div className="editor-label">{isHTML ? "Click text to edit it in place" : "Click a block to edit its Markdown"}</div>
          {isHTML
            ? <HTMLCanvas base={base} theme={theme} onEdit={setDraft} onSelect={selectSource}
                onClose={close} onSave={save} disabled={updating || saving || discard} />
            : <MarkdownCanvas key={base.generation} text={base.text} onEdit={setDraft} onSelect={selectSource} />}
        </section>
        <section hidden={mode === "visual"} className="editor-source">
          <div className="editor-label">
            <label htmlFor="edit-source">{label} source</label>
            <div role="group" aria-label="Format selected source">
              {([["Bold", "strong", "**", Bold], ["Italic", "em", "*", Italic], ["Inline code", "code", "`", Code]] as const)
                .map(([name, tag, delimiter, Icon]) => (
                  <button type="button" key={tag} title={name} aria-label={name} onMouseDown={event => event.preventDefault()}
                    onClick={() => formatSelection(tag, delimiter)}><Icon size={15} /></button>
                ))}
            </div>
          </div>
          <textarea ref={source} id="edit-source" spellCheck={false} autoCapitalize="off" autoCorrect="off"
            value={draft} onKeyDown={event => {
              if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
              const key = event.key.toLowerCase();
              if (key !== "b" && key !== "i") return;
              event.preventDefault();
              if (key === "b") formatSelection("strong", "**");
              else formatSelection("em", "*");
            }} onChange={event => {
              setDraft(sourceNewlines(event.target.value, plan));
              setUpdating(true);
            }} />
        </section>
      </div>
      {error && <p role="alert">{error} Your draft is still here.</p>}
      <footer>
        {discard ? <>
          <p role="alert">Discard your unsaved edits?</p>
          <button type="button" className="btn" onClick={() => setDiscard(false)}>Keep editing</button>
          <button type="button" className="btn" onClick={onClose}>Discard edits</button>
        </> : <>
          <p><strong>{label} · {changed ? "Unsaved edits" : "No edits"}</strong> <span>The original file changes only on final approval.</span></p>
          <button type="button" className="btn btn-primary" disabled={!canSave} onClick={save}
            aria-keyshortcuts="Control+s Meta+s"><Check size={15} /> {saving ? "Saving…" : "Save revision"}</button>
        </>}
      </footer>
    </dialog>
  );
}

interface CanvasProps {
  onEdit: (value: string) => void;
  onSelect: (start: number, end: number) => void;
}

function HTMLCanvas({ base, theme, onEdit, onSelect, onClose, onSave, disabled }: CanvasProps & {
  base: { text: string; generation: number };
  theme: Props["theme"];
  onClose: () => void;
  onSave: () => void;
  disabled: boolean;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  // Keep edits intact if the system changes theme mid-session.
  const initialTheme = useRef(theme).current;
  const canvas = useMemo(() => {
    const ranges = new Map<string, { start: number; end: number }>();
    const html = htmlPreviewDocument(base.text, initialTheme, { generation: base.generation, ranges });
    return { html, ranges, edits: new Map<string, Edit>() };
  }, [base, initialTheme]);

  useEffect(() => {
    function receive(event: MessageEvent) {
      const message = event.data;
      if (disabled || event.source !== frame.current?.contentWindow || message?.type !== "planmaxx:edit" || message.generation !== base.generation) return;
      if (message.op === "save") return onSave();
      if (message.op === "close") return onClose();
      const range = canvas.ranges.get(message.id);
      if (!range) return;
      if (message.op === "select") {
        let start = range.start;
        for (const edit of canvas.edits.values()) {
          if (edit.end <= range.start) start += edit.value.length - (edit.end - edit.start);
        }
        onSelect(start, start + (canvas.edits.get(message.id)?.value.length ?? range.end - range.start));
      }
      if (message.op !== "input" || typeof message.value !== "string") return;
      if (message.reset) canvas.edits.delete(message.id);
      else canvas.edits.set(message.id, { ...range, value: sourceNewlines(escapeHTMLText(message.value), base.text) });
      onEdit(applyEdits(base.text, [...canvas.edits.values()]));
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [base, canvas, disabled, onEdit, onSelect, onSave, onClose]);

  return <iframe ref={frame} title="Edit rendered HTML" sandbox="allow-scripts" srcDoc={canvas.html} />;
}

const MarkdownBlock = memo(function MarkdownBlock({ text }: { text: string }) {
  return <div dangerouslySetInnerHTML={{ __html: renderMarkdownArticle(text) }} />;
});

function MarkdownCanvas({ text, onEdit, onSelect }: CanvasProps & { text: string }) {
  const [blocks, setBlocks] = useState(() => markdownBlocks(text));
  const edits = useRef(new Map<number, Edit>());
  const [active, setActive] = useState(-1);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!field.current) return;
    field.current.focus({ preventScroll: true });
    field.current.style.height = field.current.scrollHeight + 4 + "px";
  }, [active]);

  function edit(index: number) {
    setActive(index);
    let offset = blocks[index].start;
    for (const block of blocks.slice(0, index)) offset += sourceNewlines(block.value, text).length - (block.end - block.start);
    onSelect(offset, offset + sourceNewlines(blocks[index].value, text).length);
  }

  return <article className="editor-article markdown-prose markdown-article">
    {blocks.map((block, index) => active === index
      ? <textarea key={index} ref={field} aria-label={`Edit Markdown block ${index + 1}`} value={block.value}
          onBlur={() => setActive(-1)}
          onChange={event => {
            const next = blocks.slice();
            next[index] = { ...block, value: event.target.value };
            setBlocks(next);
            const original = text.slice(block.start, block.end);
            if (original.replace(/\r\n?/g, "\n") === event.target.value) edits.current.delete(index);
            else edits.current.set(index, { ...block, value: sourceNewlines(event.target.value, original.includes("\n") ? original : text) });
            onEdit(applyEdits(text, [...edits.current.values()]));
            event.target.style.height = "auto";
            event.target.style.height = event.target.scrollHeight + 4 + "px";
          }} />
      : <div key={index} className="editor-block" role="button" tabIndex={0} aria-label={`Edit block ${index + 1}`}
          onClick={event => { event.preventDefault(); edit(index); }}
          onKeyDown={event => {
            if (event.key === "Enter" || event.key === " ") { event.preventDefault(); edit(index); }
          }}>
          <MarkdownBlock text={block.value} />
        </div>)}
  </article>;
}
