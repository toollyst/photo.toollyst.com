import {
  applyHomography,
  type FormValues,
  invertHomography,
  type Rect,
  type Size,
} from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  canvasMap,
  type Edit,
  type PhotoDocument,
  type Step,
  settleOn,
  TURN_TOOL,
  turnPhoto,
} from '../../src';
import { zoneSpans } from '../../src/read';
import { EMPTY } from '../fixtures';

/*
 * What a crop keeps when the photo under it is turned, mirrored and
 * straightened (docs/build/items/S-15.md, "자른 틀이 사진을 따라감").
 */

const PHOTO: Size = { width: 1200, height: 800 };

const step = (toolId: string, values: FormValues): Step => ({
  id: toolId,
  toolId,
  values,
  enabled: true,
});

const cropped = (area: Rect | null, aspect = 'free') => ({
  ...EMPTY,
  steps: [step(CROP_TOOL, { ...(area ? { area } : {}), aspect })],
});

const edited = (
  photo: PhotoDocument,
  edit: Edit<unknown> | null,
): PhotoDocument => {
  if (!edit) throw new Error('nothing to do');
  return settleOn(photo, edit, PHOTO);
};

/** The photo with its turn's values changed, the turn added when it has none. */
const turned = (photo: PhotoDocument, values: FormValues): PhotoDocument => {
  const own = photo.steps.find(({ toolId }) => toolId === TURN_TOOL);
  const steps = own
    ? photo.steps.map((each) =>
        each === own ? { ...own, values: { ...own.values, ...values } } : each,
      )
    : [step(TURN_TOOL, values), ...photo.steps];
  return edited(photo, {
    label: '',
    steps,
    selection: photo.selection,
    result: undefined,
  });
};

const cropOf = (photo: PhotoDocument) => {
  const crop = photo.steps.find(({ toolId }) => toolId === CROP_TOOL);
  if (!crop) throw new Error('no crop');
  return crop;
};

/** What the crop leaves: its size, and each corner's place on the photo. */
const kept = (photo: PhotoDocument) => {
  const [start, end] = zoneSpans(photo).canvas;
  const made = canvasMap(photo, photo.steps.slice(start, end), PHOTO);
  const back = made && invertHomography(made.map);
  if (!made || !back) throw new Error('no map');
  const { width, height } = made.size;
  return {
    size: made.size,
    corners: (
      [
        [0, 0],
        [width, 0],
        [width, height],
        [0, height],
      ] as const
    ).map(([x, y]) => applyHomography(back, x, y)),
    middle: applyHomography(back, width / 2, height / 2),
  };
};

const sorted = (corners: readonly (readonly [number, number])[]) =>
  corners
    .map(([x, y]) => `${Math.round(x)},${Math.round(y)}`)
    .sort()
    .join(' ');

const RIGHT_TOP = { x: 0.5, y: 0, width: 0.5, height: 0.5 };
const ODD = { x: 0.37, y: 0.11, width: 0.42, height: 0.53 };

describe('a crop turned by quarters and mirrored', () => {
  it.each(['right', 'left', 'flip-horizontal', 'flip-vertical'] as const)(
    'keeps the pixels it kept: %s',
    (by) => {
      for (const area of [RIGHT_TOP, ODD]) {
        const photo = cropped(area);
        const after = edited(photo, turnPhoto(photo, by));
        expect(sorted(kept(after).corners)).toBe(sorted(kept(photo).corners));
        const [was, is] = [kept(photo).size, kept(after).size];
        const lying = by === 'left' || by === 'right';
        expect(is).toEqual(
          lying ? { width: was.height, height: was.width } : was,
        );
      }
    },
  );

  it('leaves the very pixels it left, wherever between two its sides are', () => {
    let seed = 7;
    const random = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 300; i++) {
      const width = 0.05 + 0.6 * random();
      const height = 0.05 + 0.6 * random();
      const area = {
        x: (1 - width) * random(),
        y: (1 - height) * random(),
        width,
        height,
      };
      const aspect = ['free', '4:5', '16:9', '210:297'][i % 4];
      const leaned = i % 3 ? null : 14 * random() - 7;
      let photo: PhotoDocument = cropped(area, aspect);
      if (leaned !== null) photo = turned(photo, { angle: leaned });
      const { size, corners } = kept(photo);
      const by = (
        ['right', 'left', 'flip-horizontal', 'flip-vertical'] as const
      )[Math.floor(random() * 4)];
      const after = kept(edited(photo, turnPhoto(photo, by)));
      const lying = by === 'left' || by === 'right';
      expect(after.size, `${i} ${by}`).toEqual(
        lying ? { width: size.height, height: size.width } : size,
      );
      const far = after.corners.map(([x, y]) =>
        Math.min(...corners.map(([u, v]) => Math.hypot(u - x, v - y))),
      );
      expect(Math.max(...far), `${i} ${by}`).toBeLessThan(0.01);
    }
  });

  it('is what it was after four quarters, and after two mirrors', () => {
    for (const area of [RIGHT_TOP, ODD]) {
      const photo = cropped(area);
      let four: PhotoDocument = photo;
      for (let i = 0; i < 4; i++) four = edited(four, turnPhoto(four, 'right'));
      expect(cropOf(four).values).toEqual(cropOf(photo).values);
      let two: PhotoDocument = photo;
      for (let i = 0; i < 2; i++) {
        two = edited(two, turnPhoto(two, 'flip-horizontal'));
      }
      expect(cropOf(two).values).toEqual(cropOf(photo).values);
    }
  });

  it('does so over a RAW developed, its noise taken out and its lens corrected', () => {
    const under = [
      step('layer:raw', { exposure: 1 }),
      { ...step('layer:denoise', {}), photoSide: true as const },
      {
        ...step('layer:lens-correction', { distortion: 20 }),
        photoSide: true as const,
      },
    ];
    const plain = cropped(ODD);
    const photo = { ...plain, steps: [...under, ...plain.steps] };
    const right = (photo: PhotoDocument) =>
      cropOf(edited(photo, turnPhoto(photo, 'right'))).values;
    expect(right(photo)).toEqual(right(plain));
  });

  it('turns the ratio it holds: 4:5 is 5:4, and 4:5 again', () => {
    const photo = cropped({ x: 0.1, y: 0.1, width: 0.6, height: 0.6 }, '4:5');
    const once = edited(photo, turnPhoto(photo, 'right'));
    expect(cropOf(once).values.aspect).toBe('5:4');
    expect(sorted(kept(once).corners)).toBe(sorted(kept(photo).corners));
    const back = edited(once, turnPhoto(once, 'left'));
    expect(cropOf(back).values.aspect).toBe('4:5');
    expect(sorted(kept(back).corners)).toBe(sorted(kept(photo).corners));
  });

  it('keeps one with no frame of its own whole', () => {
    const photo = cropped(null, '1:1');
    const once = edited(photo, turnPhoto(photo, 'right'));
    expect(sorted(kept(once).corners)).toBe(sorted(kept(photo).corners));
  });
});

describe('a crop straightened', () => {
  const LEVEL = { rotate: 0, flipH: false, flipV: false, edges: 'crop' };

  it.each([1.4, 12, -7])(
    'keeps its middle on the same place and no empty corner in it: %d°',
    (angle) => {
      for (const area of [RIGHT_TOP, ODD]) {
        const photo = cropped(area);
        const after = turned(photo, { ...LEVEL, angle });
        const { corners, middle, size } = kept(after);
        for (const [x, y] of corners) {
          expect(x).toBeGreaterThan(-0.5);
          expect(y).toBeGreaterThan(-0.5);
          expect(x).toBeLessThan(PHOTO.width + 0.5);
          expect(y).toBeLessThan(PHOTO.height + 0.5);
        }
        const was = kept(photo);
        expect(size.width / size.height).toBeCloseTo(
          was.size.width / was.size.height,
          1,
        );
        if (area === ODD) {
          expect(
            Math.hypot(middle[0] - was.middle[0], middle[1] - was.middle[1]),
          ).toBeLessThan(1);
        }
      }
    },
  );

  it('is what it was when level again, and at 1° the same straight or by way of 12°', () => {
    for (const area of [RIGHT_TOP, ODD]) {
      const photo = cropped(area);
      const far = turned(photo, { ...LEVEL, angle: 12 });
      const near = turned(far, { angle: 1 });
      expect(cropOf(near).values).toEqual(
        cropOf(turned(photo, { ...LEVEL, angle: 1 })).values,
      );
      const level = turned(near, { angle: 0 });
      expect(cropOf(level).values).toEqual(cropOf(photo).values);
      expect(cropOf(level).frame).toBeUndefined();
    }
  });

  it('comes back through quarters and mirrors made while it leaned', () => {
    const photo = cropped(ODD);
    let leaning = turned(photo, { ...LEVEL, angle: 9 });
    leaning = edited(leaning, turnPhoto(leaning, 'right'));
    leaning = edited(leaning, turnPhoto(leaning, 'flip-horizontal'));
    const seen = kept(leaning);
    // Mirrored, what was turned clockwise is turned the other way.
    const { angle } = leaning.steps[0].values;
    expect(angle).toBe(-9);
    const level = turned(leaning, { angle: 0 });
    let straight = edited(photo, turnPhoto(photo, 'right'));
    straight = edited(straight, turnPhoto(straight, 'flip-horizontal'));
    expect(cropOf(level).values).toEqual(cropOf(straight).values);
    expect(seen.size.width).toBeLessThanOrEqual(kept(level).size.width + 1);
  });

  it('begins again from a frame set while the photo leans', () => {
    const photo = turned(cropped(ODD), { ...LEVEL, angle: 12 });
    const set = edited(photo, {
      label: '',
      steps: photo.steps.map((each) =>
        each.toolId === CROP_TOOL
          ? { ...each, values: { ...each.values, area: RIGHT_TOP } }
          : each,
      ),
      selection: photo.selection,
      result: undefined,
    });
    expect(cropOf(set).values.area).toEqual(RIGHT_TOP);
    expect(cropOf(set).frame).toBeUndefined();
    const more = turned(set, { angle: 15 });
    expect(cropOf(more).frame?.angle).toBe(12);
    expect(cropOf(turned(more, { angle: 12 })).values.area).toEqual(RIGHT_TOP);
  });

  it('stays as the edit says when it sets both', () => {
    const photo = cropped(ODD);
    const both = edited(photo, {
      label: '',
      steps: [
        step(TURN_TOOL, { ...LEVEL, angle: 5 }),
        { ...cropOf(photo), values: { area: RIGHT_TOP, aspect: 'free' } },
      ],
      selection: photo.selection,
      result: undefined,
    });
    expect(cropOf(both).values.area).toEqual(RIGHT_TOP);
  });

  it('goes with the photo when its own turn is hidden, and shown again', () => {
    const photo = turned(cropped(ODD), { ...LEVEL, angle: 6 });
    const flip = (photo: PhotoDocument, enabled: boolean) =>
      edited(photo, {
        label: '',
        steps: photo.steps.map((each) =>
          each.toolId === TURN_TOOL ? { ...each, enabled } : each,
        ),
        selection: photo.selection,
        result: undefined,
      });
    const hidden = flip(photo, false);
    expect(cropOf(hidden).values.area).toEqual(ODD);
    expect(cropOf(flip(hidden, true)).values).toEqual(cropOf(photo).values);
  });
});
