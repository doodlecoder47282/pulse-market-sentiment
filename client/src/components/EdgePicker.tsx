/**
 * EdgePicker.tsx
 *
 * Settings > Liquid glass > Edge light (owner, 2026-12-08: "make it where you can customize colors and display strength
 * opacity"). The colour and strength of the thin light along the edges of opened sections, the outer cards' top edge and
 * the phone tab bar (index.css, "Opened sections"). Five colours, never red; a strength from Off through Subtle (the
 * default) to Bold. Strength scales the edge only: it never changes a text colour or how see-through a panel is.
 * Remembered on this device (ThemeContext); the app works the same when storage is blocked.
 */
import { EDGE_COLOURS, EDGE_COLOUR_DEFAULT, EDGE_READ_COLOURS, EDGE_STRENGTH_DEFAULT, EDGE_STRENGTH_PRESETS, edgeStrengthName, rgbCss } from "@shared/glass";
import { useTheme } from "@/components/ThemeContext";

export default function EdgePicker() {
  const { edgeColour, setEdgeColour, edgeStrength, setEdgeStrength, theme } = useTheme();
  const pct = Math.round(edgeStrength * 100);
  const name = edgeStrengthName(edgeStrength);
  const isDefault = edgeColour === EDGE_COLOUR_DEFAULT && Math.abs(edgeStrength - EDGE_STRENGTH_DEFAULT) < 0.005;
  return (
    <section className="space-y-2 pt-2" data-testid="edge-picker" aria-labelledby="edge-picker-title">
      <div>
        <div id="edge-picker-title" className="text-sm font-medium text-foreground">Edge light</div>
        <div className="text-[11px] text-muted-foreground" id="edge-picker-help">The thin light along the edges of open sections and panels. Saved on this device only.</div>
      </div>
      <div className="rounded-lg border border-border bg-card p-3" aria-hidden="true" data-testid="edge-preview">
        <div className="bc-section" data-open="1">
          <div className="text-[12px] font-medium text-foreground">An open section</div>
          <div className="text-[12px] text-muted-foreground">Its edges show where it starts and ends.</div>
        </div>
      </div>
      <div id="edge-colour-label" className="text-[12px] font-medium text-foreground">Edge colour</div>
      <div role="group" aria-labelledby="edge-colour-label" className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {EDGE_COLOURS.map((c) => {
          const on = edgeColour === c.id;
          const dot = c.rgb ? rgbCss(c.rgb) : `linear-gradient(90deg, ${rgbCss(EDGE_READ_COLOURS.warm)} 50%, ${rgbCss(EDGE_READ_COLOURS.calm)} 50%)`;
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={on}
              onClick={() => setEdgeColour(c.id)}
              data-testid={`edge-colour-${c.id}`}
              className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-2 text-left text-sm font-medium transition-colors duration-200 ${on ? "border-primary bg-primary/10 text-foreground" : "border-border text-foreground hover:border-foreground/30"}`}
            >
              <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: dot }} aria-hidden="true" />
              <span className="min-w-0 break-words">{c.label}</span>
            </button>
          );
        })}
      </div>
      <div id="edge-strength-label" className="text-[12px] font-medium text-foreground">Edge strength</div>
      <div role="group" aria-labelledby="edge-strength-label" className="grid grid-cols-3 gap-2">
        {EDGE_STRENGTH_PRESETS.map((p) => {
          const on = Math.abs(edgeStrength - p.value) < 0.005;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => setEdgeStrength(p.value)}
              data-testid={`edge-strength-${p.id}`}
              className={`min-h-[44px] rounded-lg border px-2 text-sm font-medium transition-colors duration-200 ${on ? "border-primary bg-primary/10 text-foreground" : "border-border text-foreground hover:border-foreground/30"}`}
            >
              {p.label}
            </button>
          );
        })}
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={pct}
        onChange={(e) => setEdgeStrength(Number(e.target.value) / 100)}
        aria-label="Edge strength"
        aria-describedby="edge-picker-help"
        aria-valuetext={`${pct}, ${name}`}
        data-no-swipe
        data-testid="edge-strength-slider"
        className="bc-glass-range block"
      />
      {theme === "light" ? (
        <p className="text-[12px] leading-snug text-muted-foreground" role="note" data-testid="edge-light-note">The edge light applies to the dark themes. The light theme stays plain.</p>
      ) : (
        <button
          type="button"
          onClick={() => { setEdgeColour(EDGE_COLOUR_DEFAULT); setEdgeStrength(EDGE_STRENGTH_DEFAULT); }}
          disabled={isDefault}
          data-testid="edge-reset"
          className="inline-flex min-h-[44px] items-center text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:no-underline disabled:opacity-60"
        >
          Reset edge
        </button>
      )}
    </section>
  );
}
