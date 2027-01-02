import { blendIfOf, layerStyle, listedStyle, STYLE_PROPS } from '@photo/engine';
import { initializeCanvas, readPsd, writePsdUint8Array } from 'ag-psd';
import { describe, expect, it } from 'vitest';

import {
  BITMAP_TOOL,
  BOARD_TOOL,
  blendIfFromPsd,
  blendIfToPsd,
  type PhotoDocument,
  type PsdFile,
  type PsdLayer,
  psdExportPlan,
  psdLayers,
  psdPixels,
  styleFromPsd,
  styleToPsd,
} from '../../src';
import { add, drawnPatterns, EMPTY } from '../fixtures';

/*
 * Layer styles and Photoshop's layer effects, both ways, with ag-psd's own
 * writer and reader so the field names are the library's.
 */

initializeCanvas(
  () => {
    throw new Error('No canvas here');
  },
  (width, height) =>
    ({
      width,
      height,
      data: new Uint8ClampedArray(width * height * 4),
    }) as ImageData,
);

const FILE = { width: 400, height: 200 };

const square = (more: Partial<PsdLayer> = {}): PsdLayer => ({
  name: 'Title',
  left: 40,
  top: 40,
  right: 120,
  bottom: 120,
  imageData: {
    width: 80,
    height: 80,
    data: new Uint8ClampedArray(80 * 80 * 4).fill(255),
  },
  ...more,
});

const imported = (psd: PsdFile) =>
  psdLayers(psd, {
    name: 'poster',
    assets: Object.fromEntries(
      psdPixels(psd).map((picture) => [picture.key, `asset-${picture.key}`]),
    ),
  });

describe('styleFromPsd', () => {
  it('reads each effect, its lengths as % of the shorter side', () => {
    const said: string[] = [];
    const values = styleFromPsd(
      {
        dropShadow: [
          {
            enabled: true,
            color: { r: 10, g: 20, b: 30 },
            opacity: 0.5,
            angle: 90,
            distance: { units: 'Pixels', value: 4 },
            size: { units: 'Pixels', value: 6 },
            choke: { units: 'Pixels', value: 25 },
            blendMode: 'multiply',
          },
        ],
        stroke: [
          {
            enabled: true,
            size: { units: 'Pixels', value: 3 },
            position: 'inside',
            color: { fr: 1, fg: 1, fb: 1 },
            opacity: 1,
          },
        ],
        solidFill: [
          { enabled: true, color: { r: 0, g: 0, b: 255 }, blendMode: 'screen' },
        ],
        outerGlow: { enabled: false, size: { units: 'Pixels', value: 9 } },
      },
      FILE,
      (phrase) => said.push(phrase),
    );
    expect(said).toEqual([]);
    expect(layerStyle(values ?? {})).toEqual({
      dropShadow: [
        {
          color: '#0a141e',
          opacity: 50,
          angle: 90,
          distance: 2,
          size: 3,
          spread: 25,
          blend: 'multiply',
          contour: 'linear',
          knockout: true,
        },
      ],
      stroke: [
        {
          color: '#ffffff',
          opacity: 100,
          width: 1.5,
          position: 'inside',
          blend: 'source-over',
        },
      ],
      colorOverlay: [{ color: '#0000ff', opacity: 100, blend: 'screen' }],
    });
    // Every effect it does not turn on is off, so nothing is left over.
    expect(values).toMatchObject({ styleGlow: false, styleInnerGlow: false });
    expect(Object.keys(values ?? {}).every((key) => key in STYLE_PROPS)).toBe(
      true,
    );
  });

  it('keeps angle and diamond gradient overlays, and writes them back', () => {
    for (const type of ['angle', 'diamond'] as const) {
      const said: string[] = [];
      const values = styleFromPsd(
        {
          gradientOverlay: [
            {
              enabled: true,
              type,
              angle: 30,
              gradient: {
                type: 'solid',
                name: 'Two',
                colorStops: [
                  { color: { r: 255, g: 0, b: 0 }, location: 0, midpoint: 0.5 },
                  {
                    color: { r: 0, g: 0, b: 255 },
                    location: 4096,
                    midpoint: 0.5,
                  },
                ],
                opacityStops: [],
              },
            },
          ],
        },
        FILE,
        (phrase) => said.push(phrase),
      );
      expect(said).toEqual([]);
      const style = layerStyle(values ?? {});
      expect(style?.gradientOverlay).toMatchObject([
        { style: type, angle: 30 },
      ]);
      expect(
        style &&
          styleToPsd(style, FILE, drawnPatterns)?.gradientOverlay?.[0]?.type,
      ).toBe(type);
    }
  });

  it('is nothing when no effect is on, and says what it leaves out', () => {
    expect(styleFromPsd(undefined, FILE, () => {})).toBeNull();
    // One the file only says how it would be isn't there.
    expect(
      styleFromPsd({ dropShadow: [{ enabled: false }] }, FILE, () => {}),
    ).toBeNull();
    const said: string[] = [];
    const values = styleFromPsd(
      {
        dropShadow: [
          { enabled: true, blendMode: 'dissolve' },
          { enabled: true },
        ],
        innerGlow: {
          enabled: true,
          source: 'center',
          contour: { name: 'Mine', curve: [] },
        },
        stroke: [{ enabled: true, fillType: 'pattern' }],
        patternOverlay: { enabled: true },
        // Far past what a shadow here can be: kept in range.
        innerShadow: [{ size: { units: 'Pixels', value: 900 } }],
      },
      FILE,
      (phrase) => said.push(phrase),
    );
    expect(said).toEqual([
      'blend modes of layer styles (as Normal)',
      'contours of their own (as Linear)',
      'pattern strokes (as a color)',
      'pattern overlays',
    ]);
    expect(values).toMatchObject({
      styleShadow: true,
      styleInnerGlow: true,
      styleInnerGlowSource: 'center',
      styleStroke: true,
      // Its most: Photoshop's 250 px on a 1080 px side (RT-180).
      styleInnerShadowSize: 24,
    });
  });
});

describe('a Photoshop file’s layer effects', () => {
  it('come in on the layer’s board, its fill opacity as its Fill', () => {
    const made = imported({
      ...FILE,
      children: [
        square({
          opacity: 0.8,
          fillOpacity: 0.5,
          effects: {
            dropShadow: [
              { enabled: true, size: { units: 'Pixels', value: 4 } },
            ],
          },
        }),
        {
          name: 'Group',
          effects: { stroke: [{ enabled: true }] },
          children: [
            square({
              name: 'Inside',
              effects: { outerGlow: { enabled: true } },
            }),
          ],
        },
      ],
    });
    expect(made.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      BITMAP_TOOL,
      BOARD_TOOL,
      BOARD_TOOL,
      BITMAP_TOOL,
    ]);
    // Photoshop's fill leaves the effects alone: the board keeps the
    // layer's opacity, its style and its Fill; the pixels are whole.
    expect(made.steps[0].values).toMatchObject({
      opacity: 80,
      styleShadow: true,
      styleShadowSize: 2,
      styleFill: 50,
    });
    expect(made.steps[1].values.opacity ?? 100).toBe(100);
    expect(made.steps[2].values).toMatchObject({ styleStroke: true });
    // A layer in a group with a style is a layer of its own in it.
    expect(made.steps[3].values).toMatchObject({ styleGlow: true });
    const inner = made.steps[3].groupId ?? '';
    expect(made.groups[inner].parent).toBe(made.steps[2].groupId);
    expect(made.steps[4].groupId).toBe(inner);
    expect(made.skipped).toEqual([]);
  });

  it('leaves a layer without effects as it was', () => {
    const made = imported({
      ...FILE,
      children: [square({ opacity: 0.8, fillOpacity: 0.5 })],
    });
    expect(made.steps[0].values).toMatchObject({ opacity: 40 });
    expect(layerStyle(made.steps[0].values)).toBeNull();
  });

  it('go out and come back as they were, through ag-psd', () => {
    const style = layerStyle({
      styleShadow: true,
      styleShadowColor: '#112233',
      styleShadowOpacity: 40,
      styleShadowAngle: 45,
      styleShadowDistance: 2,
      styleShadowSize: 3,
      styleShadowSpread: 10,
      styleShadowContour: 'cone',
      styleShadowKnockout: false,
      styleGlow: true,
      styleGlowBlend: 'color-dodge',
      styleInnerShadow: true,
      styleInnerShadowChoke: 30,
      styleInnerGlow: true,
      styleInnerGlowColor: '#00ff00',
      styleInnerGlowSource: 'center',
      styleInnerGlowContour: 'ring',
      styleBevel: true,
      styleBevelGloss: 'gaussian',
      styleBevelShadowBlend: 'color-burn',
      styleStroke: true,
      styleStrokeBlend: 'overlay',
      styleStrokeFill: 'gradient',
      styleStrokeGradientFrom: '#ff0000',
      styleStrokeGradientStyle: 'reflected',
      styleStrokeGradientAngle: 30,
      styleStrokeWidth: 1.5,
      styleStrokePosition: 'center',
      styleOverlay: true,
      styleOverlayBlend: 'multiply',
      styleOverlayOpacity: 70,
    });
    if (!style) throw new Error('no style');
    const effects = styleToPsd(style, FILE, drawnPatterns);
    // Lengths in pixels of the file.
    expect(effects.dropShadow?.[0]).toMatchObject({
      distance: { units: 'Pixels', value: 4 },
      size: { units: 'Pixels', value: 6 },
      blendMode: 'multiply',
      useGlobalLight: false,
    });
    const bytes = writePsdUint8Array({
      ...FILE,
      children: [{ ...square(), effects } as never],
    });
    const read = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as PsdFile;
    const said: string[] = [];
    const back = styleFromPsd(read.children?.[0]?.effects, FILE, (phrase) =>
      said.push(phrase),
    );
    expect(said).toEqual([]);
    expect(layerStyle(back ?? {})).toEqual(style);
  });

  it('keep Photoshop’s most lengths, out and back, on a 1080 px file (RT-180)', () => {
    const file = { width: 1080, height: 1080 };
    const unit = (px: number) => ({ units: 'Pixels' as const, value: px });
    const shadow = {
      enabled: true,
      color: { r: 0, g: 0, b: 0 },
      opacity: 0.75,
      angle: 120,
      // Drop and Inner Shadow Distance to 30,000 px, the sizes to 250.
      distance: unit(30_000),
      size: unit(250),
      choke: unit(0),
      blendMode: 'multiply',
    };
    const values = styleFromPsd(
      {
        dropShadow: [shadow],
        innerShadow: [{ ...shadow, distance: unit(30_000) }],
        stroke: [
          {
            enabled: true,
            size: unit(250),
            position: 'outside',
            fillType: 'color',
            color: { r: 255, g: 0, b: 0 },
            opacity: 1,
            blendMode: 'normal',
          },
        ],
      } as never,
      file,
      () => {},
    );
    const style = layerStyle(values ?? {});
    if (!style) throw new Error('no style');
    const effects = styleToPsd(style, file, drawnPatterns);
    expect(effects.dropShadow?.[0]).toMatchObject({
      distance: unit(30_000),
      size: unit(250),
    });
    expect(effects.innerShadow?.[0]?.distance).toEqual(unit(30_000));
    expect(effects.stroke?.[0]?.size).toEqual(unit(250));
  });
});

describe('a Photoshop file’s global light', () => {
  it('lights the effects that use it, both ways through ag-psd', () => {
    const bytes = writePsdUint8Array({
      ...FILE,
      imageResources: { globalAngle: 30, globalAltitude: 50 },
      children: [
        {
          ...square(),
          effects: {
            dropShadow: [{ enabled: true, angle: 120, useGlobalLight: true }],
            bevel: {
              enabled: true,
              angle: 90,
              useGlobalLight: true,
              size: { units: 'Pixels', value: 5 },
            },
            innerShadow: [{ enabled: true, angle: 75 }],
          },
        } as never,
      ],
    } as never);
    const read = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as PsdFile;
    const made = imported(read);
    expect(made.light).toEqual({ angle: 30, altitude: 50 });
    expect(made.steps[0].values).toMatchObject({
      styleShadowAngle: 30,
      styleShadowGlobal: true,
      styleBevelAngle: 30,
      styleBevelAltitude: 50,
      styleBevelGlobal: true,
      // Its own light, as the file says.
      styleInnerShadowAngle: 75,
      styleInnerShadowGlobal: false,
    });
    const effects = styleToPsd(
      layerStyle(made.steps[0].values) ?? {},
      FILE,
      drawnPatterns,
    );
    expect(effects.dropShadow?.[0].useGlobalLight).toBe(true);
    expect(effects.bevel?.useGlobalLight).toBe(true);
    expect(effects.innerShadow?.[0].useGlobalLight).toBe(false);
  });

  it('is none when no effect that came in uses it', () => {
    const made = imported({
      ...FILE,
      imageResources: { globalAngle: 30, globalAltitude: 50 },
      children: [
        square({ effects: { dropShadow: [{ enabled: true, angle: 10 }] } }),
      ],
    });
    expect(made.light).toBeUndefined();
    expect(made.steps[0].values.styleShadowAngle).toBe(10);
  });
});

describe('psdExportPlan', () => {
  /** A text layer whose board has a drop shadow and a stroke. */
  function styled(): PhotoDocument {
    const photo = add(EMPTY, 'layer:text', { name: 'Title' });
    return {
      ...photo,
      steps: photo.steps.map((step) =>
        step.toolId === BOARD_TOOL
          ? {
              ...step,
              values: { ...step.values, styleShadow: true, styleStroke: true },
            }
          : step,
      ),
    };
  }

  it('gives a pattern overlay as an effect, as the rest', () => {
    const photo = styled();
    const withPattern = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.toolId === BOARD_TOOL
          ? { ...step, values: { ...step.values, stylePattern: true } }
          : step,
      ),
    };
    const [, title] = psdExportPlan(withPattern).layers;
    expect(title.style?.patternOverlay).toMatchObject({ pattern: 'dots' });
    expect(title.style?.dropShadow).toBeDefined();
    expect(title.plan.draw[0].layers[0].props).toMatchObject({
      styleShadow: false,
      stylePattern: false,
    });
  });

  it('keeps a layer’s style apart from its pixels', () => {
    const [, title] = psdExportPlan(styled()).layers;
    expect(title.style).toEqual(
      layerStyle({ styleShadow: true, styleStroke: true }),
    );
    // Drawn plain, for Photoshop to apply the style once.
    expect(title.plan.draw[0].layers[0].props).toMatchObject({
      styleShadow: false,
      styleStroke: false,
    });
  });

  it('gives a layer without a style none', () => {
    const [, title] = psdExportPlan(add(EMPTY, 'layer:text')).layers;
    expect(title.style).toBeUndefined();
  });
});

describe('Blend If and Photoshop’s blending ranges', () => {
  it('goes out and comes back the same', () => {
    const values = {
      styleBlendIf: true,
      styleBlendIfChannel: 'green',
      styleBlendIfSelfBlack: 10,
      styleBlendIfSelfBlackFade: 40,
      styleBlendIfSelfWhiteFade: 255,
      styleBlendIfSelfWhite: 255,
      styleBlendIfUnderBlack: 0,
      styleBlendIfUnderBlackFade: 0,
      styleBlendIfUnderWhiteFade: 180,
      styleBlendIfUnderWhite: 220,
    };
    const blendIf = blendIfOf(values);
    expect(blendIf).not.toBeNull();
    const ranges = blendIfToPsd(blendIf as NonNullable<typeof blendIf>);
    expect(ranges.compositeGrayBlendSource).toEqual([0, 0, 255, 255]);
    expect(ranges.ranges[1].sourceRange).toEqual([10, 40, 255, 255]);
    expect(blendIfFromPsd(ranges, () => {})).toEqual(values);
  });

  it('is nothing when every range is full', () => {
    const full = [0, 0, 255, 255];
    expect(
      blendIfFromPsd(
        {
          compositeGrayBlendSource: full,
          compositeGraphBlendDestinationRange: full,
          ranges: [],
        },
        () => {},
      ),
    ).toBeNull();
    expect(blendIfOf({ blendIf: true })).toBeNull();
  });
});

describe('Knockout and Photoshop files', () => {
  it('comes in as Shallow, its Fill the layer’s own', () => {
    const { steps } = imported({
      ...FILE,
      children: [square({ knockout: true, fillOpacity: 0, opacity: 0.8 })],
    });
    const own = steps.find((step) => step.toolId === BOARD_TOOL);
    expect(own?.values).toMatchObject({
      styleKnockout: 'shallow',
      styleFill: 0,
      opacity: 80,
    });
  });

  it('goes out as the file’s knockout, drawn without it', () => {
    const photo = add(EMPTY, 'layer:text', { name: 'Title' });
    const knocked = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.toolId === BOARD_TOOL
          ? {
              ...step,
              values: { ...step.values, styleKnockout: 'deep', styleFill: 0 },
            }
          : step,
      ),
    };
    const [, title] = psdExportPlan(knocked).layers;
    expect(title.knockout).toBe(true);
    expect(title.style?.fill).toBe(0);
    expect(title.plan.draw[0].layers[0].props).toMatchObject({
      styleKnockout: 'none',
      styleFill: 100,
    });
  });
});

describe('Noise, glow technique and range and the satin contour in Photoshop files', () => {
  it('go out and come back the same', () => {
    const style = layerStyle({
      styleShadow: true,
      styleShadowNoise: 20,
      styleGlow: true,
      styleGlowTechnique: 'precise',
      styleGlowNoise: 35,
      styleGlowRange: 30,
      styleInnerGlow: true,
      styleInnerGlowNoise: 5,
      styleInnerGlowRange: 80,
      styleSatin: true,
      styleSatinContour: 'gaussian',
    });
    if (!style) throw new Error('no style');
    const bytes = writePsdUint8Array({
      ...FILE,
      children: [
        {
          ...square(),
          effects: styleToPsd(style, FILE, drawnPatterns),
        } as never,
      ],
    });
    const read = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as PsdFile;
    const said: string[] = [];
    const back = styleFromPsd(read.children?.[0]?.effects, FILE, (phrase) =>
      said.push(phrase),
    );
    expect(said).toEqual([]);
    expect(layerStyle(back ?? {})).toEqual(style);
  });
});

describe('A gradient overlay of many colors, or noise, in Photoshop files', () => {
  const roundTrip = (values: Record<string, unknown>) => {
    const style = layerStyle({ styleGradient: true, ...values }) ?? {};
    const effects = styleToPsd(
      listedStyle({ styleGradient: true, ...values }),
      FILE,
      drawnPatterns,
    );
    const bytes = writePsdUint8Array({
      ...FILE,
      children: [{ ...square(), effects } as never],
    });
    const read = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as PsdFile;
    const said: string[] = [];
    const back = styleFromPsd(read.children?.[0]?.effects, FILE, (phrase) =>
      said.push(phrase),
    );
    return {
      style,
      effects,
      back: layerStyle(back ?? {}),
      listed: listedStyle(back ?? {}),
      said,
    };
  };

  it('keeps every color, at its place 0–1 along the file’s gradient', () => {
    const { style, effects, back, said } = roundTrip({
      styleGradientFrom: '#ff0000',
      styleGradientStops: [{ at: 40, color: '#00ff00' }],
      styleGradientTo: '#0000ff',
    });
    expect(style.gradientOverlay?.[0].stops).toHaveLength(3);
    const file = effects.gradientOverlay?.[0]?.gradient;
    expect(file?.colorStops?.map((stop) => stop.location)).toEqual([0, 0.4, 1]);
    expect(said).toEqual([]);
    expect(back).toEqual(style);
  });

  it('keeps a gradient stroke’s every color', () => {
    const { style, back, said } = roundTrip({
      styleGradient: false,
      styleStroke: true,
      styleStrokeFill: 'gradient',
      styleStrokeGradientFrom: '#ff0000',
      styleStrokeGradientStops: [{ at: 25, color: '#00ff00' }],
      styleStrokeGradientTo: '#0000ff',
    });
    expect(style.stroke?.[0].gradient?.stops).toHaveLength(3);
    expect(said).toEqual([]);
    expect(back).toEqual(style);
  });

  it('keeps several of an effect in their order, the hidden ones hidden', () => {
    const { effects, listed, said } = roundTrip({
      styleGradient: false,
      styleStroke: true,
      styleStrokeWidth: 1,
      styleShadow: true,
      styleShadowHidden: true,
      styleHidden: true,
      styleMore: [
        { of: 'styleStroke', values: { styleStrokeWidth: 3 } },
        {
          of: 'styleStroke',
          values: { styleStrokeWidth: 6, styleStrokeHidden: true },
        },
        { of: 'styleShadow', values: { styleShadowDistance: 4 } },
        { of: 'styleOverlay', values: { styleOverlayColor: '#00ff00' } },
      ],
    });
    expect(effects.disabled).toBe(true);
    expect(said).toEqual([]);
    expect(listed).toMatchObject({
      hidden: true,
      stroke: [{ width: 1 }, { width: 3 }, { width: 6, hidden: true }],
      dropShadow: [{ hidden: true }, { distance: 4 }],
      colorOverlay: [{ color: '#00ff00' }],
    });
  });

  it('keeps a noise gradient’s ranges and variation', () => {
    const { style, back, said } = roundTrip({
      styleGradientType: 'noise',
      styleGradientRoughness: 80,
      styleGradientColorModel: 'hsb',
      styleGradientLow2: 30,
      styleGradientHigh3: 70,
      styleGradientRestrict: true,
      styleGradientSeed: 42,
    });
    expect(style.gradientOverlay?.[0].noise).toMatchObject({
      roughness: 80,
      model: 'hsb',
      low: [0, 30, 0],
      high: [100, 100, 70],
      restrict: true,
      seed: 42,
    });
    expect(said).toEqual([]);
    expect(back).toEqual(style);
  });
});
