import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  decodePngFloat,
  decodeTiffFloat,
  type Golden,
  type GoldenApart,
  goldenApart,
  goldenOf,
} from '@photo/engine/testing';
import { pixelPng } from '@photo/test-assets';
import type { Page } from '@playwright/test';
import { expect, test } from '../fixtures';
import {
  addLayer,
  box,
  call,
  exported,
  openImage,
  setValues,
  start,
} from './agent';
import {
  DRAWN_OTHERWISE,
  gate,
  gpuTimeout,
  OLD_IS_WRONG,
  SCENES_OLD_IS_WRONG,
  startWithModels,
} from './gpu-gates';

/*
 * G3 after the 8-bit engine (docs/high-bit-pipeline.md §4, §5 P7): its
 * results frozen as goldens (`goldens/g3/*.json`, `golden.ts`'s
 * fingerprint: cell means, the bytes at points spread evenly and at the
 * edges), and the GPU engine held to them within a level, as
 * gpu-parity.spec.ts holds it to the live 8-bit engine:
 * - `layers.json`: every layer kind at full size and as a preview, on the
 *   bench's picture with the bench's settings, but those the 8-bit engine
 *   gets wrong (`OLD_IS_WRONG`: their exact float result is their
 *   reference, in gpu-parity.spec.ts);
 * - `drawing.json`: the drawing cases, but those it draws otherwise
 *   (`DRAWN_OTHERWISE`);
 * - `scenes.json`: boards, masks, clipping, knockout, Blend If and layer
 *   styles built as an agent builds them and saved at 16 bits, through the
 *   whole pipeline (whichever engine it runs): today the 8-bit engine
 *   against itself, after P7 the GPU one against it; but those whose golden
 *   is wrong (`SCENES_OLD_IS_WRONG`), held to their steps worked out
 *   exactly instead (`scene-exact`).
 * Recorded once, while the 8-bit engine runs, on the Mac's GPU:
 *   pnpm test:e2e:g3-record  (G3_RECORD=1, the engine-gpu project)
 * then the files are committed. A golden whose settings or bench picture
 * changed no longer applies (`stale`), and says so. Only some kinds'
 * cases are recorded again, the rest of the file kept as it is, with
 * G3_RECORD_KINDS=shape,text (the layers and drawing sets; not the scenes).
 * Only some layer or drawing cases, by name, with
 * G3_RECORD_CASES='text repeated|text at half|…' and why in G3_RECORD_WHY
 * (a font the system drew otherwise): their lines alone change, and their
 * file says which, when and why.
 */

// The models' files are about 490 MB.
test.use({ diskProfile: true });

const RECORD = process.env.G3_RECORD === '1';
/** Only these kinds' cases recorded again (none: every case). */
const RECORD_KINDS = (process.env.G3_RECORD_KINDS ?? '')
  .split(',')
  .filter(Boolean);
/** Only these layer and drawing cases recorded again, by name (none: every case); a name may hold a comma. */
const RECORD_CASES = (process.env.G3_RECORD_CASES ?? '')
  .split('|')
  .filter(Boolean);
const RECORD_WHY = process.env.G3_RECORD_WHY ?? '';
const DIR = join(__dirname, 'goldens', 'g3');
/** As gpu-parity.spec.ts compares them. */
const LAYER_SIZE = { width: 1536, height: 1024 };
const DRAWING_SIZE = { width: 512, height: 384 };

type Entry = {
  name: string;
  kind?: string;
  recorded?: number;
  error?: string;
  passthrough?: true;
  golden?: Golden;
};

type Check = {
  name: string;
  ported: boolean;
  max?: number;
  cells?: number;
  over?: number;
  size?: string;
  error?: string;
  untested?: string;
  stale?: string;
  worst?: GoldenApart['worst'];
};

type File<T> = { about: Record<string, unknown>; cases: T[] };

/**
 * Writes a set's goldens, a case a line. With `RECORD_KINDS`, those kinds'
 * cases replace theirs in the file, the rest kept, and the file says when
 * they were recorded again.
 */
async function write<T extends { kind?: string }>(
  browser: string,
  name: string,
  recorded: T[],
) {
  mkdirSync(DIR, { recursive: true });
  const now = {
    engine: '8-bit',
    commit: execFileSync('git', ['rev-parse', 'HEAD']).toString().trim(),
    browser,
    project: test.info().project.name,
  };
  let cases = recorded;
  let about: Record<string, unknown> = now;
  if (RECORD_KINDS.length) {
    const before = read<T>(name);
    // In the file's order: each recorded kind where its cases were.
    cases = [];
    let placed = false;
    for (const each of before.cases) {
      if (each.kind && RECORD_KINDS.includes(each.kind)) {
        if (!placed) cases.push(...recorded);
        placed = true;
      } else cases.push(each);
    }
    if (!placed) cases.push(...recorded);
    const again = (before.about.recordedAgain ?? {}) as Record<string, unknown>;
    for (const kind of RECORD_KINDS) again[kind] = now;
    about = { ...before.about, recordedAgain: again };
  }
  writeFile(name, { about, cases });
}

/** The file of a set: what it is, then a case a line. */
function writeFile<T>(name: string, { about, cases }: File<T>) {
  const lines = cases.map((each) => JSON.stringify(each)).join(',\n');
  writeFileSync(
    join(DIR, `${name}.json`),
    `{\n"about": ${JSON.stringify(about)},\n"cases": [\n${lines}\n]\n}\n`,
  );
}

/** A set's goldens, as recorded. */
function read<T>(name: string): File<T> {
  const file = join(DIR, `${name}.json`);
  if (!existsSync(file)) {
    throw new Error(
      `No G3 goldens at ${file}: record them while the 8-bit engine runs (pnpm test:e2e:g3-record) and commit them.`,
    );
  }
  return JSON.parse(readFileSync(file, 'utf8')) as File<T>;
}

/** The cases of a set's file named in `RECORD_CASES`. One no file has is an error. */
function namedIn(name: 'layers' | 'drawing'): Entry[] {
  if (!RECORD_WHY) throw new Error('Say why in G3_RECORD_WHY.');
  if (RECORD_KINDS.length) {
    throw new Error('G3_RECORD_CASES or G3_RECORD_KINDS, not both.');
  }
  const all = [...read<Entry>('layers').cases, ...read<Entry>('drawing').cases];
  for (const wanted of RECORD_CASES) {
    if (!all.some((each) => each.name === wanted)) {
      throw new Error(`No layer or drawing case "${wanted}".`);
    }
  }
  return read<Entry>(name).cases.filter((each) =>
    RECORD_CASES.includes(each.name),
  );
}

const kindsOf = (cases: Entry[]) => [
  ...new Set(cases.map((each) => each.kind ?? '')),
];

/** Replaces the cases named (`namedIn`) in a set's file, each in its line, and says so. */
function rewrite(
  name: 'layers' | 'drawing',
  recorded: Entry[],
  browser: string,
) {
  const { about, cases } = read<Entry>(name);
  const again = { ...(about.recordedAgain as object) } as Record<
    string,
    unknown
  >;
  for (const { name: wanted } of namedIn(name)) {
    const at = cases.findIndex((each) => each.name === wanted);
    const made = recorded.find((each) => each.name === wanted);
    if (!made?.golden) throw new Error(`"${wanted}" made no golden.`);
    cases[at] = made;
    again[wanted] = {
      engine: '8-bit',
      commit: execFileSync('git', ['rev-parse', 'HEAD']).toString().trim(),
      browser,
      project: test.info().project.name,
      date: new Date().toISOString().slice(0, 10),
      why: RECORD_WHY,
    };
  }
  writeFile(name, { about: { ...about, recordedAgain: again }, cases });
}

/** Each case held to its golden within a level, at the kept pixels and in the cells. */
function expectWithin(checks: Check[]) {
  for (const check of checks) {
    if (!check.ported) continue;
    const { name } = check;
    expect
      .soft(check.stale, `${name}: the golden no longer applies`)
      .toBeUndefined();
    if (check.stale) continue;
    expect.soft(check.error, name).toBeUndefined();
    expect.soft(check.untested, name).toBeUndefined();
    expect.soft(check.size, name).toBeUndefined();
    expect.soft(check.max, name).toBeLessThanOrEqual(1);
    expect.soft(check.cells, `${name} cells`).toBeLessThanOrEqual(1);
  }
}

test.describe('recording', () => {
  test.skip(!RECORD, 'Only with G3_RECORD=1, while the 8-bit engine runs.');

  test('the 8-bit engine’s layers, frozen (G3)', async ({ page, browser }) => {
    const named = RECORD_CASES.length ? namedIn('layers') : null;
    test.skip(named?.length === 0, 'Only drawing cases are named.');
    gpuTimeout(900_000);
    // The cases recorded by name run no model.
    if (named) await start(page);
    else await startWithModels(page);
    // The kinds of the cases named, made whole, then picked by name.
    const kinds = named ? kindsOf(named) : RECORD_KINDS;
    const made = await gate<Entry[]>(page, 'golden-record', {
      set: 'layers',
      skip: Object.keys(OLD_IS_WRONG),
      ...LAYER_SIZE,
      ...(kinds.length ? { kinds } : {}),
    });
    const cases = named
      ? made.filter((each) => RECORD_CASES.includes(each.name))
      : made;
    if (named) rewrite('layers', cases, browser.version());
    else await write(browser.version(), 'layers', cases);
    // Every golden is one the live comparison passes now (G3), where the
    // layer has a GPU renderer.
    for (const each of cases) {
      if (each.recorded !== undefined) {
        expect.soft(each.recorded, each.name).toBeLessThanOrEqual(1);
      }
    }
  });

  test('the 8-bit engine’s drawing cases, frozen (G3)', async ({
    page,
    browser,
  }) => {
    const named = RECORD_CASES.length ? namedIn('drawing') : null;
    test.skip(named?.length === 0, 'Only layer cases are named.');
    gpuTimeout(300_000);
    await start(page);
    const kinds = named ? kindsOf(named) : RECORD_KINDS;
    const made = await gate<Entry[]>(page, 'golden-record', {
      set: 'drawing',
      skip: Object.keys(DRAWN_OTHERWISE),
      ...DRAWING_SIZE,
      ...(kinds.length ? { kinds } : {}),
    });
    const cases = named
      ? made.filter((each) => RECORD_CASES.includes(each.name))
      : made;
    if (named) rewrite('drawing', cases, browser.version());
    else await write(browser.version(), 'drawing', cases);
    for (const each of cases) {
      if (each.recorded !== undefined) {
        expect.soft(each.recorded, each.name).toBeLessThanOrEqual(1);
      }
    }
  });

  test('the 8-bit pipeline’s scenes, frozen (G3)', async ({
    page,
    browser,
  }) => {
    test.skip(
      RECORD_KINDS.length + RECORD_CASES.length > 0,
      'Scenes are not kinds: all or none.',
    );
    gpuTimeout(300_000);
    await start(page);
    const cases: Entry[] = [];
    for (const [name, picture] of Object.entries(await scenes(page))) {
      cases.push({
        name,
        golden: goldenOf(picture.bytes, picture.width, picture.height),
      });
    }
    await write(browser.version(), 'scenes', cases);
  });
});

test.describe('checking', () => {
  test.skip(RECORD, 'Recording.');

  test('the GPU engine matches the frozen 8-bit layers (G3)', async ({
    page,
  }) => {
    gpuTimeout(600_000);
    await startWithModels(page);
    const { cases } = read<Entry & Record<string, unknown>>('layers');
    const checks = await gate<Check[]>(page, 'golden-check', {
      entries: cases,
    });
    console.log(
      JSON.stringify(
        checks
          .filter((check) => check.ported)
          .map((check) => [
            check.name,
            check.max,
            check.cells,
            check.error ?? check.stale,
          ]),
      ),
    );
    expect(checks.filter((check) => check.ported).length).toBeGreaterThan(0);
    expectWithin(checks);
    // Every layer has a golden, or an exact reference of its own: one made
    // after the 8-bit engine went has no 8-bit result to be held to.
    const frozen = new Set(cases.map((each) => each.kind));
    const kinds = await page.evaluate(() =>
      (
        window as unknown as { __photoE2E: { layerKinds(): string[] } }
      ).__photoE2E.layerKinds(),
    );
    for (const kind of kinds) {
      if (OLD_IS_WRONG[kind]) continue;
      expect
        .soft(frozen.has(kind), `${kind} has no golden and no exact reference`)
        .toBe(true);
    }
  });

  test('the GPU engine draws the frozen 8-bit drawing cases (G3)', async ({
    page,
  }) => {
    gpuTimeout(300_000);
    await start(page);
    const { cases } = read<Entry>('drawing');
    const checks = await gate<Check[]>(page, 'golden-check', {
      entries: cases,
    });
    console.log(
      JSON.stringify(
        checks.map((check) => [check.name, check.max, check.cells]),
      ),
    );
    expect(checks.filter((check) => check.ported).length).toBeGreaterThan(10);
    expectWithin(checks);
  });

  test('the pipeline draws the frozen scenes: boards, masks, clipping, knockout, Blend If, styles (G3)', async ({
    page,
  }) => {
    gpuTimeout(300_000);
    await start(page);
    const { cases } = read<Entry>('scenes');
    const made = await scenes(page);
    expect(Object.keys(made).sort()).toEqual(
      cases.map((each) => each.name).sort(),
    );
    const checks: Check[] = cases.map((each) => {
      const picture = made[each.name];
      if (!each.golden)
        return { name: each.name, ported: true, error: 'No golden.' };
      return {
        name: each.name,
        ported: true,
        ...goldenApart(each.golden, {
          data: picture.floats,
          width: picture.width,
          height: picture.height,
        }),
      };
    });
    // Where a scene is more than a level off its golden, to work out its
    // exact value there.
    for (const check of checks) {
      if ((check.max ?? 0) <= 1) continue;
      test.info().annotations.push({
        type: 'golden apart',
        description: JSON.stringify([check.name, check.max, check.worst]),
      });
    }
    console.log(
      JSON.stringify(
        checks.map((check) => [check.name, check.max, check.cells]),
      ),
    );
    // Those whose golden is wrong: the pipeline against their steps worked
    // out exactly, as its parts are held to theirs.
    for (const [name, why] of Object.entries(SCENES_OLD_IS_WRONG)) {
      expect(made[name], `${name} is a scene`).toBeDefined();
      const { apart } = await gate<{ apart: number }>(page, 'scene-exact', {
        photoId: made[name].photoId,
      });
      test.info().annotations.push({
        type: 'exact',
        description: `${name}: ${apart} levels from exact (the 8-bit engine ${why})`,
      });
      expect
        .soft(apart, `${name} against its exact result`)
        .toBeLessThanOrEqual(255 / 4096);
    }
    expectWithin(checks.filter((check) => !SCENES_OLD_IS_WRONG[check.name]));
  });
});

/** The scenes' photo: a sky, a hard edge and grain, made in code (the same everywhere). */
const scenePhoto = () => ({
  name: 'scene.png',
  mimeType: 'image/png',
  buffer: pixelPng(384, 256, (x, y) => {
    const grain = ((x * 7919 + y * 104729) % 9) - 4;
    const sky = Math.round((y / 256) * 160);
    const edge = x > 250 ? 40 : 200;
    return [
      Math.min(255, Math.max(0, edge + grain)),
      Math.min(255, Math.max(0, 60 + sky + grain)),
      Math.min(255, Math.max(0, 230 - sky + grain)),
    ] as const;
  }),
});

type Build = (page: Page, photoId: string) => Promise<void>;

const shape = (
  page: Page,
  photoId: string,
  values: Record<string, unknown>,
  layerId: string | null = null,
) =>
  addLayer(page, 'layer:shape', values, layerId, photoId) as Promise<{
    layerId: string;
    stepId: string;
  }>;

/** The scenes, each built on its own photo as an agent builds it. */
const SCENES: Record<string, Build> = {
  'a board at 70 % multiply': async (page, photoId) => {
    const { layerId } = await shape(page, photoId, {
      shape: 'ellipse',
      fill: '#e04030',
      placement: box(0.1, 0.15, 0.5, 0.6),
    });
    await shape(
      page,
      photoId,
      { fill: '#3060ff', placement: box(0.4, 0.3, 0.45, 0.5) },
      layerId,
    );
    await setValues(
      page,
      layerId,
      { opacity: 70, blend: 'multiply' },
      null,
      photoId,
    );
  },
  'an adjustment inside a board, boards nested': async (page, photoId) => {
    const outer = (await addLayer(page, 'layer:board', null, null, photoId))
      .layerId as string;
    await shape(
      page,
      photoId,
      { fill: '#20a060', placement: box(0.05, 0.1, 0.6, 0.7) },
      outer,
    );
    await addLayer(page, 'layer:exposure', { exposure: 1.2 }, outer, photoId);
    const inner = (await addLayer(page, 'layer:board', null, outer, photoId))
      .layerId as string;
    await shape(
      page,
      photoId,
      { shape: 'ellipse', fill: '#f0c040', placement: box(0.3, 0.3, 0.5, 0.5) },
      inner,
    );
    await setValues(
      page,
      inner,
      { opacity: 80, blend: 'screen' },
      null,
      photoId,
    );
  },
  'masks: a soft ellipse and a linear gradient': async (page, photoId) => {
    await addLayer(
      page,
      'layer:exposure',
      {
        exposure: 1.5,
        mask: 'ellipse',
        maskArea: box(0.2, 0.15, 0.5, 0.6),
        maskFeather: 12,
      },
      null,
      photoId,
    );
    await addLayer(
      page,
      'layer:hue',
      {
        saturation: -70,
        mask: 'linear',
        maskLine: { x1: 0.1, y1: 0.2, x2: 0.8, y2: 0.9 },
      },
      null,
      photoId,
    );
  },
  'clipping by shape and by brightness': async (page, photoId) => {
    const ellipse = await shape(page, photoId, {
      shape: 'ellipse',
      fill: '#ffffff',
      placement: box(0.1, 0.1, 0.45, 0.8),
    });
    const ramp = await shape(page, photoId, {
      fillStyle: 'gradient',
      fill: '#ff2050',
      fillEnd: '#2040ff',
      fillAngle: 30,
      placement: box(0, 0, 1, 1),
    });
    await call(page, 'clip', {
      photoId,
      ids: [ramp.layerId],
      by: ellipse.layerId,
      hide: false,
      brightness: false,
    });
    const dark = await shape(page, photoId, {
      fillStyle: 'gradient',
      fill: '#000000',
      fillEnd: '#ffffff',
      fillAngle: 0,
      placement: box(0.5, 0, 0.5, 1),
    });
    const tint = await shape(page, photoId, {
      fill: '#30e0a0',
      placement: box(0.5, 0, 0.5, 1),
    });
    await call(page, 'clip', {
      photoId,
      ids: [tint.layerId],
      by: dark.layerId,
      hide: true,
      brightness: true,
    });
  },
  'knockout, shallow and deep': async (page, photoId) => {
    const whole = box(0, 0, 1, 1);
    await shape(page, photoId, { placement: whole, fill: '#00c040' });
    const { layerId: outer } = await shape(page, photoId, {
      placement: box(0, 0, 1, 0.6),
      fill: '#2030d0',
    });
    const shallow = (await addLayer(page, 'layer:board', null, outer, photoId))
      .layerId as string;
    await shape(
      page,
      photoId,
      { placement: box(0.1, 0.1, 0.3, 0.6), fill: '#ff0000' },
      shallow,
    );
    await setValues(
      page,
      shallow,
      { styleKnockout: 'shallow', styleFill: 0 },
      null,
      photoId,
    );
    const deep = (await addLayer(page, 'layer:board', null, outer, photoId))
      .layerId as string;
    await shape(
      page,
      photoId,
      {
        shape: 'ellipse',
        placement: box(0.55, 0.1, 0.35, 0.7),
        fill: '#ff0000',
      },
      deep,
    );
    await setValues(
      page,
      deep,
      { styleKnockout: 'deep', styleFill: 0, opacity: 60 },
      null,
      photoId,
    );
  },
  'Blend If, faded': async (page, photoId) => {
    await shape(page, photoId, {
      placement: box(0, 0, 0.5, 1),
      fill: '#202020',
    });
    const { layerId } = await shape(page, photoId, {
      placement: box(0, 0.35, 1, 0.3),
      fill: '#ff3010',
    });
    await setValues(
      page,
      layerId,
      {
        styleBlendIf: true,
        styleBlendIfUnderWhiteFade: 60,
        styleBlendIfUnderWhite: 180,
        styleBlendIfSelfBlack: 20,
      },
      null,
      photoId,
    );
  },
  'a layer style: stroke, soft shadow, glow, bevel': async (page, photoId) => {
    const { layerId } = await shape(page, photoId, {
      shape: 'star',
      fill: '#4080ff',
      placement: box(0.3, 0.2, 0.4, 0.6),
    });
    await setValues(
      page,
      layerId,
      {
        styleStroke: true,
        styleStrokeColor: '#ffe000',
        styleStrokeWidth: 1.5,
        styleShadow: true,
        styleShadowOpacity: 80,
        styleShadowAngle: 120,
        styleShadowDistance: 3,
        styleShadowSize: 4,
        styleGlow: true,
        styleGlowColor: '#ff40a0',
        styleGlowOpacity: 70,
        styleGlowSize: 3,
        styleBevel: true,
        styleBevelSize: 2,
      },
      null,
      photoId,
    );
  },
};

type Made = {
  photoId: string;
  width: number;
  height: number;
  floats: Float32Array;
  bytes: Uint8Array;
};

/** Each scene built on its own photo and saved at 16 bits, read back with our decoders. */
async function scenes(page: Page): Promise<Record<string, Made>> {
  const out: Record<string, Made> = {};
  for (const [name, build] of Object.entries(SCENES)) {
    const photoId = await openImage(page, scenePhoto());
    await build(page, photoId);
    const file = await exported(page, { photoId, bits: 16 });
    const bytes = new Uint8Array(file.bytes);
    const picture =
      file.mimeType === 'image/tiff'
        ? await decodeTiffFloat(bytes)
        : await decodePngFloat(bytes);
    expect(picture.bits, name).toBe(16);
    out[name] = {
      photoId,
      width: picture.width,
      height: picture.height,
      floats: picture.data,
      // What 8 bits held: each 16-bit level is a byte × 257 until P7.
      bytes: Uint8Array.from(picture.data, (v) =>
        Math.round(Math.min(1, Math.max(0, v)) * 255),
      ),
    };
  }
  return out;
}
