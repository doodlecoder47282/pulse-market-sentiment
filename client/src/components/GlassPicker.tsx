/**
 * GlassPicker.tsx
 *
 * Settings > Liquid glass: how see-through the panels are. Three presets, a slider between them, a live
 * preview and a reset. The choice applies at once and is remembered on this device (ThemeContext); the app
 * works the same when storage is blocked. When the device asks for less transparency or more contrast the
 * panels are held solid (index.css) and this says so.
 */
import { BACKDROP_POOLS, GLASS_DEFAULT, GLASS_PRESETS, glassLevelName, glassSeeThroughPct, rgbCss } from "@shared/glass";
import { useTheme } from "@/components/ThemeContext";
import EdgePicker from "@/components/EdgePicker";

const FORCED_NOTE = {
  "reduced-transparency": "This device is set to reduce transparency, so the panels stay solid. Change it in the device's accessibility settings to use the slider.",
  "more-contrast": "This device is set to increase contrast, so the panels stay solid. Change it in the device's accessibility settings to use the slider.",
  unsupported: "This browser is too old to draw the glass safely, so the panels stay solid.",
  "light-theme": "Liquid glass applies to the dark themes. The light theme stays solid.",
} as const;

export default function GlassPicker() {
  const { glass, setGlass, glassForcedBy, theme } = useTheme();
  const forced = glassForcedBy != null;
  const shown = forced ? 1 : glass;
  const pct = glassSeeThroughPct(shown);
  const name = glassLevelName(shown);
  // The preview shows both moods side by side: warm on the left, calm on the right.
  const warm = BACKDROP_POOLS[theme].warm[0], calm = BACKDROP_POOLS[theme].calm[0];
  return (
    <section className="space-y-2" data-testid="glass-picker" aria-labelledby="glass-picker-title">
      <div>
        <div id="glass-picker-title" className="text-sm font-medium text-foreground">Liquid glass</div>
        <div className="text-[11px] text-muted-foreground" id="glass-picker-help">How see-through the panels are. Saved on this device only.</div>
      </div>
      <div className="bc-glass-preview" aria-hidden="true" data-testid="glass-preview">
        <span className="bc-glass-preview-pool bc-glass-preview-pool--a" style={{ backgroundColor: rgbCss(warm.color), opacity: warm.opacity }} />
        <span className="bc-glass-preview-pool bc-glass-preview-pool--b" style={{ backgroundColor: rgbCss(calm.color), opacity: calm.opacity }} />
        <span className="bc-glass-preview-pane">
          <span className="bc-poster bc-glass-preview-num" data-testid="glass-preview-number">{pct}</span>
          <span className="bc-poster bc-glass-preview-name" data-testid="glass-preview-name">{name}</span>
        </span>
      </div>
      <div role="group" aria-labelledby="glass-picker-title" className="grid grid-cols-3 gap-2">
        {GLASS_PRESETS.map((p) => {
          const on = Math.abs(shown - p.value) < 0.005;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              disabled={forced}
              onClick={() => setGlass(p.value)}
              data-testid={`glass-preset-${p.id}`}
              className={`min-h-[44px] rounded-lg border px-2 text-sm font-medium transition-colors duration-200 disabled:opacity-60 ${on ? "border-primary bg-primary/10 text-foreground" : "border-border text-foreground hover:border-foreground/30"}`}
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
        disabled={forced}
        onChange={(e) => setGlass(1 - Number(e.target.value) / 100)}
        aria-label="Liquid glass: how see-through the panels are"
        aria-describedby="glass-picker-help"
        aria-valuetext={`${pct}, ${name}`}
        data-no-swipe
        data-testid="glass-slider"
        className="bc-glass-range block"
      />
      {forced ? (
        <p className="text-[12px] leading-snug text-muted-foreground" role="note" data-testid="glass-forced-note">{FORCED_NOTE[glassForcedBy!]}</p>
      ) : (
        <button
          type="button"
          onClick={() => setGlass(GLASS_DEFAULT)}
          disabled={Math.abs(glass - GLASS_DEFAULT) < 0.005}
          data-testid="glass-reset"
          className="inline-flex min-h-[32px] items-center text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground disabled:no-underline disabled:opacity-60"
        >
          Reset
        </button>
      )}
      <EdgePicker />
    </section>
  );
}
