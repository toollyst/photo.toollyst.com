import {
  mapPath,
  type PathData,
  type PathXY,
  pathExtent,
} from '../core/path/vector-path';
import { type Affine, affinePoint, multiplyAffine } from '../core/place/affine';
import type {
  SvgDrawing,
  SvgGroup,
  SvgItem,
  SvgPaint,
} from '../svg/import/read';
import { indexedColor, trueColor } from './colors';
import {
  arcPoints,
  bulged,
  joined,
  polyline,
  roundPath,
  splinePath,
  throughPath,
  type Vertex,
} from './curves';
import { dxfTags, type Tag } from './tags';
import { brokenAt, plainLine, plainLines } from './words';

/*
 * A DXF drawing (AutoCAD's exchange file) as the drawing an SVG file is
 * read into, so it opens by the same way: a group for each of its layers,
 * its lines, curves, hatches, blocks and writing as large as they say they
 * are. Pure.
 */

export type DxfUnit = 'mm' | 'cm' | 'm' | 'in' | 'ft' | 'other';

export type DxfDrawing = SvgDrawing & {
  /** Pixels an inch of the thing drawn takes: what keeps it as large as it is. */
  ppi: number;
  /** What one of the drawing's own units is; `guessed` when the file doesn't say. */
  unit: DxfUnit;
  guessed: boolean;
};

const INCH = 25.4;
/** What the file calls each unit, in millimetres. */
const UNITS: readonly (readonly [mm: number, unit: DxfUnit] | null)[] = [
  null,
  [INCH, 'in'],
  [304.8, 'ft'],
  [1609344, 'other'],
  [1, 'mm'],
  [10, 'cm'],
  [1000, 'm'],
  [1e6, 'other'],
  [INCH * 1e-6, 'other'],
  [INCH * 1e-3, 'other'],
  [914.4, 'other'],
  [1e-7, 'other'],
  [1e-6, 'other'],
  [1e-3, 'other'],
  [100, 'other'],
  [1e4, 'other'],
  [1e5, 'other'],
  [1e12, 'other'],
  [149597870700000, 'other'],
  [9.4607e18, 'other'],
  [3.0857e19, 'other'],
  [304.8006, 'ft'],
  [25.40005, 'in'],
  [914.4018, 'other'],
  [1609347.2, 'other'],
];

/** Pixels an inch, where the drawing is small enough for them. */
const PPI = 300;
/** The longest side one larger than that comes in with: its lines are as sharp at any size. */
const LONG_SIDE = 6000;
/** Room left round what is drawn, of its long side. */
const ROOM = 0.02;
/** A line as wide as lines are when none says: 0.25 mm on paper, and never finer than this share of the drawing. */
const USUAL_WEIGHT = 25;
const FINEST = 1 / 1500;
/** More things than this are put together by their look, a path for each. */
const APART = 4000;
/** Blocks in blocks, and things drawn in all. */
const DEEPEST = 24;
const MOST_DRAWN = 2_000_000;
/** How tall capitals are of their font's size. */
const CAPITALS = 0.716;
/** How wide a letter mostly is, of how tall a capital is. */
const LETTER = 0.75;
/** Dashes of a hatch said one by one, at most. */
const MOST_DASHES = 20_000;

type Entity = { type: string; tags: readonly Tag[] };
type Layer = { color: string; weight: number; line: string; off: boolean };
type Block = { base: PathXY; entities: Entity[] };
/** What a thing in a block takes from where the block is put. */
type From = { layer: string; color: string; weight: number; line: string };

type Drawn = {
  layer: string;
  path: PathData;
  /** Filled with its color, not drawn along: a hole where two of its outlines lie on each other, or not. */
  fill: false | 'evenodd' | 'nonzero';
  color: string;
  /** Hundredths of a millimetre on paper. */
  weight: number;
  /** A width of its own, in the drawing's units. */
  width?: number;
  dashes: number[];
  clip?: PathData;
};
type Written = {
  layer: string;
  lines: string[];
  at: PathXY;
  /** Where up is from the line, in the drawing: its height too. */
  up: PathXY;
  along: PathXY;
  anchor: 'start' | 'middle' | 'end';
  /** Lines apart, in heights of a capital. */
  lineHeight: number;
  family: string;
  color: string;
};

/** What an anchor is from the other side. */
const OTHER = { start: 'end', middle: 'middle', end: 'start' } as const;

const number = (tags: readonly Tag[], code: number, otherwise = 0) => {
  const found = tags.find(([each]) => each === code);
  return found ? Number(found[1]) : otherwise;
};
const text = (tags: readonly Tag[], code: number, otherwise = '') => {
  const found = tags.find(([each]) => each === code);
  return found ? String(found[1]) : otherwise;
};
const has = (tags: readonly Tag[], code: number) =>
  tags.some(([each]) => each === code);
/** Every place a code and the one ten after it say, in order. */
function places(tags: readonly Tag[], code: number): PathXY[] {
  const out: PathXY[] = [];
  for (const [each, value] of tags) {
    if (each === code) out.push({ x: Number(value), y: 0 });
    else if (each === code + 10 && out.length) {
      out[out.length - 1].y = Number(value);
    }
  }
  return out;
}
const place = (tags: readonly Tag[], code: number): PathXY => ({
  x: number(tags, code),
  y: number(tags, code + 10),
});
const RAD = Math.PI / 180;

/** The things between two of its words, each with its pairs. */
function entitiesOf(tags: readonly Tag[]): Entity[] {
  const out: { type: string; tags: Tag[] }[] = [];
  for (const tag of tags) {
    if (tag[0] === 0) out.push({ type: String(tag[1]), tags: [] });
    else out.at(-1)?.tags.push(tag);
  }
  return out;
}

function sectionsOf(tags: readonly Tag[]): Map<string, Tag[]> {
  const out = new Map<string, Tag[]>();
  let now: Tag[] | null = null;
  for (let i = 0; i < tags.length; i++) {
    const [code, value] = tags[i];
    if (code === 0 && value === 'SECTION') {
      now = [];
      out.set(String(tags[i + 1]?.[1] ?? ''), now);
      i++;
    } else if (code === 0 && value === 'ENDSEC') now = null;
    else now?.push(tags[i]);
  }
  return out;
}

/** What the drawing says of itself: `$NAME` and the pairs after it. */
function headerOf(tags: readonly Tag[]) {
  const out = new Map<string, Tag[]>();
  let now: Tag[] = [];
  for (const tag of tags) {
    if (tag[0] === 9) {
      now = [];
      out.set(String(tag[1]), now);
    } else now.push(tag);
  }
  return (name: string, code: number, otherwise: number) => {
    const found = out.get(name);
    return found ? number(found, code, otherwise) : otherwise;
  };
}

const colorIn = (tags: readonly Tag[]): string | 'layer' | 'block' => {
  if (has(tags, 420)) return trueColor(number(tags, 420));
  const index = number(tags, 62, 256);
  return index === 256
    ? 'layer'
    : index === 0
      ? 'block'
      : indexedColor(Math.abs(index));
};

/** The family a style's font file is of: one drawn with strokes (.shx) is none of ours. */
function familyOf(file: string): string {
  const name = file
    .replace(/^.*[\\/]/, '')
    .replace(/\.(ttf|otf|ttc|shx)$/i, '');
  return /\.shx$/i.test(file) || !name ? 'sans-serif' : name;
}

/** What is drawn on a plane of its own, which is mirrored when it is seen from behind. */
const seenFrom = (to: Affine, tags: readonly Tag[]): Affine =>
  number(tags, 230, 1) < 0 ? multiplyAffine(to, [-1, 0, 0, 1, 0, 0]) : to;

class Reader {
  readonly drawn: Drawn[] = [];
  readonly written: Written[] = [];
  readonly skipped = new Set<string>();
  private readonly layers = new Map<string, Layer>();
  private readonly lines = new Map<string, number[]>();
  private readonly styles = new Map<string, string>();
  private readonly blocks = new Map<string, Block>();
  private readonly lineScale: number;
  private count = 0;

  constructor(
    sections: Map<string, Tag[]>,
    header: ReturnType<typeof headerOf>,
  ) {
    this.lineScale = header('$LTSCALE', 40, 1) || 1;
    for (const { type, tags } of entitiesOf(sections.get('TABLES') ?? [])) {
      const name = text(tags, 2).toUpperCase();
      if (type === 'LAYER') {
        const index = number(tags, 62, 7);
        this.layers.set(name, {
          color: has(tags, 420)
            ? trueColor(number(tags, 420))
            : indexedColor(Math.abs(index)),
          weight: number(tags, 370, -3),
          line: text(tags, 6, 'CONTINUOUS').toUpperCase(),
          off: index < 0 || (number(tags, 70) & 1) === 1,
        });
      } else if (type === 'LTYPE') {
        this.lines.set(
          name,
          tags.flatMap(([code, value]) => (code === 49 ? [Number(value)] : [])),
        );
      } else if (type === 'STYLE')
        this.styles.set(name, familyOf(text(tags, 3)));
    }
    let block: Block | null = null;
    for (const entity of entitiesOf(sections.get('BLOCKS') ?? [])) {
      if (entity.type === 'BLOCK') {
        block = { base: place(entity.tags, 10), entities: [] };
        this.blocks.set(text(entity.tags, 2).toUpperCase(), block);
      } else if (entity.type === 'ENDBLK') block = null;
      else block?.entities.push(entity);
    }
  }

  /** Draws things, `to` the sheet, as `from` has what they leave to their block. */
  draw(
    entities: readonly Entity[],
    to: Affine = [1, 0, 0, 1, 0, 0],
    from: From | null = null,
    deep = 0,
  ) {
    for (let i = 0; i < entities.length; i++) {
      const { type, tags } = entities[i];
      // What goes with it: a polyline's vertices, a block's own words.
      const own: Entity[] = [];
      if (
        type === 'POLYLINE' ||
        (type === 'INSERT' && number(tags, 66) === 1)
      ) {
        while (i + 1 < entities.length && entities[i + 1].type !== 'SEQEND') {
          own.push(entities[++i]);
        }
        i++;
      }
      // On the paper round it, and what is hidden, isn't of the drawing.
      if (number(tags, 67) === 1 || number(tags, 60) === 1) continue;
      if (++this.count > MOST_DRAWN) {
        this.skipped.add('things past the first two million');
        return;
      }
      this.one(type, tags, own, to, this.lookOf(tags, from), deep);
    }
  }

  private lookOf(tags: readonly Tag[], from: From | null): From {
    const named = text(tags, 8, '0');
    // On layer 0 in a block, it is on the block's.
    const layer = from && named === '0' ? from.layer : named;
    const its = this.layers.get(layer.toUpperCase());
    const color = colorIn(tags);
    const weight = number(tags, 370, -1);
    const line = text(tags, 6, 'BYLAYER').toUpperCase();
    return {
      layer,
      color:
        color === 'layer'
          ? (its?.color ?? indexedColor(7))
          : color === 'block'
            ? (from?.color ?? indexedColor(7))
            : color,
      weight:
        weight === -1
          ? (its?.weight ?? -3)
          : weight === -2
            ? (from?.weight ?? -3)
            : weight,
      line:
        line === 'BYLAYER'
          ? (its?.line ?? '')
          : line === 'BYBLOCK'
            ? (from?.line ?? '')
            : line,
    };
  }

  private one(
    type: string,
    tags: readonly Tag[],
    own: readonly Entity[],
    to: Affine,
    look: From,
    deep: number,
  ) {
    if (this.layers.get(look.layer.toUpperCase())?.off) {
      this.skipped.add('layers that are turned off');
      return;
    }
    const flat = seenFrom(to, tags);
    const behind = flat !== to;
    const grows = Math.sqrt(Math.abs(to[0] * to[3] - to[1] * to[2])) || 1;
    const along = (path: PathData, by = to, width?: number) =>
      this.put(path, by, look, {
        ...(width ? { width: width * grows } : {}),
        dashes: this.dashesOf(look.line, number(tags, 48, 1) * grows),
      });
    const filled = (
      path: PathData,
      by = flat,
      fill: Drawn['fill'] = 'evenodd',
    ) => this.put(path, by, look, { fill });

    switch (type) {
      case 'LINE':
        return along([
          { closed: false, points: [place(tags, 10), place(tags, 11)] },
        ]);
      case 'LWPOLYLINE':
      case 'POLYLINE': {
        const mesh = type === 'POLYLINE' && (number(tags, 70) & 80) !== 0;
        if (mesh) return this.mesh(tags, own, to, look);
        const vertices =
          type === 'POLYLINE'
            ? own.flatMap(({ type: kind, tags: its }) =>
                // The frame a fitted curve hangs on isn't drawn.
                kind === 'VERTEX' && !(number(its, 70) & 16)
                  ? [
                      {
                        ...place(its, 10),
                        bulge: number(its, 42),
                        from: number(its, 40, number(tags, 40)),
                        to: number(its, 41, number(tags, 41)),
                      },
                    ]
                  : [],
              )
            : lightVertices(tags);
        const closed = (number(tags, 70) & 1) === 1;
        const is3d = type === 'POLYLINE' && (number(tags, 70) & 8) !== 0;
        return this.wide(vertices, closed, is3d ? to : flat, along, filled);
      }
      case 'CIRCLE':
      case 'ARC': {
        const r = number(tags, 40);
        const [x, y] = [
          { x: r, y: 0 },
          { x: 0, y: r },
        ];
        const middle = place(tags, 10);
        if (type === 'CIRCLE') return along([roundPath(middle, x, y)], flat);
        const start = number(tags, 50) * RAD;
        let end = number(tags, 51) * RAD;
        while (end <= start) end += Math.PI * 2;
        return along(
          [{ closed: false, points: arcPoints(middle, x, y, start, end) }],
          flat,
        );
      }
      case 'ELLIPSE': {
        const major = place(tags, 11);
        const ratio = number(tags, 40, 1) * (behind ? -1 : 1);
        const minor = { x: -major.y * ratio, y: major.x * ratio };
        const start = number(tags, 41);
        let end = number(tags, 42, Math.PI * 2);
        while (end <= start) end += Math.PI * 2;
        const middle = place(tags, 10);
        return along([
          end - start > Math.PI * 2 - 1e-6
            ? roundPath(middle, major, minor)
            : {
                closed: false,
                points: arcPoints(middle, major, minor, start, end),
              },
        ]);
      }
      case 'SPLINE': {
        const closed = (number(tags, 70) & 1) === 1;
        const of = (code: number) =>
          tags.flatMap(([each, value]) =>
            each === code ? [Number(value)] : [],
          );
        const path =
          splinePath(
            number(tags, 71, 3),
            of(40),
            places(tags, 10),
            of(41),
            closed,
          ) ?? throughPath(places(tags, 11), closed);
        return path && along([path]);
      }
      case 'SOLID':
      case 'TRACE': {
        const [a, b, c] = [10, 11, 12].map((code) => place(tags, code));
        const d = has(tags, 13) ? place(tags, 13) : c;
        // Said across, not round.
        return filled([{ closed: true, points: [a, b, d, c] }]);
      }
      case '3DFACE': {
        const points = [10, 11, 12, 13]
          .filter((code) => has(tags, code))
          .map((code) => place(tags, code));
        return along([{ closed: true, points }]);
      }
      case 'LEADER': {
        const points = places(tags, 10);
        return along([{ closed: false, points }]);
      }
      case 'HATCH':
        return this.hatch(tags, flat, look);
      case 'INSERT':
      case 'DIMENSION': {
        const block = this.blocks.get(text(tags, 2).toUpperCase());
        if (!block || deep >= DEEPEST) {
          if (type === 'DIMENSION')
            this.skipped.add('dimensions without a picture');
          return;
        }
        if (type === 'DIMENSION') {
          return this.draw(block.entities, to, look, deep + 1);
        }
        const at = place(tags, 10);
        const turn = number(tags, 50) * RAD;
        const [sx, sy] = [number(tags, 41, 1), number(tags, 42, 1)];
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
        const columns = Math.max(1, number(tags, 70, 1));
        const rows = Math.max(1, number(tags, 71, 1));
        for (let row = 0; row < rows; row++) {
          for (let column = 0; column < columns; column++) {
            const x = column * number(tags, 44);
            const y = row * number(tags, 45);
            const put: Affine = [
              cos * sx,
              sin * sx,
              -sin * sy,
              cos * sy,
              at.x + cos * x - sin * y,
              at.y + sin * x + cos * y,
            ];
            const based = multiplyAffine(put, [
              1,
              0,
              0,
              1,
              -block.base.x,
              -block.base.y,
            ]);
            this.draw(
              block.entities,
              multiplyAffine(flat, based),
              look,
              deep + 1,
            );
          }
        }
        // Its own words are where they are, not in the block.
        for (const { type: kind, tags: its } of own) {
          if (kind === 'ATTRIB' && !(number(its, 70) & 1)) {
            this.line(its, seenFrom(to, its), this.lookOf(its, look), true);
          }
        }
        return;
      }
      case 'TEXT':
        return this.line(tags, flat, look);
      case 'MTEXT':
        return this.long(tags, to, look);
      // What marks a place, a block's blanks, and the paper's windows draw nothing.
      case 'POINT':
      case 'ATTDEF':
      case 'VIEWPORT':
      case 'SEQEND':
        return;
      default:
        this.skipped.add(
          type === 'IMAGE' || type === 'WIPEOUT'
            ? 'pictures'
            : /3DSOLID|BODY|REGION|SURFACE|MESH/.test(type)
              ? 'solids'
              : type === 'XLINE' || type === 'RAY'
                ? 'lines without an end'
                : /MULTILEADER|ACAD_TABLE|MLINE/.test(type)
                  ? 'tables, callouts and multilines'
                  : 'other things AutoCAD draws',
        );
    }
  }

  private put(
    path: PathData,
    by: Affine,
    { layer, color, weight }: From,
    look: Partial<Pick<Drawn, 'fill' | 'width' | 'dashes' | 'clip'>>,
  ) {
    const kept = path.filter(
      ({ points }) =>
        points.length > 1 &&
        points.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)),
    );
    if (!kept.length) return;
    this.drawn.push({
      layer,
      color,
      weight,
      fill: false,
      dashes: [],
      ...look,
      path: mapPath(kept, (point) => affinePoint(by, point)),
    });
  }

  /** The lengths of a line's dashes and gaps, in the drawing's units. */
  private dashesOf(line: string, scale: number): number[] {
    const parts = this.lines.get(line);
    if (!parts?.length) return [];
    const by = this.lineScale * scale;
    const lengths = parts.map((part) => Math.abs(part) * by);
    return lengths.some((length) => length > 0) ? lengths : [];
  }

  /** A polyline by how wide it is: a line, or the band between its two sides. */
  private wide(
    vertices: readonly (Vertex & { from: number; to: number })[],
    closed: boolean,
    by: Affine,
    along: (path: PathData, by: Affine, width?: number) => void,
    filled: (path: PathData, by: Affine, fill: Drawn['fill']) => void,
  ) {
    if (vertices.length < 2) return;
    const widest = Math.max(...vertices.flatMap((v) => [v.from, v.to]));
    const even = vertices.every((v) => v.from === widest && v.to === widest);
    if (!widest || even) {
      return along([polyline(vertices, closed)], by, widest || undefined);
    }
    const count = closed ? vertices.length : vertices.length - 1;
    filled(
      Array.from({ length: count }, (_, i) => {
        const a = vertices[i];
        const b = vertices[(i + 1) % vertices.length];
        const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const off = { x: -(b.y - a.y) / long / 2, y: (b.x - a.x) / long / 2 };
        const beside = (v: PathXY, wide: number) => ({
          x: v.x + off.x * wide,
          y: v.y + off.y * wide,
        });
        const side = (k: number) =>
          bulged(
            { ...beside(a, a.from * k), bulge: a.bulge },
            beside(b, a.to * k),
          );
        const back = side(-1)
          .reverse()
          .map(({ in: into, out, ...point }) => ({
            ...point,
            ...(out ? { in: out } : {}),
            ...(into ? { out: into } : {}),
          }));
        return { closed: true, points: [...side(1), ...back] };
      }),
      by,
      // Where one stretch lies on the next is no hole.
      'nonzero',
    );
  }

  /** The edges of a mesh's faces. */
  private mesh(
    tags: readonly Tag[],
    own: readonly Entity[],
    to: Affine,
    look: From,
  ) {
    const at = own.flatMap(({ type, tags: its }) =>
      type === 'VERTEX' && (!(number(its, 70) & 128) || number(its, 70) & 64)
        ? [place(its, 10)]
        : [],
    );
    const faces: PathData = [];
    if (number(tags, 70) & 64) {
      for (const { tags: its } of own) {
        const corners = [71, 72, 73, 74]
          .map((code) => at[Math.abs(number(its, code)) - 1])
          .filter((each) => !!each);
        if (!(number(its, 70) & 64) && corners.length > 2) {
          faces.push({ closed: true, points: corners });
        }
      }
    } else {
      const [m, n] = [number(tags, 71), number(tags, 72)];
      for (let i = 0; i < m; i++) {
        faces.push({ closed: false, points: at.slice(i * n, i * n + n) });
      }
      for (let j = 0; j < n; j++) {
        const points = Array.from({ length: m }, (_, i) => at[i * n + j]);
        faces.push({ closed: false, points: points.filter((each) => !!each) });
      }
    }
    this.put(faces, to, look, {});
  }

  private hatch(tags: readonly Tag[], by: Affine, look: From) {
    const { edge, rest } = hatchEdge(tags);
    if (!edge.length) return;
    // A gradient comes in as its first color.
    const colors = tags.filter(([code]) => code === 421);
    const color =
      number(tags, 450) === 1 && colors.length
        ? trueColor(Number(colors[0][1]))
        : look.color;
    if (number(tags, 450) === 1) this.skipped.add('gradients of hatches');
    if (number(tags, 70) === 1) {
      return this.put(edge, by, { ...look, color }, { fill: 'evenodd' });
    }
    const lines = hatchLines(rest, edge);
    if (lines.length) {
      this.put(lines, by, look, {
        clip: mapPath(edge, (point) => affinePoint(by, point)),
        dashes: [],
      });
    }
  }

  /** One line of writing; `own`: a block's, which say how high they stand by another code. */
  private line(tags: readonly Tag[], by: Affine, look: From, own = false) {
    const words = plainLine(text(tags, 1));
    if (!words.trim()) return;
    const tall = number(tags, 40, 1);
    const across = number(tags, 72);
    const upright = number(tags, own ? 74 : 73);
    const turn = number(tags, 50) * RAD;
    const aligned = (across || upright) && has(tags, 11);
    const at =
      aligned && across !== 3 && across !== 5
        ? place(tags, 11)
        : place(tags, 10);
    const lift = [0, 0.2, -0.5, -1][upright] ?? 0;
    this.write(
      {
        lines: [words],
        at,
        turn,
        tall,
        // Across 4: in the middle both ways.
        lift: across === 4 ? -0.5 : lift,
        // Written backward it runs the other way: here it can be read.
        anchor:
          across === 1 || across === 4
            ? 'middle'
            : (across === 2) === ((number(tags, 71) & 2) === 0)
              ? 'end'
              : 'start',
        lineHeight: 5 / 3,
        style: text(tags, 7, 'STANDARD'),
      },
      by,
      look,
    );
  }

  private long(tags: readonly Tag[], by: Affine, look: From) {
    const whole = tags
      .filter(([code]) => code === 1 || code === 3)
      .map(([, value]) => value)
      .join('');
    const tall = number(tags, 40, 1);
    const lines = brokenAt(plainLines(whole), number(tags, 41), tall * LETTER);
    if (!lines.some((line) => line.trim())) return;
    const where = number(tags, 71, 1) - 1;
    const way = has(tags, 11) ? place(tags, 11) : null;
    const turn = way ? Math.atan2(way.y, way.x) : number(tags, 50) * RAD;
    const lineHeight = (5 / 3) * number(tags, 44, 1);
    const block = 1 + (lines.length - 1) * lineHeight;
    // From its first line's foot: it hangs from its top, its middle or its foot.
    const lift = [-1, -1 + block / 2, -1 + block][Math.floor(where / 3)] ?? -1;
    this.write(
      {
        lines,
        at: place(tags, 10),
        turn,
        tall,
        lift,
        anchor: (['start', 'middle', 'end'] as const)[where % 3] ?? 'start',
        lineHeight,
        style: text(tags, 7, 'STANDARD'),
      },
      by,
      look,
    );
  }

  private write(
    {
      lines,
      at,
      turn,
      tall,
      lift,
      anchor,
      lineHeight,
      style,
    }: {
      lines: string[];
      at: PathXY;
      turn: number;
      tall: number;
      /** How far up its first line's foot is, in heights. */
      lift: number;
      anchor: Written['anchor'];
      lineHeight: number;
      style: string;
    },
    by: Affine,
    { layer, color }: From,
  ) {
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const foot = {
      x: at.x - sin * lift * tall,
      y: at.y + cos * lift * tall,
    };
    const from = affinePoint(by, foot);
    const end = affinePoint(by, {
      x: foot.x + cos * tall,
      y: foot.y + sin * tall,
    });
    const top = affinePoint(by, {
      x: foot.x - sin * tall,
      y: foot.y + cos * tall,
    });
    const along = { x: end.x - from.x, y: end.y - from.y };
    const up = { x: top.x - from.x, y: top.y - from.y };
    // Seen in a mirror it can be read all the same, in the same place.
    const mirrored = along.x * up.y - along.y * up.x < 0;
    this.written.push({
      layer,
      lines,
      at: from,
      along: mirrored ? { x: -along.x, y: -along.y } : along,
      up,
      anchor: mirrored ? OTHER[anchor] : anchor,
      lineHeight,
      family: this.styles.get(style.toUpperCase()) ?? 'sans-serif',
      color,
    });
  }
}

/** A light polyline's vertices: each begins at its x. */
function lightVertices(tags: readonly Tag[]) {
  const even = number(tags, 43);
  const out: (Vertex & { from: number; to: number })[] = [];
  for (const [code, value] of tags) {
    const last = out.at(-1);
    const to = Number(value);
    if (code === 10) out.push({ x: to, y: 0, bulge: 0, from: even, to: even });
    else if (!last) continue;
    else if (code === 20) last.y = to;
    else if (code === 42) last.bulge = to;
    else if (code === 40) last.from = to;
    else if (code === 41) last.to = to;
  }
  return out;
}

/** A hatch's edge, and the pairs after it (how its lines go). */
function hatchEdge(tags: readonly Tag[]): { edge: PathData; rest: Tag[] } {
  let i = tags.findIndex(([code]) => code === 91);
  if (i < 0) return { edge: [], rest: [] };
  const loops = Number(tags[i++][1]);
  const edge: PathData = [];
  const next = (code: number, otherwise = 0) => {
    if (tags[i]?.[0] !== code) return otherwise;
    return Number(tags[i++][1]);
  };
  const at = (code: number): PathXY => {
    const x = next(code);
    return { x, y: next(code + 10) };
  };
  for (let loop = 0; loop < loops && i < tags.length; loop++) {
    while (i < tags.length && tags[i][0] !== 92) i++;
    const flags = next(92);
    if (flags & 2) {
      const bulges = next(72);
      const closed = next(73, 1) !== 0;
      const count = next(93);
      const vertices: Vertex[] = [];
      for (let k = 0; k < count; k++) {
        vertices.push({ ...at(10), bulge: bulges ? next(42) : 0 });
      }
      edge.push({ ...polyline(vertices, closed), closed: true });
    } else {
      const count = next(93);
      const runs = [];
      for (let k = 0; k < count; k++) {
        const kind = next(72);
        if (kind === 1) runs.push([at(10), at(11)]);
        else if (kind === 2 || kind === 3) {
          const middle = at(10);
          let major: PathXY;
          let minor: PathXY;
          if (kind === 2) {
            const r = next(40);
            major = { x: r, y: 0 };
            minor = { x: 0, y: r };
          } else {
            major = at(11);
            const ratio = next(40);
            minor = { x: -major.y * ratio, y: major.x * ratio };
          }
          const start = next(50) * RAD;
          const end = next(51) * RAD;
          // Said clockwise, its angles are too.
          const back = next(73, 1) ? 1 : -1;
          runs.push(arcPoints(middle, major, minor, start * back, end * back));
        } else if (kind === 4) {
          const degree = next(94);
          const weighted = next(73);
          next(74);
          const knots = next(95);
          const points = next(96);
          const own = Array.from({ length: knots }, () => next(40));
          const weights: number[] = [];
          const control = Array.from({ length: points }, () => {
            const point = at(10);
            weights.push(weighted ? next(42, 1) : 1);
            return point;
          });
          const path = splinePath(degree, own, control, weights, false);
          if (path) runs.push(path.points);
        } else i++;
      }
      if (runs.length) edge.push({ ...joined(runs, true), closed: true });
    }
  }
  return { edge, rest: tags.slice(i) };
}

/** A hatch's lines over the box round its edge, each dash a line of its own. */
function hatchLines(tags: readonly Tag[], edge: PathData): PathData {
  const box = pathExtent(edge);
  const corners = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x, y: box.y + box.height },
    { x: box.x + box.width, y: box.y + box.height },
  ];
  const out: PathData = [];
  let i = tags.findIndex(([code]) => code === 53);
  while (i >= 0 && i < tags.length && tags[i][0] === 53) {
    const angle = Number(tags[i][1]) * RAD;
    const part: Tag[] = [];
    while (++i < tags.length && tags[i][0] !== 53) part.push(tags[i]);
    const base = { x: number(part, 43), y: number(part, 44) };
    const step = { x: number(part, 45), y: number(part, 46) };
    const dashes = part.flatMap(([code, value]) =>
      code === 49 ? [Number(value)] : [],
    );
    const way = { x: Math.cos(angle), y: Math.sin(angle) };
    const across = { x: -way.y, y: way.x };
    const apart = step.x * across.x + step.y * across.y;
    const slide = step.x * way.x + step.y * way.y;
    if (Math.abs(apart) < 1e-9) continue;
    const of = (v: PathXY, d: PathXY) =>
      (v.x - base.x) * d.x + (v.y - base.y) * d.y;
    const rows = corners.map((corner) => of(corner, across) / apart);
    const spans = corners.map((corner) => of(corner, way));
    const [low, high] = [Math.min(...spans), Math.max(...spans)];
    const period = dashes.reduce((sum, dash) => sum + Math.abs(dash), 0);
    for (
      let row = Math.ceil(Math.min(...rows));
      row <= Math.max(...rows);
      row++
    ) {
      if (out.length > MOST_DASHES) return out;
      const from = { x: base.x + step.x * row, y: base.y + step.y * row };
      const shift = slide * row;
      const at = (along: number) => ({
        x: from.x + way.x * (along - shift),
        y: from.y + way.y * (along - shift),
      });
      if (!period) {
        out.push({ closed: false, points: [at(low), at(high)] });
        continue;
      }
      let along = shift + Math.floor((low - shift) / period) * period;
      while (along < high && out.length <= MOST_DASHES) {
        for (const dash of dashes) {
          const long = Math.abs(dash);
          if (dash >= 0 && along + long > low && along < high) {
            // A dot is as short as a line can be.
            const least = Math.max(long, period * 1e-3);
            out.push({ closed: false, points: [at(along), at(along + least)] });
          }
          along += long;
        }
      }
    }
  }
  return out;
}

/** Things of one look put together, so a drawing of thousands comes in as what can be handled. */
function together(drawn: readonly Drawn[]): Drawn[] {
  const by = new Map<string, Drawn>();
  const out: Drawn[] = [];
  for (const each of drawn) {
    if (each.clip) {
      out.push(each);
      continue;
    }
    const { layer, fill, color, weight, width, dashes } = each;
    const key = [layer, fill, color, weight, width, dashes].join('|');
    const one = by.get(key);
    if (one) {
      for (const subpath of each.path) one.path.push(subpath);
      continue;
    }
    const made = { ...each, path: [...each.path] };
    by.set(key, made);
    out.push(made);
  }
  return out;
}

/** A DXF file read into a drawing. Throws when it isn't one, or draws nothing. */
export function readDxf(bytes: Uint8Array): DxfDrawing {
  const sections = sectionsOf(dxfTags(bytes));
  const header = headerOf(sections.get('HEADER') ?? []);
  const reader = new Reader(sections, header);
  reader.draw(entitiesOf(sections.get('ENTITIES') ?? []));
  const { written } = reader;
  const drawn =
    reader.drawn.length > APART ? together(reader.drawn) : reader.drawn;
  if (!drawn.length && !written.length) {
    throw new Error('There is nothing drawn in this DXF file.');
  }

  // The box round everything, as it is drawn.
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  const reach = (x: number, y: number) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  };
  for (const { path, clip, width = 0 } of drawn) {
    const box = pathExtent(clip ?? path);
    reach(box.x - width / 2, box.y - width / 2);
    reach(box.x + box.width + width / 2, box.y + box.height + width / 2);
  }
  for (const { at, along, up, lines, anchor, lineHeight } of written) {
    const long = Math.max(...lines.map((line) => line.length)) * LETTER;
    const from = anchor === 'start' ? 0 : anchor === 'end' ? -long : -long / 2;
    for (const k of [from, from + long]) {
      for (const v of [1, -0.3 - (lines.length - 1) * lineHeight]) {
        reach(at.x + along.x * k + up.x * v, at.y + along.y * k + up.y * v);
      }
    }
  }
  const said = UNITS[header('$INSUNITS', 70, 0)] ?? null;
  const [mm, unit] =
    said ??
    (header('$MEASUREMENT', 70, 1) === 0
      ? ([INCH, 'in'] as const)
      : ([1, 'mm'] as const));
  const long = Math.max(x1 - x0, y1 - y0, 1e-9);
  const room = long * ROOM;
  const across = long + room * 2;
  const scale = Math.min((mm / INCH) * PPI, LONG_SIDE / across);
  const px = ({ x, y }: PathXY): PathXY => ({
    x: (x - x0 + room) * scale,
    y: (y1 - y + room) * scale,
  });

  const finest = across * scale * FINEST;
  const widthOf = ({ width, weight }: Drawn) => {
    if (width) return width * scale;
    const paper = weight < 0 ? USUAL_WEIGHT : weight;
    return Math.max(
      (paper / 100 / INCH) * PPI * Math.min(1, scale / ((mm / INCH) * PPI)),
      finest * Math.max(0.5, paper / USUAL_WEIGHT),
    );
  };
  const groups = new Map<string, { fills: SvgItem[]; rest: SvgItem[] }>();
  const groupOf = (layer: string) => {
    const found = groups.get(layer);
    if (found) return found;
    const made = { fills: [], rest: [] };
    groups.set(layer, made);
    return made;
  };
  for (const each of drawn) {
    const paint: SvgPaint = { kind: 'color', color: each.color, opacity: 1 };
    const width = widthOf(each);
    const dashes = each.dashes.map((dash) => Math.max(width, dash * scale));
    const group = groupOf(each.layer);
    (each.fill ? group.fills : group.rest).push({
      type: 'path',
      name: each.fill ? 'Fill' : 'Line',
      path: mapPath(each.path, px),
      fill: each.fill ? paint : null,
      fillRule: each.fill || 'nonzero',
      stroke: each.fill ? null : paint,
      strokeWidth: each.fill ? 0 : width,
      dash: dashes.length ? 'dashed' : 'solid',
      dashes,
      cap: 'butt',
      join: 'round',
      miterLimit: 4,
      opacity: 1,
      ...(each.clip ? { clip: mapPath(each.clip, px) } : {}),
    });
  }
  for (const each of written) {
    const { x, y } = px(each.at);
    const tall = Math.hypot(each.up.x, each.up.y) * scale;
    const size = tall / CAPITALS;
    groupOf(each.layer).rest.push({
      type: 'text',
      name: each.lines[0],
      text: each.lines.join('\n'),
      x,
      y,
      angle: -Math.atan2(each.along.y, each.along.x),
      size,
      lineHeight: each.lineHeight * tall,
      anchor: each.anchor,
      family: each.family,
      weight: 400,
      italic: false,
      color: each.color,
      opacity: 1,
    });
  }
  const layers = [...groups].map(
    ([name, { fills, rest }]): SvgGroup & { fills: number } => ({
      name,
      opacity: 1,
      items: [...fills, ...rest],
      fills: fills.length,
    }),
  );
  return {
    width: (x1 - x0 + room * 2) * scale,
    height: (y1 - y0 + room * 2) * scale,
    // What is filled lies under the lines of the others.
    groups: layers
      .sort((a, b) => Number(!a.fills) - Number(!b.fills))
      .map(({ fills: _, ...group }) => group),
    skipped: [...reader.skipped],
    ppi: (scale * INCH) / mm,
    unit,
    guessed: !said,
  };
}
