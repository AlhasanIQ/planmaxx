import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Focus, PenLine, Search, X } from "lucide-react";
import { setTextBoundary } from "./SelectionLayer";
import "./reading-tools.css";
import { searchText, findReadingMatches, matchOffsets, stepReadingMatch, type SearchLine } from "../lib/readingSearch";

export { findReadingMatches, matchOffsets, stepReadingMatch } from "../lib/readingSearch";

const sizes = ["Small", "Default", "Large", "Extra large"] as const;
const storageKey = "planmaxx.reading";
const rowSelector = "[data-document-line]";
const previewSelector = ".has-html-preview";
const frameSelector = `${previewSelector} iframe.html-plan-preview`;

export function readingStats(source: string) {
  const prose = source
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<\/?[a-z][^<>]*>/gi, " ")
    .replace(/\]\([^\n)]*\)/g, "]")
    .replace(/^\s*(?:```|~~~).*$/gm, " ");
  const words = prose.match(/[\p{L}\p{N}][\p{L}\p{N}\p{M}]*(?:['’\u2011-][\p{L}\p{N}][\p{L}\p{N}\p{M}]*)*/gu)?.length ?? 0;
  return { words, minutes: Math.ceil(words / 225) };
}

function readPreferences(): { size: number; focus: boolean } {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null");
    return {
      size: Number.isInteger(saved?.size) && saved.size >= 0 && saved.size < sizes.length ? saved.size : 1,
      focus: saved?.focus === true,
    };
  } catch {
    return { size: 1, focus: false };
  }
}

export function ReadingTools({ plan, onEdit }: { plan: string; onEdit?: () => void }) {
  const [preferences, setPreferences] = useState(readPreferences);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [position, setPosition] = useState(0);
  const [surface, setSurface] = useState({ preview: false, lines: [] as SearchLine<HTMLElement>[] });
  const [previewResult, setPreviewResult] = useState({ query: "", count: 0 });
  const previewRequest = useRef(0);
  const currentCount = useRef(0);
  const toolsRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const findRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const panelId = useId();
  const { words, minutes } = useMemo(() => readingStats(plan), [plan]);
  const matches = useMemo(() => findReadingMatches(surface.lines, query), [surface.lines, query]);
  const previewCount = previewResult.query === query ? previewResult.count : 0;
  const count = surface.preview ? previewCount : matches.length;
  currentCount.current = count;
  const matchIndex = Math.min(position, count - 1);
  const match = open && !surface.preview ? matches[matchIndex] : undefined;

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(preferences));
    } catch {
      // The controls still work when storage is unavailable.
    }
    const main = toolsRef.current?.closest("main");
    main?.classList.toggle("reading-focus", preferences.focus);
    main?.setAttribute("data-reading-size", String(preferences.size));
    return () => {
      main?.classList.remove("reading-focus");
      main?.removeAttribute("data-reading-size");
    };
  }, [preferences]);

  useEffect(() => {
    const main = toolsRef.current?.closest("main");
    const review = main?.querySelector(".plan-with-comment-rail");
    const article = review?.querySelector(".plan-markdown");
    if (!open || !review || !article) return;
    let scheduled = 0;
    const refresh = () => {
      scheduled = 0;
      const preview = review.matches(previewSelector);
      const lines = preview ? [] : Array.from(
        article.querySelectorAll<HTMLElement>(rowSelector),
        (row) => ({ target: row, text: searchText(row.querySelector(".line-content")?.textContent ?? "") }),
      );
      setSurface({ preview, lines });
    };
    refresh();
    const observer = new MutationObserver((records) => {
      const changed = records.some(({ target, addedNodes, removedNodes, type }) => {
        const element = target instanceof Element ? target : target.parentElement;
        if (type === "attributes") return true;
        return Boolean(element?.closest(".line-content")) || [...addedNodes, ...removedNodes].some(
          (node) => node instanceof Element && (node.matches(rowSelector) || node.querySelector(rowSelector)),
        );
      });
      if (changed && !scheduled) scheduled = requestAnimationFrame(refresh);
    });
    observer.observe(article, { subtree: true, childList: true, characterData: true });
    observer.observe(review, { attributes: true, attributeFilter: ["class"] });
    return () => {
      observer.disconnect();
      cancelAnimationFrame(scheduled);
    };
  }, [open, plan]);

  useEffect(() => {
    if (!match?.target.isConnected) return;
    const row = match.target;
    const content = row.querySelector<HTMLElement>(".line-content");
    row.classList.add("reading-find-target");
    row.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    if (content && typeof Highlight !== "undefined" && CSS.highlights) {
      const raw = content.textContent ?? "";
      const range = document.createRange();
      const [start, end] = matchOffsets(raw, match.start, match.end);
      setTextBoundary(range, "start", content, start);
      setTextBoundary(range, "end", content, end);
      CSS.highlights.set("planmaxx-find", new Highlight(range));
      const hit = range.getBoundingClientRect();
      const box = content.getBoundingClientRect();
      if (hit.left < box.left || hit.right > box.right) {
        content.scrollLeft += hit.left - box.left - 16;
      }
      if (hit.top < 75 || hit.bottom > window.innerHeight - 100) {
        window.scrollBy({ top: hit.top - window.innerHeight / 2, behavior: "instant" });
      }
    }
    return () => {
      row.classList.remove("reading-find-target");
      CSS.highlights?.delete("planmaxx-find");
    };
  }, [match]);

  const showFind = useCallback(() => {
    if (open) {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
      return;
    }
    returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }, [open]);

  const closeFind = useCallback(() => {
    setOpen(false);
    setQuery("");
    setPosition(0);
    setSurface({ preview: false, lines: [] });
    setPreviewResult({ query: "", count: 0 });
    const previous = returnFocus.current;
    if (toolsRef.current?.contains(document.activeElement)) {
      const restore = previous?.isConnected && previous !== document.body ? previous : findRef.current;
      restore?.focus({ preventScroll: true });
    }
  }, []);

  useEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const element = event.target instanceof HTMLElement ? event.target : null;
      if (event.defaultPrevented || event.isComposing || document.querySelector("dialog[open], [role='dialog'][aria-modal='true']")) return;
      const insideFind = element && toolsRef.current?.contains(element);
      const editing = element?.isContentEditable || element?.closest("input, textarea, select, [role='textbox']");
      if (editing && element !== inputRef.current) return;

      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "k") {
        event.preventDefault();
        showFind();
      } else if (open && event.key === "Escape" && (insideFind || !document.querySelector(".document-outline-island.is-open"))) {
        event.preventDefault();
        closeFind();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open, showFind, closeFind]);

  useEffect(() => {
    const main = toolsRef.current?.closest("main");
    function frame() {
      return main?.querySelector<HTMLIFrameElement>(frameSelector);
    }
    function send() {
      frame()?.contentWindow?.postMessage({
        type: "planmaxx:preview-find",
        open,
        query: open ? query : "",
        position,
        request: ++previewRequest.current,
      }, "*");
    }
    function receive(event: MessageEvent) {
      if (event.source !== frame()?.contentWindow) return;
      const message = event.data;
      if (!message || typeof message !== "object") return;
      if (message.type === "planmaxx:preview-ready") send();
      if (message.type === "planmaxx:preview-find-result" && message.request === previewRequest.current && Number.isSafeInteger(message.count) && message.count >= 0) {
        setPreviewResult({ query, count: message.count });
      }
      if (message.type !== "planmaxx:preview-find-key") return;
      if (document.querySelector("dialog[open], [role='dialog'][aria-modal='true']")) return;
      if (message.action === "open") showFind();
      if (message.action === "close" && open) closeFind();
      if (open && (message.action === "next" || message.action === "previous")) {
        setPosition((current) => stepReadingMatch(current, message.action === "next" ? 1 : -1, currentCount.current));
      }
    }
    window.addEventListener("message", receive);
    if (open || previewRequest.current) send();
    return () => window.removeEventListener("message", receive);
  }, [open, query, position, surface.preview, plan, showFind, closeFind]);

  function step(change: number) {
    setPosition((current) => stepReadingMatch(current, change, count));
  }

  const status = !query.trim() ? "" : count ? `${matchIndex + 1} of ${count}` : "No matches";

  return (
    <div className="reading-tools" ref={toolsRef}>
      <p className="reading-tools-stats">
        <span className="word-count">{words.toLocaleString()} {words === 1 ? "word" : "words"} · </span>{minutes} min read
      </p>
      <div className="reading-tools-controls" role="group" aria-label="Reading controls">
        <button type="button" aria-label="Edit plan" disabled={!onEdit}
          title={onEdit ? "Edit plan" : "Finish the current action before editing"}
          onClick={() => { if (open) closeFind(); onEdit?.(); }}>
          <PenLine size={14} aria-hidden="true" /> Edit
        </button>
        <button
          type="button"
          ref={findRef}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          aria-keyshortcuts="Control+k Meta+k"
          title="Find in document (Ctrl or ⌘ K)"
          onClick={open ? closeFind : showFind}
        >
          <Search size={14} aria-hidden="true" /> Find
        </button>
        <label className="reading-tools-size">
          <span aria-hidden="true">Aa</span>
          <select
            aria-label="Document text size"
            value={preferences.size}
            onChange={(event) => setPreferences({ ...preferences, size: Number(event.target.value) })}
          >
            {sizes.map((size, index) => <option key={size} value={index}>{size}</option>)}
          </select>
        </label>
        <button type="button" aria-pressed={preferences.focus} aria-label="Focus reading"
          onClick={() => setPreferences({ ...preferences, focus: !preferences.focus })}>
          <Focus size={14} aria-hidden="true" /> Focus
        </button>
      </div>
      {open && (
        <div className="reading-find" id={panelId} role="search" aria-label="Document find">
          <div className="reading-find-field">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              ref={inputRef}
              aria-label="Find in document"
              placeholder="Find in document"
              value={query}
              onChange={(event) => { setQuery(event.target.value); setPosition(0); }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
                event.preventDefault();
                step(event.shiftKey ? -1 : 1);
              }}
            />
          </div>
          <div className="reading-find-controls">
            <span className="reading-find-count" role="status">{status}</span>
            <button type="button" disabled={!count} title="Previous match (Shift+Enter)" aria-label="Previous match" onClick={() => step(-1)}>
              <ChevronUp size={16} aria-hidden="true" />
            </button>
            <button type="button" disabled={!count} title="Next match (Enter)" aria-label="Next match" onClick={() => step(1)}>
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            <button type="button" aria-label="Close find" title="Close find (Esc)" onClick={closeFind}>
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
