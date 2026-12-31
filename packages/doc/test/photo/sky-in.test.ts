import type { Area, Rect } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  changeSky,
  duplicate,
  isFlowProblem,
  jobsOf,
  lockLayers,
  type PhotoDocument,
  type PhotoPorts,
  removeSky,
  replaceSky,
  type SkyReplacement,
  settle,
  skyFlow,
  skyIn,
  skyOf,
  skyPlace,
  skyReach,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const FRAME = { width: 3000, height: 2000 };
/** The photo's own sky: down to 40% of it. */
const REGION: Rect = { x: 0, y: 0, width: 1, height: 0.4 };
/** A sunset, sky down to its middle. */
const SUNSET = { width: 4000, height: 3000 };

const photo = layered(EMPTY, 'layer:levels').photo;

/** Lines of a picture that is sky down to `part` of it, `left` of each line from there. */
const skyDown = (part: number, left = 0) =>
  Array.from({ length: 100 }, (_, i) => (i < part * 100 ? 1 : left));

const ports = (
  region: Rect | null,
  sky = 0.5,
): Pick<PhotoPorts, 'frame' | 'areaBounds' | 'skyPicture'> => ({
  frame: FRAME,
  areaBounds: async () => region,
  skyPicture: async () => ({
    size: SUNSET,
    lines: skyDown(sky),
  }),
});

async function put(
  start: PhotoDocument = photo,
  settings: SkyReplacement = { sky: 'sunset.jpg' },
  region: Rect | null = REGION,
) {
  const flow = await skyFlow(start, settings, ports(region));
  if (isFlowProblem(flow)) throw new Error(flow.problem);
  const edit = flow.make(start, ['sunset.jpg']);
  const done = after(start, edit);
  return { done, ...(edit?.result as { groupId: string; pictureId: string }) };
}

const stepOf = (of: PhotoDocument, toolId: string) =>
  of.steps.find((step) => step.toolId === toolId);

describe('where a new sky goes', () => {
  it('its horizon on the photo’s, all of the old sky covered, in its own shape', () => {
    const at = skyPlace(FRAME, REGION, SUNSET, 0.5);
    const [width, height] = [at.width * 3000, at.height * 2000];
    expect(width / height).toBeCloseTo(4 / 3, 9);
    // Half of it is sky, and ends just past where the old one did.
    expect(at.y + at.height * 0.5).toBeCloseTo(0.41, 9);
    expect(at.y).toBeLessThanOrEqual(0);
    expect(at.x).toBeLessThanOrEqual(0);
    expect(at.x + at.width).toBeGreaterThanOrEqual(1);
    // Larger, about the same horizon; and mirrored.
    const large = skyPlace(FRAME, REGION, SUNSET, 0.5, {
      scale: 150,
      flip: true,
    });
    expect(large.width).toBeCloseTo(at.width * 1.5, 9);
    expect(large.y + large.height * 0.5).toBeCloseTo(0.41, 9);
    expect(large.flipX).toBe(true);
  });

  it('a picture’s sky is what is above anything else in it; one with none is a sky all over', () => {
    expect(skyReach(skyDown(0.62))).toBeCloseTo(0.61, 9);
    // A hill across a quarter of it ends it, whatever sky is left beside it.
    expect(skyReach(skyDown(0.5, 0.75))).toBeCloseTo(0.49, 9);
    // A wire or a bird does not.
    expect(skyReach(skyDown(0.5, 0.97))).toBe(1);
    expect(skyReach(skyDown(0))).toBe(1);
    expect(skyReach(skyDown(1))).toBe(1);
  });
});

describe('a sky that was put in', () => {
  it('lights the rest by how it differs from the old one, under the sky and by the same mask', async () => {
    const { done, groupId, pictureId } = await put();
    const sky = skyOf(done, pictureId);
    expect(sky).toMatchObject({
      groupId,
      photo: 'sunset.jpg',
      relit: true,
      values: { lighting: 50, color: 50, edge: 100, fade: 0, shift: 0 },
    });
    if (!sky) return;
    const light = stepOf(done, 'layer:match');
    expect(light?.values).toMatchObject({
      how: 'light',
      layer: sky.skyId,
      within: sky.maskId,
      maskLayer: sky.maskId,
      maskInvert: true,
    });
    // What it reads comes with it, though the sky is over it.
    const job = jobsOf(done).find(({ id }) => id === light?.id);
    expect(Object.keys(job?.clips ?? {}).sort()).toEqual(
      [sky.skyId, sky.maskId].sort(),
    );
    const index = (id: string | undefined) =>
      done.steps.findIndex((step) => step.id === id);
    expect(index(light?.id)).toBeLessThan(index(pictureId));
    expect(done.selection).toEqual({ kind: 'step', stepId: pictureId });
  });

  it('is found by any of its layers, by whatever name, and by nothing else', async () => {
    const { done, groupId } = await put();
    const named: PhotoDocument = {
      ...done,
      groups: Object.fromEntries(
        Object.entries(done.groups).map(([id, group]) => [
          id,
          { ...group, name: 'x' },
        ]),
      ),
    };
    for (const step of named.steps) {
      const found = skyOf(named, step.id)?.groupId ?? null;
      expect(found).toBe(step.toolId === 'layer:levels' ? null : groupId);
    }
    expect(skyOf(named, groupId)?.groupId).toBe(groupId);
    expect(skyIn(named)?.groupId).toBe(groupId);
    expect(skyIn(photo)).toBeNull();
  });

  it('copied, the copy reads its own mask and its own sky', async () => {
    const { done, groupId } = await put();
    const edit = duplicate(done, { kind: 'group', groupId });
    const now = after(done, edit);
    const { selection } = now;
    const copy =
      selection.kind === 'step' ? skyOf(now, selection.stepId) : null;
    expect(copy).not.toBeNull();
    expect(copy?.groupId).not.toBe(groupId);
    const light = now.steps.find(({ id }) => id === copy?.steps.light);
    expect(light?.values).toMatchObject({
      layer: copy?.skyId,
      within: copy?.maskId,
      maskLayer: copy?.maskId,
    });
  });

  it('is changed in its own layers, one undo a slider, and what was changed by hand stays', async () => {
    const { done, groupId, pictureId } = await put();
    const edit = changeSky(done, groupId, { fade: 4, shift: -2 });
    expect(edit?.live).toBe(true);
    let now = after(done, edit);
    now = after(now, changeSky(now, groupId, { brightness: 20 }));
    now = after(now, changeSky(now, groupId, { lighting: 80 }));
    now = after(now, changeSky(now, groupId, { edge: 40 }));
    now = after(now, changeSky(now, groupId, { flip: true }));
    expect(skyOf(now, pictureId)?.values).toEqual({
      shift: -2,
      fade: 4,
      brightness: 20,
      temperature: 0,
      flip: true,
      edge: 40,
      color: 50,
      lighting: 80,
    });
    // The adjustment it had none of lies on the sky alone.
    const adjust = stepOf(now, 'layer:adjust');
    expect(adjust?.groupId).toBe(skyOf(now, pictureId)?.skyId);
    const mask = now.steps.find((step) => step.values.mask === 'area');
    expect(
      (mask?.values.maskSelection as Area | undefined)?.parts,
    ).toHaveLength(1);
    expect(changeSky(now, groupId, { lighting: 80 })).toBeNull();
    expect(
      now.steps.filter(({ toolId }) => toolId === 'layer:match'),
    ).toHaveLength(1);
  });

  it('one that went in with nothing but the sky takes the rest when it is asked', async () => {
    const { done, groupId, pictureId } = await put(photo, {
      sky: { asset: 'pixels', width: 4000, height: 3000 },
      color: 0,
      lighting: 0,
      edge: 0,
    });
    expect(skyOf(done, pictureId)).toMatchObject({
      photo: null,
      asset: 'pixels',
    });
    expect(stepOf(done, 'layer:match')).toBeUndefined();
    let now = after(done, changeSky(done, groupId, { color: 70 }));
    now = after(now, changeSky(now, groupId, { edge: 90 }));
    const sky = skyOf(now, pictureId);
    expect(sky?.values).toMatchObject({ color: 70, lighting: 0, edge: 90 });
    const tools = now.steps
      .filter(({ groupId: on }) => on === groupId)
      .map(({ toolId }) => toolId);
    expect(tools).toEqual([
      'layer:board',
      'layer:match',
      'layer:decontaminate',
    ]);
  });

  it('is changed for another, which goes where it belongs, with all that was set', async () => {
    const { done, groupId, pictureId } = await put();
    const set = after(done, changeSky(done, groupId, { fade: 6, flip: true }));
    const pixels = { asset: 'dawn', width: 1000, height: 1000 };
    const seen: number[] = [];
    const flow = await skyFlow(
      set,
      { sky: pixels },
      {
        ...ports(REGION),
        areaBounds: async (job) => {
          seen.push(job.under.length);
          return REGION;
        },
        skyPicture: async () => ({
          size: pixels,
          lines: skyDown(1),
        }),
      },
      groupId,
    );
    if (isFlowProblem(flow)) throw new Error(flow.problem);
    const now = after(set, flow.make(set, []));
    const sky = skyOf(now, pictureId);
    expect(sky).toMatchObject({
      photo: null,
      asset: 'dawn',
      values: { fade: 6, flip: true, lighting: 50 },
    });
    const at = sky?.placement;
    expect((at?.y ?? 0) + (at?.height ?? 0)).toBeCloseTo(0.41, 9);
    // The photo's own sky is what is under the one it has.
    expect(seen).toEqual([1]);
    expect(now.steps).toHaveLength(set.steps.length);
  });

  it('is taken out whole, and leaves the photo as it was', async () => {
    const { done, groupId } = await put();
    const now = after(done, removeSky(done, groupId));
    expect(now.steps).toEqual(settle(photo, photo).steps);
    expect(now.groups).toEqual(photo.groups);
    expect(removeSky(now, groupId)).toBeNull();
  });

  it('isn’t changed while it is locked, nor put in where there is no sky', async () => {
    const { done, groupId } = await put();
    const locked = after(done, lockLayers(done, [groupId], true));
    expect(changeSky(locked, groupId, { fade: 9 })).toBeNull();
    for (const none of [null, { x: 0.4, y: 0, width: 0.01, height: 0.1 }]) {
      expect(await skyFlow(photo, { sky: 'a' }, ports(none))).toEqual({
        problem: 'no-sky',
      });
    }
  });

  it('the way it was is still there: the sky’s colors, and its light laid over', () => {
    const edit = replaceSky(photo, { sky: 'a', mode: 'multiply' }, FRAME);
    const done = after(photo, edit);
    expect(skyOf(done, edit?.result.pictureId ?? '')?.relit).toBe(false);
  });
});
