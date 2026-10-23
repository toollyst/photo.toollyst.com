import { type KeptFile, keptItem } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import { callTool, expect, stubFaceModel, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  colorsAt,
  decode,
  near,
  newCanvas,
  setValues,
  start,
  textOf,
} from './agent';
import { standInObjectModel } from './object-model';
import { standInSubjectModel } from './subject-model';

/*
 * Lightroom's AI masks (and Photoshop's Select Sky): the sky, people and
 * their parts, the thing in a box, a range of depth, found by models on
 * the device, as selections and as parts of a layer's live mask. The
 * models are stand-ins whose answers are known, kept on the device as a
 * past download left them, so nothing downloads; the exported pixels are
 * checked.
 */

const WHITE = [255, 255, 255];
const RED = [255, 0, 0];
const GREEN = [0, 255, 0];
const BLUE = [0, 0, 255];

/**
 * Puts model files where the editor keeps models (OPFS), as a past
 * download left them: zeros the right size, the model's id at the start
 * for the stand-in runtime. (As the fixtures' own, for these items.)
 */
async function keepModels(page: Page, files: KeptFile[]) {
  await page.addInitScript((files) => {
    void (async () => {
      for (const { path, bytes, model } of files) {
        let folder = await navigator.storage.getDirectory();
        for (const name of path.slice(0, -1)) {
          folder = await folder.getDirectoryHandle(name, { create: true });
        }
        const file = await folder.getFileHandle(path[path.length - 1], {
          create: true,
        });
        const writable = await file.createWritable();
        await writable.truncate(bytes);
        await writable.write({
          type: 'write',
          position: 0,
          data: new TextEncoder().encode(model),
        });
        await writable.close();
      }
    })();
  }, files);
}

/**
 * A stand-in for ONNX Runtime Web with the sky, depth and object models:
 * the sky is the top half; depth is nearer down the picture (its bottom
 * the nearest); the object is the ellipse inside the box asked about (the
 * best of three masks; the other two cover everything). The object model's
 * graphs must be given their weights (external data) and labels as int64.
 */
async function standInMaskModels(page: Page) {
  await page
    .context()
    .route('https://cdn.jsdelivr.net/npm/onnxruntime-web@*/**', (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: `
export const env = { wasm: {} };
export class Tensor {
  constructor(type, data, dims) { Object.assign(this, { type, data, dims }); }
}
const sky = (feeds) => {
  const [, , h, w] = feeds['input.1'].dims;
  const data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(i / w) < h / 2 ? 1 : 0;
  return { 1959: { data, dims: [1, 1, h, w] } };
};
const depth = ({ pixel_values }) => {
  const [, , h, w] = pixel_values.dims;
  const data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = Math.floor(i / w) / h;
  return { predicted_depth: { data, dims: [1, h, w] } };
};
const one = () => ({ data: new Float32Array(1), dims: [1, 1, 1, 1] });
const encoder = ({ pixel_values }) => {
  if (pixel_values.dims[2] !== 1024) throw new Error('not 1024');
  return { 'image_embeddings.0': one(), 'image_embeddings.1': one(), 'image_embeddings.2': one() };
};
const decoder = (feeds) => {
  if (!(feeds.input_labels.data instanceof BigInt64Array)) throw new Error('labels not int64');
  const [x1, y1, x2, y2] = feeds.input_boxes.data;
  const S = 256;
  const cx = ((x1 + x2) / 2 / 1024) * S;
  const cy = ((y1 + y2) / 2 / 1024) * S;
  const rx = ((x2 - x1) / 2 / 1024) * S;
  const ry = ((y2 - y1) / 2 / 1024) * S;
  const data = new Float32Array(3 * S * S).fill(10);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const inside = ((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1;
      data[S * S + y * S + x] = inside ? 10 : -10;
    }
  }
  return {
    iou_scores: { data: Float32Array.from([0.1, 0.9, 0.2]), dims: [1, 1, 3] },
    pred_masks: { data, dims: [1, 1, 3, S, S] },
  };
};
const MODELS = {
  'skyseg-u2net-320-1': { inputNames: ['input.1'], outputNames: ['1959'], run: sky },
  'depth-anything-v2-small-f32-1': { inputNames: ['pixel_values'], outputNames: ['predicted_depth'], run: depth },
  'sam2.1-hiera-tiny-f32-1#0': {
    inputNames: ['pixel_values'],
    outputNames: ['image_embeddings.0', 'image_embeddings.1', 'image_embeddings.2'],
    run: encoder,
    weights: 'vision_encoder.onnx_data',
  },
  'sam2.1-hiera-tiny-f32-1#2': {
    inputNames: ['input_points', 'input_labels', 'input_boxes', 'image_embeddings.0', 'image_embeddings.1', 'image_embeddings.2'],
    outputNames: ['iou_scores', 'pred_masks', 'object_score_logits'],
    run: decoder,
    weights: 'prompt_encoder_mask_decoder.onnx_data',
  },
};
export const InferenceSession = {
  async create(model, options) {
    const id = new TextDecoder().decode(model.subarray(0, 64)).replace(/\\0[\\s\\S]*$/, '');
    const found = MODELS[id];
    if (!found) throw new Error('no model');
    if (found.weights) {
      const [data] = options.externalData ?? [];
      if (data?.path !== found.weights || !data.data.length) throw new Error('no weights');
    }
    return { ...found, run: async (feeds) => found.run(feeds) };
  },
};`,
      }),
    );
}

/** select_area with only what is given. */
const select = (page: Page, args: Record<string, unknown>) =>
  call(page, 'select_area', {
    photoId: null,
    how: 'replace',
    xy: null,
    tolerance: null,
    contiguous: null,
    layerId: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    mask: null,
    people: null,
    ...args,
  });

/** Fills the selection with a color, on a layer of its own. */
const fill = (page: Page, color: string) =>
  call(page, 'selection', {
    photoId: null,
    action: 'fill',
    ids: null,
    amount: null,
    color,
    refine: null,
  });

test('Select Sky selects the sky the model finds, as a selection and in a live mask', async ({
  page,
}) => {
  await standInMaskModels(page);
  await keepModels(page, keptItem('sky'));
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  const selected = await select(page, { kind: 'sky' });
  expect(textOf(selected)).toContain('sky');
  await fill(page, '#ff0000');
  const [top, bottom] = await colorsAt(page, [
    [0.5, 0.2],
    [0.5, 0.8],
  ]);
  expect(near(top, RED, 12)).toBe(true);
  expect(near(bottom, WHITE, 12)).toBe(true);

  // As a part of a darkening's live mask: worked out on the picture under it.
  const { stepId } = await addLayer(page, 'layer:adjust', { exposure: -100 });
  await select(page, { kind: 'sky', mask: stepId });
  const [dark, kept] = await colorsAt(page, [
    [0.5, 0.2],
    [0.5, 0.8],
  ]);
  expect(dark[0]).toBeLessThan(200);
  expect(near(kept, WHITE, 12)).toBe(true);
});

test('Sky Replacement puts another photo’s sky where the model finds the sky, and lights the rest by it', async ({
  page,
}) => {
  await standInMaskModels(page);
  await keepModels(page, keptItem('sky'));
  await start(page);
  const photoId = await newCanvas(page, 200, 100, '#808080');
  const sky = await newCanvas(page, 200, 100, '#0000ff');
  const made = await call(page, 'replace_sky', {
    photoId,
    sky,
    settings: { lighting: 100 },
  });
  expect(made).toMatchObject({ groupId: expect.any(String) });
  const [top, bottom] = await colorsAt(
    page,
    [
      [0.5, 0.2],
      [0.5, 0.8],
    ],
    photoId,
  );
  expect(near(top, BLUE, 12)).toBe(true);
  // The ground takes the sky's color, where the sky is not.
  expect(bottom[2] - bottom[0]).toBeGreaterThan(20);
  expect(bottom[0]).toBeLessThan(200);
});

test('Sky Replacement takes the old sky’s color off the soft edge of the rest', async ({
  page,
}) => {
  await standInMaskModels(page);
  await keepModels(page, keptItem('sky'));
  await start(page);
  const sky = await newCanvas(page, 200, 100, '#0000ff');
  /** White over green: the old sky still in the green a little below the middle, where the sky mask's edge is soft. */
  const replaced = async (edge: number) => {
    const photoId = await newCanvas(page, 200, 100, '#ffffff');
    await addLayer(
      page,
      'layer:fill',
      {
        color: '#008000',
        mask: 'linear',
        maskLine: { x1: 0.5, y1: 0.56, x2: 0.5, y2: 0.5 },
      },
      null,
      photoId,
    );
    await call(page, 'replace_sky', {
      photoId,
      sky,
      settings: { fade: 10, edge, color: 0, lighting: 0 },
    });
    return colorsAt(
      page,
      [
        [0.5, 0.1],
        [0.5, 0.52],
        [0.5, 0.95],
      ],
      photoId,
    );
  };
  const [, dirty] = await replaced(0);
  const [top, clean, ground] = await replaced(100);
  expect(near(top, BLUE, 12)).toBe(true);
  // The white is gone from the edge, the green taking its place …
  expect(clean[0]).toBeLessThan(dirty[0] - 15);
  expect(clean[1] - clean[0]).toBeGreaterThan(dirty[1] - dirty[0] + 10);
  // … and the rest, inside, is as it was.
  expect(near(ground, [0, 128, 0], 12)).toBe(true);
});

test('Depth Range selects from the nearest part to a depth, fading past it', async ({
  page,
}) => {
  await standInMaskModels(page);
  await keepModels(page, keptItem('depth'));
  await start(page);
  await newCanvas(page, 200, 100, '#ffffff');
  // The nearest 40%: the bottom of the stand-in's picture.
  await select(page, { kind: 'depth', xy: [0, 40], tolerance: 0 });
  await fill(page, '#ff0000');
  const [near_, middle, far] = await colorsAt(page, [
    [0.5, 0.9],
    [0.5, 0.5],
    [0.5, 0.1],
  ]);
  expect(near(near_, RED, 12)).toBe(true);
  expect(near(middle, WHITE, 12)).toBe(true);
  expect(near(far, WHITE, 12)).toBe(true);
});

test('Lens Blur by depth keeps the focal depth sharp and blurs the far', async ({
  page,
}) => {
  await standInMaskModels(page);
  await keepModels(page, keptItem('depth'));
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  // A black and white checkerboard: a 20 px repeat of 10 px squares.
  await addLayer(page, 'layer:pattern', { pattern: 'checker', size: 10 });
  // The stand-in's bottom is the nearest: kept sharp, the top blurred.
  await addLayer(page, 'layer:blur', {
    method: 'depth',
    radius: 5,
    focalDepth: 0,
    depthRange: 10,
    depthFade: 20,
  });
  const contrast = async (y: number) => {
    const [a, b] = await colorsAt(page, [
      [0.47, y],
      [0.53, y],
    ]);
    return Math.abs(a[0] - b[0]);
  };
  expect(await contrast(0.95)).toBeGreaterThan(200);
  expect(await contrast(0.05)).toBeLessThan(60);
});

test('Select Objects selects the thing in a box, or brushed over, inside the box', async ({
  page,
}) => {
  await standInMaskModels(page);
  await keepModels(page, keptItem('objects'));
  await start(page);
  await newCanvas(page, 200, 200, '#ffffff');
  await select(page, { kind: 'object', xy: [0.1, 0.1, 0.4, 0.4] });
  await fill(page, '#ff0000');
  // Brushed over, without a box: the box round the stroke.
  await select(page, {
    kind: 'object',
    strokes: [{ points: [0.65, 0.65, 0.85, 0.85], size: 10, erase: null }],
  });
  await fill(page, '#0000ff');
  const [middle, corner, brushed, outside] = await colorsAt(page, [
    [0.3, 0.3],
    [0.12, 0.12],
    [0.75, 0.75],
    [0.3, 0.75],
  ]);
  expect(near(middle, RED, 12)).toBe(true);
  // In the box, not in the thing.
  expect(near(corner, WHITE, 12)).toBe(true);
  expect(near(brushed, BLUE, 12)).toBe(true);
  expect(near(outside, WHITE, 12)).toBe(true);
});

test('Select People numbers the people left to right and selects one, or everyone’s parts', async ({
  page,
}) => {
  const { downloads } = await stubFaceModel(page, [
    { x: 0.3, y: 0.3, size: 0.2 },
    { x: 0.7, y: 0.3, size: 0.2 },
  ]);
  await keepModels(page, keptItem('people'));
  await start(page);
  await newCanvas(page, 400, 400, '#ffffff');

  const scene = await call(page, 'get_scene', { photoId: null, people: true });
  expect(scene.people).toEqual([
    expect.objectContaining({ person: 1 }),
    expect.objectContaining({ person: 2 }),
  ]);
  const [left, right] = scene.people as { box: { x: number } }[];
  expect(left.box.x).toBeLessThan(0.3);
  expect(right.box.x).toBeGreaterThan(0.45);

  // The one on the right's clothes.
  await select(page, {
    kind: 'people',
    people: { person: 2, parts: ['clothes'] },
  });
  await fill(page, '#ff0000');
  // Everyone's face skin, not their eyes or lips.
  await select(page, {
    kind: 'people',
    people: { person: null, parts: ['face-skin'] },
  });
  await fill(page, '#00ff00');
  const a = 0.1;
  const [rightClothes, leftClothes, cheek, lips, hair] = await colorsAt(page, [
    [0.7, 0.8],
    [0.3, 0.8],
    [0.3 + 0.6 * a, 0.3 + 0.2 * a],
    [0.3, 0.3 + 0.65 * a],
    [0.3, 0.3 - 1.4 * a],
  ]);
  expect(near(rightClothes, RED, 12)).toBe(true);
  expect(near(leftClothes, WHITE, 12)).toBe(true);
  expect(near(cheek, GREEN, 12)).toBe(true);
  expect(near(lips, WHITE, 12)).toBe(true);
  expect(near(hair, WHITE, 12)).toBe(true);
  expect(downloads.count).toBe(0);
});

test('Select People takes the irises, the whites of the eyes and the teeth from a face', async ({
  page,
}) => {
  // One large face, a = 0.25: its eyes at y 0.3, its mouth at y 0.5625.
  await stubFaceModel(page, [{ x: 0.5, y: 0.4, size: 0.5 }]);
  await keepModels(page, keptItem('people'));
  await start(page);
  await newCanvas(page, 400, 400, '#c08070');
  // Inside the lips: teeth (white) above, a dark mouth below.
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#401818',
    placement: box(0.4, 0.54, 0.2, 0.04),
  });
  await addLayer(page, 'layer:shape', {
    shape: 'rect',
    fill: '#f4f2ec',
    placement: box(0.4, 0.54, 0.2, 0.0225),
  });
  const parts: [string, string][] = [
    ['iris', '#ff0000'],
    ['sclera', '#00ff00'],
    ['teeth', '#0000ff'],
  ];
  for (const [part, color] of parts) {
    await select(page, {
      kind: 'people',
      people: { person: 1, parts: [part] },
    });
    await fill(page, color);
  }
  const [iris, sclera, teeth, mouth, skin] = await colorsAt(page, [
    [0.4, 0.3],
    [0.4 + 0.035, 0.3],
    [0.5, 0.555],
    [0.5, 0.572],
    [0.5, 0.45],
  ]);
  expect(near(iris, RED, 12)).toBe(true);
  expect(near(sclera, GREEN, 12)).toBe(true);
  expect(near(teeth, BLUE, 12)).toBe(true);
  expect(near(mouth, [0x40, 0x18, 0x18], 12)).toBe(true);
  expect(near(skin, [0xc0, 0x80, 0x70], 12)).toBe(true);
});

for (const [width, height] of [
  [1080, 8100],
  [200, 1500],
  [400, 300],
]) {
  test(`an object selected on an image layer masks it to that shape, ${width} × ${height} (RT-22)`, async ({
    page,
  }) => {
    await standInMaskModels(page);
    await keepModels(page, keptItem('objects'));
    await start(page);
    // The picture: green, cropped by a crop layer.
    const picture = await newCanvas(page, 3000, 2000, '#00ff00');
    await addLayer(page, 'layer:crop', {
      area: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
    });
    await newCanvas(page, width, height, '#ffffff');
    const image = await addLayer(page, 'layer:image', {
      photos: [picture],
      fit: 'contain',
      placement: box(0.2, 0.2, 0.6, (0.6 * width) / height),
    });
    const xy = [0.2, 0.2, 0.8, 0.2 + (0.6 * width) / height];
    await select(page, { kind: 'object', xy, layerId: image.stepId });
    await call(page, 'selection', {
      photoId: null,
      action: 'mask',
      ids: [image.stepId],
      amount: null,
      color: null,
      refine: null,
    });
    const dy = (0.6 * width) / height;
    // Down the middle of the ellipse: all green, no stripes.
    const middle = await colorsAt(
      page,
      [0.3, 0.4, 0.5, 0.6, 0.7].map((t): [number, number] => [
        0.5,
        0.2 + dy * t,
      ]),
    );
    for (const color of middle) expect(near(color, GREEN, 12)).toBe(true);
    // Its corner, outside the ellipse, masked away.
    const [corner] = await colorsAt(page, [[0.22, 0.2 + dy * 0.02]]);
    expect(near(corner, WHITE, 12)).toBe(true);
    // And as an agent looks at it, small.
    const looked = await callTool(
      page,
      'render_photo',
      { photoId: null, longestSide: null, region: null, channel: null },
      'ask',
    );
    const [shown] = looked.content as unknown as {
      data: string;
      mimeType: string;
    }[];
    const { pixels } = await decode(
      page,
      { base64: shown.data, mimeType: shown.mimeType },
      [
        ...[0.3, 0.4, 0.5, 0.6, 0.7].map((t): [number, number] => [
          0.5,
          0.2 + dy * t,
        ]),
        [0.22, 0.2 + dy * 0.02],
      ],
    );
    const small = pixels.map((pixel) => pixel.slice(0, 3));
    for (const color of small.slice(0, 5)) {
      expect(near(color, GREEN, 24)).toBe(true);
    }
    expect(near(small[5], WHITE, 24)).toBe(true);
  });
}

test('an object selected on a picture letterboxed in a tall box of a long canvas keeps its rows (RT-22)', async ({
  page,
}) => {
  // The object model answers from what it is shown, at its own size: the
  // red in the box, on a 256 × 256 grid over its square input.
  await standInObjectModel(page);
  await keepModels(page, keptItem('objects'));
  await start(page);
  // The picture: landscape, cropped to 1200 × 800, in twelve bars across
  // its rows, red and blue in turn.
  const picture = await newCanvas(page, 1500, 1000, '#c02020');
  await addLayer(page, 'layer:crop', {
    area: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 },
  });
  for (let bar = 1; bar < 12; bar += 2) {
    await addLayer(page, 'layer:fill', {
      color: '#2040c0',
      mask: 'rect',
      maskArea: { x: 0, y: bar / 12, width: 1, height: 1 / 12 },
      maskFeather: 0,
    });
  }
  // As reported: a 1080 × 8100 canvas, the picture in a tall box (about
  // 395 × 820 px), whole, so it is letterboxed in it.
  const [W, H] = [1080, 8100];
  const place = { x: 0.3176, y: 0.1926, width: 0.3657, height: 0.1012 };
  await newCanvas(page, W, H, '#ffffff');
  const image = await addLayer(page, 'layer:image', {
    photos: [picture],
    fit: 'contain',
    placement: box(place.x, place.y, place.width, place.height),
  });
  const scale = Math.min((place.width * W) / 1200, (place.height * H) / 800);
  const left = place.x * W + (place.width * W - 1200 * scale) / 2;
  const top = place.y * H + (place.height * H - 800 * scale) / 2;
  const bar = (800 * scale) / 12;
  // The middle of every bar, a quarter, half and three quarters across.
  const points = Array.from({ length: 12 }, (_, k) =>
    [0.25, 0.5, 0.75].map((across): [number, number] => [
      (left + across * 1200 * scale) / W,
      (top + (k + 0.5) * bar) / H,
    ]),
  ).flat();
  const isRed = (i: number) => Math.floor(i / 3) % 2 === 0;
  const unmasked = await colorsAt(page, points);
  unmasked.forEach((color, i) => {
    const bar = isRed(i) ? [0xc0, 0x20, 0x20] : [0x20, 0x40, 0xc0];
    expect(near(color, bar, 12)).toBe(true);
  });

  // The object in the layer's box, made its mask.
  await select(page, {
    kind: 'object',
    xy: [place.x, place.y, place.width, place.height],
    layerId: image.stepId,
  });
  await call(page, 'selection', {
    photoId: null,
    action: 'mask',
    ids: [image.stepId],
    amount: null,
    color: null,
    refine: null,
  });
  const masked = await colorsAt(page, points);
  // Pixel by pixel: the red rows as they were with no mask, the blue ones
  // masked away to the canvas under them; no row smeared into the next.
  const wrong = masked.flatMap((color, i) =>
    near(color, isRed(i) ? unmasked[i] : WHITE, 10)
      ? []
      : [{ bar: Math.floor(i / 3), across: i % 3, color, was: unmasked[i] }],
  );
  expect(wrong).toEqual([]);
});

test('an object in an image layer’s live mask is found in what the layer draws, and follows the picture (RT-35)', async ({
  page,
}) => {
  // The object model answers from what it is shown: the red in the box.
  await standInObjectModel(page);
  await keepModels(page, keptItem('objects'));
  await start(page);
  // The picture: red, its right half blue.
  const picture = await newCanvas(page, 200, 200, '#c02020');
  await addLayer(page, 'layer:fill', {
    color: '#2040c0',
    mask: 'rect',
    maskArea: { x: 0.5, y: 0, width: 0.5, height: 1 },
    maskFeather: 0,
  });
  // On a blank white canvas, nothing under it.
  await newCanvas(page, 400, 400, '#ffffff');
  const image = await addLayer(page, 'layer:image', {
    photos: [picture],
    placement: box(0.25, 0.25, 0.5, 0.5),
  });
  /** The middle of the picture's red and blue halves, placed at x, y. */
  const halves = (x: number, y: number): [number, number][] => [
    [x + 0.125, y + 0.25],
    [x + 0.375, y + 0.25],
  ];
  const RED_ = [0xc0, 0x20, 0x20];
  const BLUE_ = [0x20, 0x40, 0xc0];
  const [red, blue] = await colorsAt(page, halves(0.25, 0.25));
  expect(near(red, RED_, 12)).toBe(true);
  expect(near(blue, BLUE_, 12)).toBe(true);

  // Its live mask: the object in a box round it, as Photoshop's Object
  // Selection finds it on the current layer.
  await select(page, {
    kind: 'object',
    xy: [0.2, 0.2, 0.6, 0.6],
    mask: image.stepId,
  });
  const [kept, gone] = await colorsAt(page, halves(0.25, 0.25));
  expect(near(kept, RED_, 12)).toBe(true);
  expect(near(gone, WHITE, 12)).toBe(true);

  // Moved, the mask is found again in what it draws now.
  await setValues(page, image.stepId as string, {
    placement: box(0.3, 0.3, 0.5, 0.5),
  });
  const [movedKept, movedGone] = await colorsAt(page, halves(0.3, 0.3));
  expect(near(movedKept, RED_, 12)).toBe(true);
  expect(near(movedGone, WHITE, 12)).toBe(true);
});

test('the subject of a long canvas keeps its thin rows: the model never sees it squeezed (RT-36)', async ({
  page,
}) => {
  // The subject model answers from what it is shown: the red cells of its
  // square input.
  await standInSubjectModel(page);
  await keepModels(page, keptItem('cutout'));
  await start(page);
  // As reported: a 1080 × 8100 canvas. Across most of its width, a red
  // block, then twelve 8 px rows, red and white in turn.
  const [W, H] = [1080, 8100];
  await newCanvas(page, W, H, '#ffffff');
  const red = (y: number, height: number) =>
    addLayer(page, 'layer:fill', {
      color: '#c02020',
      mask: 'rect',
      maskArea: { x: 0.05, y: y / H, width: 0.9, height: height / H },
      maskFeather: 0,
    });
  await red(3800, 200);
  for (let row = 0; row < 12; row += 2) await red(4000 + row * 8, 8);
  // The middle of every row, a quarter, half and three quarters across.
  const points = Array.from({ length: 12 }, (_, row) =>
    [0.25, 0.5, 0.75].map((x): [number, number] => [
      x,
      (4000 + row * 8 + 4) / H,
    ]),
  ).flat();
  const isRed = (i: number) => Math.floor(i / 3) % 2 === 0;

  // Select Subject, filled blue: the red rows, and only they.
  await select(page, { kind: 'subject' });
  await fill(page, '#0000ff');
  const filled = await colorsAt(page, [[0.5, 3900 / H], ...points]);
  expect(near(filled[0], BLUE, 12)).toBe(true);
  const wrong = filled
    .slice(1)
    .flatMap((color, i) =>
      near(color, isRed(i) ? BLUE : WHITE, 16)
        ? []
        : [{ row: Math.floor(i / 3), across: i % 3, color }],
    );
  expect(wrong).toEqual([]);
});
