import {
  ensureFont,
  GOOGLE_FONT,
  GOOGLE_FONTS,
  googleFamilies,
  hasItalics,
  heldFamily,
  LOCAL_FONT,
  weightsOf,
} from '../layers/text/fonts';
import {
  type FaceLike,
  type FaceTable,
  facesLike,
  readFaceTable,
} from '../reading/faces';
import { lettersHole, PLAIN, unevenness } from '../reading/hole';
import { inkOf, toneOf } from '../reading/ink';
import { type Drawn, inkBox, inkEdges } from '../reading/likeness';
import {
  type FontMatch,
  type FontSet,
  HIGH,
  LineMatcher,
} from '../reading/match';
import type {
  InstalledFace,
  LineSet,
  TypeAsk,
  TypeMessage,
  TypeRequest,
} from './protocol';

/*
 * The type worker: one line of a picture taken apart into its letters and
 * what is behind them, and the fonts it may be set in. Google's families
 * are told apart by a table here first, so no more than a few are loaded,
 * and none is told what the line says: a whole script's file is asked for.
 */

const scope = self as unknown as {
  postMessage(message: TypeMessage): void;
  onmessage: ((event: MessageEvent<TypeAsk>) => void) | null;
  fonts: { add(face: FontFace): void };
};

/** So many of Google's families are loaded and tried, and so many of those have all their weights tried. */
const TRIED = 36;
const CLOSER = 8;
/** So many fonts are told of. */
const TOLD = 12;
/** A font that takes longer than this, in ms, is left out. */
const PATIENCE = 6000;
/** A face so like the line that it is not looked at as italics. */
const SURELY = 0.8;
/** How far an italic leans. */
const LEAN = 12;

const HANGUL = /[가-힣ㄱ-ㅎㅏ-ㅣ]/;

/** The ink set level, had it been turned by `angle` degrees: each column moved up or down. */
function leveled({ cover, width, height }: Drawn, angle: number): Drawn {
  const out = new Uint8ClampedArray(cover.length);
  const slope = Math.tan((angle * Math.PI) / 180);
  for (let x = 0; x < width; x++) {
    const shift = (x - width / 2) * slope;
    const whole = Math.floor(shift);
    const part = shift - whole;
    for (let y = 0; y < height; y++) {
      const at = y + whole;
      const a = at >= 0 && at < height ? cover[at * width + x] : 0;
      const b =
        at + 1 >= 0 && at + 1 < height ? cover[(at + 1) * width + x] : 0;
      out[y * width + x] = a * (1 - part) + b * part;
    }
  }
  return { cover: out, width, height };
}

/** The ink set upright, had it been leaning as italics do. */
function upright({ cover, width, height }: Drawn): Drawn {
  const out = new Uint8ClampedArray(cover.length);
  const slope = Math.tan((LEAN * Math.PI) / 180);
  for (let y = 0; y < height; y++) {
    const shift = (height / 2 - y) * slope;
    const whole = Math.floor(shift);
    const part = shift - whole;
    for (let x = 0; x < width; x++) {
      const at = x + whole;
      const a = at >= 0 && at < width ? cover[y * width + at] : 0;
      const b = at + 1 >= 0 && at + 1 < width ? cover[y * width + at + 1] : 0;
      out[y * width + x] = a * (1 - part) + b * part;
    }
  }
  return { cover: out, width, height };
}

const soon = (work: Promise<unknown>) =>
  Promise.race([
    work.catch(() => undefined),
    new Promise((resolve) => setTimeout(resolve, PATIENCE)),
  ]);

let reading: Promise<FaceTable> | null = null;
function faceTable(): Promise<FaceTable> {
  reading ??= fetch(new URL('./faces.bin', import.meta.url))
    .then((file) => file.arrayBuffer())
    .then(readFaceTable);
  reading.catch(() => {
    reading = null;
  });
  return reading;
}

/** Google's faces a line of Latin letters may be set in, by the table; the italic ones by the same leaning. */
async function likelyFaces(ink: Drawn, text: string): Promise<FontSet[]> {
  const table = await faceTable();
  const looked = (italic: boolean) => {
    const seen = italic ? upright(ink) : ink;
    const box = inkBox(seen);
    return box
      ? facesLike(table, seen, box, text).map((face) => ({ ...face, italic }))
      : [];
  };
  const straight = looked(false);
  const all: (FaceLike & { italic: boolean })[] = (
    straight[0]?.like > SURELY ? straight : [...straight, ...looked(true)]
  ).sort((a, b) => b.like - a.like);
  return all.slice(0, TRIED * 2).map(({ family, weight, italic }) => ({
    font: `${GOOGLE_FONT}${family}`,
    weight,
    italic,
  }));
}

/** The nearest weights to regular and bold a family has. */
const mainWeights = (font: string) => {
  const weights = weightsOf(font) ?? [400];
  const near = (asked: number) =>
    weights.reduce((best, each) =>
      Math.abs(each - asked) < Math.abs(best - asked) ? each : best,
    );
  return [...new Set([near(400), near(700)])];
};

/** Google's faces with Hangul: few enough to try each. */
async function koreanFaces(): Promise<FontSet[]> {
  const listed = (await googleFamilies())
    .filter(({ scripts }) => scripts.includes('korean'))
    .map(({ family }) => family);
  const offered = GOOGLE_FONTS.filter(({ kind }) => kind === 'Korean').map(
    ({ family }) => family,
  );
  return [...new Set([...offered, ...listed])].flatMap((family) => {
    const font = `${GOOGLE_FONT}${family}`;
    return mainWeights(font).map((weight) => ({ font, weight, italic: false }));
  });
}

/** The fonts on the device, each its own face, by name: nothing of their files is read. */
let onDevice: Promise<FontSet[]> | null = null;
function installedFaces(
  installed: readonly InstalledFace[],
): Promise<FontSet[]> {
  onDevice ??= loadInstalled(installed);
  return onDevice;
}

async function loadInstalled(
  installed: readonly InstalledFace[],
): Promise<FontSet[]> {
  const there = await Promise.all(
    installed.map(async ({ name }) => {
      const face = new FontFace(
        heldFamily({ kind: 'local', name }),
        `local("${name.replace(/["\\]/g, '')}")`,
        { weight: '1 1000' },
      );
      try {
        await face.load();
        scope.fonts.add(face);
        return [{ font: `${LOCAL_FONT}${name}`, weight: 400, italic: false }];
      } catch {
        return [];
      }
    }),
  );
  return there.flat();
}

/** Turned less than this in its strip, in degrees, a line is level there. */
const LEVEL = 0.2;

/** Each font tried on a line, a family once, by how like it is. */
class Tried {
  private readonly best = new Map<string, FontMatch>();
  /** What the device's own sans draws: where a font lacks a letter, that is what is seen. */
  private readonly plain: FontMatch | null;

  constructor(
    readonly matcher: LineMatcher,
    private readonly families: ReadonlyMap<string, string>,
  ) {
    this.plain = matcher.like({ font: 'sans', weight: 400, italic: false });
  }

  all(sets: Iterable<FontSet>) {
    const until = performance.now() + PATIENCE;
    for (const set of sets) {
      if (performance.now() > until) break;
      if (set.italic && !hasItalics(set.font)) continue;
      const match = this.matcher.like(set);
      if (!match || match.like === this.plain?.like) continue;
      const family = this.families.get(match.font) ?? match.font;
      const known = this.best.get(family);
      if (!known || match.like > known.like) this.best.set(family, match);
    }
  }

  /** The most alike first; the plain one alone when none can be drawn. */
  get fonts(): FontMatch[] {
    const all = [...this.best.values()].sort((a, b) => b.like - a.like);
    return all.length || !this.plain ? all.slice(0, TOLD) : [this.plain];
  }
}

const load = (text: string, sets: readonly FontSet[]) =>
  soon(
    Promise.all(
      sets.map(({ font, weight, italic }) =>
        ensureFont(font, weight, text, italic),
      ),
    ),
  );

async function lineSet({
  strip,
  rim,
  text,
  installed,
}: TypeRequest): Promise<LineSet | null> {
  const ink = inkOf(strip, rim);
  const box = ink && inkBox(ink);
  if (!ink || !box) return null;
  const edges = inkEdges(ink, box);
  const tone = box.bottom - box.top < HIGH ? toneOf(strip, ink, box) : null;
  const google = HANGUL.test(text)
    ? await koreanFaces()
    : await likelyFaces(ink, text);
  const own = installedFaces(installed);
  await load(text, google);
  const sets = [...google, ...(await own)];
  const families = new Map(
    installed.map(({ name, family }) => [`${LOCAL_FONT}${name}`, family]),
  );
  let tried = new Tried(new LineMatcher(ink, edges, text, tone), families);
  tried.all(sets);
  let { fonts } = tried;
  // Set in a font, a line shows how it leans: level, it is told better.
  const lean = fonts[0] ? tried.matcher.lean(fonts[0]) : 0;
  const straight = Math.abs(lean) > LEVEL ? leveled(ink, lean) : null;
  const again = straight && inkBox(straight);
  if (straight && again) {
    const other = new Tried(
      new LineMatcher(straight, inkEdges(straight, again), text, tone),
      families,
    );
    other.all(sets);
    if ((other.fonts[0]?.like ?? 0) > (fonts[0]?.like ?? 0)) {
      tried = other;
      fonts = other.fonts;
    }
  }
  // The weights between, of those that come close.
  const closer = fonts
    .slice(0, CLOSER)
    .flatMap(({ font, italic }) =>
      (weightsOf(font) ?? []).map((weight) => ({ font, weight, italic })),
    );
  await load(text, closer);
  tried.all(closer);
  fonts = tried.fonts;
  const { matcher } = tried;
  const plain = unevenness(strip, ink) <= PLAIN;
  return {
    color: fonts[0] ? matcher.color(ink, fonts[0]) : ink.color,
    ink: matcher.box,
    lean: matcher.box === edges ? 0 : lean,
    hole: lettersHole(strip, ink, plain),
    plain,
    fonts,
  };
}

/** One line after another: each is set on the fonts those before it loaded. */
let line: Promise<unknown> = Promise.resolve();

const answer = async (data: TypeAsk) => {
  const { id } = data;
  try {
    scope.postMessage({ id, found: await lineSet(data) });
  } catch (error) {
    scope.postMessage({
      id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
};

scope.onmessage = ({ data }) => {
  line = line.then(() => answer(data));
};
