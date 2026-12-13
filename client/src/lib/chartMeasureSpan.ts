// client/src/lib/chartMeasureSpan.ts
//
// recharts measures text (every axis label it has not measured before, legend entries) in one hidden span that it
// looks up by id, writing each string with `span.textContent = text`. That replaces the span's text node: a node
// removed and a node added. With the liquid glass "loose text" rules in index.css (a :has() in the parent position:
// `main :has(.bc-glass-card, ...) > ...`), Chrome answers any text node added or removed anywhere in the document by
// restyling everything in <main>, and the measure that follows waits for it. In the session every poll brings new axis
// labels, so every poll did this a few dozen times: Heatseeker at 390 px with the CPU 4x slower spent 57 s of a 10 s
// profile in those measures, and a page of 5,700 elements took 13 s for 50 of them where an edit of the text node's
// own data took 21 ms (tests/ux/phone-layout-scan.mjs Part H; the synthetic page in docs/MASTER_FIX_LIST.md,
// 2026-12-13).
//
// So the app makes that span itself, before any chart draws, and gives it a textContent setter that edits the data of
// its one text node instead of replacing it. recharts finds the span by its id and measures exactly as before: the
// same text, the same styles, the same box. Nothing else changes.
export const RECHARTS_MEASUREMENT_SPAN_ID = "recharts_measurement_span";

type TextContentDescriptor = { get?: () => string | null; set?: (v: string | null) => void };

/** The span's own textContent: the data of its single text node is edited in place when it has one. */
export function patchTextContent(span: any, nodeTextContent: TextContentDescriptor): void {
  if (!span || span.__bcTextPatched) return;
  Object.defineProperty(span, "textContent", {
    configurable: true,
    get() { return nodeTextContent.get ? nodeTextContent.get.call(this) : null; },
    set(v: unknown) {
      const s = v == null ? "" : String(v);
      const f = this.firstChild;
      if (f && f === this.lastChild && f.nodeType === 3) { f.data = s; return; }
      nodeTextContent.set?.call(this, s);
    },
  });
  Object.defineProperty(span, "__bcTextPatched", { value: true });
}

/** Makes recharts' measurement span (once) with the in-place text setter. Safe to call more than once. */
export function installChartMeasureSpan(doc: Document | undefined = typeof document !== "undefined" ? document : undefined): HTMLElement | null {
  if (!doc || !doc.body || typeof Node === "undefined") return null;
  const desc = Object.getOwnPropertyDescriptor(Node.prototype, "textContent");
  if (!desc) return null;
  let span = doc.getElementById(RECHARTS_MEASUREMENT_SPAN_ID);
  if (!span) {
    span = doc.createElement("span");
    span.setAttribute("id", RECHARTS_MEASUREMENT_SPAN_ID);
    span.setAttribute("aria-hidden", "true");
    // recharts' own SPAN_STYLE, which it sets again on every measure.
    Object.assign(span.style, { position: "absolute", top: "-20000px", left: "0", padding: "0", margin: "0", border: "none", whiteSpace: "pre" });
    doc.body.appendChild(span);
  }
  patchTextContent(span, desc as TextContentDescriptor);
  return span;
}
