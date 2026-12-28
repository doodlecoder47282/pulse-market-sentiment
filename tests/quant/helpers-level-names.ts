// The scan behind the strict naming gate (owner review, December 20, 2026, R-X1): every printed level name comes from
// the one table (shared/levelPlainName.ts). This finds a level name written out in the code instead: in a string or a
// template (a label, a tag, a row's name), or as text between tags. Pure text work, so it needs no compiler.

/** Every name a level has carried on this desk, in use or retired. A name missing here is not caught: add it with its calculation. */
const NAMES = [
  "ceilings?(?: above)?", "floors?(?: below)?", "call walls?", "put walls?", "walls?", "heaviest (?:call|put) strike", "call level", "put level",
  "(?:gamma|zero[- ]gamma|zero[- ]γ|γ|0[- ]?γ|0-Γ|vol|volatility|time-decay|running-total)[- ]flip", "flip", "zero[- ]gamma", "zero[- ]γ", "turning (?:point|pt)", "turn (?:pt|point)",
  "(?:close |closing )?magnets?", "(?:strongest |second |saved )?pin", "pin level", "(?:expiry )?max pain", "calming above", "swing below", "calming level above", "swing level below",
  "(?:stacked|key) level", "(?:strongest|largest) (?:calming|swing) strike", "(?:above|over) (?:the )?ceiling", "(?:below|under) (?:the )?floor", "second level (?:above|below)",
  "fast-move zone", "shelf below", "faster above", "(?:top|far) level (?:above|below)", "decay pull zone", "(?:pin|exhaust|accel|flip) band", "hvl",
].join("|");
/** A whole label: an optional set or size in front ("45-day", "SPY"), the name, then at most a price, a mark or a bracket. */
const LABEL = new RegExp(`^(?:the |your )?(?:\\d+-day |spy |spx |0dte |weekly |week |month |model )?(?:${NAMES})(?: ?(?:\\(.*\\)|· .*|[:.]))?$`, "i");

export interface Found { text: string; kind: "literal" | "markup" }

/** The code with comments blanked, its strings and templates taken out, and those strings. */
export function splitCode(src: string): { code: string; literals: string[] } {
  const literals: string[] = [];
  let code = "", i = 0;
  const n = src.length;
  const regexCanStart = () => /(?:^|[=(,:[!&|?{};>]|return|=>)\s*$/.test(code.slice(-12));
  const template = (): void => {
    // At a backtick: the text parts joined by "\u0000" where a value goes; code inside ${} is read as code.
    let text = ""; i++;
    while (i < n && src[i] !== "`") {
      if (src[i] === "\\") { text += src[i + 1] ?? ""; i += 2; continue; }
      if (src[i] === "$" && src[i + 1] === "{") { i += 2; text += "\u0000"; code += " "; block("}"); i++; continue; }
      text += src[i++];
    }
    i++; literals.push(text); code += " \"\" ";
  };
  const block = (end: string | null): void => {
    let depth = 0;
    while (i < n) {
      const c = src[i], d = src[i + 1];
      if (end && c === end && depth === 0) return;
      if (c === "/" && d === "/" && src[i - 1] !== ":") { while (i < n && src[i] !== "\n") i++; continue; }
      if (c === "/" && d === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; code += " "; continue; }
      if (c === "/" && regexCanStart()) {
        let j = i + 1, cls = false;
        while (j < n && src[j] !== "\n" && (cls || src[j] !== "/")) { if (src[j] === "\\") j++; else if (src[j] === "[") cls = true; else if (src[j] === "]") cls = false; j++; }
        if (src[j] === "/") { i = j + 1; while (/[a-z]/.test(src[i] ?? "")) i++; code += " 0 "; continue; }
      }
      if (c === "`") { template(); continue; }
      if (c === "\"" || (c === "'" && !/[A-Za-z0-9]/.test(src[i - 1] ?? ""))) {
        let j = i + 1, text = "";
        while (j < n && src[j] !== c && src[j] !== "\n") { if (src[j] === "\\") { text += src[j + 1] ?? ""; j += 2; } else text += src[j++]; }
        if (src[j] === c) { literals.push(text); code += " \"\" "; i = j + 1; continue; }
      }
      if (c === "{") depth++; else if (c === "}") depth--;
      code += c; i++;
    }
  };
  block(null);
  return { code, literals };
}

/** Every level name a file writes out itself, as a whole label. A "\u0000" stands for a value printed after the name. */
export function writtenLevelNames(src: string): Found[] {
  const { code, literals } = splitCode(src);
  const found: Found[] = [];
  const isLabel = (raw: string) => {
    // "Ceiling ${price}", "CALL WALL", "put wall ": the name with values, separators and spaces around it removed.
    // A code key, not a label: "callWall", "call-wall", "max-pain".
    if (/[a-z][A-Z]/.test(raw) || /^[a-z]+(?:-[a-z]+)+$/.test(raw)) return null;
    const t = raw.replace(/\u0000/g, " ").replace(/[$,;%]/g, " ").replace(/\s+/g, " ").replace(/^[\s·|:(]+|[\s·|:=]+$/g, "").trim();
    return LABEL.test(t) ? t : null;
  };
  for (const l of literals) {
    // A template that lists several levels: each part on its own ("ceiling 7,150 · floor 7,100").
    for (const part of l.split(/ · |, |; |\u0000/)) { const t = isLabel(part); if (t) found.push({ text: t, kind: "literal" }); }
  }
  // Text between tags, and text before or after a value inside a tag ("CEILING {price}").
  for (const m of code.matchAll(/(?:>|\})\s*([^<>{}=;()"]{3,48}?)\s*(?=[<{])/g)) { const t = isLabel(m[1]); if (t) found.push({ text: t, kind: "markup" }); }
  return found;
}

/** The words a wrong name is built from: "Ceiling price", "Next floor", "Gamma wall", "MOPEX", "Pin price", "Max pain now", "The ceiling is ${p}". */
const HELD_WORD = /\b(?:ceilings?|floors?|walls?|mopex|pins?|max[- ]pain)\b/i;
/** Text between tags, whatever it holds; code that only looks like it (a type, a comparison, a call) is dropped. */
const markupTexts = (code: string): string[] => [...code.matchAll(/(?:>|\})\s*([^<>{}]{3,1200}?)\s*(?=[<{])/g)].map((m) => m[1].replace(/\s+/g, " ").trim())
  .filter((t) => !/=>|&&|\|\||\?\.|[=!]==|\b(?:const|let|return|export|import|function|interface|typeof|number|string|boolean|null|undefined)\b|^[,;:)\]]|"" *[,)\]]|\w\[|\w\.\w+\(/.test(t));
/** Every string and every piece of markup text in a file that holds one of those words, as a label, a key or a sentence. */
export function heldWords(src: string): string[] {
  const { code, literals } = splitCode(src);
  return [...literals.filter((l) => !/[a-z][A-Z]\w*$/.test(l) || /\s/.test(l)).filter((l) => !/^(?:@|\.{0,2}\/)|^[a-z]+(?:[-_][a-z0-9]+)+$/.test(l)), ...markupTexts(code)].map((t) => t.replace(/\u0000/g, "…").replace(/\s+/g, " ").trim()).filter((t) => HELD_WORD.test(t));
}

/** Phrases no string on the client side may say any more: a side count under a calming name, or a retired name for a level. */
export const RETIRED = /\b45-day (?:ceiling|floor|turning point|put level|call level)\b|\bheaviest (?:call|put) strike\b|\bgamma[- ]flip\b|\bzero[- ]gamma\b|\bzero-γ\b|γ[- ]flip|\bmagnets?\b|\bpin level\b|\b0-[ΓG]\b|\b(?:call|put) wall\b/i;
/** The strings and the text between tags that hold a retired phrase. */
export function retiredPhrases(src: string): string[] {
  const { code, literals } = splitCode(src);
  const markup = [...code.matchAll(/(?:>|\})\s*([^<>{}=;]{3,400}?)\s*(?=[<{])/g)].map((m) => m[1]).filter((t) => /\s/.test(t.trim()) || /^[A-Z]/.test(t.trim()));
  return [...literals.filter((l) => !/^[a-z]+(?:[A-Z]\w*|(?:[-_][a-z0-9]+)+)?$/.test(l) && !/^(?:@|\.{0,2}\/)/.test(l)), ...markup].filter((t) => RETIRED.test(t));
}
