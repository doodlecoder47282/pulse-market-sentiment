// "Copy image" on every card (owner, Sunday, December 13, 2026): one picture of a card as it is drawn, to paste into
// Discord or any chat. Three places use it, none of which moves anything on the page:
//   - a stack's toolbar (WidgetStack: Signals, Regime, Outlook, Chart, Models, Heatseeker, Trade Desk): "Image" opens a
//     list of the stack's cards, and of the cards inside them, and a tap copies one (CardImageMenu);
//   - a stack card's own row while customizing, and a Workspace panel's header: one button for that card;
//   - the HMDI-2 cards (Flow Tide, Net premium, the Contract chart, the Watchlist) on a fixed tab: a button at the right
//     of their Details row, inside the row's own height.
// The capture is client/src/lib/cardImage.ts, loaded only when a button is pressed; the hand-over (clipboard, share
// sheet, download, or press and hold in the iPhone app) is client/src/lib/imageHandOff.ts, started in the click itself.
import { useEffect, useRef, useState, type KeyboardEvent as RKeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Image as ImageIcon, Loader2, X } from "lucide-react";
import { handOverImage, SHARE_SAID, type ShareOutcome } from "@/lib/imageHandOff";
import { useIsDemo } from "@/lib/useEdition";
import { CARD_IMAGE_SOURCES } from "@shared/cardImage";

/** What a button pictures: the card's node(s), found at the click (`self` is the button pressed). */
export interface CardImageSource {
  title: string;
  ticker?: string | null;
  /** The card's registry key, when it has one (names the card's data source in the footer). */
  key?: string | null;
  /** The tab it was listed from, when it has no key (TabImageBar: the tab's source). */
  tab?: string | null;
  nodes: (self: HTMLElement | null) => HTMLElement[];
  /** The card's Copy for AI text, drawn if the capture does not work. */
  aiText?: () => string;
  /** Brings the card on screen first, when it is drawn only there (a Workspace panel pauses off screen). */
  prepare?: () => Promise<void>;
}

/** Longer than a card's own read may last (25 s, models/modelsReads.ts), so it ends in the card drawn or in "not read". */
const READ_WAIT_MS = 30_000;
/**
 * The card's nodes once it has been read. A card still reading (data-state="loading") is a frame with one line over an
 * unseen copy, so its picture came out blank (the Game plan on a Workspace board, December 28, 2026): the button waits,
 * and past READ_WAIT_MS no picture is made.
 */
async function onceRead(now: () => HTMLElement[]): Promise<HTMLElement[]> {
  const reading = (n: HTMLElement) => n.matches('[data-state="loading"]') || n.querySelector('[data-state="loading"]') != null;
  const from = performance.now();
  for (let nodes = now(); ; nodes = now()) {
    if (!nodes.some(reading)) return nodes;
    if (performance.now() - from > READ_WAIT_MS) throw new Error("the card is still reading");
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** One picture at a time, what was said after it, and the press-and-hold picture in the iPhone app. */
export function useCardImage() {
  const demo = useIsDemo();
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<ShareOutcome | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const busyRef = useRef(false);
  // The press-and-hold picture's object URL is given back when it is closed, replaced, or the button leaves the page.
  const shownRef = useRef<string | null>(null);
  useEffect(() => {
    const prev = shownRef.current;
    if (prev && prev !== shown) URL.revokeObjectURL(prev);
    shownRef.current = shown;
  }, [shown]);
  useEffect(() => () => { if (shownRef.current) URL.revokeObjectURL(shownRef.current); }, []);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(null), 6000); return () => clearTimeout(t); }, [said]);
  const run = (src: CardImageSource, self: HTMLElement | null): void => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setSaid(null);
    // Started here, in the click: the capture module is fetched while the clipboard write is already asked for.
    const made = (src.prepare ? src.prepare().catch(() => {}) : Promise.resolve()).then(() => onceRead(() => {
      try { return src.nodes(self).filter((n) => n && n.isConnected); } catch { return []; }
    })).then((nodes) => {
      if (!nodes.length) throw new Error("the card is not drawn");
      const target = { nodes, title: src.title, ticker: src.ticker ?? null, key: src.key ?? null, tab: src.tab ?? null, aiText: src.aiText ?? null, sample: demo };
      return import("@/lib/cardImage").then((m) => m.madeForHandOver(target));
    });
    void handOverImage(made, setShown, (o) => { const h = window.__bcCardImage; if (h?.last) h.last.outcome = o; })
      .catch((): ShareOutcome => "failed")
      .then((o) => { setSaid(o); busyRef.current = false; setBusy(false); });
  };
  return { run, busy, said, shown, close: () => setShown(null) };
}

/** The line said after a picture, under its button; and the picture to press and hold in the iPhone app. */
export function CardImageSaid({ said, testId, align = "right" }: { said: ShareOutcome | null; testId: string; align?: "left" | "right" }) {
  return (
    <span role="status" aria-live="polite" data-testid={testId} data-outcome={said ?? undefined} data-bc-image-skip=""
      className={said ? `absolute ${align === "right" ? "right-0" : "left-0"} top-full z-30 mt-1 whitespace-nowrap rounded-md border border-border/60 bg-background px-2 py-1 text-[13px] text-foreground shadow` : "sr-only"}>
      {said ? SHARE_SAID[said] : ""}
    </span>
  );
}
export function CardImageShown({ url, onClose }: { url: string | null; onClose: () => void }) {
  if (!url) return null;
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/90 p-4" data-testid="card-image-shown" data-no-swipe="" data-bc-image-skip="">
      <img src={url} alt="The card's image" className="max-h-[80vh] max-w-full rounded-md" />
      <button type="button" onClick={onClose} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-md border border-border/60 px-3 text-[13px] text-foreground">
        <X className="h-4 w-4" aria-hidden="true" /> Close
      </button>
    </div>
  );
}

/** One card's button: an image mark with its name for screen readers ("Copy image of Flow Tide"). */
export function CardImageButton({ source, testId, className, size = "h-11 w-11 lg:h-8 lg:w-8" }: { source: CardImageSource; testId: string; className?: string; size?: string }) {
  const { run, busy, said, shown, close } = useCardImage();
  return (
    <span className={`relative inline-flex ${className ?? ""}`} data-bc-image-skip="" data-bc-image-key={source.key ?? undefined}>
      <button type="button" onClick={(e) => run(source, e.currentTarget)} disabled={busy} data-testid={testId}
        aria-label={`Copy image of ${source.title}`} title="Copy image"
        className={`inline-flex ${size} shrink-0 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted/30 hover:text-foreground disabled:opacity-60`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImageIcon className="h-4 w-4" aria-hidden="true" />}
      </button>
      <CardImageSaid said={said} testId={`${testId}-said`} />
      <CardImageShown url={shown} onClose={close} />
    </span>
  );
}

/** A card the stack's list offers: a stack card, or a card inside one (indented). */
export interface CardImageEntry { id: string; title: string; inner: boolean; source: CardImageSource }

/**
 * The stack toolbar's "Image" button and its list. The list is read from the page when it opens (the cards drawn now,
 * and the cards inside each that carry their own name), so it costs nothing until it is opened.
 */
export function CardImageMenu({ tab, entries, toolClass, portal = false, label = "Image" }: { tab: string; /** The button's word where the tab has a picture of its own beside it. */ label?: string; entries: (self: HTMLElement | null) => CardImageEntry[]; toolClass: string;
  /** Drawn on the page's top layer (fixed, under the button): for a button inside a card, whose later cards would paint over the list. */
  portal?: boolean }) {
  const { run, busy, said, shown, close } = useCardImage();
  const [list, setList] = useState<CardImageEntry[] | null>(null);
  const box = useRef<HTMLSpanElement | null>(null);
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (!list || !portal) return;
    const place = () => { const r = box.current?.getBoundingClientRect(); if (r) setAt({ top: Math.round(r.bottom + 4), right: Math.max(8, Math.round(window.innerWidth - r.right)) }); };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => { window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place); };
  }, [list, portal]);
  useEffect(() => {
    if (!list) return;
    const away = (e: PointerEvent) => { const t = e.target as Node; if (box.current && !box.current.contains(t) && !menu.current?.contains(t)) setList(null); };
    // Escape closes the list and gives the focus back to the Image button.
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setList(null); box.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true }); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [list]);
  const open = () => { if (list) { setList(null); return; } try { setList(entries(box.current)); } catch { setList([]); } };
  // A menu's keys: the first card takes the focus when the list opens; the arrows, Home and End move between cards.
  const menu = useRef<HTMLDivElement | null>(null);
  useEffect(() => { if (list?.length) menu.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus({ preventScroll: true }); }, [list, at]);
  const keys = (e: RKeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menu.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? []);
    if (!items.length) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const to = e.key === "ArrowDown" ? (at + 1) % items.length : e.key === "ArrowUp" ? (at <= 0 ? items.length - 1 : at - 1) : e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : null;
    if (to == null) return;
    e.preventDefault();
    items[to].focus();
  };
  return (
    <span ref={box} className="relative inline-flex" data-bc-image-skip="">
      <button type="button" onClick={open} disabled={busy} aria-haspopup="menu" aria-expanded={!!list} data-testid={`widgets-image-${tab}`}
        title="Copy a card as an image" aria-label="Copy a card as an image"
        className={`${toolClass} border-border/60 text-muted-foreground hover:border-border hover:text-foreground`}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />}
        {label}
      </button>
      {list && (!portal || at) && wrapPortal(portal, (
        <div ref={menu} onKeyDown={keys} role="menu" aria-label="Copy a card as an image" data-testid={`widgets-image-menu-${tab}`} data-bc-image-skip=""
          style={portal && at ? { position: "fixed", top: at.top, right: at.right } : undefined}
          className={`${portal ? "z-50" : "absolute right-0 top-full z-40 mt-1"} max-h-[60vh] w-[min(320px,calc(100vw-32px))] overflow-y-auto rounded-lg border border-border/60 bg-background p-1 shadow-xl`}>
          <p className="px-2 py-1.5 text-[13px] text-muted-foreground">Copy a card as an image</p>
          {list.length === 0 && <p className="px-2 py-1.5 text-[13px] text-muted-foreground">No card is drawn yet.</p>}
          {list.map((e) => (
            <button key={e.id} type="button" role="menuitem" tabIndex={-1} data-testid={`widgets-image-item-${e.id}`}
              onClick={(ev) => { setList(null); run(e.source, ev.currentTarget); }}
              className={`flex min-h-[44px] w-full items-center gap-2 rounded-md px-2 text-left text-[13px] text-foreground/90 transition hover:bg-muted/30 lg:min-h-[36px] ${e.inner ? "pl-6 text-muted-foreground" : ""}`}>
              <ImageIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="min-w-0 break-words">{e.title}</span>
            </button>
          ))}
        </div>
      ))}
      <CardImageSaid said={said} testId={`widgets-image-said-${tab}`} />
      <CardImageShown url={shown} onClose={close} />
    </span>
  );
}

/** The list on the page's top layer (document.body) when asked, else where it is. */
function wrapPortal(on: boolean, node: ReactNode): ReactNode { return on && typeof document !== "undefined" ? createPortal(node, document.body) : node; }

/** A card's own name inside a stack card: its first heading, else its id in words. */
export function innerCardTitle(el: HTMLElement): string {
  // A name the card gives itself first (data-card-title="Headlines"), else its first heading as drawn: innerText keeps
  // the gap between a heading's parts ("FED" and "1 story" are two lines, not "FED1 story").
  const named = el.querySelector<HTMLElement>("[data-card-title]");
  const h = named ?? el.querySelector<HTMLElement>("h1, h2, h3, h4, .bc-poster");
  const t = ((named?.getAttribute("data-card-title") || "") || (h?.innerText ?? h?.textContent ?? "")).replace(/\s+/g, " ").trim();
  if (t && t.length <= 60) return t;
  const id = el.getAttribute("data-card");
  if (id) return id.replace(/[-_]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
  // A card with no heading and no id: the label just above it (Cosmos's "Planet Positions"), else its first line.
  const above = labelAbove(el);
  if (above) return above;
  const first = (el.innerText || "").split("\n").map((x) => x.replace(/\s+/g, " ").trim()).find((x) => x.length >= 3) ?? "Card";
  return first.length > 48 ? `${first.slice(0, 47)}…` : first;
}

/** The short label drawn just above a card (its own sibling, or its parent's when it is the parent's first child). */
function labelAbove(el: HTMLElement): string | null {
  let n: HTMLElement | null = el;
  for (let i = 0; i < 2 && n; i++) {
    const prev = n.previousElementSibling as HTMLElement | null;
    if (prev) {
      if (prev.matches("button, a, input, select, label, [data-bc-image-skip], [hidden]") || prev.querySelector(CARD_LIKE) || prev.matches(CARD_LIKE)) return null;
      const t = (prev.innerText || "").replace(/\s+/g, " ").trim();
      return t.length >= 3 && t.length <= 60 && !(prev.innerText || "").trim().includes("\n") ? t : null;
    }
    n = n.parentElement;
  }
  return null;
}

/** The cards inside a stack card that carry their own id (data-card), worth a picture of their own. */
export function innerCards(nodes: HTMLElement[]): HTMLElement[] {
  const out: HTMLElement[] = [];
  const outer = nodes.reduce((h, n) => h + n.getBoundingClientRect().height, 0);
  for (const n of nodes) for (const el of Array.from(n.querySelectorAll<HTMLElement>("[data-card]"))) {
    if (out.some((o) => o.contains(el))) continue;
    const r = el.getBoundingClientRect();
    if (r.height < 60 || r.width < 120 || r.height > outer * 0.9) continue;
    out.push(el);
  }
  return out;
}

/** What counts as a card when a tab is read for its cards: a named card, or a glass or card box. */
const CARD_LIKE = "[data-card], .bc-glass-card, .bc-surface, [class*='bg-card'], .cm-card, .take5-panel, [class*='crypto-card']";
/** Controls: a small one is never a card, whatever its box looks like (Copy for AI is drawn on bg-card/40). */
const CONTROL = "button, a, input, select, textarea, label, summary, [role='button'], [role='tab'], [role='menuitem']";

/**
 * The cards drawn in `root` (a tab's panel), top to bottom: each named card (data-card) or card box, the outermost
 * one unless it is taller than two and a half screens and holds cards of its own (a whole tab drawn in one box is
 * offered card by card). `skip` leaves some out (a stack's own cards, listed by the stack).
 */
export function discoverCards(root: HTMLElement | null, skip?: (el: HTMLElement) => boolean): HTMLElement[] {
  if (!root) return [];
  const tall = Math.max(900, window.innerHeight * 2.5);
  const shown = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    if (r.height < 48 || r.width < 160) return false;
    const cv = (el as unknown as { checkVisibility?: (o: Record<string, boolean>) => boolean }).checkVisibility;
    return typeof cv !== "function" || cv.call(el, { visibilityProperty: true, contentVisibilityAuto: true });
  };
  // A control (or a box inside one) is not a card unless it is card-sized (a whole card drawn as a link or a button).
  const control = (el: HTMLElement) => { const c = el.closest<HTMLElement>(CONTROL); return !!c && c.getBoundingClientRect().height < 120; };
  const all = Array.from(root.querySelectorAll<HTMLElement>(CARD_LIKE)).filter((el) => !el.closest("[data-bc-image-skip], [role='menu'], [role='dialog']") && !control(el) && !(skip?.(el)) && shown(el));
  const kept: HTMLElement[] = [];
  for (const el of all) {
    if (kept.some((k) => k.contains(el))) continue;
    // A whole tab drawn in one box, or a box that groups cards (data-bc-image-group: Edge Lab's briefing and panels), is
    // offered card by card at every width, so the list is the same on a phone and a desktop.
    if ((el.hasAttribute("data-bc-image-group") || el.getBoundingClientRect().height > tall) && all.some((o) => o !== el && el.contains(o))) continue;
    kept.push(el);
  }
  // A tab drawn in its own style with no card box (Take Five): its sections, the panel's drawn children.
  if (!kept.length) {
    let box: HTMLElement = root;
    while (box.children.length === 1 && box.firstElementChild instanceof HTMLElement) box = box.firstElementChild;
    for (const el of Array.from(box.children) as HTMLElement[]) if (!el.closest("[data-bc-image-skip]") && !el.hasAttribute("data-bc-image-skip") && !control(el) && shown(el)) kept.push(el);
  }
  return kept;
}

/**
 * The list entries for the cards `discoverCards` finds (ids "tab-<n>"), for a tab without a stack or beside one. Each
 * names its source by the card it is (its own Copy image button's key, or its data-card when that is a registered key),
 * else by `tab` (a tab with no stack); with neither the footer says the notice alone.
 */
export function discoveredEntries(root: HTMLElement | null, skip?: (el: HTMLElement) => boolean, tab?: string | null): CardImageEntry[] {
  return discoverCards(root, skip).map((el, i) => {
    const title = innerCardTitle(el);
    const slug = (el.getAttribute("data-card") ?? title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "card";
    const keys = new Set(Array.from(el.querySelectorAll("[data-bc-image-key]")).map((x) => x.getAttribute("data-bc-image-key") || "").filter(Boolean));
    const own = el.getAttribute("data-card");
    const key = keys.size === 1 ? [...keys][0] : own && Object.prototype.hasOwnProperty.call(CARD_IMAGE_SOURCES, own) ? own : null;
    return { id: `tab-${i + 1}-${slug}`, title, inner: false, source: { title, key, tab: key ? null : tab ?? null, nodes: () => (el.isConnected ? [el] : []) } };
  });
}

/**
 * Copy image for a tab with no Customize stack (Cosmos, News, Take Five, Edge Lab, Crypto): one "Image" button listing
 * every card the tab draws now. It sits in a row the tab already has (the tab's headline, the first card's heading),
 * so it takes no row of its own and nothing under it moves.
 */
export function TabImageBar({ tab }: { tab: string }) {
  return (
    <span className="inline-flex shrink-0" data-bc-image-skip="" data-testid={`tab-image-bar-${tab}`}>
      <CardImageMenu tab={tab} portal toolClass="inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-md border px-3 text-[12px] font-mono uppercase tracking-wider transition disabled:opacity-50 lg:min-h-[36px] lg:text-[13px]"
        entries={(self) => discoveredEntries((self?.closest("[role='tabpanel']") as HTMLElement | null) ?? null, undefined, tab)} />
    </span>
  );
}
