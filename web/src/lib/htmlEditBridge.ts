// Runs in the opaque preview frame. Only the original text nodes are editable.
// Never send serialized DOM back to the editor, including the review bridge.
export const htmlEditBridgeScript = String.raw`
(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_COMMENT);
  const entries = [];
  let comment;
  while ((comment = walker.nextNode())) {
    const marker = /^planmaxx-text:(\d+):(\d+):(\d+):[01]$/.exec(comment.data);
    const text = comment.nextSibling;
    if (!marker || text?.nodeType !== Node.TEXT_NODE || text.parentElement.closest("svg, math")) continue;
    entries.push({ id: marker[1], text });
  }
  const send = (op, data) => parent.postMessage({ type: "planmaxx:edit", generation, op, ...data }, "*");
  for (const { id, text } of entries) {
    const span = document.createElement("span");
    span.setAttribute("contenteditable", "plaintext-only");
    span.setAttribute("role", "textbox");
    span.setAttribute("data-planmaxx-edit", id);
    const original = text.data;
    text.replaceWith(span);
    span.append(text);
    span.addEventListener("focus", () => send("select", { id }));
    span.addEventListener("input", () => {
      const value = span.innerText;
      send("input", { id, value, reset: value === original });
    });
  }
  document.addEventListener("keydown", event => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      send("save");
    }
    if (event.key === "Escape") {
      event.preventDefault();
      send("close");
    }
  });
})();
`;
