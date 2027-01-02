import {
  BLEND_MODES,
  cornersOnImage,
  FULL_PLACEMENT,
  identityWarp,
  readPsdPlanes,
  withPsdChannels,
} from '@photo/engine';
import { initializeCanvas, readPsd, writePsdUint8Array } from 'ag-psd';
import { describe, expect, it } from 'vitest';

import {
  BITMAP_TOOL,
  BOARD_TOOL,
  blendFromPsd,
  blendToPsd,
  canvasBlendFromPsd,
  deepLayerFloats,
  deepMaskFloats,
  eightBit,
  importPsdLayers,
  insertStep,
  maskAlpha,
  type PhotoDocument,
  type PsdFile,
  type PsdLayer,
  pixelsBox,
  psdExportPlan,
  psdFont,
  psdLayers,
  psdPixelBits,
  psdPixels,
  settle,
  shapeToPsd,
  smartCorners,
  smartCrop,
  smartFiltersToPsd,
  smartPlacement,
} from '../../src';
import { add, drawnPatterns, EMPTY, tools } from '../fixtures';

/*
 * Photoshop files (F4a), as ag-psd reads them: built in code here, and
 * once written and read back by the library itself, so these shapes are
 * its shapes.
 */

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

const pixels = (width: number, height: number, rgba = [255, 0, 0, 255]) => ({
  width,
  height,
  data: new Uint8ClampedArray(
    Array.from({ length: width * height }, () => rgba).flat(),
  ),
});

const pixelLayer = (
  name: string,
  box: { left: number; top: number; width: number; height: number },
  more: Partial<PsdLayer> = {},
): PsdLayer => ({
  name,
  left: box.left,
  top: box.top,
  right: box.left + box.width,
  bottom: box.top + box.height,
  imageData: pixels(box.width, box.height),
  ...more,
});

/** Every picture `psdPixels` lists, as an asset id named for its key. */
const assetsFor = (psd: PsdFile) =>
  Object.fromEntries(
    psdPixels(psd).map((picture) => [picture.key, `asset-${picture.key}`]),
  );

const imported = (psd: PsdFile) =>
  psdLayers(psd, { name: 'poster', assets: assetsFor(psd) });

/** Photoshop's modes past the canvas's 16, by its name: ours. */
const OTHER_ELEVEN = {
  dissolve: 'dissolve',
  'linear burn': 'linear-burn',
  'darker color': 'darker-color',
  'linear dodge': 'linear-dodge',
  'lighter color': 'lighter-color',
  'vivid light': 'vivid-light',
  'linear light': 'linear-light',
  'pin light': 'pin-light',
  'hard mix': 'hard-mix',
  subtract: 'subtract',
  divide: 'divide',
};

const TEXT = {
  text: 'Hello\rworld',
  transform: [1, 0, 0, 1, 20, 50],
  style: {
    font: { name: 'Inter-Bold' },
    fontSize: 20,
    fillColor: { r: 255, g: 0, b: 0 },
  },
  paragraphStyle: { justification: 'center' },
};

describe('psdLayers', () => {
  it('makes a board for each layer at the top, a group with what is in it', () => {
    const psd: PsdFile = {
      width: 200,
      height: 100,
      children: [
        pixelLayer('Photo', { left: 0, top: 0, width: 200, height: 100 }),
        {
          name: 'Badge',
          opacity: 0.5,
          blendMode: 'multiply',
          hidden: true,
          children: [
            pixelLayer('Back', { left: 10, top: 10, width: 50, height: 40 }),
            pixelLayer(
              'Shine',
              { left: 20, top: 20, width: 10, height: 10 },
              {
                opacity: 0.25,
                blendMode: 'screen',
              },
            ),
          ],
        },
      ],
    };
    const made = imported(psd);
    expect(made.skipped).toEqual([]);
    expect(made.layerIds).toHaveLength(2);
    expect(made.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      BITMAP_TOOL,
      BOARD_TOOL,
      BITMAP_TOOL,
      BITMAP_TOOL,
    ]);
    const [photo, badge] = made.layerIds.map((id) => made.groups[id]);
    expect(photo).toMatchObject({ name: 'Photo', board: true, enabled: true });
    expect(badge).toMatchObject({ name: 'Badge', enabled: false });
    // The group's opacity and blend on its board; a layer's on its step.
    expect(made.steps[2].values).toMatchObject({
      opacity: 50,
      blend: 'multiply',
    });
    expect(made.steps[4].values).toMatchObject({
      opacity: 25,
      blend: 'screen',
      asset: 'asset-1/1',
      placement: { x: 0.1, y: 0.2, width: 0.05, height: 0.1, rotation: 0 },
    });
    expect(made.steps[1].values).toMatchObject({
      asset: 'asset-0',
      placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    });
  });

  it('puts the layers on top of the photo in one undo', () => {
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: [pixelLayer('A', { left: 0, top: 0, width: 50, height: 50 })],
    };
    const made = imported(psd);
    const edit = importPsdLayers(EMPTY, made, 'poster');
    expect(edit?.label).toBe('Import poster');
    const after = settle(
      EMPTY,
      edit ?? { steps: [], selection: EMPTY.selection },
    );
    expect(tools(after)).toEqual([BOARD_TOOL, BITMAP_TOOL]);
    expect(after.selection).toEqual({
      kind: 'group',
      groupId: made.layerIds[0],
    });
    expect(importPsdLayers(EMPTY, { ...made, layerIds: [] }, 'x')).toBeNull();
  });

  it('keeps text as text when its font and look can be set the same way', () => {
    const psd: PsdFile = {
      width: 400,
      height: 200,
      children: [
        {
          ...pixelLayer('Title', { left: 0, top: 30, width: 60, height: 30 }),
          text: TEXT,
        },
        {
          ...pixelLayer('Logo type', {
            left: 0,
            top: 100,
            width: 60,
            height: 30,
          }),
          text: {
            ...TEXT,
            style: { ...TEXT.style, font: { name: 'BrandSans-Regular' } },
          },
        },
      ],
    };
    // Only the text that stays pixels has its pixels kept.
    expect(psdPixels(psd).map((picture) => picture.key)).toEqual(['1']);
    const made = imported(psd);
    expect(made.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:text',
      BOARD_TOOL,
      BITMAP_TOOL,
    ]);
    expect(made.steps[1].values).toMatchObject({
      text: 'Hello\nworld',
      font: 'g:Inter',
      weight: 700,
      color: '#ff0000',
      align: 'center',
      position: 'free',
      size: 10,
    });
    expect(made.skipped).toEqual([
      'text in fonts this app doesn’t have (as pixels)',
    ]);
  });

  it('keeps warped text as text with its warp; a custom warp stays pixels', () => {
    const psd: PsdFile = {
      width: 400,
      height: 200,
      children: [
        {
          ...pixelLayer('Arc', { left: 0, top: 30, width: 60, height: 30 }),
          text: {
            ...TEXT,
            warp: {
              style: 'arcLower',
              value: 40,
              perspective: -20,
              perspectiveOther: 130,
              rotate: 'vertical',
            },
          },
        },
        {
          ...pixelLayer('Mesh', { left: 0, top: 100, width: 60, height: 30 }),
          text: { ...TEXT, warp: { style: 'custom' } },
        },
      ],
    };
    const made = imported(psd);
    expect(made.steps[1].values).toMatchObject({
      text: 'Hello\nworld',
      warp: 'arc-lower',
      warpBend: 40,
      warpHorizontal: -20,
      warpVertical: 100,
      warpAxis: 'vertical',
    });
    expect(made.steps[3].toolId).toBe(BITMAP_TOOL);
    expect(made.skipped).toEqual(['warped, vertical or path text (as pixels)']);
  });

  it('keeps a new line within a paragraph one (⇧Enter)', () => {
    const made = imported({
      width: 200,
      height: 100,
      children: [
        {
          ...pixelLayer('Lines', { left: 0, top: 0, width: 60, height: 30 }),
          text: { ...TEXT, text: 'One\u0003two\rthree' },
        },
      ],
    });
    expect(made.steps[1].values.text).toBe('One\u2028two\nthree');
  });

  const square = {
    paths: [
      {
        open: false,
        knots: [
          { points: [10, 10, 10, 10, 10, 10] },
          { points: [60, 10, 60, 10, 60, 10] },
          { points: [60, 60, 60, 60, 60, 60] },
          { points: [10, 60, 10, 60, 10, 60] },
        ],
      },
    ],
  };
  const box = { left: 10, top: 10, right: 60, bottom: 60 };

  it('keeps how much each mask hides and its soft edge, and masks that are more than one', () => {
    const made = imported({
      width: 100,
      height: 200,
      children: [
        {
          ...pixelLayer('Both', { left: 0, top: 0, width: 100, height: 100 }),
          vectorMask: square,
          // What the two make, drawn by Photoshop: not one of them.
          mask: {
            ...box,
            defaultColor: 0,
            fromVectorData: true,
            userMaskDensity: 0.75,
            userMaskFeather: 3,
            vectorMaskFeather: 2,
            imageData: pixels(50, 50, [9, 9, 9, 255]),
          },
          realMask: {
            ...box,
            defaultColor: 255,
            imageData: pixels(50, 50, [0, 0, 0, 255]),
          },
        },
        {
          ...pixelLayer('Three', { left: 0, top: 0, width: 100, height: 100 }),
          clipping: true,
          vectorMask: square,
          mask: {
            ...box,
            defaultColor: 0,
            imageData: pixels(50, 50, [9, 9, 9, 255]),
          },
        },
      ],
    });
    const masks = made.steps.map(({ values }) => values);
    expect(masks[0]).toMatchObject({
      mask: 'pixels',
      maskFeather: 6,
      maskDensity: 75,
    });
    expect(masks[1]).toMatchObject({
      mask: 'path',
      maskFeather: 4,
      maskDensity: 100,
    });
    // The third is on a layer between the two.
    expect(masks.slice(2).map(({ mask }) => mask)).toEqual([
      'layer',
      'pixels',
      'path',
    ]);
    const [, , , between, drawn] = made.steps;
    expect(made.groups[between.groupId as string].parent).toBe(
      made.layerIds[1],
    );
    expect(drawn.groupId).toBe(between.groupId);
    expect(made.skipped).toEqual([]);
  });

  it('takes a mask nothing was painted in as one that hides everything', () => {
    const made = imported({
      width: 100,
      height: 100,
      children: [
        {
          ...pixelLayer('Hidden', { left: 0, top: 0, width: 100, height: 100 }),
          mask: { left: 0, top: 0, right: 0, bottom: 0, defaultColor: 0 },
        },
        {
          ...pixelLayer('Shown', { left: 0, top: 0, width: 100, height: 100 }),
          mask: { left: 0, top: 0, right: 0, bottom: 0, defaultColor: 255 },
        },
      ],
    });
    expect(made.steps[0].values).toMatchObject({
      mask: 'rect',
      maskArea: { x: 0, y: 0, width: 1, height: 1 },
      maskInvert: true,
    });
    expect(made.steps[2].values.mask).toBe('none');
  });

  it('fills past a shape its vector mask lets through', () => {
    const made = imported({
      width: 100,
      height: 100,
      children: [
        {
          name: 'Soft',
          ...box,
          vectorMask: square,
          vectorFill: { type: 'color', color: { r: 255, g: 0, b: 0 } },
          mask: {
            ...box,
            defaultColor: 0,
            fromVectorData: true,
            vectorMaskDensity: 0.8,
            imageData: pixels(50, 50, [255, 255, 255, 255]),
          },
        },
      ],
    });
    expect(made.steps[0].values).toMatchObject({
      mask: 'path',
      maskDensity: 80,
      maskFeather: 0,
    });
    expect(made.steps[1]).toMatchObject({
      toolId: 'layer:fill',
      values: { color: '#ff0000', mask: 'none' },
    });
  });

  it('opens artboards as pages, each group kept to its own with its color behind', () => {
    const made = imported({
      width: 200,
      height: 100,
      children: [
        {
          name: 'Cover',
          blendMode: 'pass through',
          artboard: {
            rect: { top: 0, left: 50, bottom: 100, right: 150 },
            color: { r: 18, g: 108, b: 200 },
            backgroundType: 4,
          },
          children: [
            pixelLayer('In', { left: 0, top: 0, width: 200, height: 100 }),
          ],
        },
      ],
    });
    expect(made.pages).toEqual([
      { name: 'Cover', x: 50, y: 0, width: 100, height: 100 },
    ]);
    expect(made.steps[0].values).toMatchObject({
      mask: 'rect',
      maskArea: { x: 0.25, y: 0, width: 0.5, height: 1 },
      maskFeather: 0,
    });
    expect(made.steps[1]).toMatchObject({
      toolId: 'layer:fill',
      values: { color: '#126cc8' },
    });
    const edit = importPsdLayers(EMPTY, made, 'poster');
    expect(edit?.steps.at(-1)).toMatchObject({
      toolId: 'layer:artboards',
      values: { boards: made.pages },
    });
  });

  it('keeps layer masks, vector masks and clipping masks', () => {
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: [
        pixelLayer(
          'Base',
          { left: 0, top: 0, width: 100, height: 100 },
          {
            mask: {
              left: 10,
              top: 10,
              right: 90,
              bottom: 90,
              defaultColor: 0,
              imageData: pixels(80, 80, [255, 255, 255, 255]),
            },
          },
        ),
        pixelLayer(
          'Clipped',
          { left: 0, top: 0, width: 100, height: 100 },
          {
            clipping: true,
            vectorMask: {
              paths: [
                {
                  open: false,
                  knots: [
                    { points: [0, 0, 0, 0, 0, 0] },
                    { points: [50, 0, 50, 0, 50, 0] },
                    { points: [50, 50, 50, 50, 50, 50] },
                  ],
                },
              ],
            },
          },
        ),
      ],
    };
    const made = imported(psd);
    const [base, clipped] = made.layerIds;
    // On a layer of its own, the first mask is its board's, a second its own.
    expect(made.steps[0].values).toMatchObject({
      mask: 'pixels',
      maskImage: 'asset-0:mask',
    });
    expect(made.steps[2].values).toMatchObject({
      mask: 'layer',
      maskLayer: base,
      maskFeather: 0,
    });
    expect(made.steps[3].values).toMatchObject({
      mask: 'path',
      maskPath: [
        {
          closed: true,
          points: [
            { x: 0, y: 0, in: null, out: null },
            { x: 0.5, y: 0, in: null, out: null },
            { x: 0.5, y: 0.5, in: null, out: null },
          ],
        },
      ],
    });
    expect(made.groups[clipped].name).toBe('Clipped');
  });

  it('shows a layer clipped to an adjustment where that one works (R-01)', () => {
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: [
        {
          name: 'Curves',
          adjustment: { type: 'invert' },
          mask: {
            left: 10,
            top: 10,
            right: 90,
            bottom: 90,
            defaultColor: 0,
            imageData: pixels(80, 80, [255, 255, 255, 255]),
          },
        },
        {
          name: 'Clipped',
          clipping: true,
          adjustment: { type: 'posterize', levels: 4 },
        },
        pixelLayer(
          'Over it',
          { left: 0, top: 0, width: 100, height: 100 },
          { clipping: true },
        ),
      ],
    };
    const made = imported(psd);
    const shown = made.layerIds.map(
      (id) =>
        made.steps.find(
          (step) => step.groupId === id && step.toolId === 'layer:board',
        )?.values,
    );
    const [, clipped, over] = shown;
    for (const values of [clipped, over]) {
      expect(values).toMatchObject({
        mask: 'pixels',
        maskImage: 'asset-0:mask',
      });
    }
    expect(made.skipped).toEqual([]);
  });

  it('keeps a .cube color lookup as an asset its layer names (RT-97)', () => {
    const cube = [
      'LUT_3D_SIZE 2',
      ...[0, 1].flatMap((b) =>
        [0, 1].flatMap((g) => [0, 1].map((r) => `${1 - r} ${1 - g} ${1 - b}`)),
      ),
    ].join('\n');
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: [
        {
          name: 'Negative',
          adjustment: {
            type: 'color lookup',
            lutFormat: 'cube',
            lut3DFileName: 'Negative.cube',
            lut3DFileData: new TextEncoder().encode(cube),
          },
        },
      ],
    };
    expect(psdPixels(psd).map((picture) => picture.key)).toEqual(['0:lut']);
    const made = imported(psd);
    const lut = made.steps.find((step) => step.toolId === 'layer:lut');
    expect(lut?.values.lut).toEqual({
      name: 'Negative.cube',
      asset: 'asset-0:lut',
    });
    expect(made.skipped).toEqual([]);
  });

  it('says what does not come in', () => {
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: [
        {
          name: 'Look',
          adjustment: { type: 'color lookup', lutFormat: 'look' },
        },
        pixelLayer(
          'Grain',
          { left: 0, top: 0, width: 100, height: 100 },
          {
            // A brush texture's mode ag-psd knows; no layer has it.
            blendMode: 'height',
            effects: { patternOverlay: {} },
          },
        ),
        pixelLayer(
          'Lost',
          { left: 0, top: 0, width: 10, height: 10 },
          {
            clipping: true,
          },
        ),
      ],
    };
    const made = imported(psd);
    expect(made.layerIds).toHaveLength(2);
    expect(made.steps[0].values).toMatchObject({ blend: 'source-over' });
    expect(made.skipped).toEqual([
      'color lookups other than .cube files',
      'pattern overlays',
      'blend modes this app doesn’t have (as Normal)',
    ]);
  });

  it('keeps groups inside groups as layers in the outer layer', () => {
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: [
        {
          name: 'Outer',
          children: [
            {
              name: 'Inner',
              opacity: 0.5,
              hidden: true,
              children: [
                pixelLayer('Dot', { left: 0, top: 0, width: 10, height: 10 }),
              ],
            },
          ],
        },
      ],
    };
    const made = imported(psd);
    expect(made.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      BOARD_TOOL,
      BITMAP_TOOL,
    ]);
    const [outer, inner] = made.steps.map((step) => step.groupId ?? '');
    expect(made.layerIds).toEqual([outer]);
    // The inner group is a layer in the outer one, hidden, at 50 %.
    expect(made.groups[inner]).toMatchObject({
      name: 'Inner',
      parent: outer,
      enabled: false,
    });
    expect(made.steps[1].values).toMatchObject({ opacity: 50 });
    expect(made.steps[2]).toMatchObject({
      groupId: inner,
      enabled: true,
      values: { opacity: 100 },
    });
    expect(made.skipped).toEqual([]);
  });

  it('keeps alpha channels added to what ag-psd writes, the file still read', () => {
    const half = Uint8Array.from({ length: 32 * 16 }, (_, p) =>
      p % 32 < 16 ? 255 : 0,
    );
    const written = writePsdUint8Array({
      width: 32,
      height: 16,
      children: [
        {
          name: 'Dot',
          left: 4,
          top: 4,
          right: 12,
          bottom: 12,
          imageData: pixels(8, 8),
        },
      ],
      imageData: pixels(32, 16, [0, 255, 0, 128]),
    });
    const bytes = withPsdChannels(written, [{ name: 'Left half', data: half }]);
    const planes = readPsdPlanes(bytes);
    expect(planes?.alphas.map((alpha) => alpha.name)).toEqual(['Left half']);
    expect([...(planes?.alphas[0].data ?? [])]).toEqual([...half]);
    expect(planes?.transparency?.[0]).toBe(128);
    expect(planes?.color[1][0]).toBe(255);
    const psd = readPsd(bytes, { useImageData: true, skipThumbnail: true });
    expect(psd.children?.map((layer) => layer.name)).toEqual(['Dot']);
    expect(psd.imageResources?.alphaChannelNames).toEqual(['Left half']);
  });

  it('opens adjustment layers as adjustment layers, clipped and masked as they were', () => {
    const bytes = writePsdUint8Array({
      width: 32,
      height: 16,
      children: [
        {
          name: 'Back',
          left: 0,
          top: 0,
          right: 32,
          bottom: 16,
          imageData: pixels(32, 16, [200, 100, 50, 255]),
        },
        {
          name: 'Curves 1',
          clipping: true,
          adjustment: {
            type: 'curves',
            channels: [
              [
                { input: 0, output: 20 },
                { input: 255, output: 255 },
              ],
            ],
          },
        },
        {
          name: 'Levels 1',
          opacity: 0.5,
          blendMode: 'luminosity',
          adjustment: {
            type: 'levels',
            channels: [
              {
                shadowInput: 10,
                highlightInput: 245,
                shadowOutput: 0,
                highlightOutput: 255,
                midtoneInput: 1.5,
              },
            ],
          },
        },
      ],
    });
    const psd = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as unknown as PsdFile;
    const made = imported(psd);
    expect(made.skipped).toEqual([]);
    expect(made.layerIds).toHaveLength(3);
    const [, curves, levels] = made.layerIds;
    expect(made.groups[curves]).toMatchObject({
      name: 'Curves 1',
      adjusts: true,
    });
    expect(made.groups[levels]).toMatchObject({
      name: 'Levels 1',
      adjusts: true,
    });
    const on = (groupId: string) =>
      made.steps.filter((step) => step.groupId === groupId);
    // The curve clipped to the photo layer under it.
    expect(on(curves).map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:curve',
    ]);
    expect(on(curves)[0].values).toMatchObject({
      mask: 'layer',
      maskLayer: made.layerIds[0],
    });
    expect(on(curves)[1].values.curve).toMatchObject({
      rgb: [0, 0.0784, 1, 1],
    });
    expect(on(levels)[0].values).toMatchObject({
      opacity: 50,
      blend: 'luminosity',
    });
    expect(on(levels)[1]).toMatchObject({
      toolId: 'layer:levels',
      values: { auto: false, black: 10, white: 245, gamma: 1.5 },
    });
  });

  it('opens shape layers as path layers, their fill and outline kept', () => {
    const box = (left: number, top: number, right: number, bottom: number) => ({
      paths: [
        {
          open: false,
          operation: 'combine' as const,
          knots: [
            [left, top],
            [right, top],
            [right, bottom],
            [left, bottom],
          ].map(([x, y]) => ({ linked: false, points: [x, y, x, y, x, y] })),
        },
      ],
    });
    const bytes = writePsdUint8Array({
      width: 100,
      height: 100,
      children: [
        {
          name: 'Badge',
          left: 10,
          top: 20,
          right: 60,
          bottom: 80,
          imageData: pixels(50, 60),
          vectorMask: box(10, 20, 60, 80),
          vectorFill: { type: 'color', color: { r: 255, g: 0, b: 0 } },
          vectorStroke: {
            strokeEnabled: true,
            fillEnabled: true,
            lineWidth: { units: 'Pixels', value: 4 },
            lineCapType: 'round',
            lineJoinType: 'round',
            lineAlignment: 'inside',
            lineDashSet: [
              { units: 'None', value: 2 },
              { units: 'None', value: 1 },
            ],
            content: { type: 'color', color: { r: 0, g: 0, b: 255 } },
          },
        },
        {
          name: 'Sky',
          left: 0,
          top: 0,
          right: 100,
          bottom: 50,
          imageData: pixels(100, 50),
          vectorMask: box(0, 0, 100, 50),
          vectorFill: {
            type: 'solid',
            name: 'Black, White',
            style: 'linear',
            angle: 90,
            colorStops: [
              { color: { r: 0, g: 0, b: 0 }, location: 0, midpoint: 0.5 },
              { color: { r: 255, g: 255, b: 255 }, location: 1, midpoint: 0.5 },
            ],
            opacityStops: [
              { opacity: 1, location: 0, midpoint: 0.5 },
              { opacity: 1, location: 1, midpoint: 0.5 },
            ],
          },
        },
      ],
    } as never);
    const psd = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as unknown as PsdFile;
    // No pixels kept for them.
    expect(psdPixels(psd)).toEqual([]);
    const made = imported(psd);
    expect(made.skipped).toEqual([]);
    const [badge, sky] = made.steps.filter(
      (step) => step.toolId === 'layer:path',
    );
    // The file keeps points in fixed point: within a millionth.
    const placement = badge.values.placement as Record<string, number>;
    for (const [key, want] of Object.entries({
      x: 0.1,
      y: 0.2,
      width: 0.5,
      height: 0.6,
    })) {
      expect(placement[key]).toBeCloseTo(want, 5);
    }
    expect(badge.values).toMatchObject({
      fillStyle: 'solid',
      fill: '#ff0000',
      fillRule: 'evenodd',
      strokeWidth: 4,
      stroke: '#0000ff',
      cap: 'round',
      join: 'round',
      strokeAlign: 'inside',
      dash: 'custom',
      dash1: 8,
      gap1: 4,
      mask: 'none',
    });
    // Photoshop's 90° runs up; here it is 270°.
    expect(sky.values).toMatchObject({
      fillStyle: 'gradient',
      fillAngle: 270,
      fill: '#000000',
      fillEnd: '#ffffff',
      fillStops: [],
    });
  });

  it('fills a line with open ends from its end to its start', () => {
    const line = (stroke?: PsdLayer['vectorStroke']): PsdLayer => ({
      name: 'Pen',
      vectorFill: { type: 'color', color: { r: 0, g: 0, b: 0 } },
      vectorMask: {
        paths: [
          {
            open: true,
            operation: 'combine',
            knots: [
              [10, 10],
              [90, 10],
              [90, 90],
            ].map(([x, y]) => ({ linked: false, points: [x, y, x, y, x, y] })),
          },
        ],
      },
      ...(stroke ? { vectorStroke: stroke } : {}),
    });
    const opened = (layer: PsdLayer) => {
      const { steps, skipped } = psdLayers(
        { width: 100, height: 100, children: [layer] } as PsdFile,
        { name: 'x', assets: {} },
      );
      const path = steps.find(({ toolId }) => toolId === 'layer:path');
      const [line] = (path?.values.path ?? []) as { closed: boolean }[];
      return { closed: line.closed, skipped };
    };
    expect(opened(line())).toEqual({ closed: true, skipped: [] });
    const outline = {
      strokeEnabled: true,
      lineWidth: { units: 'Pixels' as const, value: 2 },
    };
    expect(opened(line({ ...outline, fillEnabled: false }))).toEqual({
      closed: false,
      skipped: [],
    });
    expect(opened(line({ ...outline, fillEnabled: true }))).toEqual({
      closed: false,
      skipped: ['fills of lines with open ends'],
    });
  });

  it('opens fill layers as a Fill, or a gradient over the whole picture', () => {
    const bytes = writePsdUint8Array({
      width: 100,
      height: 50,
      children: [
        {
          name: 'Color Fill 1',
          left: 0,
          top: 0,
          right: 100,
          bottom: 50,
          imageData: pixels(100, 50),
          opacity: 0.4,
          vectorFill: { type: 'color', color: { r: 0, g: 128, b: 255 } },
        },
        {
          name: 'Gradient Fill 1',
          left: 0,
          top: 0,
          right: 100,
          bottom: 50,
          imageData: pixels(100, 50),
          vectorFill: {
            type: 'solid',
            name: 'Black, White',
            style: 'radial',
            angle: 0,
            interpolationMethod: 'perceptual',
            colorStops: [
              { color: { r: 0, g: 0, b: 0 }, location: 0, midpoint: 0.5 },
              { color: { r: 255, g: 255, b: 255 }, location: 1, midpoint: 0.5 },
            ],
            opacityStops: [
              { opacity: 1, location: 0, midpoint: 0.5 },
              { opacity: 1, location: 1, midpoint: 0.5 },
            ],
          },
        },
      ],
    } as never);
    const psd = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as unknown as PsdFile;
    expect(psdPixels(psd)).toEqual([]);
    const made = imported(psd);
    expect(made.skipped).toEqual([]);
    const fill = made.steps.find((step) => step.toolId === 'layer:fill');
    expect(fill?.values).toMatchObject({ color: '#0080ff' });
    // How it mixes is its layer's.
    const own = made.steps.find(
      (step) => step.groupId === fill?.groupId && step.toolId === BOARD_TOOL,
    );
    expect(own?.values).toMatchObject({ opacity: 40 });
    const gradient = made.steps.find((step) => step.toolId === 'layer:path');
    expect(gradient?.values).toMatchObject({
      placement: { x: 0, y: 0, width: 1, height: 1 },
      fillStyle: 'radial',
      fill: '#000000',
      fillEnd: '#ffffff',
      fillRound: true,
      fillBetween: 'even-eased',
      strokeWidth: 0,
    });
    expect(
      gradient &&
        shapeToPsd(gradient, { width: 100, height: 50 }, drawnPatterns),
    ).toMatchObject({ vectorFill: { interpolationMethod: 'perceptual' } });
    // A Fill goes back out as the file's color fill layer.
    const back =
      fill && shapeToPsd(fill, { width: 100, height: 50 }, drawnPatterns);
    expect(back).toEqual({
      vectorFill: { type: 'color', color: { r: 0, g: 128, b: 255 } },
    });
  });

  it('reads what ag-psd writes', () => {
    const bytes = writePsdUint8Array({
      width: 64,
      height: 32,
      children: [
        {
          name: 'Back',
          left: 0,
          top: 0,
          right: 64,
          bottom: 32,
          imageData: pixels(64, 32, [0, 0, 255, 255]),
        },
        {
          name: 'Group',
          opacity: 0.6,
          children: [
            {
              name: 'Square',
              left: 8,
              top: 8,
              right: 24,
              bottom: 24,
              blendMode: 'multiply',
              imageData: pixels(16, 16),
              mask: {
                left: 8,
                top: 8,
                right: 16,
                bottom: 24,
                defaultColor: 0,
                imageData: pixels(8, 16, [255, 255, 255, 255]),
              },
            },
          ],
        },
        {
          name: 'Title',
          left: 4,
          top: 2,
          right: 40,
          bottom: 12,
          imageData: pixels(36, 10),
          text: {
            text: 'Hi',
            transform: [1, 0, 0, 1, 4, 10],
            style: {
              font: { name: 'Inter-Bold' },
              fontSize: 8,
              fillColor: { r: 0, g: 128, b: 0 },
            },
          },
        },
      ],
    });
    const psd = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as PsdFile;
    expect(psdPixels(psd).map((picture) => picture.key)).toEqual([
      '0',
      '1/0:mask',
      '1/0',
    ]);
    const made = imported(psd);
    // A group passes its layers' blend modes through, unless told
    // otherwise: a layer that passes through.
    expect(made.skipped).toEqual([]);
    expect(
      Object.values(made.groups).filter((group) => group.passThrough),
    ).toHaveLength(1);
    expect(made.steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      BITMAP_TOOL,
      BOARD_TOOL,
      BITMAP_TOOL,
      BOARD_TOOL,
      'layer:text',
    ]);
    expect(made.steps[5].values).toMatchObject({
      text: 'Hi',
      font: 'g:Inter',
      color: '#008000',
      size: 25,
    });
    expect(made.steps[2].values).toMatchObject({ opacity: 60 });
    expect(made.steps[3].values).toMatchObject({
      blend: 'multiply',
      mask: 'pixels',
      maskImage: 'asset-1/0:mask',
      placement: { x: 0.125, y: 0.25, width: 0.25, height: 0.5 },
    });
  });
});

describe('pixels', () => {
  it('keeps a layer’s pixels in a box no smaller than a box can be', () => {
    const file = { width: 1000, height: 1000 };
    expect(
      pixelsBox({ left: 100, top: 100, right: 104, bottom: 300 }, file),
    ).toEqual({ x: 97, y: 100, width: 10, height: 200 });
    expect(pixelsBox({ left: 0, top: 0, right: 0, bottom: 10 }, file)).toBe(
      null,
    );
  });

  it('turns deep pixels into 8-bit ones, and a mask’s gray into alpha', () => {
    expect([
      ...eightBit({
        width: 1,
        height: 1,
        data: new Uint16Array([0, 65535, 257, 65535]),
      }),
    ]).toEqual([0, 255, 1, 255]);
    expect([
      ...eightBit({
        width: 1,
        height: 1,
        data: new Float32Array([0, 1, 0.5, 1]),
      }),
    ]).toEqual([0, 255, 128, 255]);
    expect([
      ...maskAlpha({
        width: 2,
        height: 1,
        data: new Uint8ClampedArray([200, 200, 200, 255, 0, 0, 0, 255]),
      }),
    ]).toEqual([0, 0, 0, 200, 0, 0, 0, 0]);
  });
});

describe('deep pixels', () => {
  it('knows a deep file’s pixels by their kind', () => {
    const size = { width: 1, height: 1 };
    expect(psdPixelBits({ ...size, data: new Uint8ClampedArray(4) })).toBe(8);
    expect(psdPixelBits({ ...size, data: new Uint16Array(4) })).toBe(16);
    expect(psdPixelBits({ ...size, data: new Float32Array(4) })).toBe(32);
  });

  it('keeps a layer’s 16 and 32 bits in its box, clipped, nothing rounded', () => {
    // Two pixels, the second a 16-bit level 8 bits can't hold.
    const deep = {
      width: 2,
      height: 1,
      data: new Uint16Array([
        65535, 0, 0, 65535, 0x3001, 0x3002, 0x3003, 32768,
      ]),
    };
    const box = { width: 3, height: 2 };
    const placed = deepLayerFloats(deep, { x: 1, y: 1 }, box);
    expect(placed.length).toBe(3 * 2 * 4);
    expect([...placed.subarray(0, 16)]).toEqual(new Array(16).fill(0));
    expect([...placed.subarray(16, 20)]).toEqual([1, 0, 0, 1]);
    expect([...placed.subarray(20, 24)]).toEqual(
      [0x3001, 0x3002, 0x3003, 32768].map((v) => Math.fround(v / 65535)),
    );
    // 32 bits as Photoshop keeps them: linear light past 1, as it is.
    const light = {
      width: 1,
      height: 1,
      data: Float32Array.of(3.5, -0.25, 0.5, 1),
    };
    expect([...deepLayerFloats(light, { x: 0, y: 0 }, light)]).toEqual([
      3.5, -0.25, 0.5, 1,
    ]);
    // Past the box's edge: clipped.
    expect([
      ...deepLayerFloats(deep, { x: -1, y: 0 }, { width: 1, height: 1 }),
    ]).toEqual(
      [0x3001, 0x3002, 0x3003, 32768].map((v) => Math.fround(v / 65535)),
    );
  });

  it('spreads a deep mask over the file, its gray as how much shows', () => {
    const mask = {
      width: 1,
      height: 1,
      data: new Uint16Array([0x8001, 0x8001, 0x8001, 65535]),
    };
    expect([
      ...deepMaskFloats(mask, { x: 1, y: 0 }, { width: 3, height: 1 }, 1),
    ]).toEqual([1, Math.fround(0x8001 / 65535), 1]);
  });
});

describe('fonts and blends', () => {
  it('maps a PostScript font name to a family the text layer has', () => {
    expect(psdFont('Inter-Bold')).toEqual({ font: 'g:Inter', weight: 700 });
    expect(psdFont('OpenSans-Regular')).toEqual({
      font: 'g:Open Sans',
      weight: 400,
    });
    expect(psdFont('ArialMT')).toEqual({ font: 'sans', weight: 400 });
    expect(psdFont('Arial-BoldMT')).toEqual({ font: 'sans', weight: 700 });
    expect(psdFont('Montserrat-Black')).toEqual({
      font: 'g:Montserrat',
      weight: 900,
    });
    expect(psdFont('Inter-Italic')).toEqual({
      font: 'g:Inter',
      weight: 400,
      italic: true,
    });
    expect(psdFont('Roboto-LightItalic')).toEqual({
      font: 'g:Roboto',
      weight: 300,
      italic: true,
    });
    expect(psdFont('OpenSans-SemiBold')).toEqual({
      font: 'g:Open Sans',
      weight: 600,
    });
    expect(psdFont('Inter-ExtraBold')).toEqual({
      font: 'g:Inter',
      weight: 800,
    });
    expect(psdFont('Inter-Thin', true)).toEqual({
      font: 'g:Inter',
      weight: 700,
    });
    expect(psdFont('BrandSans-Regular')).toBeNull();
  });

  it('names blend modes both ways', () => {
    expect(blendFromPsd('color dodge')).toBe('color-dodge');
    expect(blendFromPsd('pass through')).toBe('source-over');
    expect(blendFromPsd(undefined)).toBe('source-over');
    expect(blendFromPsd('height')).toBeNull();
    expect(blendToPsd('source-over')).toBe('normal');
    expect(blendToPsd('soft-light')).toBe('soft light');
  });

  it('names all 27 of Photoshop’s blend modes both ways (RT-135)', () => {
    for (const [psd, ours] of Object.entries(OTHER_ELEVEN)) {
      expect(blendFromPsd(psd), psd).toBe(ours);
      expect(blendToPsd(ours), ours).toBe(psd);
    }
    for (const { value } of BLEND_MODES) {
      expect(blendFromPsd(blendToPsd(value)), value).toBe(value);
    }
    // What the canvas draws alone (a layer style's effect) has its 16.
    expect(canvasBlendFromPsd('linear burn')).toBeNull();
    expect(canvasBlendFromPsd('screen')).toBe('screen');
    expect(canvasBlendFromPsd(undefined)).toBe('source-over');
  });

  it('opens a layer in each of the other eleven modes in its mode', () => {
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: Object.keys(OTHER_ELEVEN).map((mode) =>
        pixelLayer(
          mode,
          { left: 0, top: 0, width: 10, height: 10 },
          { blendMode: mode as PsdLayer['blendMode'] },
        ),
      ),
    };
    // As ag-psd writes the file and reads it back: its keys ('lbrn' …).
    const file = readPsd(writePsdUint8Array(psd as never), {
      useImageData: true,
      skipThumbnail: true,
    }) as unknown as PsdFile;
    for (const each of [psd, file]) {
      const made = imported(each);
      expect(made.skipped).toEqual([]);
      // A layer at the top mixes as its board.
      const blends = made.steps
        .filter((step) => step.toolId === BOARD_TOOL)
        .map((step) => step.values.blend);
      expect(blends).toEqual(Object.values(OTHER_ELEVEN));
    }
  });

  it('keeps a layer style effect in a mode the canvas lacks as Normal, and says so', () => {
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: [
        pixelLayer('Shadowed', { left: 0, top: 0, width: 10, height: 10 }, {
          effects: {
            dropShadow: [{ enabled: true, blendMode: 'linear burn' }],
          },
        } as Partial<PsdLayer>),
      ],
    };
    const made = imported(psd);
    expect(made.skipped).toContain('blend modes of layer styles (as Normal)');
    expect(JSON.stringify(made.steps)).not.toContain('linear-burn');
  });
});

describe('psdExportPlan', () => {
  /** A tone adjustment, a text layer and a hidden shape layer at 40 % multiply. */
  function stack(): PhotoDocument {
    const toned = settle(
      EMPTY,
      insertStep(EMPTY, { toolId: 'layer:tone', index: 0, others: [] }) ?? {
        steps: [],
        selection: EMPTY.selection,
      },
    );
    const withText = add(toned, 'layer:text', { name: 'Title' });
    const shaped = add(withText, 'layer:shape', { name: 'Box' });
    const board = shaped.steps.at(-2);
    if (!board?.groupId) throw new Error('no board');
    return {
      ...shaped,
      steps: shaped.steps.map((step) =>
        step.id === board.id
          ? {
              ...step,
              values: { ...step.values, opacity: 40, blend: 'multiply' },
            }
          : step,
      ),
      groups: {
        ...shaped.groups,
        [board.groupId]: { ...shaped.groups[board.groupId], enabled: false },
      },
    };
  }

  it('keeps what stays inside what is under it clipped, in a folder of the file', () => {
    const base = add(EMPTY, 'layer:shape', { name: 'Base' });
    const [holder] = base.steps;
    const over = add(base, 'layer:shape', { name: 'Over' });
    const top = over.steps.at(-2);
    if (!holder.groupId || !top?.groupId) throw new Error('no board');
    const both = {
      id: 'both',
      name: 'Both',
      enabled: true,
      board: true as const,
    };
    const photo: PhotoDocument = {
      ...over,
      steps: [
        { ...holder, id: 'both-own', groupId: 'both' },
        ...over.steps.map((step) =>
          step === top
            ? { ...step, values: { ...step.values, styleInside: true } }
            : step,
        ),
      ],
      groups: {
        both,
        ...Object.fromEntries(
          Object.entries(over.groups).map(([id, group]) => [
            id,
            { ...group, parent: 'both' },
          ]),
        ),
      },
    };
    const folder = psdExportPlan(photo).layers.find(
      ({ name }) => name === 'Both',
    );
    expect(
      folder?.children?.map(({ name, clipping }) => [name, !!clipping]),
    ).toEqual([
      ['Base', false],
      ['Over', true],
    ]);
  });

  it('draws the picture under the layers, then each layer alone', () => {
    const photo = stack();
    const plan = psdExportPlan(photo);
    expect(plan.layers.map(({ name, hidden }) => [name, hidden])).toEqual([
      ['Background', false],
      ['Highlights & shadows', false],
      ['Title', false],
      ['Box', true],
    ]);
    const [background, tone, title, box] = plan.layers;
    expect(background.plan).toEqual({ under: [], draw: [], clear: false });
    // An adjustment is the picture up to it.
    expect(tone.plan).toMatchObject({ draw: [], clear: false });
    expect(tone.plan.under).toHaveLength(1);
    // A layer drawn alone on a clear picture, over what is under it.
    expect(title.plan.clear).toBe(true);
    expect(title.plan.under).toHaveLength(1);
    expect(title.plan.draw.map((job) => job.layers[0]?.kind)).toEqual([
      'board',
      'text',
    ]);
    // How it mixes goes in the file, not in its pixels.
    expect(box).toMatchObject({ opacity: 40, blend: 'multiply' });
    expect(box.plan.draw[0].layers[0].props).toMatchObject({
      opacity: 100,
      blend: 'source-over',
    });
    expect(box.plan.draw[0].enabled).toBe(true);
    expect(plan.composite.under).toHaveLength(photo.steps.length);
  });

  it('writes an adjustment the file can say as its adjustment layer', () => {
    // An adjustment layer at 50 % luminosity, one clipped to it (an
    // adjustment has no pixels to clip by: it shows where the other works,
    // here everywhere), then Posterize alone.
    const psd: PsdFile = {
      width: 100,
      height: 100,
      children: [
        {
          name: 'Levels 1',
          opacity: 0.5,
          blendMode: 'luminosity',
          adjustment: {
            type: 'levels',
            channels: [
              {
                shadowInput: 10,
                highlightInput: 245,
                shadowOutput: 0,
                highlightOutput: 255,
                midtoneInput: 1.5,
              },
            ],
          },
        },
        { name: 'Clipped', clipping: true, adjustment: { type: 'invert' } },
      ],
    };
    const opened = settle(
      EMPTY,
      importPsdLayers(EMPTY, imported(psd), 'poster') ?? {
        steps: [],
        selection: EMPTY.selection,
      },
    );
    const photo = settle(
      opened,
      insertStep(opened, {
        toolId: 'layer:posterize',
        index: opened.steps.length,
        others: [],
      }) ?? { steps: opened.steps, selection: opened.selection },
    );
    const plan = psdExportPlan(photo);
    expect(plan.layers.map((layer) => layer.name)).toEqual([
      'Background',
      'Levels 1',
      'Clipped',
      'Posterize',
    ]);
    const [, levels, clipped, posterize] = plan.layers;
    expect(levels).toMatchObject({
      opacity: 50,
      blend: 'luminosity',
      adjustment: {
        type: 'levels',
        channels: [
          { shadowInput: 10, highlightInput: 245, midtoneInput: 1.5 },
          {},
          {},
          {},
        ],
      },
    });
    expect(clipped.adjustment).toEqual({ type: 'invert' });
    expect(posterize.adjustment).toEqual({ type: 'posterize', levels: 4 });
  });

  it('writes a plain shape as Photoshop’s shape layer, which opens as the same', () => {
    const shaped = add(EMPTY, 'layer:shape', {
      name: 'Badge',
      values: {
        shape: 'rect',
        placement: { x: 0.1, y: 0.2, width: 0.5, height: 0.6, rotation: 0 },
        fill: '#ff0000',
        strokeWidth: 4,
        stroke: '#0000ff',
        strokeAlign: 'inside',
        join: 'miter',
        cap: 'butt',
        dash: 'dashed',
      },
    });
    const bent = add(shaped, 'layer:shape', {
      name: 'Bent',
      values: { shape: 'ellipse', warp: 'arc' },
    });
    const plan = psdExportPlan(bent);
    const [badge, warped] = plan.layers.slice(1);
    expect(warped.shape).toBeUndefined();
    const step = badge.shape;
    if (!step) throw new Error('no shape');
    const shape = shapeToPsd(step, { width: 100, height: 100 }, drawnPatterns);
    expect(
      shape?.vectorMask?.paths[0].knots.map((k) => k.points.slice(2, 4)),
    ).toEqual([
      [10, 20],
      [60, 20],
      [60, 80],
      [10, 80],
    ]);
    const bytes = writePsdUint8Array({
      width: 100,
      height: 100,
      children: [
        {
          name: 'Badge',
          left: 10,
          top: 20,
          right: 60,
          bottom: 80,
          imageData: pixels(50, 60),
          ...shape,
        },
      ],
    } as never);
    const read = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as unknown as PsdFile;
    const made = imported(read);
    expect(made.skipped).toEqual([]);
    const path = made.steps.find((each) => each.toolId === 'layer:path');
    expect(path?.values).toMatchObject({
      fillStyle: 'solid',
      fill: '#ff0000',
      strokeWidth: 4,
      stroke: '#0000ff',
      strokeAlign: 'inside',
      join: 'miter',
      cap: 'butt',
      dash: 'custom',
      dash1: 12,
      gap1: 8,
    });
  });

  it('writes a moved layer as a smart object holding it unmoved, at its corners', () => {
    const titled = add(EMPTY, 'layer:text', { name: 'Title' });
    const placement = {
      x: 0.2,
      y: 0.1,
      width: 0.5,
      height: 0.4,
      rotation: 30,
    };
    const moved = (values: Record<string, unknown>): PhotoDocument => ({
      ...titled,
      steps: titled.steps.map((step) =>
        step.toolId === BOARD_TOOL
          ? { ...step, values: { ...step.values, placement, ...values } }
          : step,
      ),
    });
    const [, layer] = psdExportPlan(moved({})).layers;
    const smart = layer.smart;
    if (!smart) throw new Error('no smart object');
    // The file it holds is what is on the layer, unmoved and plain.
    expect(smart.plan.clear).toBe(true);
    expect(smart.plan.draw[0].layers[0].props.placement).toEqual(
      FULL_PLACEMENT,
    );
    // Its corners are the box's, and read back as a box landing there.
    const frame = { width: 200, height: 100 };
    const corners = smartCorners(smart, frame, {
      x: 0,
      y: 0,
      ...frame,
    });
    const onImage = cornersOnImage(placement, frame).map(
      (n, i) => n * (i % 2 ? frame.height : frame.width),
    );
    corners.forEach((n, i) => {
      expect(n).toBeCloseTo(onImage[i], 6);
    });
    const back = smartPlacement(corners, frame);
    if (!back) throw new Error('no placement');
    cornersOnImage(back, frame).forEach((n, i) => {
      expect(n * (i % 2 ? frame.height : frame.width)).toBeCloseTo(
        onImage[i],
        3,
      );
    });
    // Only the part its box shows: a crop inside the source.
    const part = { x: 0.5, y: 0, width: 0.5, height: 1 };
    const [, cropped] = psdExportPlan(moved({ source: part })).layers;
    if (!cropped.smart) throw new Error('no smart object');
    expect(
      smartCrop(cropped.smart, frame, { x: 10, y: 10, width: 180, height: 80 }),
    ).toEqual({ x: 100, y: 10, width: 90, height: 80 });
    // A mask or a warp stays pixels.
    for (const values of [
      { mask: 'ellipse' },
      { placement: { ...placement, warp: identityWarp() } },
    ]) {
      expect(psdExportPlan(moved(values)).layers[1].smart).toBeUndefined();
    }
  });

  it('leaves out an adjustment that is hidden', () => {
    const photo = stack();
    const hidden = {
      ...photo,
      steps: photo.steps.map((step, index) =>
        index === 0 ? { ...step, enabled: false } : step,
      ),
    };
    expect(psdExportPlan(hidden).layers.map((layer) => layer.name)).toEqual([
      'Background',
      'Title',
      'Box',
    ]);
  });
});

describe('smart objects', () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const smart = (
    corners: number[],
    more: Partial<NonNullable<PsdLayer['placedLayer']>> = {},
  ): PsdLayer =>
    pixelLayer(
      'Logo',
      { left: 40, top: 20, width: 120, height: 60 },
      { placedLayer: { id: 'logo', transform: corners, ...more } },
    );
  const file = (layer: PsdLayer, data: Uint8Array | null = PNG) => ({
    width: 200,
    height: 100,
    children: [layer],
    linkedFiles: [{ id: 'logo', name: 'logo.png', data: data ?? undefined }],
  });

  it('comes in as a layer transformed to its corners, its picture on it whole', () => {
    const psd = file(smart([50, 20, 150, 20, 150, 80, 50, 80]));
    const smartPicture = psdPixels(psd).find(
      (picture) => picture.kind === 'smart',
    );
    expect(smartPicture).toMatchObject({
      key: '0:smart',
      smart: { type: 'image/png' },
    });
    const { steps, skipped } = imported(psd);
    expect(skipped).toEqual([]);
    expect(steps.map((step) => step.toolId)).toEqual([BOARD_TOOL, BITMAP_TOOL]);
    const placement = steps[0].values.placement as Record<string, number>;
    expect(placement.x).toBeCloseTo(0.25);
    expect(placement.y).toBeCloseTo(0.2);
    expect(placement.width).toBeCloseTo(0.5);
    expect(placement.height).toBeCloseTo(0.6);
    expect(placement).not.toHaveProperty('corners');
    expect(steps[1].values).toMatchObject({
      asset: 'asset-0:smart',
      placement: { x: 0, y: 0, width: 1, height: 1 },
    });
  });

  it('keeps a distort as the box’s corners', () => {
    const { steps } = imported(
      file(
        smart([50, 20, 150, 20, 150, 80, 50, 80], {
          nonAffineTransform: [60, 20, 140, 20, 150, 80, 50, 80],
        }),
      ),
    );
    const placement = steps[0].values.placement as { corners?: number[] };
    expect(placement.corners).toHaveLength(8);
  });

  it('keeps a warp as the box’s warp: a named one, or the custom mesh’s surface', () => {
    const arc = imported(
      file(
        smart([50, 20, 150, 20, 150, 80, 50, 80], {
          warp: { style: 'arc', value: 50 },
        }),
      ),
    );
    expect(arc.skipped).toEqual([]);
    const bent = arc.steps[0].values.placement as {
      warp?: { points: number[] };
    };
    expect(bent.warp?.points.length).toBe(50);
    // A custom mesh, its middle row pulled down by 30 px of 60.
    const grid = Array.from({ length: 16 }, (_, k) => ({
      x: ((k % 4) / 3) * 100,
      y: (Math.floor(k / 4) / 3) * 60 + (k === 5 || k === 6 ? 30 : 0),
    }));
    const custom = imported(
      file(
        smart([50, 20, 150, 20, 150, 80, 50, 80], {
          warp: {
            style: 'custom',
            uOrder: 4,
            vOrder: 4,
            bounds: {
              top: { units: 'Pixels', value: 0 },
              left: { units: 'Pixels', value: 0 },
              bottom: { units: 'Pixels', value: 60 },
              right: { units: 'Pixels', value: 100 },
            },
            customEnvelopeWarp: { meshPoints: grid },
          },
        }),
      ),
    );
    expect(custom.skipped).toEqual([]);
    const placement = custom.steps[0].values.placement as {
      warp?: { columns: number; points: number[] };
    };
    expect(placement.warp?.columns).toBe(5);
    // The corners stay; the middle bulges down.
    const middle = placement.warp?.points.slice(24, 26) ?? [];
    expect(middle[1]).toBeGreaterThan(0.6);
  });

  it('keeps smart filters as filter layers over the placed picture', () => {
    const GUID = '20953ddb-9391-11ec-b4f1-c15674f50bc4';
    const each = (type: string, filter: object, more: object = {}) => ({
      type,
      name: type,
      opacity: 1,
      blendMode: 'normal',
      enabled: true,
      hasOptions: true,
      foregroundColor: { r: 0, g: 0, b: 0 },
      backgroundColor: { r: 255, g: 255, b: 255 },
      filter,
      ...more,
    });
    // Written and read back by ag-psd, so these are its shapes.
    const bytes = writePsdUint8Array({
      width: 200,
      height: 100,
      children: [
        {
          ...smart([50, 20, 150, 20, 150, 80, 50, 80]),
          placedLayer: {
            id: GUID,
            type: 'raster',
            transform: [50, 20, 150, 20, 150, 80, 50, 80],
            width: 100,
            height: 60,
            filter: {
              enabled: true,
              validAtPosition: true,
              maskEnabled: false,
              maskLinked: true,
              maskExtendWithWhite: true,
              list: [
                each('gaussian blur', {
                  radius: { units: 'Pixels', value: 5 },
                }),
                each(
                  'unsharp mask',
                  {
                    // ag-psd's share: 120%.
                    amount: 1.2,
                    radius: { units: 'Pixels', value: 2 },
                    threshold: 3,
                  },
                  { opacity: 0.5, blendMode: 'multiply', enabled: false },
                ),
              ],
            },
          },
        },
      ],
      linkedFiles: [{ id: GUID, name: 'logo.png', data: PNG }],
    } as Parameters<typeof writePsdUint8Array>[0]);
    const psd = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as unknown as PsdFile;
    const { steps, skipped } = imported(psd);
    expect(skipped).toEqual([]);
    expect(steps.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      BOARD_TOOL,
      BITMAP_TOOL,
      'layer:blur',
      'layer:sharpen',
    ]);
    const [outer, inner, picture, blur, sharpen] = steps;
    // The layer placed in it, the filters over that on the outer layer.
    expect(outer.values.placement).toEqual(FULL_PLACEMENT);
    expect(inner.values.placement).toMatchObject({ x: 0.25, width: 0.5 });
    expect(picture.groupId).toBe(inner.groupId);
    expect(blur.groupId).toBe(outer.groupId);
    // 5 px of a 100 px short side.
    expect(blur.values).toMatchObject({ method: 'gaussian', radius: 5 });
    expect(sharpen.values).toMatchObject({
      amount: 120,
      radius: 2,
      threshold: 3,
      opacity: 50,
      blend: 'multiply',
    });
    expect(sharpen.enabled).toBe(false);
  });

  it('writes a placed layer under filter layers back as a smart object with smart filters', () => {
    const GUID = '20953ddb-9391-11ec-b4f1-c15674f50bc4';
    const options = {
      hasOptions: true,
      foregroundColor: { r: 0, g: 0, b: 0 },
      backgroundColor: { r: 255, g: 255, b: 255 },
    };
    const list = [
      {
        type: 'gaussian blur',
        name: 'Gaussian Blur',
        opacity: 1,
        blendMode: 'normal',
        enabled: true,
        filter: { radius: { units: 'Pixels', value: 5 } },
        ...options,
      },
      {
        type: 'unsharp mask',
        name: 'Unsharp Mask',
        opacity: 0.5,
        blendMode: 'multiply',
        enabled: false,
        filter: {
          amount: 1.2,
          radius: { units: 'Pixels', value: 2 },
          threshold: 3,
        },
        ...options,
      },
    ];
    const read = (filter: unknown) =>
      readPsd(
        writePsdUint8Array({
          width: 200,
          height: 100,
          children: [
            {
              ...smart([50, 20, 150, 20, 150, 80, 50, 80]),
              placedLayer: {
                id: GUID,
                type: 'raster',
                transform: [50, 20, 150, 20, 150, 80, 50, 80],
                width: 100,
                height: 60,
                filter,
              },
            },
          ],
          linkedFiles: [{ id: GUID, name: 'logo.png', data: PNG }],
        } as Parameters<typeof writePsdUint8Array>[0]),
        { useImageData: true, skipThumbnail: true },
      ) as unknown as PsdFile;
    const first = imported(
      read({
        enabled: true,
        validAtPosition: true,
        maskEnabled: false,
        maskLinked: true,
        maskExtendWithWhite: true,
        list,
      }),
    );
    const photo: PhotoDocument = {
      ...EMPTY,
      steps: first.steps,
      groups: first.groups,
    };
    const [, layer] = psdExportPlan(photo).layers;
    const filters = layer.smart?.filters;
    if (!filters) throw new Error('no smart filters');
    expect(filters.map((step) => step.toolId)).toEqual([
      'layer:blur',
      'layer:sharpen',
    ]);
    // Said as the file's, they read back as the same layers.
    const said = smartFiltersToPsd(filters, { width: 200, height: 100 });
    expect(said?.list).toMatchObject([
      { type: 'gaussian blur', filter: { radius: { value: 5 } } },
      {
        type: 'unsharp mask',
        opacity: 0.5,
        blendMode: 'multiply',
        enabled: false,
        filter: { amount: 1.2, threshold: 3 },
      },
    ]);
    const again = imported(read(said));
    expect(again.skipped).toEqual([]);
    expect(again.steps.map((step) => [step.toolId, step.values])).toEqual(
      first.steps.map((step) => [step.toolId, step.values]),
    );
    // A filter Photoshop can't say, or a mask on one, stays one layer of pixels.
    for (const change of [
      { method: 'lens' },
      { mask: 'ellipse' },
      { blend: 'hue-shift' },
    ]) {
      const changed: PhotoDocument = {
        ...photo,
        steps: photo.steps.map((step) =>
          step.toolId === 'layer:blur'
            ? { ...step, values: { ...step.values, ...change } }
            : step,
        ),
      };
      expect(psdExportPlan(changed).layers[1].smart).toBeUndefined();
    }
  });

  it('comes in as its pixels when warped, filtered, linked from outside or vector', () => {
    const cases: [PsdFile, string][] = [
      [
        file(
          smart([50, 20, 150, 20, 150, 80, 50, 80], {
            warp: {
              style: 'custom',
              uOrder: 4,
              vOrder: 4,
              customEnvelopeWarp: {
                meshPoints: new Array(32).fill({ x: 0, y: 0 }),
              },
            },
          }),
        ),
        'warped smart objects (as pixels)',
      ],
      [
        file(
          smart([50, 20, 150, 20, 150, 80, 50, 80], {
            filter: { enabled: true, list: [{ type: 'liquify' }] },
          }),
        ),
        'smart filters this app doesn’t have (as pixels)',
      ],
      [
        file(smart([50, 20, 150, 20, 150, 80, 50, 80]), null),
        'smart objects linked to files outside (as pixels)',
      ],
      [
        file(
          smart([50, 20, 150, 20, 150, 80, 50, 80]),
          new TextEncoder().encode('%PDF-1.6'),
        ),
        'smart objects holding vector art (as pixels)',
      ],
    ];
    for (const [psd, said] of cases) {
      const { steps, skipped } = imported(psd);
      expect(skipped).toEqual([said]);
      expect(steps.map((step) => step.toolId)).toEqual([
        BOARD_TOOL,
        BITMAP_TOOL,
      ]);
      expect(steps[1].values.asset).toBe('asset-0');
    }
  });

  it('reads ag-psd’s own smart objects', () => {
    const GUID = '20953ddb-9391-11ec-b4f1-c15674f50bc4';
    const bytes = writePsdUint8Array({
      width: 200,
      height: 100,
      children: [
        {
          ...smart([50, 20, 150, 20, 150, 80, 50, 80]),
          placedLayer: {
            id: GUID,
            type: 'raster',
            transform: [50, 20, 150, 20, 150, 80, 50, 80],
            width: 100,
            height: 60,
          },
        },
      ],
      linkedFiles: [{ id: GUID, name: 'logo.png', data: PNG }],
    } as Parameters<typeof writePsdUint8Array>[0]);
    const psd = readPsd(bytes, {
      useImageData: true,
      skipThumbnail: true,
    }) as unknown as PsdFile;
    const { steps } = imported(psd);
    expect(steps[1].values.asset).toBe('asset-0:smart');
  });
});
