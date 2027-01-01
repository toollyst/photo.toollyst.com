import { describe, expect, it } from 'vitest';

import {
  getLayerSpec,
  givenValue,
  MAX_CANVAS,
  normalizeAppearance,
  normalizeValue,
  type RunStyle,
  resolveEntry,
  runStyle,
} from '../../src';
import { layerSpecs } from '../../src/layers';
import { layerSchema } from '../../src/layers/define';
import { shapePath } from '../../src/layers/shape/to-path';

/*
 * Photoshop, Illustrator and Lightroom are the floor (AGENTS.md, RT-180):
 * every length that is a share of a side (`of`) holds their range in
 * pixels, their least on the largest canvas (16384 px a side) and their
 * most on a 1080 px one. Illustrator's points are pixels at 72 ppi.
 * Sources: the dialogs as Adobe's user guides give them, Photoshop's
 * filter reference (helpx.adobe.com/photoshop/using/filter-effects-
 * reference.html), layer effects (…/photoshop/using/layer-effects-
 * styles.html), Select and Mask (…/photoshop/using/select-mask.html),
 * Illustrator's Stroke panel and 3D effects (helpx.adobe.com/illustrator/
 * using/…), and the dialogs themselves where a guide gives no number.
 */
const LARGEST_SIDE = 16384;
const SMALLEST_SIDE = 1080;

type Limit = { min: number; max: number; source: string };

/** Their range in pixels, by `kind.prop`, or by prop for one many layers take. */
const ADOBE_PX: Record<string, Limit> = {
  'blur.radius': {
    min: 0.1,
    max: 2000,
    source: 'Photoshop Gaussian Blur 0.1–1000 px, Box Blur 1–2000 px',
  },
  'blur.distance': {
    min: 1,
    max: 2000,
    source: 'Photoshop Motion Blur Distance 1–2000 px',
  },
  'pixelate.size': {
    min: 2,
    max: 300,
    source: 'Photoshop Mosaic 2–200 px, Crystallize and Pointillize 3–300 px',
  },
  'halftone.size': {
    min: 4,
    max: 127,
    source: 'Photoshop Color Halftone Max. Radius 4–127 px',
  },
  'hdr-toning.radius': {
    min: 1,
    max: 500,
    source: 'Photoshop HDR Toning Edge Glow Radius 1–500 px',
  },
  'tone.radius': {
    min: 0,
    max: 2500,
    source: 'Photoshop Shadows/Highlights Radius 0–2500 px',
  },
  'distort.height': {
    min: 1,
    max: 999,
    source: 'Photoshop Wave Amplitude 1–999 px',
  },
  'cutout.blur': {
    min: 0.1,
    max: 1000,
    source: 'its background blurred as Photoshop Gaussian Blur, 0.1–1000 px',
  },
  'cutout.refine': {
    min: 0,
    max: 250,
    source: 'Photoshop Select and Mask Radius 0–250 px',
  },
  'light-wrap.width': {
    min: 0,
    max: 250,
    source: 'made in Photoshop with an Inner Glow, Size 0–250 px',
  },
  'light-wrap.softness': {
    min: 0.1,
    max: 1000,
    source: 'made in Photoshop with a Gaussian Blur, 0.1–1000 px',
  },
  'border.size': {
    min: 0,
    max: 300_000,
    source: 'Photoshop Canvas Size, to 300,000 px a side',
  },
  'border.bottom': {
    min: 0,
    max: 300_000,
    source: 'Photoshop Canvas Size, to 300,000 px a side',
  },
  'dimension.lineWidth': {
    min: 0.001,
    max: 1000,
    source: 'Illustrator stroke Weight 0.001–1000 pt',
  },
  'live-paint.edgeWidth': {
    min: 0,
    max: 1000,
    source: 'Illustrator stroke Weight 0–1000 pt',
  },
  strokeWidth: {
    min: 0,
    max: 1000,
    source: 'Illustrator stroke Weight 0–1000 pt',
  },
  threeDDepth: {
    min: 0,
    max: 2000,
    source: 'Illustrator 3D and Materials Extrude Depth 0–2000 pt',
  },
  threeDOffset: {
    min: 0,
    max: 1000,
    source: 'Illustrator 3D Revolve Offset 0–1000 pt',
  },
  maskFeather: {
    min: 0,
    max: 1000,
    source: 'Photoshop mask Properties Feather 0–1000 px',
  },
  styleShadowDistance: {
    min: 0,
    max: 30_000,
    source: 'Photoshop Drop Shadow Distance 0–30,000 px',
  },
  feather: {
    min: 0,
    max: 1000,
    source: 'Photoshop Feather Radius 0.1–1000 px',
  },
  styleInnerShadowDistance: {
    min: 0,
    max: 30_000,
    source: 'Photoshop Inner Shadow Distance 0–30,000 px',
  },
  styleShadowSize: { min: 0, max: 250, source: 'Drop Shadow Size 0–250 px' },
  styleGlowSize: { min: 0, max: 250, source: 'Outer Glow Size 0–250 px' },
  styleInnerShadowSize: {
    min: 0,
    max: 250,
    source: 'Inner Shadow Size 0–250 px',
  },
  styleInnerGlowSize: { min: 0, max: 250, source: 'Inner Glow Size 0–250 px' },
  styleStrokeWidth: { min: 1, max: 250, source: 'Stroke Size 1–250 px' },
  styleSatinDistance: { min: 1, max: 250, source: 'Satin Distance 1–250 px' },
  styleSatinSize: { min: 0, max: 250, source: 'Satin Size 0–250 px' },
  styleBevelSize: {
    min: 0,
    max: 250,
    source: 'Bevel & Emboss Size 0–250 px',
  },
  styleBevelSoften: {
    min: 0,
    max: 16,
    source: 'Bevel & Emboss Soften 0–16 px',
  },
};

/** Shares of a side with no Photoshop, Illustrator or Lightroom number to hold, and why. */
const NO_COUNTERPART: Record<string, string> = {
  'blur.focus':
    'Blur Gallery’s tilt-shift lines and iris are dragged on the canvas; to 10× the shorter side',
  'blur.fade': 'as blur.focus',
  'gradient.moveX':
    'a gradient’s line is dragged on the canvas; to 10× the shorter side',
  'gradient.moveY': 'as gradient.moveX',
  'patch.byX':
    'the Patch tool is dragged on the canvas; to 10× the shorter side',
  'patch.byY': 'as patch.byX',
  'dimension.offset':
    'Illustrator’s Dimension tool places the line by dragging',
  'dimension.endSize':
    'Illustrator scales arrowheads by % of the stroke, not in pixels',
  'dimension.fontSize':
    'type is sized in points at any resolution: no end either way (RT-139)',
  'clone.photoSize':
    'how large the photo it copies from is, told by the engine',
  'heal.photoSize': 'as clone.photoSize',
  'patch.spare': 'Photoshop’s Content-Aware Move fills no margin',
  'text.size': 'as dimension.fontSize',
  'text.margin': 'a place on the picture: past 50% it leaves it',
  'border.radius': '50% of the shorter side is already a circle or a pill',
  'clouds.size': 'Photoshop’s Clouds has no size',
  'glitch.split': 'Photoshop has no glitch filter',
  'cast-shadow.softness':
    'Photoshop has no cast shadow; this one’s softness grows along it',
  fillPatternSize:
    'Photoshop and Illustrator scale a pattern by % of its own tile, not in pixels',
  stylePatternSize: 'as fillPatternSize',
  styleStrokePatternSize: 'as fillPatternSize',
  'pattern.size': 'as fillPatternSize',
  'repeat.gapX':
    'Illustrator’s Grid repeat has no documented most; room for half the picture and all of it again',
  'repeat.gapY': 'as repeat.gapX',
  'paint.symmetrySize':
    'Photoshop’s symmetry paths are sized by dragging them on the canvas',
  'sketch.detail':
    'Photoshop’s Sketch filters count detail in steps, not in pixels',
  dash1:
    'Illustrator’s dashes and gaps are point lengths with no documented most; as long as the widest outline here',
  gap1: 'as dash1',
  dash2: 'as dash1',
  gap2: 'as dash1',
  dash3: 'as dash1',
  gap3: 'as dash1',
  threeDBevelWidth: 'Illustrator’s bevel width is a % of the object',
  threeDBevelHeight: 'Illustrator’s bevel height is a % of the object',
  textWrapOffset: 'Illustrator’s Text Wrap Offset has no documented most',
  'picture-frame.size':
    'a share of the picture: half its shorter side is already all frame',
  'picture-frame.margin': 'as picture-frame.size',
  'flame.width':
    'a share of the picture: twice its shorter side is 600 000 px on the largest',
  'flame.length': 'as flame.width',
  'live-paint.gap':
    'Illustrator’s Gap Detection sizes have no documented range',
};

const lengths = Object.values(layerSpecs).flatMap((spec) =>
  Object.entries(layerSchema(spec)).flatMap(([key, each]) =>
    each.type === 'number' && each.of
      ? [{ id: `${spec.kind}.${key}`, key, spec: each }]
      : [],
  ),
);

describe('lengths against Photoshop’s and Illustrator’s pixels (RT-180)', () => {
  it('finds the lengths', () => {
    expect(lengths.length).toBeGreaterThan(40);
  });

  it('has each in the table, or says why it has no counterpart', () => {
    const missing = lengths
      .filter(
        ({ id, key }) =>
          !(ADOBE_PX[id] ?? ADOBE_PX[key]) &&
          !(NO_COUNTERPART[id] ?? NO_COUNTERPART[key]),
      )
      .map(({ id }) => id);
    expect(missing).toEqual([]);
  });

  it('takes their least on the largest canvas and their most on a 1080 px one', () => {
    const short = lengths.flatMap(({ id, key, spec }) => {
      const limit = ADOBE_PX[id] ?? ADOBE_PX[key];
      if (!limit) return [];
      const least = (spec.min / 100) * LARGEST_SIDE;
      const most = (spec.max / 100) * SMALLEST_SIDE;
      return least <= limit.min && most >= limit.max
        ? []
        : [`${id}: ${least}–${most} px, short of ${limit.source}`];
    });
    expect(short).toEqual([]);
  });

  it('gives no more than their most, and keeps what a crop makes of one', () => {
    for (const { id, spec } of lengths) {
      if (!Number.isFinite(spec.max)) continue;
      expect(givenValue(spec, spec.max * 7), id).toBe(spec.max);
      expect(normalizeValue(spec, spec.max * 7), id).toBe(spec.max * 7);
    }
  });

  it('keeps a typed value past the slider, the slider where it was', () => {
    const radius = getLayerSpec('blur')?.props.radius;
    if (radius?.type !== 'number') throw new Error('no blur radius');
    expect(normalizeValue(radius, 150)).toBe(150);
    expect(normalizeValue(radius, 0.0005)).toBe(0.0005);
    expect([radius.sliderMin, radius.sliderMax]).toEqual([0.1, 10]);
  });
});

describe('pixels and counts against Photoshop and Illustrator (RT-180)', () => {
  const range = (kind: string, key: string) => {
    const spec = getLayerSpec(kind)?.props[key];
    if (spec?.type !== 'number') throw new Error(`no ${kind}.${key}`);
    return [spec.min, spec.max];
  };

  it('holds their ranges', () => {
    // Illustrator's Polygon sides and Star points: 3–1000.
    expect(range('shape', 'points')).toEqual([3, 1000]);
    // Photoshop's Spin Blur turns to 360°.
    expect(range('blur', 'spin')[1]).toBeGreaterThanOrEqual(360);
    // Photoshop's Unsharp Mask: Radius 0.1–1000 px, Amount to 500%,
    // Threshold 0–255 levels.
    expect(range('sharpen', 'radius')).toEqual([0.1, 1000]);
    expect(range('sharpen', 'amount')[1]).toBeGreaterThanOrEqual(500);
    expect(range('sharpen', 'threshold')[1]).toBeGreaterThanOrEqual(255);
    // Photoshop's High Pass: 0.1–1000 px; Emboss Height 1–100 px.
    expect(range('high-pass', 'radius')).toEqual([0.1, 1000]);
    expect(range('stylize', 'height')[1]).toBeGreaterThanOrEqual(100);
  });

  it('waves as short as a pixel on the largest canvas (RT-180b)', () => {
    // Photoshop's Wave: Wavelength 1–999 px. The layer counts waves across
    // the shorter side, so a 1 px wave on a 16384 px side is 16384 of them;
    // its longest, one across the side, passes 999 px from 1080 px up.
    // (Photoshop's Number of Generators lays several waves over each
    // other; the layer draws one, so it has nothing to hold.)
    const [least, most] = range('distort', 'waves');
    expect(least).toBeLessThanOrEqual(1);
    expect(most).toBeGreaterThanOrEqual(MAX_CANVAS);
    expect(Number.isFinite(most)).toBe(true);
  });

  it('cuts a star’s inner corners anywhere from its points to its middle (RT-180b)', () => {
    // Illustrator's Star takes Radius 1 and Radius 2 freely: the inner
    // radius from the outer one down to 0.
    expect(range('shape', 'depth')).toEqual([0, 100]);
    const size = { width: 100, height: 100 };
    for (const depth of [0, 100]) {
      const [star] = shapePath(
        { shape: 'star', points: 5, depth, radius: 2 },
        size,
      );
      expect(
        star.points.every(
          (point) => Number.isFinite(point.x) && Number.isFinite(point.y),
        ),
      ).toBe(true);
    }
  });
});

describe('appearance lengths (RT-180b)', () => {
  const entry = (given: Record<string, unknown>) =>
    resolveEntry(normalizeAppearance([{ type: 'stroke', ...given }])[0]);

  it('keeps a width, dash and move as given, past a hundredth', () => {
    // Illustrator works to 0.001 pt: on a 16384 px side, 0.000006%.
    const kept = entry({
      width: 0.000006,
      dashes: [0.00001, 0.12345],
      x: -0.0001,
    });
    expect(kept?.width).toBe(0.000006);
    expect(kept?.dashes).toEqual([0.00001, 0.12345]);
    expect(kept?.x).toBe(-0.0001);
  });

  it('strokes the least type with Illustrator’s widest stroke', () => {
    // On text the unit is the font size: a 1000 pt stroke on 0.1 pt type
    // is a million percent of it.
    expect(entry({ width: 1_000_000 })?.width).toBe(1_000_000);
    expect(entry({ x: -1_000_000 })?.x).toBe(-1_000_000);
  });
});

describe('paragraph lengths against Photoshop’s points (RT-187)', () => {
  /*
   * Photoshop's ParagraphStyle takes indents and spaces from −1296 to 1296
   * pt, and its Hyphenation Zone from 0 to 8640 pt, whatever the type size
   * (developer.adobe.com/photoshop/uxp/2022/ps-reference/classes/
   * paragraphstyle and …/objects/options/hyphenationproperties: pixels at
   * 72 ppi). Illustrator's Paragraph panel takes the same 1296 pt. Here
   * each is a share of the text size, so it holds their points on small
   * type: 6 pt, and Photoshop's least, 0.01 pt.
   */
  const ADOBE_PT: Record<string, Limit> = {
    indentLeft: { min: -1296, max: 1296, source: 'Indent Left Margin' },
    indentRight: { min: -1296, max: 1296, source: 'Indent Right Margin' },
    indentFirst: { min: -1296, max: 1296, source: 'Indent First Line' },
    spaceBefore: { min: -1296, max: 1296, source: 'Space Before Paragraph' },
    spaceAfter: { min: -1296, max: 1296, source: 'Space After Paragraph' },
    hyphenZone: { min: 0, max: 8640, source: 'Hyphenation Zone' },
  };
  const TYPE_PT = [6, 0.01];
  const share = (pt: number, type: number) => (pt / type) * 100;

  it('keeps on a run every indent, space and zone they set on small type', () => {
    const short = Object.entries(ADOBE_PT).flatMap(([key, limit]) =>
      TYPE_PT.flatMap((type) =>
        [limit.min, limit.max].flatMap((pt) => {
          const given = share(pt, type);
          const kept = runStyle({ [key]: given })[key as keyof RunStyle];
          return typeof kept === 'number' && Math.abs(kept - given) <= 0.01
            ? []
            : [
                `${key}: ${kept} for ${pt} pt on ${type} pt type (${limit.source})`,
              ];
        }),
      ),
    );
    expect(short).toEqual([]);
  });

  it('keeps the layer’s hyphenation zone past its slider, the slider where it was', () => {
    const zone = getLayerSpec('text')?.props.hyphenZone;
    if (zone?.type !== 'number') throw new Error('no text hyphenZone');
    for (const type of TYPE_PT) {
      const most = share(8640, type);
      expect(Number(normalizeValue(zone, most))).toBeCloseTo(most, 2);
    }
    expect([zone.sliderMin ?? zone.min, zone.sliderMax]).toEqual([0, 1000]);
  });
});
