import { useEffect, useRef, useState } from "react";
import { Copy, Scan, WrapText } from "lucide-react";

export function CodeBlockControls({ language, text, wrap, onInspect, onWrap }: {
  language: string;
  text: string;
  wrap: boolean;
  onInspect: () => void;
  onWrap: () => void;
}) {
  const [status, setStatus] = useState<{ text: string; copied: boolean }>();

  const manualCopy = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!status) return;
    if (manualCopy.current) {
      manualCopy.current.select();
      return;
    }
    const timer = window.setTimeout(() => setStatus(undefined), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus({ text, copied: true });
    } catch {
      setStatus({ text, copied: false });
    }
  }

  return (
    <div className="plan-code-controls">
      <span>{language}</span>
      <span className="plan-code-status" role="status">{status?.text === text ? (status.copied ? "Copied" : "Copy the selected code manually") : ""}</span>
      <button type="button" className="btn btn-sm btn-ghost inspect-open" onClick={onInspect}>
        <Scan size={14} /> Inspect
      </button>
      <button type="button" className="btn btn-sm btn-ghost" aria-label="Wrap code" aria-pressed={wrap} onClick={onWrap}>
        <WrapText size={14} /> Wrap
      </button>
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => void copy()}>
        <Copy size={14} /> Copy code
      </button>
      {status?.text === text && !status.copied && (
        <textarea
          ref={manualCopy}
          aria-label="Code to copy"
          readOnly
          value={text}
          onFocus={(event) => event.target.select()}
          onBlur={() => setStatus(undefined)}
          onKeyDown={(event) => { if (event.key === "Escape") event.currentTarget.blur(); }}
        />
      )}
    </div>
  );
}
