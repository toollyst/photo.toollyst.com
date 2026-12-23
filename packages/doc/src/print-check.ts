// Print check: how sharp the photo prints at a paper size, in dots (pixels)
// per inch, and how much to upscale to print it sharply. The agent's `check`
// and Image size say the same numbers. Pure: the size of the picture in,
// numbers out.

import type { Size } from '@photo/engine';

/** Sharp at arm's length; the least that still looks fine. */
const GOOD = 300;
const ACCEPTABLE = 150;
/** What the upscale layer offers. */
const FACTORS = [2, 4] as const;

const MM_PER = { mm: 1, cm: 10, in: 25.4 } as const;

/** Named papers and photo prints, portrait, in millimetres. */
const PAPERS: Record<string, [number, number]> = {
  a6: [105, 148],
  a5: [148, 210],
  a4: [210, 297],
  a3: [297, 420],
  a2: [420, 594],
  a1: [594, 841],
  letter: [215.9, 279.4],
  legal: [215.9, 355.6],
  tabloid: [279.4, 431.8],
  '4x6': [101.6, 152.4],
  '5x7': [127, 177.8],
  '8x10': [203.2, 254],
  '11x14': [279.4, 355.6],
};

/** The papers known by name, in the order a list shows them. */
export const PAPER_NAMES: readonly string[] = Object.keys(PAPERS);

/** A paper's size in millimetres, from its name or "<w>x<h> <mm|cm|in>"; null when unknown. */
export function paperSize(paper: string): [number, number] | null {
  const said = paper.trim().toLowerCase().replace(/[×*]/g, 'x');
  const name = said.replace(/\s+/g, '').replace(/(in|inch|inches|")$/, '');
  if (Object.hasOwn(PAPERS, name)) return PAPERS[name];
  const match = said.match(
    /^(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(mm|cm|in|inch|inches|")$/,
  );
  if (!match) return null;
  const unit = match[3] === 'mm' || match[3] === 'cm' ? match[3] : 'in';
  // To a tenth of a millimetre: 8.5 in is 215.9 mm.
  const mm = (value: string) =>
    Math.round(Number(value) * MM_PER[unit] * 10) / 10;
  const width = mm(match[1]);
  const height = mm(match[2]);
  return width > 0 && height > 0 ? [width, height] : null;
}

export type PrintCheck = {
  paper: string;
  /** The paper in centimetres, turned the way the picture is. */
  cm: [number, number];
  /** Pixels per inch, printed to fill the paper (what spills over is cut). */
  dpi: number;
  verdict: 'good' | 'acceptable' | 'low';
  /** Below 300 dpi: the smallest upscale that reaches it (or the most there is), and its dpi. */
  upscale?: { factor: number; dpi: number };
};

/**
 * How a `frame`-sized picture prints on `paper`, turned to match the
 * picture; null when the paper is not a size this knows.
 */
export function printCheck(frame: Size, paper: string): PrintCheck | null {
  const size = paperSize(paper);
  if (!size) return null;
  const [short, long] = [Math.min(...size), Math.max(...size)];
  const landscape = frame.width > frame.height;
  const [width, height] = landscape ? [long, short] : [short, long];
  const dpiAt = (factor: number) =>
    Math.round(
      Math.min(
        (frame.width * factor) / (width / MM_PER.in),
        (frame.height * factor) / (height / MM_PER.in),
      ),
    );
  const dpi = dpiAt(1);
  const cm = (mm: number) => Math.round(mm) / 10;
  const check: PrintCheck = {
    paper: paper.trim(),
    cm: [cm(width), cm(height)],
    dpi,
    verdict: dpi >= GOOD ? 'good' : dpi >= ACCEPTABLE ? 'acceptable' : 'low',
  };
  if (dpi < GOOD) {
    const factor =
      FACTORS.find((each) => dpiAt(each) >= GOOD) ??
      FACTORS[FACTORS.length - 1];
    check.upscale = { factor, dpi: dpiAt(factor) };
  }
  return check;
}
