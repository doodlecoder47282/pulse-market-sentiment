// CosmosPanel.tsx — Cosmos tab for the Pulse Batcave terminal.
//
// CONTEXT ONLY, FOR ENTERTAINMENT, NOT A TRADING SIGNAL (review finding 5.3).
// The tab shows sky facts with an evidence label per item; it renders no
// trade instruction, direction call, size or alert, and no other panel or
// engine reads Cosmos output as a signal.
//
// Combines financial-astrology reference content (taxonomy, books, papers,
// reading rules) with the live astronomy engine in server/cosmos.ts
// (planetary positions, aspects, lunar phase, NOAA Kp). Every taxonomy entry
// shows whether the sky event is happening now and its evidence level.
//
// Design language: gold/blue/green accents on near-black, Georgia serif
// body, monospace labels, tier badges, rows with evidence labels.

import { etTimeLabel } from "@shared/etTime";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

// ─── Types (mirror server/cosmos.ts) ────────────────────────────────────────
type CosmosResponse = {
  snapshot: {
    generatedAt: string;
    positions: Array<{
      id: string; label: string; glyph: string; sign: string; signGlyph: string;
      degInSign: number; longitude: number; retrograde: boolean; speed: number;
    }>;
    aspects: Array<{
      a: string; b: string; aspect: string; angle: number; orb: number;
      applying: boolean; quality: string; score: number;
    }>;
    lunarPhase: { name: string; illumination: number; angle: number };
    voidOfCourse: { active: boolean; nextSignAt?: string; nextSign?: string };
    bradley: { value: number; trend: "rising" | "falling"; zone: "high" | "low" | "neutral" };
    financialSignals: Array<{ id: string; severity: "high" | "medium" | "info"; headline: string; detail: string; evidence?: string }>;
    zodiacReadings: Array<{ sign: string; glyph: string; element: string; tone: string; reading: string; rulingPlanet: string }>;
    natalTransits: Array<{
      symbol: string; natalName: string; score: number;
      aspects: Array<{ transitingPlanet: string; aspect: string; natalPlanet: string; orb: number; applying: boolean }>;
    }>;
    dailyBriefMarkdown: string;
    disclaimer?: string;
  };
  kp: {
    fetchedAt: string; current: number | null; max24h: number | null;
    stormActive: boolean; recent: Array<{ time: string; kp: number }>;
    forecast: Array<{ time: string; kp: number }>; error?: string;
  } | null;
  taxonomy: Array<{
    id: string; name: string; category: "planetary" | "lunar" | "solar_geomag" | "cycle_gann";
    tags: string[]; description: string; weight: string; evidence?: string;
  }>;
  taxonomyLive: Record<string, {
    id: string; active: boolean; strength: number;
    currentValue?: string; badge?: string;
  }>;
  books: Array<{ title: string; authors: string; publisher: string; tier: 1 | 2 | 3; tags: string[]; summary: string; score?: number }>;
  papers: Array<{ title: string; source: string; finding: string; badge: string; category: "fed" | "university" }>;
  rules: Array<{ id: string; title: string; color: "gold" | "blue" | "green"; body: string }>;
  honestEdge: string;
};

type SubTab = "live" | "taxonomy" | "academic" | "edge" | "books";

type OutlookEvent = {
  date: string;
  dayOffset: number;
  type: string;
  headline: string;
  detail: string;
  severity: "high" | "medium" | "low";
  /** Deprecated: always "neutral" on current servers; not displayed. */
  bias: "bullish" | "bearish" | "neutral" | "volatile";
  evidence?: string;
};

type OutlookHorizon = {
  horizon: "weekly" | "monthly";
  startDate: string;
  endDate: string;
  events: OutlookEvent[];
  /** Deprecated: always "neutral" on current servers; not displayed (no direction calls). */
  netBias: "bullish" | "bearish" | "mixed" | "neutral";
  keyDates: string[];
  markdown: string;
  claude: string | null;
  gpt: string | null;
  errors: { claude: string | null; gpt: string | null };
  /** sentences removed by the server's deterministic trade-instruction filter */
  filteredSentences?: { claude: number; gpt: number };
};

type OutlookResponse = {
  weekly: OutlookHorizon;
  monthly: OutlookHorizon;
  meta: {
    llmEnhancersEnabled: { claude: boolean; gpt: boolean };
    generatedAt: string;
    llmCachedAt?: string;
  };
};

const COSMOS_DISCLAIMER_FALLBACK =
  "Cosmos is sky context for entertainment, not a trading signal. Nothing here is a trade instruction, direction call, position size or alert, and no other Batcave engine reads it.";

// ─── Palette tokens (match intel brief HTML) ────────────────────────────────
const ACCENT_GOLD = "#c8a96e";
const ACCENT_BLUE = "#7eb8d4";
const ACCENT_GREEN = "#6ec8a0";
const ACCENT_DANGER = "#d46e6e";
const MUTED = "#8a8a9a";
/** Small text: its own size, and never under 13 px on a computer or 11 px on a phone (--cm-small, set on .cosmos-panel). */
const small = (px: number) => `max(${px}px, var(--cm-small, 13px))`;
const TEXT = "#e8e4dc";
const BG2 = "rgba(20, 20, 24, 0.6)";
const BG3 = "rgba(26, 26, 32, 0.8)";
const BORDER_COL = "rgba(42, 42, 53, 0.8)";

// ─── Solar-system SVG diagram ───────────────────────────────────────────────
// Real planetary longitudes placed on orbital rings. Scaled so outer planets
// fit without distortion. Saturn+Uranus+Neptune+Pluto use log-ish compression.
// Deterministic starfield — same seed every render so the stars don't jitter.
function seededStars(count: number, w: number, h: number, seed = 1) {
  const out: Array<{ x: number; y: number; r: number; o: number }> = [];
  let s = seed;
  const rand = () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
  for (let i = 0; i < count; i++) {
    const r = rand();
    out.push({
      x: rand() * w,
      y: rand() * h,
      r: r < 0.85 ? 0.4 + rand() * 0.6 : 0.9 + rand() * 1.1,
      o: 0.25 + rand() * 0.7,
    });
  }
  return out;
}

function SolarSystemDiagram({
  positions,
  aspects,
}: {
  positions: CosmosResponse["snapshot"]["positions"];
  aspects: CosmosResponse["snapshot"]["aspects"];
}) {
  const size = 640;
  const cx = size / 2;
  const cy = size / 2;
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [hoverPos, setHoverPos] = useState<{ x: number; y: number } | null>(null);

  // Orbital radii in px. Tuned to fit the larger 640x640 canvas. Earth is
  // invisible (we're geocentric) but Sun sits at cx,cy.
  const RINGS: Record<string, { r: number; color: string; size: number; hi: string; lo: string }> = {
    moon:    { r:  52, color: "#d8d8d8", size: 7,  hi: "#f2f2f2", lo: "#8a8a8a" },
    mercury: { r:  86, color: "#b8b0a0", size: 6,  hi: "#d5ccb7", lo: "#6e695f" },
    venus:   { r: 120, color: "#e8c178", size: 9,  hi: "#ffdb98", lo: "#8c7240" },
    sun:     { r:   0, color: "#ffcc4a", size: 18, hi: "#fff1a8", lo: "#cc7a00" }, // center
    mars:    { r: 160, color: "#cc6a4a", size: 8,  hi: "#e88a6a", lo: "#7a3a24" },
    jupiter: { r: 208, color: "#d8b878", size: 14, hi: "#f2d8a2", lo: "#8a6e44" },
    saturn:  { r: 244, color: "#c8a074", size: 12, hi: "#e8c498", lo: "#7a5c40" },
    uranus:  { r: 272, color: "#78c0d0", size: 9,  hi: "#a8e0ee", lo: "#446a78" },
    neptune: { r: 292, color: "#4a78c8", size: 9,  hi: "#7aa0e8", lo: "#2a4478" },
    pluto:   { r: 308, color: "#a88078", size: 6,  hi: "#c8a098", lo: "#604040" },
  };

  const glyphs: Record<string, string> = {
    sun: "☉", moon: "☽", mercury: "☿", venus: "♀", mars: "♂",
    jupiter: "♃", saturn: "♄", uranus: "♅", neptune: "♆", pluto: "♇",
  };

  const labels: Record<string, string> = {
    sun: "Sun", moon: "Moon", mercury: "Mercury", venus: "Venus", mars: "Mars",
    jupiter: "Jupiter", saturn: "Saturn", uranus: "Uranus", neptune: "Neptune", pluto: "Pluto",
  };

  // Compute planet screen positions once for aspect lines + hover lookup
  const screen: Record<string, { x: number; y: number }> = {};
  for (const p of positions) {
    const ring = RINGS[p.id];
    if (!ring) continue;
    if (p.id === "sun") {
      screen[p.id] = { x: cx, y: cy };
      continue;
    }
    const ang = (p.longitude - 90) * (Math.PI / 180);
    screen[p.id] = { x: cx + Math.cos(ang) * ring.r, y: cy + Math.sin(ang) * ring.r };
  }

  const stars = seededStars(220, size, size, 42);
  const stars2 = seededStars(80, size, size, 91);

  const hoverPlanet = hoverId ? positions.find((p) => p.id === hoverId) ?? null : null;
  const hoverAspects = hoverId
    ? aspects.filter((a) => a.a === hoverId || a.b === hoverId).slice(0, 5)
    : [];

  const signs = ["♈", "♉", "♊", "♋", "♌", "♍", "♎", "♏", "♐", "♑", "♒", "♓"];
  const signNames = ["Aries", "Taurus", "Gemini", "Cancer", "Leo", "Virgo", "Libra", "Scorpio", "Sagittarius", "Capricorn", "Aquarius", "Pisces"];

  return (
    <div style={{ position: "relative", width: "100%" }}>
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-full h-auto"
        style={{ display: "block", borderRadius: 6, overflow: "hidden" }}
        onMouseLeave={() => { setHoverId(null); setHoverPos(null); }}
      >
        <defs>
          {/* Deep space background — navy to black with nebula smear */}
          <radialGradient id="spaceBg" cx="50%" cy="50%" r="75%">
            <stop offset="0%" stopColor="#0a0618" />
            <stop offset="40%" stopColor="#06030e" />
            <stop offset="100%" stopColor="#020106" />
          </radialGradient>
          {/* Nebula clouds */}
          <radialGradient id="nebulaPurple" cx="35%" cy="30%" r="40%">
            <stop offset="0%" stopColor="#6a2a9a" stopOpacity="0.22" />
            <stop offset="60%" stopColor="#3a1464" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="nebulaBlue" cx="72%" cy="68%" r="38%">
            <stop offset="0%" stopColor="#1e4a8a" stopOpacity="0.20" />
            <stop offset="60%" stopColor="#0a1e42" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="nebulaRose" cx="22%" cy="80%" r="32%">
            <stop offset="0%" stopColor="#a04068" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>

          {/* Sun radial glow */}
          <radialGradient id="sunGlow">
            <stop offset="0%" stopColor="#fff5c4" stopOpacity="1" />
            <stop offset="30%" stopColor="#ffcc4a" stopOpacity="0.9" />
            <stop offset="70%" stopColor="#ff8800" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#ff6600" stopOpacity="0" />
          </radialGradient>

          {/* Planet sphere gradients — built dynamically per planet */}
          {Object.entries(RINGS).map(([id, ring]) => (
            <radialGradient key={id} id={`planet-${id}`} cx="35%" cy="35%" r="75%">
              <stop offset="0%" stopColor={ring.hi} stopOpacity="1" />
              <stop offset="55%" stopColor={ring.color} stopOpacity="1" />
              <stop offset="100%" stopColor={ring.lo} stopOpacity="1" />
            </radialGradient>
          ))}

          {/* Glow filter used on hover + retrograde */}
          <filter id="planetGlow" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="3" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="bigGlow" x="-120%" y="-120%" width="340%" height="340%">
            <feGaussianBlur stdDeviation="6" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>

          {/* Milky-way band gradient */}
          <linearGradient id="milkyWay" x1="0%" y1="15%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#5a4a8a" stopOpacity="0" />
            <stop offset="45%" stopColor="#6a5a9a" stopOpacity="0.10" />
            <stop offset="55%" stopColor="#6a5a9a" stopOpacity="0.10" />
            <stop offset="100%" stopColor="#5a4a8a" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* 1. Space background */}
        <rect x="0" y="0" width={size} height={size} fill="url(#spaceBg)" />

        {/* 2. Milky-way band across */}
        <rect x="0" y="0" width={size} height={size} fill="url(#milkyWay)" />

        {/* 3. Nebula clouds */}
        <rect x="0" y="0" width={size} height={size} fill="url(#nebulaPurple)" />
        <rect x="0" y="0" width={size} height={size} fill="url(#nebulaBlue)" />
        <rect x="0" y="0" width={size} height={size} fill="url(#nebulaRose)" />

        {/* 4. Starfield — small faint stars */}
        {stars.map((st, i) => (
          <circle key={`s-${i}`} cx={st.x} cy={st.y} r={st.r} fill="#e8e4dc" opacity={st.o} />
        ))}
        {/* Brighter/bigger stars with subtle glow */}
        {stars2.map((st, i) => (
          <circle key={`b-${i}`} cx={st.x} cy={st.y} r={st.r * 1.3} fill="#ffffff" opacity={Math.min(0.95, st.o + 0.2)} filter="url(#planetGlow)" />
        ))}

        {/* 5. Zodiac rim — subtle outer ring + sign glyphs */}
        <circle cx={cx} cy={cy} r={size / 2 - 10} fill="none" stroke="rgba(200,169,110,0.25)" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={size / 2 - 28} fill="none" stroke="rgba(200,169,110,0.10)" strokeWidth="0.5" />
        {Array.from({ length: 12 }).map((_, i) => {
          const ang = (i * 30 - 90) * (Math.PI / 180);
          const x1 = cx + Math.cos(ang) * (size / 2 - 28);
          const y1 = cy + Math.sin(ang) * (size / 2 - 28);
          const x2 = cx + Math.cos(ang) * (size / 2 - 10);
          const y2 = cy + Math.sin(ang) * (size / 2 - 10);
          const tx = cx + Math.cos(ang + (15 * Math.PI / 180)) * (size / 2 - 19);
          const ty = cy + Math.sin(ang + (15 * Math.PI / 180)) * (size / 2 - 19);
          return (
            <g key={`z-${i}`}>
              <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="rgba(200,169,110,0.30)" strokeWidth="0.75" />
              <text x={tx} y={ty} textAnchor="middle" dominantBaseline="middle" fontSize="13" fill={ACCENT_GOLD} opacity="0.75">{signs[i]}</text>
            </g>
          );
        })}

        {/* 6. Orbital rings — glowing very subtle */}
        {Object.entries(RINGS).filter(([id]) => id !== "sun").map(([id, ring]) => (
          <circle
            key={`ring-${id}`}
            cx={cx} cy={cy} r={ring.r}
            fill="none"
            stroke={hoverId === id ? "rgba(200,169,110,0.6)" : "rgba(200,169,110,0.15)"}
            strokeWidth={hoverId === id ? 0.8 : 0.5}
            strokeDasharray="2 5"
          />
        ))}

        {/* 7. Active aspect lines (dashed, faint) when hovering a planet */}
        {hoverId && hoverAspects.map((a, i) => {
          const other = a.a === hoverId ? a.b : a.a;
          const src = screen[hoverId];
          const dst = screen[other];
          if (!src || !dst) return null;
          const aspectColor =
            a.quality === "hard" ? ACCENT_DANGER
            : a.quality === "soft" ? ACCENT_GREEN
            : ACCENT_GOLD;
          return (
            <line
              key={`asp-${i}`}
              x1={src.x} y1={src.y} x2={dst.x} y2={dst.y}
              stroke={aspectColor}
              strokeWidth="1"
              strokeDasharray="3 4"
              opacity="0.55"
            />
          );
        })}

        {/* 8. Sun corona + disc */}
        <circle cx={cx} cy={cy} r={52} fill="url(#sunGlow)" filter="url(#bigGlow)" />
        <circle cx={cx} cy={cy} r={RINGS.sun.size} fill="url(#planet-sun)" stroke="#ffdd66" strokeWidth="0.5" filter="url(#planetGlow)" />
        <text x={cx} y={cy + 1} textAnchor="middle" dominantBaseline="middle" fontSize="15" fill="#4a2800" fontWeight="bold" style={{ pointerEvents: "none" }}>{glyphs.sun}</text>

        {/* Invisible hover zone for sun */}
        <circle
          cx={cx} cy={cy} r={RINGS.sun.size + 6}
          fill="transparent"
          style={{ cursor: "pointer" }}
          onMouseEnter={(e) => { setHoverId("sun"); setHoverPos({ x: cx, y: cy }); }}
        />

        {/* 9. Planets */}
        {positions.filter((p) => p.id !== "sun").map((p) => {
          const ring = RINGS[p.id];
          if (!ring) return null;
          const pt = screen[p.id];
          if (!pt) return null;
          const isHovered = hoverId === p.id;
          const r = isHovered ? ring.size + 2 : ring.size;

          return (
            <g key={p.id}>
              {/* Saturn ring detail */}
              {p.id === "saturn" && (
                <ellipse
                  cx={pt.x} cy={pt.y}
                  rx={ring.size * 1.9} ry={ring.size * 0.55}
                  fill="none"
                  stroke="#d8b878"
                  strokeWidth="1.2"
                  opacity="0.75"
                  transform={`rotate(-18 ${pt.x} ${pt.y})`}
                />
              )}

              {/* Retrograde outer halo */}
              {p.retrograde && (
                <circle
                  cx={pt.x} cy={pt.y} r={r + 3.5}
                  fill="none"
                  stroke={ACCENT_DANGER}
                  strokeWidth="1.2"
                  strokeDasharray="2 2"
                  opacity="0.75"
                />
              )}

              {/* Planet disc w/ sphere gradient */}
              <circle
                cx={pt.x} cy={pt.y} r={r}
                fill={`url(#planet-${p.id})`}
                stroke={isHovered ? ACCENT_GOLD : "rgba(0,0,0,0.4)"}
                strokeWidth={isHovered ? 1.5 : 0.5}
                filter="url(#planetGlow)"
                style={{ pointerEvents: "none" }}
              />

              {/* Planet glyph */}
              <text
                x={pt.x} y={pt.y + 1}
                textAnchor="middle" dominantBaseline="middle"
                fontSize={Math.max(13, ring.size + 2)}
                fill="#0d0d12" fontWeight="bold"
                style={{ pointerEvents: "none" }}
              >
                {glyphs[p.id]}
              </text>

              {/* Retrograde marker */}
              {p.retrograde && (
                <text
                  x={pt.x + ring.size + 5} y={pt.y - ring.size - 2}
                  fontSize="13" fill={ACCENT_DANGER} fontFamily="monospace" fontWeight="bold"
                  style={{ pointerEvents: "none" }}
                >℞</text>
              )}

              {/* Invisible enlarged hover hit area */}
              <circle
                cx={pt.x} cy={pt.y} r={ring.size + 8}
                fill="transparent"
                style={{ cursor: "pointer" }}
                onMouseEnter={() => { setHoverId(p.id); setHoverPos(pt); }}
              />
            </g>
          );
        })}

        {/* 10. Constant planet-name labels placed at edge — always visible */}
        {positions.filter((p) => p.id !== "sun").map((p) => {
          const ring = RINGS[p.id];
          if (!ring) return null;
          const pt = screen[p.id];
          if (!pt) return null;
          const angRad = Math.atan2(pt.y - cy, pt.x - cx);
          // Push label outward from the planet a few px
          const lx = pt.x + Math.cos(angRad) * (ring.size + 12);
          const ly = pt.y + Math.sin(angRad) * (ring.size + 12);
          const anchor =
            Math.cos(angRad) > 0.3 ? "start"
            : Math.cos(angRad) < -0.3 ? "end"
            : "middle";
          return (
            <text
              key={`lbl-${p.id}`}
              x={lx} y={ly}
              textAnchor={anchor}
              dominantBaseline="middle"
              fontSize="13"
              fontFamily="monospace"
              fill={hoverId === p.id ? ACCENT_GOLD : MUTED}
              opacity={hoverId && hoverId !== p.id ? 0.3 : 1}
              style={{ pointerEvents: "none", letterSpacing: "0.05em" }}
            >
              {labels[p.id].toUpperCase()}
            </text>
          );
        })}
      </svg>

      {/* Hover tooltip — absolutely positioned div for HTML formatting */}
      {hoverPlanet && hoverPos && (
        <div
          data-testid={`planet-tooltip-${hoverPlanet.id}`}
          style={{
            position: "absolute",
            // Position relative to SVG's viewBox-to-pixel mapping. We use %.
            left: `${(hoverPos.x / size) * 100}%`,
            top: `${(hoverPos.y / size) * 100}%`,
            transform: `translate(${hoverPos.x > size / 2 ? "-110%" : "10%"}, -50%)`,
            background: "rgba(10, 8, 18, 0.96)",
            border: `1px solid ${hoverPlanet.retrograde ? ACCENT_DANGER : ACCENT_GOLD}`,
            borderRadius: 4,
            padding: "10px 14px",
            fontFamily: "monospace",
            fontSize: small(11),
            color: TEXT,
            boxShadow: `0 4px 20px rgba(0,0,0,0.8), 0 0 16px ${hoverPlanet.retrograde ? "rgba(212,110,110,0.25)" : "rgba(200,169,110,0.25)"}`,
            pointerEvents: "none",
            minWidth: 210,
            zIndex: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
            <span style={{ fontSize: 22, color: RINGS[hoverPlanet.id]?.hi ?? ACCENT_GOLD }}>{glyphs[hoverPlanet.id]}</span>
            <span style={{ fontSize: 13, color: ACCENT_GOLD, fontWeight: "bold", letterSpacing: "0.04em" }}>
              {labels[hoverPlanet.id].toUpperCase()}
            </span>
            {hoverPlanet.retrograde && (
              <span style={{ fontSize: small(10), color: ACCENT_DANGER, border: `1px solid ${ACCENT_DANGER}`, padding: "1px 5px", borderRadius: 2 }}>℞ RETRO</span>
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "auto 1fr", gap: "2px 10px", fontSize: small(10.5) }}>
            <span style={{ color: MUTED }}>SIGN</span>
            <span style={{ color: TEXT }}>{hoverPlanet.signGlyph ?? ""} {hoverPlanet.sign}</span>
            <span style={{ color: MUTED }}>DEGREE</span>
            <span style={{ color: TEXT }}>{hoverPlanet.degInSign.toFixed(2)}°</span>
            <span style={{ color: MUTED }}>LONGITUDE</span>
            <span style={{ color: TEXT }}>{hoverPlanet.longitude.toFixed(2)}° ecl</span>
            {hoverPlanet.id !== "sun" && hoverPlanet.id !== "moon" && (
              <>
                <span style={{ color: MUTED }}>MOTION</span>
                <span style={{ color: hoverPlanet.retrograde ? ACCENT_DANGER : ACCENT_GREEN }}>
                  {hoverPlanet.retrograde ? "retrograde" : "direct"}
                </span>
              </>
            )}
          </div>
          {hoverAspects.length > 0 && (
            <div style={{ marginTop: 8, paddingTop: 6, borderTop: `1px solid ${BORDER_COL}` }}>
              <div style={{ fontSize: small(10), color: MUTED, letterSpacing: "0.08em", marginBottom: 3 }}>ACTIVE ASPECTS</div>
              {hoverAspects.map((a, i) => {
                const other = a.a === hoverPlanet.id ? a.b : a.a;
                const color = a.quality === "hard" ? ACCENT_DANGER : a.quality === "soft" ? ACCENT_GREEN : ACCENT_GOLD;
                return (
                  <div key={i} style={{ fontSize: small(10), color: TEXT, marginBottom: 1 }}>
                    <span style={{ color, marginRight: 4 }}>{a.aspect}</span>
                    <span>{glyphs[other]} {labels[other]}</span>
                    <span style={{ color: MUTED, marginLeft: 6 }}>orb {a.orb.toFixed(1)}°</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Component ──────────────────────────────────────────────────────────────
export default function CosmosPanel() {
  const [tab, setTab] = useState<SubTab>("live");

  const { data, isLoading, error } = useQuery<CosmosResponse>({
    queryKey: ["/api/cosmos"],
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/cosmos");
      return res.json();
    },
    refetchInterval: 5 * 60_000,   // 5 min auto-refresh while tab is open
    staleTime: 60_000,              // 1 min before considered stale
    refetchOnWindowFocus: true,     // grab fresh data when user returns
  });

  return (
    <div className="cosmos-panel" style={{ fontFamily: "Georgia, 'Times New Roman', serif", color: TEXT, lineHeight: 1.65 }}>
      <style>{`
        .cosmos-panel { --cm-small: 11px; }
        @media (min-width: 1024px) { .cosmos-panel { --cm-small: 13px; } }
        .cosmos-panel .cm-title { font-family: Georgia, serif; font-size: 20px; color: ${ACCENT_GOLD}; letter-spacing: 0.04em; }
        .cosmos-panel .cm-stamp { font-family: monospace; font-size: max(11px, var(--cm-small)); color: ${MUTED}; border: 1px solid ${BORDER_COL}; padding: 2px 8px; border-radius: 3px; }
        .cosmos-panel .cm-subtitle { font-size: max(12px, var(--cm-small)); color: ${MUTED}; font-style: italic; }
        .cosmos-panel .cm-section-label { font-family: monospace; font-size: max(10px, var(--cm-small)); letter-spacing: 0.12em; color: ${MUTED}; text-transform: uppercase; }
        .cosmos-panel .cm-card { background: ${BG2}; border: 1px solid ${BORDER_COL}; border-radius: 4px; }
        .cosmos-panel .cm-card-title { font-size: 13px; font-weight: bold; color: ${ACCENT_GOLD}; font-family: monospace; }
        .cosmos-panel .cm-card-meta { font-size: max(11px, var(--cm-small)); color: ${MUTED}; font-family: monospace; }
        .cosmos-panel .cm-tag { display: inline-block; font-size: max(10px, var(--cm-small)); font-family: monospace; padding: 2px 7px; border-radius: 2px; margin: 2px 3px 0 0; background: rgba(30, 30, 40, 0.8); color: ${ACCENT_BLUE}; border: 1px solid ${BORDER_COL}; }
        .cosmos-panel .cm-tag.gold { color: ${ACCENT_GOLD}; border-color: ${ACCENT_GOLD}; }
        .cosmos-panel .cm-tag.green { color: ${ACCENT_GREEN}; border-color: ${ACCENT_GREEN}; }
        .cosmos-panel .cm-tag.red { color: ${ACCENT_DANGER}; border-color: ${ACCENT_DANGER}; }
        .cosmos-panel .cm-tier { display: inline-block; font-size: max(10px, var(--cm-small)); font-family: monospace; padding: 1px 8px; margin-left: 8px; border-radius: 2px; }
        .cosmos-panel .cm-tier-1 { background: rgba(200,169,110,0.12); color: ${ACCENT_GOLD}; border: 1px solid rgba(200,169,110,0.3); }
        .cosmos-panel .cm-tier-2 { background: rgba(126,184,212,0.12); color: ${ACCENT_BLUE}; border: 1px solid rgba(126,184,212,0.3); }
        .cosmos-panel .cm-tier-3 { background: rgba(110,200,160,0.12); color: ${ACCENT_GREEN}; border: 1px solid rgba(110,200,160,0.3); }
        .cosmos-panel .cm-signal-row { display: grid; grid-template-columns: 200px 1fr 120px; gap: 12px; align-items: start; padding: 0.7rem 0; border-bottom: 1px solid ${BORDER_COL}; }
        .cosmos-panel .cm-signal-row:last-child { border-bottom: none; }
        .cosmos-panel .cm-signal-row.active { background: rgba(200,169,110,0.05); margin: 0 -1rem; padding-left: 1rem; padding-right: 1rem; box-shadow: inset 3px 0 0 ${ACCENT_GOLD}; }
        .cosmos-panel .cm-signal-name { font-family: monospace; font-size: max(12px, var(--cm-small)); color: ${ACCENT_GOLD}; font-weight: bold; }
        .cosmos-panel .cm-signal-desc { font-size: max(12px, var(--cm-small)); color: ${TEXT}; }
        .cosmos-panel .cm-signal-weight { font-family: monospace; font-size: max(10px, var(--cm-small)); text-align: right; }
        .cosmos-panel .cm-weight-hi { color: ${ACCENT_GREEN}; }
        .cosmos-panel .cm-weight-med { color: ${ACCENT_GOLD}; }
        .cosmos-panel .cm-weight-lo { color: ${MUTED}; }
        .cosmos-panel .cm-edge-block { background: ${BG3}; border-left: 3px solid ${ACCENT_GOLD}; padding: 0.9rem 1rem; border-radius: 0 4px 4px 0; }
        .cosmos-panel .cm-edge-block.blue { border-left-color: ${ACCENT_BLUE}; }
        .cosmos-panel .cm-edge-block.green { border-left-color: ${ACCENT_GREEN}; }
        .cosmos-panel .cm-edge-title { font-family: monospace; font-size: max(11px, var(--cm-small)); color: ${ACCENT_GOLD}; letter-spacing: 0.08em; }
        .cosmos-panel .cm-edge-title.blue { color: ${ACCENT_BLUE}; }
        .cosmos-panel .cm-edge-title.green { color: ${ACCENT_GREEN}; }
        .cosmos-panel .cm-stat-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
        .cosmos-panel .cm-stat { background: ${BG2}; border: 1px solid ${BORDER_COL}; border-radius: 4px; padding: 0.8rem; text-align: center; }
        .cosmos-panel .cm-stat-val { font-family: monospace; font-size: 20px; color: ${ACCENT_GOLD}; font-weight: bold; }
        .cosmos-panel .cm-stat-label { font-size: max(10px, var(--cm-small)); color: ${MUTED}; font-family: monospace; margin-top: 2px; }
        .cosmos-panel .cm-sub-tab { padding: 8px 18px; font-size: max(12px, var(--cm-small)); font-family: monospace; letter-spacing: 0.06em; color: ${MUTED}; cursor: pointer; border-bottom: 2px solid transparent; white-space: nowrap; transition: all 0.15s; background: transparent; border-top: none; border-left: none; border-right: none; }
        /* Each tab keeps its own width: on a phone the five were squeezed into the row and their names printed over each other (measured in CI at 390 px, 2026-12-07). The strip scrolls sideways inside its box instead. */
        .cosmos-panel .cm-sub-tab { flex: 0 0 auto; white-space: nowrap; }
        .cosmos-panel .cm-sub-tab:hover { color: ${TEXT}; }
        .cosmos-panel .cm-sub-tab.active { color: ${ACCENT_GOLD}; border-bottom-color: ${ACCENT_GOLD}; }
        .cosmos-panel .cm-academic-row { padding: 0.7rem 0; border-bottom: 1px solid ${BORDER_COL}; display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: start; }
        .cosmos-panel .cm-academic-row:last-child { border-bottom: none; }
        .cosmos-panel .cm-academic-title { font-size: max(12.5px, var(--cm-small)); color: ${TEXT}; font-weight: 500; }
        .cosmos-panel .cm-academic-source { font-family: monospace; font-size: max(10px, var(--cm-small)); color: ${ACCENT_BLUE}; margin-top: 2px; }
        .cosmos-panel .cm-academic-finding { font-size: max(11.5px, var(--cm-small)); color: ${MUTED}; margin-top: 4px; font-style: italic; }
        .cosmos-panel .cm-badge { font-family: monospace; font-size: max(10px, var(--cm-small)); padding: 2px 6px; border-radius: 2px; white-space: nowrap; }
        .cosmos-panel .cm-badge-fed { background: rgba(126,184,212,0.12); color: ${ACCENT_BLUE}; border: 1px solid rgba(126,184,212,0.3); }
        .cosmos-panel .cm-badge-uni { background: rgba(110,200,160,0.12); color: ${ACCENT_GREEN}; border: 1px solid rgba(110,200,160,0.3); }
        .cosmos-panel .cm-badge-wiley { background: rgba(200,169,110,0.12); color: ${ACCENT_GOLD}; border: 1px solid rgba(200,169,110,0.3); }
        .cosmos-panel .cm-warn { background: rgba(212,110,110,0.06); border: 1px solid rgba(212,110,110,0.25); border-radius: 4px; padding: 0.9rem 1rem; }
        .cosmos-panel .cm-warn-title { font-family: monospace; font-size: max(10px, var(--cm-small)); color: ${ACCENT_DANGER}; letter-spacing: 0.1em; }
        .cosmos-panel .cm-bar { height: 4px; border-radius: 2px; background: ${BORDER_COL}; overflow: hidden; }
        .cosmos-panel .cm-bar-fill { height: 4px; background: ${ACCENT_GOLD}; }
        .cosmos-panel .cm-active-pulse { animation: cm-pulse 2.5s ease-in-out infinite; }
        @keyframes cm-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.65; } }
        @media (max-width: 640px) {
          .cosmos-panel .cm-signal-row { grid-template-columns: 1fr; }
          .cosmos-panel .cm-signal-weight { text-align: left; }
          .cosmos-panel .cm-stat-grid { grid-template-columns: 1fr; }
        }
      `}</style>

      {/* ── Header ── */}
      <div className="flex items-baseline justify-between gap-4 flex-wrap pb-5 mb-5 border-b" style={{ borderColor: BORDER_COL }}>
        <div>
          <div className="cm-title">COSMOS — SKY CONTEXT</div>
          <div className="cm-subtitle mt-1.5">Live planetary engine · financial-astrology reference · what the research does and does not show</div>
        </div>
        <div className="cm-stamp">
          {data ? new Date(data.snapshot.generatedAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }).toUpperCase() : "LOADING"}
        </div>
      </div>

      {/* ── Disclaimer: always visible ── */}
      <div
        className="mb-5 rounded px-3 py-2"
        style={{ border: `1px solid ${ACCENT_GOLD}55`, background: BG3, fontSize: small(12), color: TEXT }}
        data-testid="cosmos-disclaimer"
      >
        <span style={{ fontFamily: "monospace", fontSize: small(10), color: ACCENT_GOLD, letterSpacing: "0.08em" }}>FOR ENTERTAINMENT, NOT A TRADING SIGNAL · </span>
        {data?.snapshot.disclaimer ?? COSMOS_DISCLAIMER_FALLBACK}
      </div>

      {/* ── Sub-tabs ── */}
      <div className="flex gap-0 border-b mb-6 hscroll-contain" style={{ borderColor: BORDER_COL }}>
        {([
          { id: "live", label: "LIVE SKY" },
          { id: "taxonomy", label: "SKY TAXONOMY" },
          { id: "academic", label: "ACADEMIC RESEARCH" },
          { id: "books", label: "BOOKS & SOURCES" },
          { id: "edge", label: "READING RULES" },
        ] as Array<{ id: SubTab; label: string }>).map((t) => (
          <button
            key={t.id}
            data-testid={`cosmos-tab-${t.id}`}
            className={cn("cm-sub-tab", tab === t.id && "active")}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading && (
        <div className="space-y-4">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      )}

      {error && !data && (
        <Card className="cm-card">
          <CardContent className="p-6">
            <div className="text-sm" style={{ color: ACCENT_DANGER }}>Failed to load cosmos data. {(error as Error).message}</div>
          </CardContent>
        </Card>
      )}

      {data && tab === "live" && <LiveSkyTab data={data} />}
      {data && tab === "taxonomy" && <TaxonomyTab data={data} />}
      {data && tab === "academic" && <AcademicTab data={data} />}
      {data && tab === "books" && <BooksTab data={data} />}
      {data && tab === "edge" && <EdgeTab data={data} />}
    </div>
  );
}

// ─── LIVE SKY — real-time planetary engine ──────────────────────────────────
// ─── AI OUTLOOK — weekly + monthly forward astro narrative ────────────────
function OutlookPanel() {
  const { data, isLoading, error } = useQuery<OutlookResponse>({
    queryKey: ["/api/cosmos/outlook"],
    queryFn: async () => {
      const r = await apiRequest("GET", "/api/cosmos/outlook");
      return r.json();
    },
    refetchInterval: 60 * 60 * 1000, // refetch every 1h while tab is open
    staleTime: 55 * 60 * 1000,       // treat cached response fresh for 55 min
    refetchOnWindowFocus: true,       // grab fresh data when user returns
  });
  const [horizon, setHorizon] = useState<"weekly" | "monthly">("weekly");
  const [source, setSource] = useState<"deterministic" | "claude" | "gpt">("deterministic");

  // While the calendar is read the card is drawn whole: the same header, counts row, body height and footer, with
  // placeholders where the read goes. It is asked for only after the sky read lands, so a small loading box that grew
  // into the card pushed everything under it down by 428 px (tablet portrait, December 22, 2026: layout shift 0.131).
  if (!isLoading && (error || !data)) {
    return (
      <Card className="cm-card">
        <CardContent className="p-5 text-sm" style={{ color: ACCENT_DANGER }}>
          Could not load outlook. {(error as Error | undefined)?.message ?? ""}
        </CardContent>
      </Card>
    );
  }

  const active = data?.[horizon];
  // No direction call: the card border is neutral (netBias is not displayed).
  const biasColor = MUTED;

  // Pick body content based on source toggle
  const bodyText =
    source === "claude" ? active?.claude
    : source === "gpt" ? active?.gpt
    : active?.markdown;

  const claudeAvailable = !!active?.claude;
  const gptAvailable = !!active?.gpt;

  const dayFmt = (d: string | number) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  // The placeholders are as long as the text they stand for (the font is fixed-width), so the row wraps the same way.
  const span = active ? `${dayFmt(active.startDate)} → ${dayFmt(active.endDate)}` : "Dec 00 → Dec 00";
  const hold = active ? undefined : ("hidden" as const);

  const highCount = active ? active.events.filter((e) => e.severity === "high").length : "—";
  const medCount = active ? active.events.filter((e) => e.severity === "medium").length : "—";

  return (
    <Card className="cm-card" data-testid="cosmos-outlook-panel" data-state={active ? "ok" : isLoading ? "loading" : "not_read"} aria-busy={!active && isLoading} style={{ borderColor: biasColor, borderWidth: 1, borderStyle: "solid", boxShadow: `0 0 24px ${biasColor}22` }}>
      <CardContent className="p-0">
        {/* Header bar */}
        <div className="flex items-center justify-between gap-3 px-5 py-3 border-b flex-wrap" style={{ borderColor: BORDER_COL, background: BG3 }}>
          <div className="flex items-center gap-3 flex-wrap">
            <div style={{ fontFamily: "monospace", fontSize: small(11), color: ACCENT_GOLD, letterSpacing: "0.08em" }}>SKY CALENDAR</div>
            <div style={{ fontFamily: "monospace", fontSize: small(10), color: MUTED, visibility: hold }}>{span}</div>
            <div style={{ fontFamily: "monospace", fontSize: small(10), color: MUTED, letterSpacing: "0.06em", visibility: hold }}>
              UPDATED {data ? etTimeLabel(data.meta.generatedAt) : "00:00 AM ET"}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              data-testid="outlook-horizon-weekly"
              onClick={() => setHorizon("weekly")}
              style={{
                padding: "4px 12px", fontSize: small(10), fontFamily: "monospace", letterSpacing: "0.06em",
                background: horizon === "weekly" ? `${ACCENT_GOLD}22` : "transparent",
                color: horizon === "weekly" ? ACCENT_GOLD : MUTED,
                border: `1px solid ${horizon === "weekly" ? ACCENT_GOLD : BORDER_COL}`,
                borderRadius: 2, cursor: "pointer",
              }}
            >
              WEEKLY
            </button>
            <button
              data-testid="outlook-horizon-monthly"
              onClick={() => setHorizon("monthly")}
              style={{
                padding: "4px 12px", fontSize: small(10), fontFamily: "monospace", letterSpacing: "0.06em",
                background: horizon === "monthly" ? `${ACCENT_GOLD}22` : "transparent",
                color: horizon === "monthly" ? ACCENT_GOLD : MUTED,
                border: `1px solid ${horizon === "monthly" ? ACCENT_GOLD : BORDER_COL}`,
                borderRadius: 2, cursor: "pointer",
              }}
            >
              MONTHLY
            </button>
          </div>
        </div>

        {/* Stats strip (no direction call) */}
        <div className="flex items-center justify-between gap-4 px-5 py-3 border-b flex-wrap" style={{ borderColor: BORDER_COL }}>
          <div className="flex items-center gap-6 flex-wrap">
            <div>
              <div style={{ fontFamily: "monospace", fontSize: small(10), color: MUTED, letterSpacing: "0.08em" }}>DIRECTION CALL</div>
              <div style={{ fontFamily: "monospace", fontSize: 15, color: MUTED, fontWeight: "bold", letterSpacing: "0.04em" }} title="Cosmos makes no direction calls">
                NONE
              </div>
            </div>
            <div>
              <div style={{ fontFamily: "monospace", fontSize: small(10), color: MUTED, letterSpacing: "0.08em" }}>MAJOR EVENTS</div>
              <div style={{ fontFamily: "monospace", fontSize: 15, color: ACCENT_GOLD, fontWeight: "bold" }}>{highCount}</div>
            </div>
            <div>
              <div style={{ fontFamily: "monospace", fontSize: small(10), color: MUTED, letterSpacing: "0.08em" }}>OTHER EVENTS</div>
              <div style={{ fontFamily: "monospace", fontSize: 15, color: ACCENT_BLUE, fontWeight: "bold" }}>{medCount}</div>
            </div>
          </div>
          {/* Source toggle */}
          <div className="flex items-center gap-1">
            <button
              data-testid="outlook-source-deterministic"
              onClick={() => setSource("deterministic")}
              title="Deterministic sky calendar"
              style={{
                padding: "3px 10px", fontSize: small(10), fontFamily: "monospace", letterSpacing: "0.06em",
                background: source === "deterministic" ? `${ACCENT_GOLD}22` : "transparent",
                color: source === "deterministic" ? ACCENT_GOLD : MUTED,
                border: `1px solid ${source === "deterministic" ? ACCENT_GOLD : BORDER_COL}`,
                borderRadius: 2, cursor: "pointer",
              }}
            >
              ENGINE
            </button>
            {claudeAvailable && (
              <button
                data-testid="outlook-source-claude"
                onClick={() => setSource("claude")}
                title="Claude Sonnet narrative"
                style={{
                  padding: "3px 10px", fontSize: small(10), fontFamily: "monospace", letterSpacing: "0.06em",
                  background: source === "claude" ? `${ACCENT_GREEN}22` : "transparent",
                  color: source === "claude" ? ACCENT_GREEN : MUTED,
                  border: `1px solid ${source === "claude" ? ACCENT_GREEN : BORDER_COL}`,
                  borderRadius: 2, cursor: "pointer",
                }}
              >
                CLAUDE
              </button>
            )}
            {gptAvailable && (
              <button
                data-testid="outlook-source-gpt"
                onClick={() => setSource("gpt")}
                title="GPT-5 narrative"
                style={{
                  padding: "3px 10px", fontSize: small(10), fontFamily: "monospace", letterSpacing: "0.06em",
                  background: source === "gpt" ? `${ACCENT_BLUE}22` : "transparent",
                  color: source === "gpt" ? ACCENT_BLUE : MUTED,
                  border: `1px solid ${source === "gpt" ? ACCENT_BLUE : BORDER_COL}`,
                  borderRadius: 2, cursor: "pointer",
                }}
              >
                GPT
              </button>
            )}
          </div>
        </div>

        {/* Body: a set height with its own scroll, so neither the read landing nor Weekly / Monthly moves the page. */}
        <div className="px-5 py-4" style={{ fontFamily: "Georgia, serif", fontSize: 13, lineHeight: 1.65, color: TEXT, height: 380, overflowY: "auto" }}>
          {source !== "deterministic" && (
            <div style={{ fontFamily: "monospace", fontSize: small(10), color: MUTED, letterSpacing: "0.06em", marginBottom: 6 }}>
              AI-WRITTEN NARRATIVE · CONTEXT ONLY, NOT A TRADING SIGNAL · MAY CONTAIN ERRORS
              {active?.filteredSentences && (source === "claude" || source === "gpt") && active.filteredSentences[source] > 0
                ? ` · ${active.filteredSentences[source]} SENTENCE(S) WITH TRADE OR DIRECTION LANGUAGE REMOVED`
                : ""}
            </div>
          )}
          {active ? <OutlookMarkdown text={bodyText ?? active.markdown} /> : (
            <div role="status" aria-label="Reading the sky calendar" data-testid="cosmos-outlook-loading">
              <Skeleton className="h-5 w-40 mb-3" />
              <Skeleton className="h-3 w-full mb-2" />
              <Skeleton className="h-3 w-5/6 mb-2" />
              <Skeleton className="h-3 w-4/6" />
            </div>
          )}
        </div>

        {/* Footer note: one row in every state (loading, locked, narrative ready), as tall as the longest wording, so the
            card keeps its size when the read lands with an AI key set too. */}
        <div className="grid px-5 py-2 border-t text-center" style={{ borderColor: BORDER_COL, fontSize: small(10), fontFamily: "monospace", color: MUTED, letterSpacing: "0.06em" }} data-testid="cosmos-outlook-footer">
          <span aria-hidden={!active || claudeAvailable || gptAvailable} style={{ gridArea: "1 / 1", visibility: active && !claudeAvailable && !gptAvailable ? undefined : "hidden" }}>LLM NARRATIVE LOCKED — SET ANTHROPIC_API_KEY OR OPENAI_API_KEY TO ENABLE CLAUDE/GPT TABS</span>
          {(claudeAvailable || gptAvailable) && <span style={{ gridArea: "1 / 1" }}>ENGINE IS THE CALCULATED CALENDAR · THE OTHER TABS ARE AI-WRITTEN CONTEXT</span>}
        </div>
      </CardContent>
    </Card>
  );
}

// Lightweight markdown-to-styled renderer for outlook body
function OutlookMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div>
      {lines.map((ln, i) => {
        if (ln.startsWith("## ")) {
          return <div key={i} style={{ fontFamily: "monospace", fontSize: small(12), color: ACCENT_GOLD, letterSpacing: "0.08em", margin: "8px 0 6px", fontWeight: "bold" }}>{ln.slice(3)}</div>;
        }
        if (ln.startsWith("### ")) {
          return <div key={i} style={{ fontFamily: "monospace", fontSize: small(11), color: ACCENT_BLUE, letterSpacing: "0.06em", margin: "10px 0 4px", fontWeight: "bold" }}>{ln.slice(4)}</div>;
        }
        if (ln.startsWith("- ")) {
          return <div key={i} style={{ marginLeft: 6, paddingLeft: 8, position: "relative", margin: "3px 0 3px 6px" }}><span style={{ color: ACCENT_GOLD, marginRight: 6 }}>•</span><span dangerouslySetInnerHTML={{ __html: mdInline(ln.slice(2)) }} /></div>;
        }
        if (ln === "---") {
          return <hr key={i} style={{ border: "none", borderTop: `1px solid ${BORDER_COL}`, margin: "8px 0" }} />;
        }
        if (ln.trim() === "") {
          return <div key={i} style={{ height: 6 }} />;
        }
        if (ln.startsWith("*") && ln.endsWith("*") && !ln.startsWith("**")) {
          return <div key={i} style={{ fontSize: small(11), color: MUTED, fontStyle: "italic", marginTop: 6 }}>{ln.slice(1, -1)}</div>;
        }
        return <div key={i} style={{ margin: "3px 0" }} dangerouslySetInnerHTML={{ __html: mdInline(ln) }} />;
      })}
    </div>
  );
}

function mdInline(s: string): string {
  // bold + escape minimal
  const escaped = s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return escaped.replace(/\*\*([^*]+)\*\*/g, `<strong style="color: ${ACCENT_GOLD}">$1</strong>`);
}

function LiveSkyTab({ data }: { data: CosmosResponse }) {
  const s = data.snapshot;
  const kp = data.kp;

  // topNatal removed (Natal Transits section nuked per audit)
  const topAspects = s.aspects.filter((a) => a.score > 0.4).slice(0, 8);

  return (
    <div className="space-y-6">
      {/* AI Outlook (weekly/monthly) */}
      <OutlookPanel />

      {/* Stat strip */}
      <div className="cm-stat-grid">
        <div className="cm-stat">
          <div className="cm-stat-val">{s.lunarPhase.name}</div>
          <div className="cm-stat-label">{(s.lunarPhase.illumination * 100).toFixed(0)}% illum · Moon in {s.positions.find(p => p.id === "moon")?.sign}</div>
        </div>
        <div className="cm-stat">
          <div className="cm-stat-val" style={{ color: ACCENT_GOLD }} title="Bradley siderograph: practitioner index, no peer-reviewed support">
            {s.bradley.value.toFixed(2)}
          </div>
          <div className="cm-stat-label">Bradley {s.bradley.trend} · {s.bradley.zone} zone</div>
        </div>
        <div className="cm-stat">
          <div className="cm-stat-val" style={{ color: kp?.stormActive ? ACCENT_DANGER : kp?.current != null && kp.current >= 4 ? ACCENT_GOLD : ACCENT_GREEN }}>
            {kp?.current != null ? `Kp ${kp.current.toFixed(1)}` : "—"}
          </div>
          <div className="cm-stat-label">{kp?.stormActive ? `G${Math.max(1, Math.floor((kp.current ?? 5) - 4))} storm active` : kp?.max24h != null ? `max 24h: ${kp.max24h.toFixed(1)}` : "geomagnetic — loading"}</div>
        </div>
      </div>

      {/* Planet table only — solar system SVG nuked (decorative, not actionable) */}
      <div>
        <div>
          <div className="cm-section-label mb-3">Planet Positions</div>
          <div className="cm-card p-4">
            <table className="w-full lg:w-auto lg:[&_td]:pr-8 lg:[&_th]:pr-8" style={{ fontSize: small(12) }}>
              <thead>
                <tr style={{ color: MUTED, fontFamily: "monospace", fontSize: small(10), textAlign: "left" }}>
                  <th className="pb-2">Planet</th>
                  <th className="pb-2">Sign</th>
                  <th className="pb-2 text-right">Degree</th>
                  <th className="pb-2 text-right">Motion</th>
                </tr>
              </thead>
              <tbody>
                {s.positions.map((p) => (
                  <tr key={p.id} style={{ borderTop: `1px solid ${BORDER_COL}` }}>
                    <td className="py-1.5"><span style={{ color: ACCENT_GOLD, fontSize: 14, marginRight: 6 }}>{p.glyph}</span>{p.label}</td>
                    <td className="py-1.5" style={{ fontFamily: "monospace" }}>{p.signGlyph} {p.sign}</td>
                    <td className="py-1.5 text-right" style={{ fontFamily: "monospace" }}>{p.degInSign.toFixed(1)}°</td>
                    <td className="py-1.5 text-right" style={{ fontFamily: "monospace", color: p.retrograde ? ACCENT_DANGER : MUTED }}>
                      {p.retrograde ? "℞ retro" : "direct"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Void-of-course banner */}
      {s.voidOfCourse.active && (
        <div className="cm-warn">
          <div className="cm-warn-title mb-2">MOON VOID-OF-COURSE</div>
          <div style={{ fontSize: small(12.5) }}>
            Moon has completed its last aspect in {s.positions.find(p => p.id === "moon")?.sign} — no new entries until sign change
            {s.voidOfCourse.nextSignAt ? ` at ${etTimeLabel(s.voidOfCourse.nextSignAt)}` : ""}.
            Traditional rule: close only, do not open.
          </div>
        </div>
      )}

      {/* Major aspects */}
      {topAspects.length > 0 && (
        <div>
          <div className="cm-section-label mb-3">Major Aspects (Today)</div>
          <div className="cm-card p-4">
            {topAspects.map((a, i) => {
              const aPos = s.positions.find(p => p.id === a.a);
              const bPos = s.positions.find(p => p.id === a.b);
              const qualityColor = a.quality === "harmonious" ? ACCENT_GREEN : a.quality === "challenging" ? ACCENT_DANGER : ACCENT_GOLD;
              return (
                <div key={i} className="flex items-center justify-between py-2" style={{ borderTop: i > 0 ? `1px solid ${BORDER_COL}` : "none", fontSize: small(12) }}>
                  <div style={{ fontFamily: "monospace" }}>
                    <span style={{ color: ACCENT_GOLD }}>{aPos?.glyph} {a.a}</span>
                    <span style={{ color: qualityColor, margin: "0 8px", fontWeight: 600 }}>{a.aspect}</span>
                    <span style={{ color: ACCENT_GOLD }}>{bPos?.glyph} {a.b}</span>
                  </div>
                  <div style={{ fontFamily: "monospace", fontSize: small(10), color: MUTED }}>
                    <span className="mr-3">orb {a.orb.toFixed(1)}°</span>
                    <span style={{ color: qualityColor }}>{a.quality}</span>
                    <span className="ml-3">{a.applying ? "applying" : "separating"}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active sky events (context, not signals): labeled by evidence, not severity */}
      {s.financialSignals.length > 0 && (
        <div>
          <div className="cm-section-label mb-3">Active Sky Events · context, not signals</div>
          <div className="cm-card p-4 space-y-3">
            {s.financialSignals.map((sig, i) => {
              const evidence = sig.evidence ?? "no peer-reviewed support";
              const color = evidence.startsWith("no ") ? MUTED : ACCENT_BLUE;
              return (
                <div key={i} style={{ borderLeft: `3px solid ${color}`, paddingLeft: 12 }}>
                  <div style={{ fontFamily: "monospace", fontSize: small(11), color, fontWeight: 600, letterSpacing: "0.05em" }}>
                    {sig.headline} · {evidence.toUpperCase()}
                  </div>
                  <div style={{ fontSize: small(12.5), marginTop: 3, color: TEXT }}>{sig.detail}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Natal transits + Zodiac readings nuked — not actionable for intraday decisions */}

      {/* NOAA Kp chart */}
      {kp && (kp.recent.length > 0 || kp.forecast.length > 0) && (
        <div>
          <div className="cm-section-label mb-3">NOAA Kp Index — Past 24h + 3-Day Forecast</div>
          <div className="cm-card p-4">
            <KpStrip recent={kp.recent} forecast={kp.forecast} />
          </div>
        </div>
      )}
    </div>
  );
}

function KpStrip({ recent, forecast }: { recent: Array<{ time: string; kp: number }>; forecast: Array<{ time: string; kp: number }> }) {
  const combined = [
    ...recent.map((r) => ({ ...r, observed: true })),
    ...forecast.map((r) => ({ ...r, observed: false })),
  ];
  if (combined.length === 0) return <div style={{ color: MUTED, fontSize: small(11) }}>Kp feed offline — NOAA data pending</div>;
  const max = Math.max(9, ...combined.map((c) => c.kp));
  const chartW = 700;
  const chartH = 110;
  const barW = Math.max(2, Math.floor(chartW / combined.length) - 1);
  return (
    <div>
      <div style={{ color: ACCENT_DANGER, fontFamily: "monospace", fontSize: small(11), marginBottom: 4 }}>dashed line: Kp 5, a G1 storm</div>
      <svg viewBox={`0 0 ${chartW} ${chartH}`} className="block w-full h-auto">
        {/* G1 threshold line at kp=5 */}
        <line x1="0" y1={chartH * (1 - 5 / max)} x2={chartW} y2={chartH * (1 - 5 / max)} stroke={ACCENT_DANGER} strokeDasharray="3 3" strokeWidth="0.5" opacity="0.5" />
        {combined.map((p, i) => {
          const x = i * (chartW / combined.length);
          const h = (p.kp / max) * chartH;
          const color = p.kp >= 5 ? ACCENT_DANGER : p.kp >= 4 ? ACCENT_GOLD : p.observed ? ACCENT_BLUE : MUTED;
          return <rect key={i} x={x} y={chartH - h} width={barW} height={h} fill={color} opacity={p.observed ? 1 : 0.55} />;
        })}
        {/* Observed/forecast boundary line */}
        {recent.length > 0 && forecast.length > 0 && (() => {
          const x = (recent.length / combined.length) * chartW;
          return <line x1={x} y1="0" x2={x} y2={chartH} stroke={MUTED} strokeDasharray="2 2" strokeWidth="0.5" />;
        })()}
      </svg>
      {/* "now" stands under the last observed bar, where the forecast begins; it used to sit at the middle of the chart. */}
      <div className="relative h-5" style={{ color: MUTED, fontFamily: "monospace", fontSize: small(11), marginTop: 2 }}>
        <span className="absolute left-0">24h ago</span>
        {forecast.length > 0 && recent.length > 0 && <span className="absolute -translate-x-1/2" style={{ left: `${(recent.length / combined.length) * 100}%` }} data-testid="kp-now">now</span>}
        <span className="absolute right-0">+3 days</span>
      </div>
      <div className="flex flex-wrap gap-x-4" style={{ color: MUTED, fontFamily: "monospace", fontSize: small(11), marginTop: 4 }}>
        <span><span style={{ color: ACCENT_BLUE }}>■</span> observed</span>
        <span><span style={{ color: MUTED }}>■</span> forecast</span>
        <span><span style={{ color: ACCENT_GOLD }}>■</span> elevated (Kp 4)</span>
        <span><span style={{ color: ACCENT_DANGER }}>■</span> storm (Kp ≥ 5)</span>
      </div>
    </div>
  );
}

// ─── SKY TAXONOMY — reference list with live state and evidence ─────────────
function TaxonomyTab({ data }: { data: CosmosResponse }) {
  const sections: Array<{ key: "planetary" | "lunar" | "solar_geomag" | "cycle_gann"; label: string }> = [
    { key: "planetary", label: "Planetary Events" },
    { key: "lunar", label: "Lunar Events" },
    { key: "solar_geomag", label: "Solar & Geomagnetic Events" },
    { key: "cycle_gann", label: "Time Cycle & Gann Lore" },
  ];

  // Right column shows the evidence level, not a signal weight. Older
  // servers without `evidence` fall back to a neutral label.
  const evidenceLabel = (e: { evidence?: string }) => {
    const ev = e.evidence ?? "evidence not stated";
    if (ev.startsWith("peer-reviewed") || ev.startsWith("working paper")) return { label: ev.toUpperCase(), cls: "cm-weight-med" };
    return { label: ev.toUpperCase(), cls: "cm-weight-lo" };
  };

  return (
    <div className="space-y-6">
      <div style={{ fontSize: small(12), color: MUTED, fontStyle: "italic" }}>
        Reference list of sky events that financial astrology talks about, with each one's live state and the evidence for a market effect.
        "Active" means the sky event is happening, not that a market effect is expected. Context only, not a trading signal.
      </div>

      {sections.map((section) => {
        const entries = data.taxonomy.filter((t) => t.category === section.key);
        return (
          <div key={section.key}>
            <div className="cm-section-label mb-3">{section.label}</div>
            <div className="cm-card p-4">
              {entries.map((e) => {
                const live = data.taxonomyLive[e.id];
                const wt = evidenceLabel(e);
                const isActive = live?.active === true;
                return (
                  <div key={e.id} className={cn("cm-signal-row", isActive && "active")} data-testid={`taxonomy-row-${e.id}`}>
                    <div>
                      <div className="cm-signal-name">{e.name}</div>
                      <div className="mt-1">
                        {e.tags.map((tag) => (
                          <span key={tag} className="cm-tag">{tag}</span>
                        ))}
                      </div>
                      {live?.currentValue && (
                        <div className="mt-2 flex items-center gap-2 flex-wrap">
                          {live.badge && (
                            <span className={cn("cm-tag", isActive && "cm-active-pulse", isActive ? "gold" : "")} style={{ fontWeight: 600 }}>
                              {live.badge}
                            </span>
                          )}
                          <span style={{ fontSize: small(10.5), color: MUTED, fontFamily: "monospace" }}>
                            {live.currentValue}
                          </span>
                        </div>
                      )}
                      {live && live.strength > 0 && (
                        <div className="cm-bar mt-2" style={{ width: 160 }}>
                          <div className="cm-bar-fill" style={{ width: `${Math.round(live.strength * 100)}%`, background: isActive ? ACCENT_GOLD : MUTED }} />
                        </div>
                      )}
                    </div>
                    <div className="cm-signal-desc">{e.description}</div>
                    <div className={cn("cm-signal-weight", wt.cls)}>{wt.label}</div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── ACADEMIC RESEARCH tab ──────────────────────────────────────────────────
function AcademicTab({ data }: { data: CosmosResponse }) {
  const fed = data.papers.filter((p) => p.category === "fed");
  const uni = data.papers.filter((p) => p.category === "university");
  const badgeCls = (b: string) => {
    if (b === "FED ATL") return "cm-badge-fed";
    if (b.startsWith("U MICH")) return "cm-badge-uni";
    if (b.startsWith("SAGE")) return "cm-badge-uni";
    return "cm-badge-wiley";
  };
  return (
    <div className="space-y-6">
      <div className="cm-stat-grid">
        <div className="cm-stat">
          <div className="cm-stat-val">48</div>
          <div className="cm-stat-label">Countries Studied</div>
        </div>
        <div className="cm-stat">
          <div className="cm-stat-val">100yr</div>
          <div className="cm-stat-label">Historical Data</div>
        </div>
        <div className="cm-stat">
          <div className="cm-stat-val">{fed.length}</div>
          <div className="cm-stat-label">Federal Reserve Papers</div>
        </div>
      </div>

      <div>
        <div className="cm-section-label mb-3">Federal Reserve Working Papers (and published versions)</div>
        <div className="cm-card p-4">
          {fed.map((p) => (
            <div key={p.title} className="cm-academic-row">
              <div>
                <div className="cm-academic-title">{p.title}</div>
                <div className="cm-academic-source">{p.source}</div>
                <div className="cm-academic-finding">{p.finding}</div>
              </div>
              <div><span className={cn("cm-badge", badgeCls(p.badge))}>{p.badge}</span></div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="cm-section-label mb-3">University &amp; Peer-Reviewed Research</div>
        <div className="cm-card p-4">
          {uni.map((p) => (
            <div key={p.title} className="cm-academic-row">
              <div>
                <div className="cm-academic-title">{p.title}</div>
                <div className="cm-academic-source">{p.source}</div>
                <div className="cm-academic-finding">{p.finding}</div>
              </div>
              <div><span className={cn("cm-badge", badgeCls(p.badge))}>{p.badge}</span></div>
            </div>
          ))}
        </div>
      </div>

      <div>
        <div className="cm-section-label mb-3">Journals &amp; Access Points</div>
        <div className="cm-card p-4" style={{ fontSize: small(12), lineHeight: 1.9 }}>
          <span className="cm-tag">SSRN.com</span> — all Fed working papers free (search by title above)<br />
          <span className="cm-tag">FRASER StLouisFed</span> — full-text FRB Atlanta working papers, free<br />
          <span className="cm-tag">Wiley Online Library</span> — Pesavento/Lee practitioner books<br />
          <span className="cm-tag">ResearchGate</span> — most academic papers via request, often free PDF<br />
          <span className="cm-tag">ISFM</span> — International Society for Financial Astrology, practitioner papers<br />
          <span className="cm-tag">Foundation for the Study of Cycles</span> — Mogey's archive, historical cycle research<br />
          <span className="cm-tag">NOAA Space Weather</span> — live Kp index (shown in the Taxonomy tab as context)
        </div>
      </div>
    </div>
  );
}

// ─── BOOKS & SOURCES tab ────────────────────────────────────────────────────
function BooksTab({ data }: { data: CosmosResponse }) {
  const tier1 = data.books.filter((b) => b.tier === 1);
  const tier2 = data.books.filter((b) => b.tier === 2);
  const tier3 = data.books.filter((b) => b.tier === 3);

  const Card1 = (b: CosmosResponse["books"][number]) => (
    <div key={b.title} className="cm-card p-4 mb-3">
      <div className="cm-card-title">
        {b.title}
        <span className={cn("cm-tier", b.tier === 1 ? "cm-tier-1" : b.tier === 2 ? "cm-tier-2" : "cm-tier-3")}>TIER {b.tier === 1 ? "I" : b.tier === 2 ? "II" : "III"}</span>
      </div>
      <div className="cm-card-meta mt-1">{b.authors} · {b.publisher}</div>
      <div className="mt-2" style={{ fontSize: 13, lineHeight: 1.6 }}>{b.summary}</div>
      <div className="mt-2">
        {b.tags.map((t) => (
          <span key={t} className={cn("cm-tag", t === "Wiley" && "gold", t === "Original source" && "gold", t === "Best entry point" && "green")}>{t}</span>
        ))}
      </div>
      {/* No quality score bar: these are practitioner books, not rated evidence. */}
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <div className="cm-section-label mb-3">Tier I — Practitioner Books (Wiley; not peer-reviewed)</div>
        {tier1.map(Card1)}
      </div>
      <div>
        <div className="cm-section-label mb-3">Tier II — Practitioner Classics</div>
        <div className="grid md:grid-cols-2 gap-0">
          {tier2.map(Card1)}
        </div>
      </div>
      <div>
        <div className="cm-section-label mb-3">Tier III — Historical &amp; Foundational</div>
        <div className="grid md:grid-cols-2 gap-0">
          {tier3.map(Card1)}
        </div>
      </div>
    </div>
  );
}

// ─── READING RULES tab (sub-tab id "edge" kept) ─────────────────────────────
function EdgeTab({ data }: { data: CosmosResponse }) {
  // Simple markdown-ish renderer: bold + newlines.
  const renderBody = (body: string) => {
    const parts = body.split("\n");
    return parts.map((line, i) => (
      <div key={i} style={{ marginBottom: line.trim() === "" ? 8 : 0 }}>
        {line.split(/(\*\*[^*]+\*\*)/g).map((seg, j) => {
          if (seg.startsWith("**") && seg.endsWith("**")) {
            return <strong key={j} style={{ color: ACCENT_GOLD }}>{seg.slice(2, -2)}</strong>;
          }
          return <span key={j}>{seg}</span>;
        })}
      </div>
    ));
  };

  return (
    <div className="space-y-4">
      <div className="cm-section-label">How to read this tab — context, not signals</div>

      {data.rules.map((r) => (
        <div key={r.id} className={cn("cm-edge-block", r.color)} data-testid={`edge-rule-${r.id}`}>
          <div className={cn("cm-edge-title", r.color)}>{r.title}</div>
          <div className="mt-2" style={{ fontSize: small(12.5), lineHeight: 1.65, color: TEXT }}>
            {renderBody(r.body)}
          </div>
        </div>
      ))}

      <div className="cm-warn mt-6">
        <div className="cm-warn-title mb-2">EVIDENCE SUMMARY</div>
        <div style={{ fontSize: small(12), color: TEXT, lineHeight: 1.7 }}>
          {data.honestEdge}
        </div>
      </div>
    </div>
  );
}
