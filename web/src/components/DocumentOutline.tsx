import type { Thread } from "../types";
import { ListTree, ChevronRight, X } from "lucide-react";
import type { CSSProperties } from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { OutlineItem } from "../lib/documentOutline";

export function DocumentOutline({ items, onNavigate, threads }: { threads: Thread[]; items: OutlineItem[]; onNavigate: (item: OutlineItem) => void }) {
  const [query, setQuery] = useState("");
  const [feedbackOnly, setFeedbackOnly] = useState(false);
  const counts = useMemo(() => {
    const result = new Map<string, number>();
    for (const thread of threads) {
      if (thread.bucket !== "active") continue;
      let low = 0, high = items.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (items[mid].line <= thread.anchor.startLine) low = mid + 1;
        else high = mid;
      }
      const item = items[low - 1];
      if (item) result.set(item.id, (result.get(item.id) ?? 0) + 1);
    }
    return result;
  }, [items, threads]);
  const visible = useMemo(() => items.filter(item =>
    (!feedbackOnly || !counts.size || counts.has(item.id)) &&
    item.title.toLowerCase().includes(query.trim().toLowerCase())
  ), [items, query, counts, feedbackOnly]);
  const [open, setOpen] = useState(false);
  const [activeId, setActiveId] = useState(items[0]?.id ?? "");
  const rootRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setActiveId((current) => items.some((item) => item.id === current) ? current : items[0]?.id ?? "");
  }, [items]);

  useEffect(() => {
    // Re-index on render or view changes. Scrolling reads only log2(n) positions.
    let frame = 0;
    const plan = rootRef.current?.closest(".plan-with-comment-rail");
    let headings: { item: OutlineItem; node: HTMLElement }[] = [];
    const index = () => {
      const rows = new Map(Array.from(plan?.querySelectorAll<HTMLElement>("[data-document-line]") ?? [],
        node => [Number(node.dataset.documentLine), node] as const));
      headings = items.flatMap(item => {
        const node = rows.get(item.line);
        return node ? [{ item, node }] : [];
      });
    };
    const update = () => {
      frame = 0;
      let low = 0, high = headings.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (headings[mid].node.getBoundingClientRect().top <= 150) low = mid + 1;
        else high = mid;
      }
      const active = headings[Math.max(0, low - 1)]?.item;
      if (active) setActiveId(active.id);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    index();
    const observer = new MutationObserver(() => { index(); schedule(); });
    if (plan) observer.observe(plan, { attributes: true, attributeFilter: ["class"] });
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [items]);

  useEffect(() => {
    if (!open) return;
    rootRef.current?.querySelector("input")?.focus({ preventScroll: true });
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        rootRef.current?.querySelector<HTMLButtonElement>(".document-outline-trigger")?.focus();
      }
    };
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  useEffect(() => {
    const nav = rootRef.current?.querySelector("nav");
    const current = nav?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!nav || !current || nav.matches(":hover, :focus-within")) return;
    const bounds = nav.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    if (row.top < bounds.top || row.bottom > bounds.bottom) {
      nav.scrollTop += row.top - bounds.top - nav.clientHeight / 3;
    }
  }, [activeId, open, visible]);
  if (items.length === 0) return null;

  return (
    <aside ref={rootRef} className={`document-outline-island${open ? " is-open" : ""}`} aria-label="Document outline">
      <button
        type="button"
        className="document-outline-trigger"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls="document-outline-panel"
        aria-label="Browse document sections"
        title="Browse document sections"
      >
        <ListTree size={15} aria-hidden="true" />
      </button>
        <div id="document-outline-panel" className="document-outline-panel">
          <header>
            <div>
              <strong>Document outline</strong>
              <span>{items.length} {items.length === 1 ? "section" : "sections"}</span>
            </div>
            <button type="button" className="document-outline-close" onClick={() => setOpen(false)} aria-label="Close document outline">
              <X size={15} />
            </button>
          </header>
          <div className="outline-search">
            <input type="search" placeholder="Filter sections" aria-label="Filter sections" value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => {
                if (e.key === "Enter" && visible.length) {
                  setActiveId(visible[0].id);
                  onNavigate(visible[0]);
                  setOpen(false);
                }
              }} />
            {counts.size > 0 && <button type="button" aria-pressed={feedbackOnly}
              onClick={() => setFeedbackOnly(!feedbackOnly)}>With comments ({counts.size})</button>}
          </div>
          <nav aria-label="Document sections">
            {!visible.length && <p className="p-3 text-sm">No matching sections</p>}
            {visible.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`document-outline-item${item.id === activeId ? " is-active" : ""}`}
                style={{ "--outline-indent": `${Math.min(3, Math.max(0, item.level - 1)) * 10}px` } as CSSProperties}
                onClick={() => {
                  setActiveId(item.id);
                  onNavigate(item);
                  setOpen(false);
                }}
                aria-current={item.id === activeId ? "location" : undefined}
                title={`${item.title} · line ${item.line}`}
              >
                <ChevronRight size={12} aria-hidden="true" />
                <span>{item.title}</span>
                {counts.has(item.id) ? <b aria-label={counts.get(item.id) + " active comments"}>{counts.get(item.id)}</b> : <small>{item.line}</small>}
              </button>
            ))}
          </nav>
        </div>
    </aside>
  );
}
