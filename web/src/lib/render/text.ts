/* Text layout for the post renderer: splitting into words with *highlight* markers, and line breaking.
   Pure: measuring is passed in, so this runs (and is tested) without a canvas. */

export type Word = { w: string; hl: boolean; /** Touches the previous piece with no space (the "." in "*chef*."). */ glue: boolean };
export type MeasuredWord = Word & { width: number };
export type Line = { words: MeasuredWord[]; width: number };

/**
 * Splits on whitespace and on *highlight* markers. A piece that touches the previous one with no space between
 * (e.g. the "." in "*chef*.") is marked `glue`: it is drawn right after it and never moves to a new line on its own.
 */
export function splitWords(text: string): Word[] {
  const out: Word[] = [];
  let hl = false;
  let gap = true;
  for (const t of String(text ?? '').split(/(\*)/)) {
    if (t === '*') { hl = !hl; continue; }
    if (/^\s/.test(t)) gap = true;
    t.split(/\s+/).forEach((w, i) => {
      if (i > 0) gap = true;
      if (w) { out.push({ w, hl, glue: !gap && out.length > 0 }); gap = false; }
    });
    if (/\s$/.test(t)) gap = true;
  }
  return out;
}

/**
 * Breaks text into lines no wider than maxW (a single word wider than maxW gets its own line). Newlines start a new
 * paragraph. A word and the pieces glued to it move to the next line as one unit, so "actiunii." never leaves the
 * "." behind, and a highlighted word never ends up separated from its punctuation.
 */
export function wrapText(text: string, maxW: number, measure: (s: string) => number): Line[] {
  const lines: Line[] = [];
  const space = measure(' ');
  for (const para of String(text ?? '').split('\n')) {
    const ws = splitWords(para);
    if (!ws.length) continue;
    const widths = ws.map((x) => measure(x.w));
    let line: MeasuredWord[] = [];
    let width = 0;
    ws.forEach((wd, i) => {
      const m: MeasuredWord = { ...wd, width: widths[i] ?? 0 };
      if (m.glue && line.length) { line.push(m); width += m.width; return; }
      let unit = m.width;
      for (let j = i + 1; j < ws.length && ws[j]!.glue; j++) unit += widths[j] ?? 0;
      if (line.length && width + space + unit > maxW) { lines.push({ words: line, width }); line = []; width = 0; }
      if (line.length) width += space;
      line.push(m);
      width += m.width;
    });
    if (line.length) lines.push({ words: line, width });
  }
  return lines;
}

/** x of each word in a line, starting at x0: a space before every word except the first and glued pieces. */
export function wordPositions(line: Line, x0: number, space: number): number[] {
  const xs: number[] = [];
  let x = x0;
  line.words.forEach((wd, i) => {
    if (i > 0 && !wd.glue) x += space;
    xs.push(x);
    x += wd.width;
  });
  return xs;
}
