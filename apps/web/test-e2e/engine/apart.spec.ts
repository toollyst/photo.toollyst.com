import { expect, test } from '../fixtures';
import {
  pixelsOf,
  SIDE,
  someone,
  startWithPeople,
  wall,
} from '../retouch/people';
import { addLayer, box, call, exported, openImage } from './agent';

/*
 * Someone reshaped before a wall of straight lines: they alone move. Past
 * them every pixel is as it was, and where they got narrower the lines go
 * on. The models are stand-ins that find someone where they are drawn.
 */

/** How far past them a pixel is as it was, in px: their edge is found over two of the 4 px cells they are told on, each side. */
const PAST = 16;

/** Which pixels are farther than `PAST` from anyone. */
function pastThem(theirs: Uint8Array) {
  const near = new Uint8Array(theirs.length);
  // Along the rows, then down the columns: a square round each.
  const spread = (from: Uint8Array, to: Uint8Array, step: number) => {
    for (let i = 0; i < from.length; i++) {
      if (!from[i]) continue;
      for (let k = -PAST; k <= PAST; k++) {
        const at = i + k * step;
        const isIn =
          step === 1
            ? Math.floor(at / SIDE) === Math.floor(i / SIDE)
            : at >= 0 && at < to.length;
        if (isIn) to[at] = 1;
      }
    }
  };
  const across = new Uint8Array(theirs.length);
  spread(theirs, across, 1);
  spread(across, near, SIDE);
  return near.map((each) => 1 - each);
}

const differs = (a: Buffer, b: Buffer, i: number) =>
  Math.max(...[0, 1, 2].map((c) => Math.abs(a[i * 4 + c] - b[i * 4 + c])));

test('a face made slimmer leaves the wall behind it, and its lines go on where the face was', async ({
  page,
}) => {
  await startWithPeople(page);
  const { file, theirs } = someone();
  await openImage(page, file);
  const before = await pixelsOf(page, await exported(page));
  const made = await call(page, 'reshape_face', {
    photoId: null,
    face: 1,
    set: { width: -40, jawline: -40, head: -40 },
  });
  expect(made).toMatchObject({ changed: true });
  // They were told apart: nothing to say about the background.
  expect(String(made.note ?? '')).not.toContain('told apart');
  const after = await pixelsOf(page, await exported(page));
  const past = pastThem(theirs);
  let changed = 0;
  const off: number[] = [];
  for (let y = 0; y < SIDE; y++) {
    for (let x = 0; x < SIDE; x++) {
      const i = y * SIDE + x;
      if (past[i]) {
        if (differs(before, after, i)) changed++;
        continue;
      }
      // Where they were for sure, over their clothes, and the wall is now.
      if (theirs[i] < 16 || y > 0.65 * SIDE) continue;
      const is = [after[i * 4], after[i * 4 + 1], after[i * 4 + 2]];
      const [r, , b] = is;
      if (Math.abs(b - r - 60) > 8) continue;
      off.push(Math.abs(r - wall(x, y)[0]));
    }
  }
  expect(changed).toBe(0);
  expect(off.length).toBeGreaterThan(5000);
  off.sort((a, b) => a - b);
  // The bars change 15 a pixel at the most: they are where they would be.
  expect(off[Math.floor(off.length * 0.98)]).toBeLessThan(15);
});

test('a slimmer waist leaves the wall too; longer legs alone stretch it', async ({
  page,
}) => {
  await startWithPeople(page);
  const { file, theirs } = someone();
  await openImage(page, file);
  const before = await pixelsOf(page, await exported(page));
  await call(page, 'reshape_body', {
    photoId: null,
    body: 1,
    set: { waist: -40, hips: -40, thighs: -40 },
  });
  const after = await pixelsOf(page, await exported(page));
  const past = pastThem(theirs);
  let changed = 0;
  let theirsMoved = 0;
  for (let i = 0; i < past.length; i++) {
    if (!differs(before, after, i)) continue;
    if (past[i]) changed++;
    else theirsMoved++;
  }
  expect(changed).toBe(0);
  expect(theirsMoved).toBeGreaterThan(1000);
});

test('what is behind bends with them where that is asked for', async ({
  page,
}) => {
  await startWithPeople(page);
  const { file, theirs } = someone();
  await openImage(page, file);
  const before = await pixelsOf(page, await exported(page));
  const made = await call(page, 'reshape_face', {
    photoId: null,
    face: 1,
    set: { chin: 60, background: false },
  });
  expect(made.settings).toMatchObject({ chin: 60, background: false });
  const after = await pixelsOf(page, await exported(page));
  const past = pastThem(theirs);
  let changed = 0;
  for (let i = 0; i < past.length; i++) {
    if (past[i] && differs(before, after, i)) changed++;
  }
  expect(changed).toBeGreaterThan(500);
});

test('cropped, turned and mirrored, they are as reshaped as they were', async ({
  page,
}) => {
  await startWithPeople(page);
  await openImage(page, someone().file);
  await call(page, 'reshape_face', {
    photoId: null,
    face: 1,
    set: { width: -40, eyesApart: true, eyeSize: 60, smile: 50 },
  });
  const before = await exported(page);
  /** Of the photo in front: a part of it, a quarter turn, mirrored. */
  const turned = async () => {
    await addLayer(page, 'layer:crop', { area: box(0.1, 0.05, 0.8, 0.9) });
    await addLayer(page, 'layer:transform', { rotate: 90, flipH: true });
    return pixelsOf(page, await exported(page));
  };
  const under = await turned();
  // What it was, as a photo of its own, cropped and turned the same way.
  await openImage(page, {
    name: 'before.png',
    mimeType: before.mimeType,
    buffer: Buffer.from(before.base64, 'base64'),
  });
  const over = await turned();
  expect(under.length).toBe(over.length);
  let off = 0;
  for (let i = 0; i < under.length / 4; i++) {
    if (differs(under, over, i) > 12) off++;
  }
  expect(off / (under.length / 4)).toBeLessThan(0.001);
});

test('set once more, they are as when set so at first', async ({ page }) => {
  await startWithPeople(page);
  const { file } = someone();
  const reshaped = async (...widths: number[]) => {
    await openImage(page, file);
    for (const width of widths) {
      await call(page, 'reshape_face', {
        photoId: null,
        face: 1,
        set: { width },
      });
      // Drawn each time: who they are is told apart once for all of them.
      await exported(page);
    }
    return pixelsOf(page, await exported(page));
  };
  const again = await reshaped(-60, 30, -25);
  expect(again.equals(await reshaped(-25))).toBe(true);
});
