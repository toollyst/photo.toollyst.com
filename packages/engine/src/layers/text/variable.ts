import type {
  FontAxes,
  FontAxis,
  FontVariations,
} from '../../core/text/font-variations';
import { parseVariations, withinAxes } from '../../core/text/font-variations';
import type { OutlineFont, OutlineGlyph } from './outline';

/*
 * A variable font's letters at a text's axes: their outlines and advances
 * from the font's own variation tables (gvar or CFF2, HVAR), as opentype.js
 * reads them. A canvas can't set a font's axes, so text that sets any is
 * drawn from these outlines, as text with OpenType features is.
 */

type Names = Record<string, string> | undefined;

/** A glyph outline's commands, in font units with y up (opentype.js's). */
type FontCommand =
  | { type: 'M' | 'L'; x: number; y: number }
  | { type: 'Q'; x1: number; y1: number; x: number; y: number }
  | {
      type: 'C';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x: number;
      y: number;
    }
  | { type: 'Z' };

/** What of opentype.js's variable font is used here. */
type VariableFont = OutlineFont & {
  tables: {
    fvar?: {
      axes: {
        tag: string;
        minValue: number;
        defaultValue: number;
        maxValue: number;
        name?: Names;
      }[];
      instances: { name?: Names; coordinates: FontVariations }[];
    };
  };
  variation?: {
    getTransform(glyph: OutlineGlyph, coords: FontVariations): OutlineGlyph;
    process?: {
      getVariableAdjustment(
        index: number,
        table: string,
        parameter: string,
        coords: FontVariations,
      ): number;
    };
  };
};

const english = (names: Names) =>
  names ? (names.en ?? Object.values(names)[0] ?? '') : '';

/** The axes and named instances a font varies by; none for one that doesn't. */
export function fontAxesOf(font: OutlineFont): FontAxes {
  const fvar = (font as VariableFont).tables.fvar;
  if (!fvar?.axes?.length) return { axes: [], instances: [] };
  const axes: FontAxis[] = fvar.axes.map((axis) => ({
    tag: axis.tag,
    name: english(axis.name) || axis.tag,
    min: axis.minValue,
    default: axis.defaultValue,
    max: axis.maxValue,
  }));
  return {
    axes,
    instances: fvar.instances.map((instance) => ({
      name: english(instance.name),
      axes: { ...instance.coordinates },
    })),
  };
}

/**
 * The axes a text's letters are drawn at in a variable font: its weight on
 * the weight axis (as a browser sets a variable font's weight), then its
 * own `variations`, which win.
 */
export const textAxes = (props: Record<string, unknown>): FontVariations => ({
  wght: Number(props.weight) || 400,
  ...parseVariations(props.variations),
});

const varied = new WeakMap<object, Map<string, OutlineGlyph>>();

/**
 * `glyph` of `font` at `axes` (held to the font's ranges): its outline and
 * advance there. The glyph itself when the font doesn't vary or no axis
 * is set. opentype.js writes the varied advance onto the glyph it is
 * given; it is put back, so the font stays at its default for others.
 */
export function variedGlyph(
  font: OutlineFont,
  glyph: OutlineGlyph,
  axes: FontVariations,
): OutlineGlyph {
  const variable = font as VariableFont;
  const own = variable.tables.fvar?.axes;
  if (!own?.length || !variable.variation) return glyph;
  const set = withinAxes(
    axes,
    own.map((axis) => ({
      tag: axis.tag,
      name: '',
      min: axis.minValue,
      default: axis.defaultValue,
      max: axis.maxValue,
    })),
  );
  if (!Object.keys(set).length) return glyph;
  const coords: FontVariations = {};
  for (const axis of own) coords[axis.tag] = set[axis.tag] ?? axis.defaultValue;
  const key = `${glyph.index}|${own.map((axis) => coords[axis.tag]).join(',')}`;
  let byFont = varied.get(font);
  if (!byFont) {
    byFont = new Map();
    varied.set(font, byFont);
  }
  const found = byFont.get(key);
  if (found) return found;
  const kept = glyph as OutlineGlyph & {
    _advanceWidth?: number;
    _leftSideBearing?: number;
    leftSideBearing?: number;
  };
  const advance = kept._advanceWidth ?? kept.advanceWidth;
  const bearing = kept._leftSideBearing ?? kept.leftSideBearing;
  const transformed = variable.variation.getTransform(glyph, coords);
  const advanceWidth = transformed.advanceWidth ?? advance;
  // Back to the font's default for anyone reading the glyph itself.
  kept.advanceWidth = advance;
  if (bearing !== undefined) kept.leftSideBearing = bearing;
  // Its outline in font units, y up; drawn as opentype.js's getPath draws:
  // scaled to the size, y down from (x, y).
  const commands =
    (transformed as unknown as { path?: { commands?: FontCommand[] } }).path
      ?.commands ?? [];
  const made: OutlineGlyph = {
    index: glyph.index,
    advanceWidth,
    getPath: (x, y, size) => {
      const s = size / font.unitsPerEm;
      const at = (px: number, py: number) => ({ x: x + px * s, y: y - py * s });
      return {
        commands: commands.map((c) => {
          switch (c.type) {
            case 'M':
            case 'L':
              return { type: c.type, ...at(c.x, c.y) };
            case 'Q': {
              const c1 = at(c.x1, c.y1);
              return { type: 'Q', x1: c1.x, y1: c1.y, ...at(c.x, c.y) };
            }
            case 'C': {
              const c1 = at(c.x1, c.y1);
              const c2 = at(c.x2, c.y2);
              return {
                type: 'C',
                x1: c1.x,
                y1: c1.y,
                x2: c2.x,
                y2: c2.y,
                ...at(c.x, c.y),
              };
            }
            default:
              return { type: 'Z' };
          }
        }),
      };
    },
  };
  byFont.set(key, made);
  return made;
}
