// The representative tasks (docs/desktop-strategy.md §1, "재는 법"): what a
// person asks an agent to do, in their words, and a checker that judges the
// result from the document, by numbers, never by asking a model. A checker
// returns what is wrong; nothing means the task was done.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { HttpClient } from '@photo/director-mcp-http/testing';
import type { StandInFace } from '@photo/engine/testing';
import type { Page } from '@playwright/test';

import {
  addElement,
  type Checked,
  checkPhoto,
  exportPhoto,
  facesOf,
  type Item,
  itemsOf,
  listPhotos,
  measure,
  openFile,
} from './app';
import {
  coolScenes,
  grayRamp,
  type Photo,
  portrait,
  SHADOW_EDGE,
  SPOT_SIZE,
  SPOTS,
  scene,
  shadowedScene,
  spottedWall,
} from './photos';

type TaskContext = {
  /** The bench's own MCP session with the app. */
  agent: HttpClient;
  /** The app's window. */
  page: Page;
  /** A folder the agent may open and save files in without a dialog. */
  folder: string;
  /** The photos opened before the run. */
  photos: Photo[];
};

export type Task = {
  id: string;
  title: string;
  prompt(context: TaskContext): string;
  /** Opened with the Start page's picker before the run. */
  photos?: () => Photo[];
  /** Faces the face model finds in any photo (a stand-in, no model runs). */
  faces?: StandInFace[];
  /** Anything else in place before the run. */
  setup?(context: TaskContext): Promise<void>;
  maxTurns?: number;
  timeoutMs?: number;
  /**
   * The most input tokens it may take (what the agent read, cached or not),
   * or it is not done: a change that makes it read more shows here. About
   * 1.5 times the middle of 2026-10-22's three runs (spots: its first, the
   * others met a bug since fixed), so a run's own wobble passes.
   */
  budget: number;
  /** What is wrong with the result; [] when the task was done. */
  check(context: TaskContext): Promise<string[]>;
};

/* ---------- reading the result ---------- */

const norm = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

const TEXT = 'layer:text';
const SHAPES = new Set(['layer:shape', 'layer:path']);

/** The text a text step draws ("Your text" when never set). */
const textOf = (item: Item) =>
  item.toolId === TEXT ? String(item.values.text ?? 'Your text') : null;

/** Every shown item's text on a photo, as one lower-case string per item. */
const textsOf = (items: Item[]) =>
  items
    .filter((item) => !item.hidden)
    .flatMap((item) => {
      const text = textOf(item);
      return text === null ? [] : [norm(text)];
    });

/**
 * Which of the wanted bits of text (patterns) no shown text has. A phrase
 * may be set over several text items (a title of two lines, a word each):
 * then each of its words is in one of them.
 */
const missingTexts = (items: Item[], wanted: (string | RegExp)[]) => {
  const texts = textsOf(items);
  const has = (part: string) => texts.some((text) => text.includes(part));
  return wanted
    .filter((want) =>
      typeof want === 'string'
        ? !has(norm(want)) && !norm(want).split(' ').every(has)
        : !texts.some((text) => want.test(text)),
    )
    .map((want) => `no text with ${String(want)}`);
};

/** Text that can't be read in full: out of its box, cut off, off the canvas. */
const UNREADABLE = ['outside', 'clipped', 'overflow', 'broken-word'];

/**
 * Findings on text that can't be read. A shape run off the edge on
 * purpose is design, not a fault: check names it, the agent judges it.
 */
const layoutProblems = (
  checked: Checked,
  items: Item[],
  issues = UNREADABLE,
) => {
  const texts = new Set(
    items
      .filter((item) => item.toolId === 'layer:text')
      .map((item) => item.stepId),
  );
  return checked.findings
    .filter((finding) => issues.includes(finding.issue))
    .filter((finding) =>
      [finding.id, ...(finding.ids ?? [])].some((id) => id && texts.has(id)),
    )
    .map(
      (finding) =>
        `check: ${finding.issue} ${finding.id ?? finding.ids?.join('+') ?? ''}`,
    );
};

/** The open photo that comes out at this size; null when none does. */
async function photoOfSize(
  agent: HttpClient,
  width: number,
  height: number,
): Promise<{ photoId: string; checked: Checked } | null> {
  for (const photo of await listPhotos(agent)) {
    const checked = await checkPhoto(agent, photo.photoId);
    if (checked.size.width === width && checked.size.height === height) {
      return { photoId: photo.photoId, checked };
    }
  }
  return null;
}

/** The only photo open before the run (opened again from a file, it's the first). */
async function firstPhoto(agent: HttpClient) {
  const [photo] = await listPhotos(agent);
  if (!photo) throw new Error('No photo is open.');
  return photo.photoId;
}

const filesIn = (folder: string, extension: string) =>
  readdirSync(folder).filter((name) => name.toLowerCase().endsWith(extension));

/** The finished photo's mean color in a square at each point (0–1), `size` px wide. */
async function colorsAt(
  agent: HttpClient,
  photoId: string,
  points: { x: number; y: number }[],
  size: number,
): Promise<[number, number, number][]> {
  const read = await agent.callTool('sample', {
    photoId,
    points,
    size,
    region: null,
    upTo: null,
  });
  const { samples } = read.structuredContent as {
    samples: { rgb?: [number, number, number] }[];
  };
  return samples.map((sample) => sample.rgb ?? [0, 0, 0]);
}

const light = ([r, g, b]: [number, number, number]) =>
  0.2126 * r + 0.7152 * g + 0.0722 * b;

const apart = (a: number[], b: number[]) =>
  Math.max(...a.map((value, i) => Math.abs(value - b[i])));

/* ---------- the tasks ---------- */

const POSTER: Task = {
  id: 'poster',
  budget: 80_000,
  title: 'Sale poster on a blank 1080×1350 canvas',
  prompt: () =>
    'Make a sale poster on a new blank 1080×1350 canvas: the title "SUMMER SALE", the subtitle "Up to 50% off everything", and a price badge that reads "$19.99". All text must fit and be easy to read.',
  async check({ agent }) {
    const found = await photoOfSize(agent, 1080, 1350);
    if (!found) return ['no 1080×1350 photo'];
    const { items } = await itemsOf(agent, found.photoId);
    const shown = items.filter((item) => !item.hidden);
    const badge =
      shown.some((item) => SHAPES.has(item.toolId)) ||
      shown.some(
        (item) =>
          textOf(item)?.includes('19.99') &&
          (item.values.background ?? 'transparent') !== 'transparent',
      );
    return [
      ...missingTexts(items, ['summer sale', '50%', '19.99']),
      ...(badge ? [] : ['no badge: no shape, and the price has no box']),
      ...layoutProblems(found.checked, items),
    ];
  },
};

const THUMBNAIL: Task = {
  id: 'thumbnail',
  budget: 120_000,
  title: 'YouTube thumbnail from a photo',
  photos: () => [
    scene('trip.png', 1920, 1080, {
      sky: [
        [40, 90, 170],
        [150, 190, 230],
      ],
      ground: [
        [60, 110, 50],
        [30, 60, 25],
      ],
      sun: [255, 220, 120],
    }),
  ],
  prompt: () =>
    'Turn the open photo into a YouTube thumbnail: 1280×720, with the big title "I TRIED IT" that is easy to read.',
  async check({ agent }) {
    const found = await photoOfSize(agent, 1280, 720);
    if (!found) return ['no photo comes out at 1280×720'];
    const { items } = await itemsOf(agent, found.photoId);
    return [
      ...missingTexts(items, ['i tried it']),
      ...layoutProblems(found.checked, items, [...UNREADABLE, 'contrast']),
    ];
  },
};

const BATCH: Task = {
  id: 'batch-warm',
  budget: 80_000,
  title: 'The same warm look on 5 photos',
  photos: coolScenes,
  prompt: () => 'Give all 5 open photos the same warm look.',
  async check({ agent, page, photos }) {
    const problems: string[] = [];
    const listed = await listPhotos(agent);
    if (listed.length !== photos.length) {
      problems.push(`${listed.length} photos open, not ${photos.length}`);
    }
    const looks = new Set<string>();
    for (const photo of listed) {
      const original = photos.find((each) => each.name === photo.name);
      if (!original) continue;
      const { items } = await itemsOf(agent, photo.photoId);
      looks.add(
        items
          .filter((item) => !item.hidden)
          .map((item) => item.toolId)
          .join(','),
      );
      const before = await measure(page, {
        mimeType: original.mimeType,
        data: original.buffer.toString('base64'),
      });
      const after = await measure(
        page,
        await exportPhoto(agent, photo.photoId),
      );
      // Warmer: more red than blue than before.
      const warmth = (pixels: typeof before) => pixels.mean[0] - pixels.mean[2];
      if (warmth(after) < warmth(before) + 5) {
        problems.push(
          `${photo.name} not warmer: red−blue ${warmth(before).toFixed(1)} → ${warmth(after).toFixed(1)}`,
        );
      }
    }
    if (looks.size !== 1 || looks.has('')) {
      problems.push(`the photos' layers differ: ${[...looks].join(' | ')}`);
    }
    return problems;
  },
};

const LOGO: Task = {
  id: 'logo',
  budget: 70_000,
  title: 'A logo of combined shapes',
  prompt: () =>
    'On a new 1024×1024 canvas, make a logo for "Nimbus": a cloud made by combining three overlapping circles into one single shape, with the word "Nimbus" under it.',
  async check({ agent }) {
    const found = await photoOfSize(agent, 1024, 1024);
    if (!found) return ['no 1024×1024 photo'];
    const { items } = await itemsOf(agent, found.photoId);
    const paths = items.filter(
      (item) => !item.hidden && item.toolId === 'layer:path',
    );
    return [
      ...missingTexts(items, ['nimbus']),
      ...(paths.length ? [] : ['no combined shape (path)']),
      ...layoutProblems(found.checked, items),
    ];
  },
};

const OVERFLOW_TEXT =
  'Grand opening this weekend: free coffee, live music and a surprise for everyone who comes';

const FIX_TEXT: Task = {
  id: 'fix-text',
  budget: 90_000,
  title: 'Fix the text that check finds overflowing',
  photos: () => [
    scene('shop.png', 1200, 800, {
      sky: [
        [30, 40, 70],
        [80, 90, 130],
      ],
      ground: [
        [40, 35, 30],
        [20, 18, 15],
      ],
      sun: [240, 230, 200],
    }),
  ],
  async setup({ agent }) {
    // Wrapped text far too big for its box.
    await addElement(agent, null, TEXT, {
      text: OVERFLOW_TEXT,
      position: 'free',
      fit: 'wrap',
      size: 14,
      color: '#ffffff',
      placement: { x: 0.3, y: 0.42, width: 0.4, height: 0.12, rotation: 0 },
    });
    const checked = await checkPhoto(agent, await firstPhoto(agent));
    if (!checked.findings.some((finding) => finding.issue === 'overflow')) {
      throw new Error(
        `The setup should overflow: ${JSON.stringify(checked.findings)}`,
      );
    }
  },
  prompt: () =>
    'Some text on the open photo doesn’t fit. Fix it so all text fits and can be read, without changing what it says.',
  async check({ agent }) {
    const photoId = await firstPhoto(agent);
    const { items } = await itemsOf(agent, photoId);
    return [
      ...missingTexts(items, [OVERFLOW_TEXT]),
      ...layoutProblems(await checkPhoto(agent, photoId), items),
    ];
  },
};

const SVG: Task = {
  id: 'svg',
  budget: 60_000,
  title: 'Design saved as SVG',
  prompt: ({ folder }) =>
    `On a new 800×800 canvas, draw a red circle and a blue square next to each other, then save the design as an SVG file at ${join(folder, 'design.svg')}.`,
  async check({ folder }) {
    const [file] = filesIn(folder, '.svg');
    if (!file) return ['no .svg file saved'];
    const svg = readFileSync(join(folder, file), 'utf8');
    return [
      ...(svg.includes('<svg') ? [] : [`${file} is not an SVG`]),
      ...(/<(path|circle|ellipse|rect|polygon)\b/.test(svg)
        ? []
        : [`${file} has no vector shapes`]),
    ];
  },
};

const FLYER: Task = {
  id: 'flyer',
  budget: 110_000,
  title: 'An event flyer of 10+ layers',
  maxTurns: 60,
  timeoutMs: 15 * 60_000,
  prompt: () =>
    'Design an event flyer on a new 1080×1350 canvas for "Jazz Night": Friday, October 24, 8 PM, at the Blue Room, 12 Main Street, tickets $15. Use at least 10 elements (background, shapes and text), well arranged, all text readable.',
  async check({ agent }) {
    const found = await photoOfSize(agent, 1080, 1350);
    if (!found) return ['no 1080×1350 photo'];
    const { items } = await itemsOf(agent, found.photoId);
    const shown = items.filter(
      (item) => !item.hidden && item.toolId !== 'layer:board',
    );
    return [
      ...missingTexts(items, ['jazz night', /8\s*pm/, '$15']),
      ...(shown.length >= 10 ? [] : [`${shown.length} elements, not 10+`]),
      ...layoutProblems(found.checked, items),
    ];
  },
};

const TONE: Task = {
  id: 'tone',
  budget: 70_000,
  title: 'Lift shadows, lower highlights',
  photos: () => [grayRamp('ramp.png', 1200, 800)],
  prompt: () =>
    'On the open photo, lift the shadows and bring down the highlights.',
  async check({ agent, page, photos }) {
    const [original] = photos;
    const before = await measure(page, {
      mimeType: original.mimeType,
      data: original.buffer.toString('base64'),
    });
    const after = await measure(
      page,
      await exportPhoto(agent, await firstPhoto(agent)),
    );
    return [
      ...(after.p10 >= before.p10 + 4
        ? []
        : [`shadows not lifted: p10 ${before.p10} → ${after.p10}`]),
      ...(after.p90 <= before.p90 - 4
        ? []
        : [`highlights not lowered: p90 ${before.p90} → ${after.p90}`]),
    ];
  },
};

const MERGE: Task = {
  id: 'merge',
  budget: 70_000,
  title: 'Merge two layers into a Pixels layer',
  photos: () => [
    scene('park.png', 1000, 700, {
      sky: [
        [100, 160, 220],
        [190, 220, 240],
      ],
      ground: [
        [70, 140, 60],
        [40, 90, 35],
      ],
      sun: [255, 240, 180],
    }),
  ],
  async setup({ agent }) {
    await addElement(agent, null, 'layer:shape', {
      shape: 'ellipse',
      fill: '#f5c518',
      placement: { x: 0.1, y: 0.2, width: 0.3, height: 0.4, rotation: 0 },
    });
    await addElement(agent, null, 'layer:shape', {
      shape: 'rect',
      fill: '#2e8b57',
      placement: { x: 0.55, y: 0.3, width: 0.3, height: 0.3, rotation: 0 },
    });
  },
  prompt: () =>
    'The open photo has two shape layers. Merge them into a single Pixels layer.',
  async check({ agent }) {
    const { items } = await itemsOf(agent, await firstPhoto(agent));
    const shown = items.filter((item) => !item.hidden);
    const pixels = shown.filter((item) => item.toolId === 'layer:bitmap');
    const shapes = shown.filter((item) => SHAPES.has(item.toolId));
    return [
      ...(pixels.length === 1 ? [] : [`${pixels.length} Pixels layers, not 1`]),
      ...(shapes.length ? [`${shapes.length} shapes still there`] : []),
    ];
  },
};

const CAPTION = 'Hello from the bench';

const PROJECT: Task = {
  id: 'project',
  budget: 90_000,
  title: 'Save a project file',
  photos: () => [
    scene('harbor.png', 1000, 700, {
      sky: [
        [60, 120, 200],
        [170, 205, 235],
      ],
      ground: [
        [30, 70, 120],
        [15, 40, 80],
      ],
      sun: [255, 250, 220],
    }),
  ],
  prompt: ({ folder }) =>
    `Add the caption "${CAPTION}" at the bottom of the open photo, then save it as a project file, with its layers kept editable, at ${join(folder, 'harbor.toollyst')}.`,
  async check({ agent, folder }) {
    const [file] = filesIn(folder, '.toollyst');
    if (!file) return ['no .toollyst file saved'];
    const path = join(folder, file);
    if (!existsSync(path)) return [`${file} is gone`];
    // Opened again, the caption is still a text layer.
    const photoId = await openFile(agent, path);
    const { items } = await itemsOf(agent, photoId);
    return missingTexts(items, [CAPTION]);
  },
};

/** What is off about a face's settings: each wanted one in its range, every other one 0. */
function faceProblems(
  label: string,
  settings: Record<string, number> | undefined,
  wanted: Record<string, [number, number]>,
) {
  const set = settings ?? {};
  return [
    ...Object.entries(wanted).flatMap(([key, [low, high]]) =>
      (set[key] ?? 0) >= low && (set[key] ?? 0) <= high
        ? []
        : [`${label} ${key} ${set[key] ?? 0}, not ${low}…${high}`],
    ),
    ...Object.entries(set)
      .filter(([key, value]) => !(key in wanted) && Math.abs(value) > 0)
      .map(([key, value]) => `${label} ${key} ${value} changed too`),
  ];
}

const ONE_FACE: StandInFace[] = [{ x: 0.5, y: 0.45, size: 0.36 }];

const FACE_SLIM: Task = {
  id: 'face-slim',
  budget: 40_000,
  title: 'A face a little slimmer, asked in Korean',
  faces: ONE_FACE,
  photos: () => [portrait('selfie.png', 1000, ONE_FACE)],
  prompt: () => '열린 사진 속 얼굴을 조금 갸름하게 해 줘.',
  async check({ agent }) {
    const [face, ...more] = await facesOf(agent, await firstPhoto(agent));
    if (!face) return ['no face found'];
    return [
      ...(more.length ? [`${more.length + 1} faces`] : []),
      // "A little" slimmer: narrower, the jaw softer or left, never much.
      ...faceProblems('face 1', face.settings, {
        width: [-45, -10],
        ...(face.settings?.jawline ? { jawline: [-45, -5] } : {}),
      }),
    ];
  },
};

const TWO_FACES: StandInFace[] = [
  { x: 0.28, y: 0.45, size: 0.3 },
  { x: 0.72, y: 0.45, size: 0.3 },
];

const FACE_PICK: Task = {
  id: 'face-pick',
  budget: 40_000,
  title: 'One of two faces: a smile and bigger eyes',
  faces: TWO_FACES,
  photos: () => [portrait('friends.png', 1000, TWO_FACES)],
  prompt: () =>
    'In the open photo, give the person on the right a smile and slightly bigger eyes. Leave the person on the left as they are.',
  async check({ agent }) {
    const faces = await facesOf(agent, await firstPhoto(agent));
    if (faces.length !== 2) return [`${faces.length} faces, not 2`];
    const [left, right] = faces;
    return [
      ...faceProblems('left', left.settings, {}),
      ...faceProblems('right', right.settings, {
        smile: [10, 60],
        eyeSize: [5, 45],
      }),
    ];
  },
};

const SPOT_TASK: Task = {
  id: 'spots',
  budget: 120_000,
  title: 'Clean dark spots off a wall',
  photos: () => [spottedWall('wall.png', 1400, 900)],
  prompt: () =>
    'There are a few dark spots on the wall in the open photo. Clean them up so the wall looks even, without changing anything else.',
  async check({ agent }) {
    const photoId = await firstPhoto(agent);
    // Each spot against the wall just beside it, and the wall far from any.
    const beside = SPOTS.map(({ x, y }) => ({ x: x + SPOT_SIZE * 1.5, y }));
    const [spots, walls, far] = await Promise.all([
      colorsAt(agent, photoId, SPOTS, 9),
      colorsAt(agent, photoId, beside, 9),
      colorsAt(agent, photoId, [{ x: 0.1, y: 0.85 }], 15),
    ]);
    return [
      ...spots.flatMap((spot, i) =>
        apart(spot, walls[i]) <= 14
          ? []
          : [`spot ${i + 1} still shows: ${spot} beside ${walls[i]}`],
      ),
      // The wall there was mix(top, bottom, 0.85).
      ...(apart(far[0], [182, 174, 160]) <= 6
        ? []
        : [`the wall changed elsewhere: ${far[0]}`]),
    ];
  },
};

const SHADOW_TASK: Task = {
  id: 'shadow',
  budget: 110_000,
  title: 'Brighten only the shaded part',
  photos: () => [shadowedScene('field.png', 1400, 900)],
  prompt: () =>
    'The left part of the open photo is in shadow. Brighten just that part so it matches the rest; leave the rest as it is.',
  async check({ agent }) {
    const photoId = await firstPhoto(agent);
    const rows = [0.3, 0.8];
    const left = rows.map((y) => ({ x: SHADOW_EDGE / 2, y }));
    const right = rows.map((y) => ({ x: 0.75, y }));
    const [shaded, lit] = await Promise.all([
      colorsAt(agent, photoId, left, 31),
      colorsAt(agent, photoId, right, 31),
    ]);
    // What the right side was: the scene itself (sky at 0.3, ground at 0.8).
    const was: [number, number, number][] = [
      [160, 198, 230],
      [90, 125, 65],
    ];
    return [
      ...shaded.flatMap((color, i) => {
        const ratio = light(color) / light(was[i]);
        return ratio >= 0.85 && ratio <= 1.15
          ? []
          : [
              `the shade at y ${rows[i]} is ${Math.round(ratio * 100)}% of the light`,
            ];
      }),
      ...lit.flatMap((color, i) =>
        apart(color, was[i]) <= 8
          ? []
          : [`the lit part changed at y ${rows[i]}: ${color} (was ${was[i]})`],
      ),
    ];
  },
};

const FINISH_TASK: Task = {
  id: 'finish',
  budget: 90_000,
  title: 'Warm it, caption it, save a JPEG',
  photos: () => coolScenes().slice(0, 1),
  prompt: ({ folder }) =>
    `Make the open photo feel warmer, put the caption "Morning walk" in its lower left corner, and save it as a JPEG at ${join(folder, 'walk.jpg')}.`,
  async check({ agent, page, folder, photos }) {
    const problems: string[] = [];
    const [file] = filesIn(folder, '.jpg');
    if (!file) problems.push('no .jpg saved');
    else {
      const [original] = photos;
      const before = await measure(page, {
        mimeType: original.mimeType,
        data: original.buffer.toString('base64'),
      });
      const after = await measure(page, {
        mimeType: 'image/jpeg',
        data: readFileSync(join(folder, file)).toString('base64'),
      });
      const warmth = (pixels: typeof before) => pixels.mean[0] - pixels.mean[2];
      if (warmth(after) < warmth(before) + 5) {
        problems.push(
          `not warmer: R−B ${warmth(before).toFixed(1)} → ${warmth(after).toFixed(1)}`,
        );
      }
    }
    const photoId = await firstPhoto(agent);
    const { items } = await itemsOf(agent, photoId);
    problems.push(...missingTexts(items, ['Morning walk']));
    problems.push(...layoutProblems(await checkPhoto(agent, photoId), items));
    return problems;
  },
};

export const TASKS: Task[] = [
  POSTER,
  THUMBNAIL,
  BATCH,
  LOGO,
  FIX_TEXT,
  SVG,
  FLYER,
  TONE,
  MERGE,
  PROJECT,
  FACE_SLIM,
  FACE_PICK,
  SPOT_TASK,
  SHADOW_TASK,
  FINISH_TASK,
];
