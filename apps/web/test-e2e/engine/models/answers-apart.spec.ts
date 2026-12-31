import type { Page } from '@playwright/test';
import { initializeCanvas, writePsdUint8Array } from 'ag-psd';
import {
  expect,
  pixelPng,
  stubAgPsd,
  type TestFile,
  test,
} from '../../fixtures';
import { addByTyping, steps } from '../../screens/add-sheet';
import {
  addLayer,
  box,
  call,
  colorsAt,
  exported,
  launchFile,
  near,
  setValues,
  standInLaunchQueue,
  start,
  unzip,
} from '../agent';
import { keptText, openFromDisk, putOnDisk } from '../files/on-disk';
import { scene, startWithEveryModel } from './every-model';
import {
  answersSaved,
  drawn,
  failing,
  idle,
  pictureOn,
  reopened,
  savedProject,
  zipped,
} from './kept';

/*
 * What is kept of the models holds while what each looked at is as it was,
 * and no longer (S-36): on another device, whose decoder is a hair off and
 * which has no model; as what a model never looks at is changed; and only
 * what has to be asked again is.
 */

test.use({ diskProfile: true });
test.describe.configure({ timeout: 60_000 });

const SIZE = [1200, 800] as const;
const LARGE = [2600, 1300] as const;

const area = (shape: Record<string, unknown>) => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

/** The other photo placed on a layer of its own, as it is now. */
const photoOn: typeof pictureOn = async (page, photoId, from, placement) => {
  const values = { photos: [from], placement };
  const { stepId, layerId } = await addLayer(
    page,
    'layer:image',
    values,
    null,
    photoId,
  );
  return { stepId: stepId as string, layerId: layerId as string };
};

/** A tone under the sky's mask, and over it a picture (`placed` so) with a change to it, cut out by what the layer draws. */
async function withCutLayer(
  page: Page,
  photoId: string,
  other: string,
  placed: typeof pictureOn,
) {
  const { stepId: sky } = await addLayer(
    page,
    'layer:adjust',
    { exposure: -15, mask: 'area', maskSelection: area({ kind: 'sky' }) },
    null,
    photoId,
  );
  const { stepId: image, layerId } = await placed(
    page,
    photoId,
    other,
    box(0.05, 0.05, 0.5, 0.5),
  );
  const { stepId: tone } = await addLayer(
    page,
    'layer:adjust',
    { exposure: 10 },
    layerId as string,
    photoId,
  );
  await call(page, 'select_area', {
    photoId,
    kind: 'subject',
    how: 'replace',
    layerId,
    mask: layerId,
    follows: true,
    xy: null,
    tolerance: null,
    contiguous: null,
    range: null,
    colors: null,
    strokes: null,
    channel: null,
    people: null,
  });
  return { sky, image, tone, layer: layerId } as Record<string, string>;
}

/** The project's pictures as another decoder reads them: every byte one level off. */
function readElsewhere(project: TestFile, sizes: Record<string, TestFile>) {
  const files = unzip(project.buffer).map(({ name, bytes }) => ({
    name,
    bytes: sizes[name]?.buffer ?? bytes,
  }));
  const named = files.map(({ name }) => name);
  for (const name of Object.keys(sizes)) expect(named).toContain(name);
  return { ...project, buffer: zipped(files) };
}

const answersIn = (project: TestFile) =>
  unzip(project.buffer)
    .filter(({ name }) => name.startsWith('answers/'))
    .map(({ name, bytes }) => [name, bytes.toString('base64')] as const)
    .sort(([a], [b]) => a.localeCompare(b));

/** Nothing is kept of what this window made. */
const forgetWorks = (page: Page) =>
  page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    // Not there when nothing was kept yet.
    await root.removeEntry('works', { recursive: true }).catch(() => {});
  });

test('there, values that ask of the photo before it is drawn find what was answered too', async ({
  page,
}) => {
  await standInLaunchQueue(page);
  const model = await startWithEveryModel(page);
  await drawn(page, model, SIZE, async (page) => {
    await addLayer(page, 'layer:upscale', { factor: '2' });
    await addLayer(page, 'layer:adjust', { exposure: 14, mask: 'subject' });
    // Another scene from here on: how far things are is asked of all that is under it, drawn for that.
    await addLayer(page, 'layer:inpaint', {
      fill: 'model',
      mask: 'brush',
      maskStrokes: [
        { points: [0.1, 0.2, 0.2, 0.2], size: 6, color: '#000000' },
      ],
    });
    // Picked as it is saved, its values beside it.
    await addLayer(page, 'layer:blur', { method: 'depth', radius: 0.6 });
  });
  const project = await savedProject(page);
  await forgetWorks(page);
  await model.without();
  const runs = model.all();
  await launchFile(
    page,
    readElsewhere(project, {
      'source.png': scene(...SIZE, 'scene.png', 1),
    }),
  );
  await idle(page);
  expect(await failing(page, null)).toEqual([]);
  expect(model.all()).toBe(runs);
  expect(model.asked).toEqual([]);
});

test('a project opens on a device whose decoder is a hair off, with no model and no network, as it was made', async ({
  page,
}) => {
  await standInLaunchQueue(page);
  const model = await startWithEveryModel(page);
  const made: Record<string, string> = {};
  await drawn(
    page,
    model,
    SIZE,
    async (page, photoId, other) => {
      // The picture placed on it is one with a change of its own.
      await addLayer(page, 'layer:adjust', { exposure: 12 }, null, other);
      Object.assign(made, await withCutLayer(page, photoId, other, photoOn));
    },
    { other: true },
  );
  const project = await savedProject(page);
  expect(answersIn(project)).toHaveLength(2);

  // Nothing of this window's, and no model: the file alone.
  await forgetWorks(page);
  await model.without();
  const runs = model.all();
  const elsewhere = readElsewhere(project, {
    'source.png': scene(...SIZE, 'scene.png', 1),
    'photos/1.png': scene(900, 600, 'other.png', 1),
  });
  await launchFile(page, elsewhere);
  await idle(page);
  /** Every layer drawn, with no model asked of anyone. */
  const asItWas = async () => {
    await idle(page);
    expect(await failing(page, null)).toEqual([]);
    expect(model.all()).toBe(runs);
    expect(model.asked).toEqual([]);
  };
  await asItWas();
  const [sky, ground, gone] = await colorsAt(page, [
    [0.9, 0.1],
    [0.9, 0.9],
    // On the layer, past the red ball: cut out, the photo under it shows.
    [0.1, 0.52],
  ]);
  expect(sky[2]).toBeGreaterThan(sky[0]);
  expect(near(gone, ground, 40)).toBe(false);

  // What a model never looks at: the sky's light, both masks' edges, the layer's opacity.
  await setValues(page, made.sky, { exposure: -40, saturation: 30 });
  await setValues(page, made.sky, { maskFeather: 3 });
  await setValues(page, made.layer, null, { 'layer.maskFeather': 2 });
  await setValues(page, made.layer, null, { 'layer.opacity': 80 });
  await asItWas();
  // An agent's proposal, looked at before it is taken.
  await call(
    page,
    'set_values',
    {
      photoId: null,
      stepId: made.sky,
      values: { exposure: 30 },
      props: null,
    },
    'propose',
  );
  await call(
    page,
    'render_photo',
    { photoId: null, longestSide: 512, region: null },
    'propose',
  );
  await asItWas();
  // Kept again as they came, to the byte.
  expect(answersIn(await savedProject(page))).toEqual(answersIn(project));
});

test('only what looked at something that changed is asked again, and what nothing uses is kept no more', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const made: Record<string, string> = {};
  const { photoId } = await drawn(page, model, SIZE, async (page) => {
    const add = async (name: string, kind: string, values: object) => {
      const { stepId } = await addLayer(page, kind, { ...values });
      made[name] = stepId as string;
    };
    await add('erase', 'layer:inpaint', {
      fill: 'model',
      mask: 'ellipse',
      maskArea: box(0.1, 0.15, 0.1, 0.1),
      maskFeather: 0,
    });
    await add('sky', 'layer:adjust', {
      exposure: -10,
      mask: 'area',
      maskSelection: area({ kind: 'sky' }),
    });
    await add('depth', 'layer:adjust', {
      exposure: 10,
      mask: 'area',
      maskSelection: area({ kind: 'depth', near: 0, far: 40, feather: 10 }),
    });
  });
  const first = await answersSaved(page, photoId, 3);
  await reopened(page);
  /** How many more runs of each model there are after `change`. */
  const after = async (change: () => Promise<unknown>) => {
    const before = { ...model.runs };
    await change();
    await idle(page);
    expect(await failing(page, null)).toEqual([]);
    return Object.fromEntries(
      Object.entries(model.runs)
        .map(([name, count]) => [name, count - (before[name] ?? 0)] as const)
        .filter(([, more]) => more),
    );
  };
  // Nothing of what a model was asked, or looked at.
  expect(
    await after(async () => {
      await setValues(page, made.depth, { saturation: 40 });
      await setValues(page, made.depth, {
        maskFeather: 4,
        maskInvert: true,
        maskSelection: area({ kind: 'depth', near: 20, far: 70, feather: 5 }),
      });
    }),
  ).toEqual({});
  // The sky under the depth's step: the depth looks at it again, on a preview or not.
  expect(
    Object.keys(await after(() => setValues(page, made.sky, { exposure: 5 }))),
  ).toEqual(['depth']);
  // Undone, it is found again.
  expect(
    await after(() => call(page, 'undo', { photoId: null, redo: false })),
  ).toEqual({});
  // Somewhere else to erase: that, and what is over it.
  const other = { maskArea: box(0.3, 0.3, 0.1, 0.1) };
  expect(
    Object.keys(await after(() => setValues(page, made.erase, other))).sort(),
  ).toEqual(['depth', 'erase', 'sky']);
  // Cropped, what looks at all of the photo: round the place erased it is as
  // it was. What the photo used before goes from its work.
  expect(
    Object.keys(
      await after(() =>
        addLayer(page, 'layer:crop', { area: box(0, 0, 0.9, 1) }),
      ),
    ).sort(),
  ).toEqual(['depth', 'sky']);
  await expect
    .poll(async () => {
      const now = Object.keys(await answersSaved(page, photoId, 3));
      return now.length === 3 && !now.some((key) => key in first);
    })
    .toBe(true);
  const project = await savedProject(page);
  expect(answersIn(project).map(([name]) => name.slice(8))).toEqual(
    Object.keys(await answersSaved(page, photoId, 3)).sort((a, b) =>
      a.localeCompare(b),
    ),
  );
});

test('a layer cut out by what it draws, opened again: moved, changed on or moved whole, it alone is asked, and the mask fits where it is', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const made: Record<string, string> = {};
  const { photoId } = await drawn(
    page,
    model,
    LARGE,
    async (page, photoId, other) =>
      Object.assign(made, await withCutLayer(page, photoId, other, pictureOn)),
    { other: true },
  );
  await answersSaved(page, photoId, 4);
  await reopened(page);
  const again = async (change: () => Promise<unknown>) => {
    const { subject = 0, ...others } = model.runs;
    await change();
    await idle(page);
    expect(await failing(page, photoId)).toEqual([]);
    const { subject: now = 0, ...rest } = model.runs;
    expect(rest).toEqual(others);
    return now - subject;
  };
  /** The red ball of the placed picture, and its ground, at its place on the photo. */
  const ballAt = async (x: number, y: number) => {
    const at = ([dx, dy]: [number, number]): [number, number] => [
      x + dx * 0.5,
      y + dy * 0.5,
    ];
    return colorsAt(page, [at([0.62, 0.55]), at([0.9, 0.8])], photoId);
  };
  const isCut = ([ball, ground]: number[][]) =>
    ball[0] > ball[2] + 60 && ground[2] > ground[0];
  expect(isCut(await ballAt(0.05, 0.05))).toBe(true);
  expect(
    await again(() =>
      setValues(
        page,
        made.image,
        { placement: box(0.45, 0.02, 0.5, 0.5) },
        null,
        photoId,
      ),
    ),
  ).toBeGreaterThan(0);
  expect(isCut(await ballAt(0.45, 0.02))).toBe(true);
  expect(
    await again(() =>
      setValues(page, made.tone, { exposure: 25 }, null, photoId),
    ),
  ).toBeGreaterThan(0);
  expect(isCut(await ballAt(0.45, 0.02))).toBe(true);
  // The layer as one, back across.
  expect(
    await again(() =>
      setValues(
        page,
        made.layer,
        null,
        { 'layer.placement': box(-0.4, 0, 1, 1) },
        photoId,
      ),
    ),
  ).toBeGreaterThan(0);
  expect(isCut(await ballAt(0.05, 0.02))).toBe(true);
});

/** Green with a red square, its middle that far across. */
const squareAt = (across: number) => (x: number, y: number) =>
  Math.abs(x - across * 600) < 60 && Math.abs(y - 200) < 60
    ? ([220, 30, 30] as const)
    : ([40, 150, 60] as const);

const png = (name: string, at: Parameters<typeof pixelPng>[2]): TestFile => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(600, 400, at),
});

// Node has no canvas: ag-psd is given its pixels.
initializeCanvas(() => {
  throw new Error('No canvas here');
});

const layeredFile = (at: ReturnType<typeof squareAt>): TestFile => ({
  name: 'poster.psd',
  mimeType: 'image/vnd.adobe.photoshop',
  buffer: Buffer.from(
    writePsdUint8Array({
      width: 600,
      height: 400,
      children: [
        {
          name: 'Back',
          left: 0,
          top: 0,
          right: 600,
          bottom: 400,
          imageData: {
            width: 600,
            height: 400,
            data: new Uint8ClampedArray(
              Array.from({ length: 600 * 400 }, (_, i) => [
                ...at(i % 600, Math.floor(i / 600)),
                255,
              ]).flat(),
            ),
          },
        },
      ],
    }),
  ),
});

/** Work on what a layer reads from a file of the person's: the file, and opening it. */
const READ: Record<
  string,
  {
    file: (at: ReturnType<typeof squareAt>) => TestFile;
    open: (page: Page, file: TestFile) => Promise<string>;
  }
> = {
  'a Photoshop file': { file: layeredFile, open: openFromDisk },
  'a picture on the photo': {
    file: (at) => png('over.png', at),
    async open(page, file) {
      const plain = png('plain.png', () => [120, 120, 130]);
      const photoId = await openFromDisk(page, plain);
      await idle(page);
      // Under it, what never sees it.
      await addLayer(page, 'layer:adjust', {
        exposure: 5,
        mask: 'area',
        maskSelection: area({ kind: 'depth', near: 0, far: 40, feather: 10 }),
      });
      await putOnDisk(page, file);
      await addByTyping(page, 'from your files');
      const over = async () =>
        (await steps(page)).find(({ toolId }) => toolId === 'layer:bitmap');
      await expect.poll(over).toBeTruthy();
      const all = { placement: box(0, 0, 1, 1) };
      await setValues(page, (await over())?.stepId as string, all);
      return photoId;
    },
  },
};

for (const [said, { file, open }] of Object.entries(READ)) {
  test(`${said} saved anew: opened again, the subject is looked for in it as it is now`, async ({
    page,
  }) => {
    await stubAgPsd(page);
    const model = await startWithEveryModel(page);
    const photoId = await open(page, file(squareAt(0.4)));
    await idle(page);
    await addLayer(page, 'layer:adjust', { saturation: -100, mask: 'subject' });
    await idle(page);
    /** Whether it is without color at each of the two places. */
    const grayAt = async () =>
      (
        await colorsAt(page, [
          [0.4, 0.5],
          [0.6, 0.5],
        ])
      ).map((color) => Math.max(...color) - Math.min(...color) < 12);
    expect(await grayAt()).toEqual([true, false]);
    await answersSaved(page, photoId, 1);
    const { subject, ...others } = model.runs;
    await reopened(page);
    expect(await grayAt()).toEqual([true, false]);
    expect(model.runs).toEqual({ subject, ...others });

    await putOnDisk(page, file(squareAt(0.6)));
    await reopened(page);
    expect(await failing(page, photoId)).toEqual([]);
    expect(await grayAt()).toEqual([false, true]);
    const { subject: now, ...rest } = model.runs;
    expect(now).toBeGreaterThan(subject);
    expect(rest).toEqual(others);
  });
}

test('a copy of the work, and a snapshot gone back to, ask no model', async ({
  page,
}) => {
  const model = await startWithEveryModel(page);
  const { photoId, bytes } = await drawn(page, model, SIZE, async (page) => {
    await addLayer(page, 'layer:adjust', {
      exposure: -10,
      mask: 'area',
      maskSelection: area({ kind: 'sky' }),
    });
    await addLayer(page, 'layer:cutout', { background: 'blur', blur: 20 });
  });
  const { snapshotId } = await call(page, 'snapshots', {
    photoId,
    action: 'take',
    snapshotId: null,
    name: 'Whole',
  });
  await addLayer(page, 'layer:crop', { area: box(0, 0, 0.9, 1) });
  await idle(page);
  await answersSaved(page, photoId, 2);
  await reopened(page);
  const runs = { ...model.runs };
  await call(page, 'snapshots', {
    photoId,
    action: 'restore',
    snapshotId,
    name: null,
  });
  await idle(page);
  expect(Buffer.compare((await exported(page)).bytes, bytes)).toBe(0);
  expect(model.runs).toEqual(runs);

  await expect
    .poll(() => keptText(page, photoId, 'document.json'))
    .not.toContain('layer:crop');
  await answersSaved(page, photoId, 2);
  await start(page);
  const { workId } = await call(page, 'virtual_copy', { id: photoId });
  await call(page, 'open_recent', { workId });
  await idle(page);
  expect(Buffer.compare((await exported(page)).bytes, bytes)).toBe(0);
  expect(model.runs).toEqual(runs);
});
