import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  EDGE_COLOUR_DEFAULT, EDGE_COLOUR_KEY, EDGE_STRENGTH_DEFAULT, EDGE_STRENGTH_KEY, GLASS_DEFAULT, GLASS_STORAGE_KEY,
  clampEdgeColour, clampEdgeStrength, clampGlass, edgeIsOff, type EdgeColourId,
} from "@shared/glass";

type Theme = "light" | "dark";

/**
 * Background style for the dark theme. "navy" is the default (institutional
 * navy); "navy-glow" adds a soft light at the top; "graphite" is a neutral
 * blue-grey; "black" is the original night desk with the amber accent.
 * Stored per device; the app works the same without storage.
 */
export type BackgroundStyle = "navy" | "navy-glow" | "graphite" | "black";
export const BACKGROUND_STYLES: { id: BackgroundStyle; label: string; note: string; swatch: string; accent: string }[] = [
  { id: "navy", label: "Navy", note: "Institutional navy (default)", swatch: "#0A1324", accent: "#5B9BFF" },
  { id: "navy-glow", label: "Navy glow", note: "Navy with a soft light at the top", swatch: "#0F2240", accent: "#5B9BFF" },
  { id: "graphite", label: "Graphite", note: "Neutral blue-grey", swatch: "#15181E", accent: "#6EA8FF" },
  { id: "black", label: "Black", note: "The original night desk, amber accent", swatch: "#121212", accent: "#F5A524" },
];
const BG_KEY = "batcave:background";
const BG_COLOR: Record<BackgroundStyle, string> = { navy: "#0A1324", "navy-glow": "#0A1324", graphite: "#15181E", black: "#121212" };

function getInitialBackground(): BackgroundStyle {
  try {
    const v = window.localStorage.getItem(BG_KEY);
    if (v && BACKGROUND_STYLES.some((b) => b.id === v)) return v as BackgroundStyle;
  } catch { /* storage blocked: default */ }
  return "navy";
}

/** Liquid glass: the saved value (0 Clear to 1 Solid), or Frosted when nothing usable is saved or storage is blocked. */
function getInitialGlass(): number {
  try {
    const v = window.localStorage.getItem(GLASS_STORAGE_KEY);
    if (v != null) return clampGlass(v);
  } catch { /* storage blocked: default */ }
  return GLASS_DEFAULT;
}

/** The edge light (Settings > Edge colour, Edge strength): the saved choice, or Amber at Subtle when nothing usable is
 *  saved or storage is blocked. */
function getInitialEdgeColour(): EdgeColourId {
  try {
    const v = window.localStorage.getItem(EDGE_COLOUR_KEY);
    if (v != null) return clampEdgeColour(v);
  } catch { /* storage blocked: default */ }
  return EDGE_COLOUR_DEFAULT;
}
function getInitialEdgeStrength(): number {
  try {
    const v = window.localStorage.getItem(EDGE_STRENGTH_KEY);
    if (v != null) return clampEdgeStrength(v);
  } catch { /* storage blocked: default */ }
  return EDGE_STRENGTH_DEFAULT;
}

/** Why the panels are held solid whatever is saved: the device asked for it. Null when they are not. */
export type GlassForcedBy = "reduced-transparency" | "more-contrast" | "unsupported" | "light-theme" | null;
const FORCED_QUERIES: { q: string; by: Exclude<GlassForcedBy, null | "light-theme"> }[] = [
  { q: "(prefers-reduced-transparency: reduce)", by: "reduced-transparency" },
  { q: "(prefers-contrast: more)", by: "more-contrast" },
];
function readGlassForced(): GlassForcedBy {
  try {
    for (const f of FORCED_QUERIES) if (window.matchMedia(f.q).matches) return f.by;
  } catch { /* no matchMedia: not forced */ }
  // A browser without :has() keeps the glass off, as before (index.css). A one-time feature test: the glass rules themselves no longer use :has().
  try {
    if (!window.CSS?.supports?.("selector(:has(*))")) return "unsupported";
  } catch { return "unsupported"; }
  return null;
}

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
  setTheme: (t: Theme) => void;
  compact: boolean;
  toggleCompact: () => void;
  background: BackgroundStyle;
  setBackground: (b: BackgroundStyle) => void;
  /** Liquid glass: how solid the panels are, 0 (Clear) to 1 (Solid). Saved on this device. */
  glass: number;
  setGlass: (v: number) => void;
  glassForcedBy: GlassForcedBy;
  /** The edge light on opened sections and glass rims: its colour and strength (0 Off to 1 Bold). Saved on this device. */
  edgeColour: EdgeColourId;
  setEdgeColour: (c: EdgeColourId) => void;
  edgeStrength: number;
  setEdgeStrength: (v: number) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

// Sandbox iframe blocks localStorage, so we seed from system preference on mount
// and keep state purely in memory. User's toggle persists only within the session.
function getInitialTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  try {
    const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    return prefersDark ? "dark" : "dark"; // default dark — batcave aesthetic
  } catch {
    return "dark";
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [compact, setCompact] = useState<boolean>(false);
  const [background, setBackgroundState] = useState<BackgroundStyle>(getInitialBackground);
  const setBackground = (b: BackgroundStyle) => {
    setBackgroundState(b);
    try { window.localStorage.setItem(BG_KEY, b); } catch { /* per-device convenience only */ }
  };

  const [glass, setGlassState] = useState<number>(getInitialGlass);
  const [deviceForced, setGlassForcedBy] = useState<GlassForcedBy>(readGlassForced);
  // Liquid glass applies to the dark themes; the light theme stays solid (its colours were made for an opaque white).
  const glassForcedBy: GlassForcedBy = deviceForced ?? (theme === "light" ? "light-theme" : null);
  const setGlass = (v: number) => {
    const c = clampGlass(v);
    setGlassState(c);
    try { window.localStorage.setItem(GLASS_STORAGE_KEY, String(c)); } catch { /* per-device convenience only */ }
  };

  const [edgeColour, setEdgeColourState] = useState<EdgeColourId>(getInitialEdgeColour);
  const [edgeStrength, setEdgeStrengthState] = useState<number>(getInitialEdgeStrength);
  const setEdgeColour = (c: EdgeColourId) => {
    const v = clampEdgeColour(c);
    setEdgeColourState(v);
    try { window.localStorage.setItem(EDGE_COLOUR_KEY, v); } catch { /* per-device convenience only */ }
  };
  const setEdgeStrength = (x: number) => {
    const v = clampEdgeStrength(x);
    setEdgeStrengthState(v);
    try { window.localStorage.setItem(EDGE_STRENGTH_KEY, String(v)); } catch { /* per-device convenience only */ }
  };
  // The edge light: one attribute for the colour and one custom property for the strength (index.css, "Opened sections").
  // client/index.html sets the same two before first paint.
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute("data-edge", edgeColour);
    root.style.setProperty("--bc-edge", String(edgeStrength));
    // At Off (whatever Settings names Off: shared/glass.ts, edgeIsOff) no rim is drawn and a card's Details keeps its
    // grey top line (index.css).
    if (edgeIsOff(edgeStrength)) root.setAttribute("data-edge-off", "");
    else root.removeAttribute("data-edge-off");
  }, [edgeColour, edgeStrength]);

  // One custom property drives every surface (index.css, "Batcave liquid glass"). client/index.html sets the
  // same two things before first paint, so there is no flash; this keeps them in step after a change.
  useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--bc-glass", glassForcedBy ? "1" : String(glass));
    if (glass >= 0.995 || glassForcedBy) root.setAttribute("data-glass", "solid");
    else root.removeAttribute("data-glass");
  }, [glass, glassForcedBy]);

  useEffect(() => {
    let lists: MediaQueryList[] = [];
    try { lists = FORCED_QUERIES.map((f) => window.matchMedia(f.q)); } catch { return; }
    const onChange = () => setGlassForcedBy(readGlassForced());
    for (const l of lists) l.addEventListener?.("change", onChange);
    return () => { for (const l of lists) l.removeEventListener?.("change", onChange); };
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-bg", background);
    // The browser/phone chrome colour follows the background.
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta && theme === "dark") meta.setAttribute("content", BG_COLOR[background]);
  }, [background, theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
      root.classList.remove("light");
    } else {
      root.classList.add("light");
      root.classList.remove("dark");
    }
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (compact) root.setAttribute("data-compact", "1");
    else root.removeAttribute("data-compact");
  }, [compact]);

  const toggleTheme = () => setTheme((t) => (t === "dark" ? "light" : "dark"));
  const toggleCompact = () => setCompact((c) => !c);

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme, setTheme, compact, toggleCompact, background, setBackground, glass, setGlass, glassForcedBy, edgeColour, setEdgeColour, edgeStrength, setEdgeStrength }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
