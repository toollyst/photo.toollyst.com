import {
  curveFunction,
  MAX_CURVE_POINTS,
  parametricSamples,
  readLutFile,
} from '@photo/engine';
import { initializeCanvas, readPsd, writePsdUint8Array } from 'ag-psd';
import { describe, expect, it } from 'vitest';

import { colorFromPsd } from '../../src/files/psd';
import {
  type AdjustmentLayer,
  adjustmentFromPsd,
  adjustmentToPsd,
} from '../../src/files/psd-adjust';
import { psdLutBytes } from '../../src/files/psd-import';

/*
 * Photoshop's adjustment layers (as ag-psd reads them) as the adjustment
 * layers here that do the same.
 */

const said: string[] = [];
const from = (
  adjustment: Parameters<typeof adjustmentFromPsd>[0],
  lut?: string,
) => adjustmentFromPsd(adjustment, (phrase) => said.push(phrase), lut);

const LEVELS = {
  shadowInput: 0,
  highlightInput: 255,
  shadowOutput: 0,
  highlightOutput: 255,
  midtoneInput: 1,
};

describe('colorFromPsd', () => {
  it('reads a color whatever it was picked in', () => {
    expect(colorFromPsd(undefined)).toBe('#000000');
    expect(colorFromPsd({ r: 51, g: 102, b: 153 })).toBe('#336699');
    expect(colorFromPsd({ fr: 0.2, fg: 0.4, fb: 0.6 })).toBe('#336699');
    expect(colorFromPsd({ h: 1 / 3, s: 1, b: 1 })).toBe('#00ff00');
    expect(colorFromPsd({ l: 1, a: 0, b: 0 })).toBe('#ffffff');
    expect(colorFromPsd({ l: 0.5324, a: 80.09 / 127, b: 67.2 / 127 })).toMatch(
      /^#f[a-f]0[0-4]0[0-9]$/,
    );
    // Gray counts ink: none is paper.
    expect(colorFromPsd({ k: 0 })).toBe('#ffffff');
    expect(colorFromPsd({ k: 255 })).toBe('#000000');
    // No ink is paper, cyan is a greenish blue.
    expect(colorFromPsd({ c: 0, m: 0, y: 0, k: 0 })).toBe('#ffffff');
    const cyan = Number.parseInt(
      colorFromPsd({ c: 255, m: 0, y: 0, k: 0 }).slice(1),
      16,
    );
    expect(cyan >> 16).toBeLessThan(40);
    expect(cyan & 255).toBeGreaterThan(200);
  });
});

describe('Levels', () => {
  it('is Levels with its output levels when only the composite is set', () => {
    expect(
      from({
        type: 'levels',
        channels: [
          {
            shadowInput: 20,
            highlightInput: 230,
            shadowOutput: 10,
            highlightOutput: 245,
            midtoneInput: 1.4,
          },
          LEVELS,
          LEVELS,
          LEVELS,
        ],
      }),
    ).toEqual([
      {
        toolId: 'layer:levels',
        values: {
          auto: false,
          black: 20,
          white: 230,
          gamma: 1.4,
          outputBlack: 10,
          outputWhite: 245,
          hold: true,
        },
      },
    ]);
  });

  it('keeps each channel’s own, whose numbers are as they are in the file', () => {
    const layers = from({
      type: 'levels',
      channels: [
        { ...LEVELS, midtoneInput: 1.2 },
        { ...LEVELS, shadowInput: 40 },
        LEVELS,
        {
          shadowInput: 10,
          highlightInput: 240,
          shadowOutput: 20,
          highlightOutput: 230,
          midtoneInput: 2,
        },
      ],
    });
    expect(layers).toEqual([
      {
        toolId: 'layer:levels',
        values: {
          auto: false,
          hold: true,
          black: 0,
          white: 255,
          gamma: 1.2,
          outputBlack: 0,
          outputWhite: 255,
          redBlack: 40,
          blueBlack: 10,
          blueWhite: 240,
          blueOutputBlack: 20,
          blueOutputWhite: 230,
          blueGamma: 2,
        },
      },
    ]);
  });
});

describe('the other adjustments', () => {
  it('takes Curves’ points onto 0–1, a channel left out straight', () => {
    expect(
      from({
        type: 'curves',
        channels: [
          [
            { input: 0, output: 0 },
            { input: 64, output: 40 },
            { input: 192, output: 215 },
            { input: 255, output: 255 },
          ],
          [],
          [],
          [
            { input: 0, output: 30 },
            { input: 255, output: 255 },
          ],
        ],
      }),
    ).toEqual([
      {
        toolId: 'layer:curve',
        values: {
          curve: {
            rgb: [0, 0, 0.251, 0.1569, 0.7529, 0.8431, 1, 1],
            red: [0, 0, 1, 1],
            green: [0, 0, 1, 1],
            blue: [0, 0.1176, 1, 1],
          },
          free: true,
        },
      },
    ]);
  });

  it('takes a curve drawn with the pencil as points within two levels of it', () => {
    const drawn = Array.from({ length: 256 }, (_, v) =>
      Math.round(128 + 100 * Math.sin((v / 255) * 5)),
    );
    const [layer] =
      from({
        type: 'curves',
        channels: [],
        values: [drawn],
      }) ?? [];
    const { rgb, red } = layer.values.curve as Record<string, number[]>;
    expect(red).toEqual([0, 0, 1, 1]);
    expect(rgb.length).toBeLessThanOrEqual(2 * MAX_CURVE_POINTS);
    const at = curveFunction(rgb);
    for (let v = 0; v < 256; v++) {
      expect(Math.abs(at(v / 255) * 255 - drawn[v])).toBeLessThan(2);
    }
  });

  it('keeps Hue/Saturation’s single colors with the edges of theirs, and the master', () => {
    const layers = from({
      type: 'hue/saturation',
      master: { hue: 20, saturation: -30, lightness: 0 },
      reds: {
        a: 315,
        b: 345,
        c: 15,
        d: 45,
        hue: 0,
        saturation: 40,
        lightness: 0,
      },
      blues: {
        a: 200,
        b: 225,
        c: 255,
        d: 290,
        hue: -15,
        saturation: 0,
        lightness: 0,
      },
    });
    expect(layers).toEqual([
      {
        toolId: 'layer:hue-saturation',
        values: {
          hue: 20,
          saturation: -30,
          lightness: 0,
          redsSaturation: 40,
          bluesHue: -15,
          bluesFrom: 200,
          bluesTo: 290,
        },
      },
    ]);
    expect(
      from({
        type: 'hue/saturation',
        colorize: true,
        colorization: { hue: 200, saturation: 60, lightness: -10 },
        master: { hue: 0, saturation: 0, lightness: 0 },
      }),
    ).toEqual([
      {
        toolId: 'layer:hue',
        values: { mode: 'colorize', color: 200, strength: 60, lightness: -10 },
      },
    ]);
  });

  it('keeps the numbers of Color Balance, Selective Color and Channel Mixer', () => {
    const [balance] =
      from({
        type: 'color balance',
        shadows: { cyanRed: 10, magentaGreen: -5, yellowBlue: 0 },
        highlights: { cyanRed: 0, magentaGreen: 0, yellowBlue: -20 },
        preserveLuminosity: false,
      }) ?? [];
    expect(balance.values).toMatchObject({
      shadowsRed: 10,
      shadowsGreen: -5,
      highlightsBlue: -20,
      midtonesRed: 0,
      preserveLuminosity: false,
    });
    const [selective] =
      from({
        type: 'selective color',
        mode: 'absolute',
        reds: { c: -20, m: 10, y: 0, k: 5 },
        neutrals: { c: 0, m: 0, y: 0, k: -10 },
      }) ?? [];
    expect(selective.values).toMatchObject({
      method: 'absolute',
      redsCyan: -20,
      redsMagenta: 10,
      redsBlack: 5,
      neutralsBlack: -10,
    });
    const [mono] =
      from({
        type: 'channel mixer',
        monochrome: true,
        gray: { red: 40, green: 40, blue: 20, constant: 0 },
      }) ?? [];
    expect(mono.values).toEqual({
      monochrome: true,
      redRed: 40,
      redGreen: 40,
      redBlue: 20,
      redConstant: 0,
    });
  });

  it('reads a photo filter’s Lab color, and a tint as a hue', () => {
    const [filter] =
      from({
        type: 'photo filter',
        color: { l: 0.5324, a: 80.09 / 127, b: 67.2 / 127 },
        density: 40,
      }) ?? [];
    expect(filter.values).toMatchObject({ filter: 'custom', density: 40 });
    const red = Number.parseInt(String(filter.values.color).slice(1, 3), 16);
    expect(red).toBeGreaterThan(220);
    const [gray] =
      from({
        type: 'black & white',
        reds: 50,
        blues: -10,
        useTint: true,
        tintColor: { r: 0, g: 0, b: 255 },
      }) ?? [];
    expect(gray.values).toEqual({
      reds: 50,
      blues: -10,
      tint: true,
      tintHue: 240,
      tintSaturation: 100,
    });
  });

  it('brings Brightness/Contrast, Vibrance, Exposure and the one-number ones', () => {
    expect(
      from({ type: 'brightness/contrast', brightness: 75, contrast: -25 }),
    ).toEqual([
      {
        toolId: 'layer:brightness-contrast',
        values: { brightness: 75, contrast: -25, legacy: false },
      },
    ]);
    expect(from({ type: 'vibrance', vibrance: 30, saturation: -10 })).toEqual([
      { toolId: 'layer:adjust', values: { vibrance: 30, saturation: -10 } },
    ]);
    expect(
      from({ type: 'exposure', exposure: 1.5, offset: -0.02, gamma: 0.9 }),
    ).toEqual([
      {
        toolId: 'layer:exposure',
        values: { exposure: 1.5, offset: -0.02, gamma: 0.9 },
      },
    ]);
    expect(from({ type: 'invert' })?.[0]).toEqual({
      toolId: 'layer:filter',
      values: { look: 'invert', amount: 100 },
    });
    expect(from({ type: 'posterize', levels: 6 })?.[0].values).toEqual({
      levels: 6,
    });
    expect(from({ type: 'threshold', level: 100 })?.[0].values).toEqual({
      level: 100,
    });
  });

  it('takes a gradient map’s colors, holding one that starts past 0%', () => {
    const [map] =
      from({
        type: 'gradient map',
        gradientType: 'solid',
        reverse: true,
        colorStops: [
          { color: { r: 255, g: 255, b: 255 }, location: 1 },
          { color: { r: 0, g: 0, b: 0 }, location: 0.1 },
          { color: { r: 255, g: 0, b: 0 }, location: 0.5 },
        ],
      }) ?? [];
    expect(map.values).toEqual({
      from: '#000000',
      to: '#ffffff',
      stops: [
        { at: 10, color: '#000000' },
        { at: 50, color: '#ff0000' },
        { at: 100, color: '#ffffff' },
      ],
      reverse: true,
    });
    const [noise] =
      from({
        type: 'gradient map',
        gradientType: 'noise',
        roughness: 0.8,
        colorModel: 'rgb',
        randomSeed: 7,
        min: [0, 0.2, 0, 0],
        max: [1, 1, 0.5, 1],
      }) ?? [];
    expect(noise.values).toMatchObject({
      gradientType: 'noise',
      roughness: 80,
      seed: 7,
      low2: 20,
      high3: 50,
    });
  });

  it('reads a .cube color lookup as its own table, kept as an asset (RT-97), and says what it can’t', () => {
    const cube = [
      'LUT_3D_SIZE 2',
      ...[0, 1].flatMap((b) =>
        [0, 1].flatMap((g) => [0, 1].map((r) => `${1 - r} ${1 - g} ${1 - b}`)),
      ),
    ].join('\n');
    const adjustment = {
      type: 'color lookup',
      lutFormat: 'cube',
      lut3DFileName: 'Negative.cube',
      lut3DFileData: new TextEncoder().encode(cube),
    };
    // The window keeps the file's table first (`psdPixels` lists it):
    // its own 2-point grid in floats, black to white.
    const table = readLutFile(
      psdLutBytes({
        key: '0:lut',
        kind: 'lut',
        name: 'Negative.cube',
        cube: adjustment.lut3DFileData,
      }) ?? new Uint8Array(),
    );
    expect(table?.size).toBe(2);
    expect([...(table?.data.slice(0, 3) ?? [])]).toEqual([1, 1, 1]);
    const [lookup] = from(adjustment, 'lut-asset') ?? [];
    expect(lookup.values.lut).toEqual({
      name: 'Negative.cube',
      asset: 'lut-asset',
    });
    said.length = 0;
    // Its table not kept (the file did not read): said, never a blank look.
    expect(from(adjustment)).toBeNull();
    expect(from({ type: 'color lookup', lutFormat: 'look' }, 'x')).toBeNull();
    expect(from({ type: 'something new' })).toBeNull();
    expect(said).toEqual([
      'color lookups other than .cube files',
      'color lookups other than .cube files',
      'adjustment layers of kinds this app doesn’t have',
    ]);
  });
});

describe('back to the file', () => {
  // Node has no canvas: ag-psd reads pixels into plain image data.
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

  /** Each layer as the file's adjustment layer, written and read by ag-psd, and back. */
  function roundTrip(layers: AdjustmentLayer[]) {
    const adjustments = layers.map((layer) =>
      adjustmentToPsd(layer.toolId, layer.values),
    );
    expect(adjustments.every(Boolean)).toBe(true);
    const bytes = writePsdUint8Array({
      width: 4,
      height: 4,
      children: adjustments.map((adjustment, index) => ({
        name: `Adjustment ${index + 1}`,
        adjustment,
      })) as never,
    });
    const psd = readPsd(bytes, {
      skipThumbnail: true,
      skipCompositeImageData: true,
    });
    return (psd.children ?? []).map((layer) =>
      from(layer.adjustment as Parameters<typeof from>[0]),
    );
  }

  it('says each adjustment the file has as it, and reads it back the same', () => {
    const layers: AdjustmentLayer[] = [
      {
        toolId: 'layer:levels',
        values: {
          auto: false,
          black: 12,
          white: 240,
          gamma: 1.3,
          outputBlack: 5,
          outputWhite: 250,
          hold: true,
          greenGamma: 0.8,
          blueOutputBlack: 30,
        },
      },
      {
        toolId: 'layer:curve',
        values: {
          curve: {
            rgb: [0, 0, 0.251, 0.1569, 1, 1],
            red: [0, 0, 1, 1],
            green: [0, 0, 1, 1],
            blue: [0, 0.1176, 1, 1],
          },
          free: true,
        },
      },
      {
        toolId: 'layer:brightness-contrast',
        values: { brightness: -120, contrast: 40, legacy: false },
      },
      {
        toolId: 'layer:brightness-contrast',
        values: { brightness: 20, contrast: -80, legacy: true },
      },
      {
        toolId: 'layer:hue-saturation',
        values: {
          hue: 20,
          saturation: -30,
          lightness: 5,
          greensSaturation: 60,
          greensFrom: 80,
          magentasHue: -90,
        },
      },
      {
        toolId: 'layer:exposure',
        values: { exposure: 1.5, offset: -0.02, gamma: 0.9 },
      },
      {
        toolId: 'layer:hue',
        values: { mode: 'colorize', color: 200, strength: 60, lightness: -10 },
      },
      {
        toolId: 'layer:photo-filter',
        values: {
          filter: 'custom',
          color: '#336699',
          density: 40,
          preserveLuminosity: false,
        },
      },
      { toolId: 'layer:posterize', values: { levels: 6 } },
      { toolId: 'layer:threshold', values: { level: 100 } },
      { toolId: 'layer:filter', values: { look: 'invert', amount: 100 } },
    ];
    expect(roundTrip(layers)).toEqual(layers.map((layer) => [layer]));
  });

  it('keeps the many-number ones', () => {
    const [balance, selective, mixer, gray, map] = roundTrip([
      {
        toolId: 'layer:color-balance',
        values: {
          shadowsRed: 10,
          highlightsBlue: -20,
          preserveLuminosity: true,
        },
      },
      {
        toolId: 'layer:selective-color',
        values: { method: 'absolute', redsCyan: -20, neutralsBlack: -10 },
      },
      {
        toolId: 'layer:channel-mixer',
        values: { monochrome: true, redRed: 40, redGreen: 40, redBlue: 20 },
      },
      {
        toolId: 'layer:black-white',
        values: { reds: 50, tint: true, tintHue: 240, tintSaturation: 100 },
      },
      {
        toolId: 'layer:gradient-map',
        values: {
          from: '#000000',
          to: '#ffffff',
          stops: [{ at: 50, color: '#ff0000' }],
          reverse: true,
        },
      },
    ]);
    expect(balance?.[0].values).toMatchObject({
      shadowsRed: 10,
      highlightsBlue: -20,
      preserveLuminosity: true,
    });
    expect(selective?.[0].values).toMatchObject({
      method: 'absolute',
      redsCyan: -20,
      neutralsBlack: -10,
    });
    expect(mixer?.[0].values).toMatchObject({
      monochrome: true,
      redRed: 40,
      redGreen: 40,
      redBlue: 20,
    });
    expect(gray?.[0].values).toMatchObject({
      reds: 50,
      tint: true,
      tintHue: 240,
      tintSaturation: 100,
    });
    expect(map?.[0].values).toMatchObject({
      from: '#000000',
      to: '#ffffff',
      stops: [
        { at: 0, color: '#000000' },
        { at: 50, color: '#ff0000' },
        { at: 100, color: '#ffffff' },
      ],
      reverse: true,
    });
  });

  it('says a curve that isn’t Photoshop’s with points that bring Photoshop’s to it', () => {
    // A steep step, where a free curve would swing, and the ranges lifted.
    const steep = [0, 0, 0.4, 0.1, 0.5, 0.9, 1, 1];
    const ranges = { shadows: 40, highlights: -50 };
    const [[layer]] = roundTrip([
      {
        toolId: 'layer:curve',
        values: {
          curve: {
            rgb: steep,
            red: [0, 0, 1, 1],
            green: [0, 0.2, 1, 0.8],
            blue: [0, 0, 1, 1],
          },
          ...ranges,
        },
      },
    ]) as AdjustmentLayer[][];
    expect(layer.values.free).toBe(true);
    const made = layer.values.curve as Record<string, number[]>;
    const before = parametricSamples(
      {
        shadows: 40,
        darks: 0,
        lights: 0,
        highlights: -50,
        splits: [25, 50, 75],
      },
      256,
    );
    const green = curveFunction([0, 0.2, 1, 0.8]);
    for (let v = 0; v < 256; v++) {
      const at = (channel: string) =>
        curveFunction(made[channel], true)(v / 255) * 255;
      expect(
        Math.abs(at('rgb') - curveFunction(steep)(v / 255) * 255),
      ).toBeLessThan(2.5);
      expect(Math.abs(at('red') - before[v] * 255)).toBeLessThan(2);
      expect(Math.abs(at('green') - green(before[v]) * 255)).toBeLessThan(2);
    }
  });

  it('says how many times as strong a Hue layer makes colors', () => {
    expect(
      adjustmentToPsd('layer:hue', {
        mode: 'shift',
        shift: 20,
        saturation: 100,
      }),
    ).toEqual({
      type: 'hue/saturation',
      master: { hue: 20, saturation: 50, lightness: 0 },
    });
  });

  it('leaves to pixels what the file can’t say as an adjustment', () => {
    expect(adjustmentToPsd('layer:levels', { auto: true })).toBeNull();
    expect(
      adjustmentToPsd('layer:curve', { curve: {}, refine: 50 }),
    ).toBeNull();
    // Past where Photoshop's slider ends.
    expect(
      adjustmentToPsd('layer:brightness-contrast', { contrast: -80 }),
    ).toBeNull();
    expect(
      adjustmentToPsd('layer:adjust', { brightness: 10, temperature: 5 }),
    ).toBeNull();
    expect(adjustmentToPsd('layer:filter', { look: 'sepia' })).toBeNull();
    expect(adjustmentToPsd('layer:point-color', {})).toBeNull();
    // A named photo filter goes as its color.
    expect(
      adjustmentToPsd('layer:photo-filter', { filter: 'warming-85' }),
    ).toMatchObject({ color: { r: 0xec, g: 0x8a, b: 0 } });
  });
});
