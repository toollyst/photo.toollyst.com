import type { AnswerLook } from '@photo/engine';
import { describe, expect, it } from 'vitest';
import {
  photosSeen,
  type Step,
  type StepGroup,
  sawTheSame,
  showTheSame,
} from '../../src';

/*
 * What a model looked at, as the document says it: an answer holds while
 * that is as it was, and not when anything of it changed. Each case is an
 * edit a person makes to a photo opened again.
 */

type Doc = { steps: Step[]; groups: Record<string, StepGroup> };

const step = (
  id: string,
  kind: string,
  values: Record<string, unknown> = {},
  groupId?: string,
): Step => ({
  id,
  toolId: `layer:${kind}`,
  values,
  enabled: true,
  ...(groupId ? { groupId } : {}),
});
const board = (id: string, more: Partial<StepGroup> = {}): StepGroup => ({
  id,
  name: id,
  enabled: true,
  board: true,
  ...more,
});
const doc = (steps: Step[], ...groups: StepGroup[]): Doc => ({
  steps,
  groups: Object.fromEntries(groups.map((group) => [group.id, group])),
});

/** `doc` with a step's values changed. */
const set = (doc: Doc, id: string, values: Record<string, unknown>): Doc => ({
  ...doc,
  steps: doc.steps.map((each) =>
    each.id === id ? { ...each, values: { ...each.values, ...values } } : each,
  ),
});
const change = (doc: Doc, id: string, more: Partial<Step>): Doc => ({
  ...doc,
  steps: doc.steps.map((each) =>
    each.id === id ? { ...each, ...more } : each,
  ),
});
const without = (doc: Doc, id: string): Doc => ({
  ...doc,
  steps: doc.steps.filter((each) => each.id !== id),
});
const over = (doc: Doc, ...steps: Step[]): Doc => ({
  ...doc,
  steps: [...doc.steps, ...steps],
});
const under = (doc: Doc, ...steps: Step[]): Doc => ({
  ...doc,
  steps: [...steps, ...doc.steps],
});

const UNDER: AnswerLook = { saw: 'under' };
const holds = (a: Doc, b: Doc, step: string, look = UNDER, by?: string) =>
  sawTheSame(a, b, { step, look, ...(by ? { by } : {}) });

const SKY = {
  mask: 'area',
  maskSelection: {
    parts: [{ op: 'add', shape: { kind: 'sky' } }],
    feather: 0,
    invert: false,
  },
};

describe('what a step on the photo saw', () => {
  const photo = doc([
    step('light', 'adjust', { exposure: 10 }),
    step('sky', 'adjust', { saturation: -20, ...SKY }),
    step('words', 'text', { text: 'Hi' }),
  ]);

  it('is what lies under it: not its own values, nor what is over it', () => {
    expect(holds(photo, photo, 'sky')).toBe(true);
    expect(holds(photo, set(photo, 'sky', { saturation: 40 }), 'sky')).toBe(
      true,
    );
    expect(holds(photo, set(photo, 'sky', { maskFeather: 9 }), 'sky')).toBe(
      true,
    );
    expect(holds(photo, set(photo, 'words', { text: 'Ho' }), 'sky')).toBe(true);
    expect(holds(photo, without(photo, 'words'), 'sky')).toBe(true);
    expect(holds(photo, set(photo, 'light', { exposure: 11 }), 'sky')).toBe(
      false,
    );
    expect(holds(photo, without(photo, 'light'), 'sky')).toBe(false);
    const cropped = under(photo, step('crop', 'crop', { aspect: '1:1' }));
    expect(holds(photo, cropped, 'sky')).toBe(false);
    expect(holds(photo, without(photo, 'sky'), 'sky')).toBe(false);
    // A name, a lock, a hidden step draw nothing.
    expect(holds(photo, change(photo, 'light', { locked: true }), 'sky')).toBe(
      true,
    );
    const hidden = under(photo, {
      ...step('off', 'adjust', { saturation: 90 }),
      enabled: false,
    });
    expect(holds(photo, hidden, 'sky')).toBe(true);
    // One nobody can say what it saw of is never taken so.
    expect(holds(photo, photo, 'sky', { saw: 'apart' })).toBe(false);
  });

  it('is of the photos those layers draw', () => {
    const placed = under(photo, step('pic', 'image', { photos: ['p2'] }));
    expect(photosSeen(placed, { step: 'sky', look: UNDER })).toEqual(['p2']);
    expect(photosSeen(photo, { step: 'sky', look: UNDER })).toEqual([]);
  });
});

/** The photo of another put on a layer, a shade on it, cut out by its subject. */
const cut = doc(
  [
    step('base', 'adjust', { exposure: 10 }),
    step('own', 'board', { opacity: 100, mask: 'area' }, 'g'),
    step('pic', 'image', { photos: ['p2'] }, 'g'),
    step('shade', 'adjust', { saturation: -5, mask: 'subject' }, 'g'),
  ],
  board('g'),
);

describe('what is on a layer saw', () => {
  it('is what is on the layer so far, not how the layer is laid, nor what is under it', () => {
    expect(holds(cut, set(cut, 'own', { opacity: 40 }), 'shade')).toBe(true);
    expect(holds(cut, set(cut, 'base', { exposure: -30 }), 'shade')).toBe(true);
    expect(holds(cut, set(cut, 'shade', { saturation: 5 }), 'shade')).toBe(
      true,
    );
    const moved = {
      placement: { x: 1, y: 1, width: 50, height: 50, rotation: 0 },
    };
    expect(holds(cut, set(cut, 'pic', moved), 'shade')).toBe(false);
    // The canvas it is on is another.
    const cropped = under(cut, step('crop', 'crop', { aspect: '1:1' }));
    expect(holds(cut, cropped, 'shade')).toBe(false);
  });

  it('is what is under the layer too, where the layer lets that through', () => {
    const passes = { ...cut, groups: { g: board('g', { passThrough: true }) } };
    expect(holds(cut, passes, 'shade')).toBe(false);
    const darker = set(passes, 'base', { exposure: -30 });
    expect(holds(passes, darker, 'shade')).toBe(false);
    expect(holds(passes, set(passes, 'own', { opacity: 40 }), 'shade')).toBe(
      true,
    );
    // Something on it looks at what is under it: a light wrap, a clone stamp of all.
    for (const looks of [
      step('wrap', 'light-wrap', {}, 'g'),
      step('stamp', 'clone', { sample: 'all', strokes: [] }, 'g'),
    ]) {
      const [base, own, pic, shade] = cut.steps;
      const wrapped = { ...cut, steps: [base, own, pic, looks, shade] };
      const lit = set(wrapped, 'base', { exposure: 90 });
      expect(holds(wrapped, lit, 'shade')).toBe(false);
      expect(holds(wrapped, set(wrapped, 'own', { opacity: 1 }), 'shade')).toBe(
        true,
      );
    }
    // Asked with what is under it (a hole filled from all).
    const through: AnswerLook = { saw: 'under', through: true };
    expect(
      holds(cut, set(cut, 'base', { exposure: 1 }), 'shade', through),
    ).toBe(false);
  });

  it('is the inner layer’s alone, on a layer in a layer', () => {
    const inner = doc(
      [
        step('base', 'adjust', { exposure: 10 }),
        step('own', 'board', {}, 'g'),
        step('beside', 'fill', { color: '#ffffff' }, 'g'),
        step('in', 'board', {}, 'h'),
        step('pic', 'image', { photos: ['p2'] }, 'h'),
        step('shade', 'adjust', { mask: 'subject' }, 'h'),
      ],
      board('g'),
      board('h', { parent: 'g' }),
    );
    const beside = set(inner, 'beside', { color: '#000000' });
    expect(holds(inner, beside, 'shade')).toBe(true);
    expect(holds(inner, set(inner, 'in', { opacity: 3 }), 'shade')).toBe(true);
    // The inner layer's own mask looks at what it is laid on.
    expect(holds(inner, beside, 'in')).toBe(false);
    expect(holds(inner, set(inner, 'pic', { fit: 'stretch' }), 'in')).toBe(
      true,
    );
    expect(holds(inner, set(inner, 'own', { opacity: 3 }), 'in')).toBe(true);
  });
});

describe('what a mask that looks at its own layer saw', () => {
  const whole: AnswerLook = { saw: 'own', to: 'shade' };

  it('is what is on the layer, and how the layer is moved and bent', () => {
    expect(photosSeen(cut, { step: 'own', look: whole })).toEqual(['p2']);
    for (const same of [
      set(cut, 'own', { opacity: 40, blend: 'multiply', maskFeather: 12 }),
      set(cut, 'base', { exposure: -30 }),
      over(cut, step('top', 'text', { text: 'Hi' })),
    ]) {
      expect(holds(cut, same, 'own', whole)).toBe(true);
    }
    const place = { x: 1, y: 1, width: 50, height: 50, rotation: 0 };
    for (const other of [
      set(cut, 'pic', { placement: place }),
      set(cut, 'shade', { saturation: 5 }),
      set(cut, 'own', { placement: place }),
      set(cut, 'own', { source: { x: 0, y: 0, width: 0.5, height: 1 } }),
      without(cut, 'shade'),
      under(cut, step('crop', 'crop', { aspect: '1:1' })),
    ]) {
      expect(holds(cut, other, 'own', whole)).toBe(false);
    }
  });

  it('is told from the same layer drawn less far, as the smaller copy is', () => {
    const part: AnswerLook = { saw: 'own', to: 'pic' };
    const dim = set(cut, 'shade', { saturation: 5 });
    expect(holds(cut, dim, 'own', part)).toBe(true);
    expect(holds(cut, dim, 'own', whole)).toBe(false);
    const empty: AnswerLook = { saw: 'own', to: 'own' };
    expect(holds(cut, without(cut, 'pic'), 'own', empty)).toBe(true);
  });

  it('is what a thing draws, not its opacity, blend and mask, nor what is under it', () => {
    const words = doc([
      step('base', 'adjust', { exposure: 10 }),
      step('words', 'text', { text: 'Hi', opacity: 90, ...SKY }),
      step('stamp', 'clone', { sample: 'all', strokes: [], ...SKY }),
    ]);
    const own: AnswerLook = { saw: 'own' };
    const laid = { opacity: 10, blend: 'multiply', maskFeather: 3 };
    expect(holds(words, set(words, 'words', laid), 'words', own)).toBe(true);
    expect(
      holds(words, set(words, 'base', { exposure: 1 }), 'words', own),
    ).toBe(true);
    expect(
      holds(words, set(words, 'words', { text: 'Ho' }), 'words', own),
    ).toBe(false);
    // A stamp draws what it copies.
    expect(
      holds(words, set(words, 'base', { exposure: 1 }), 'stamp', own),
    ).toBe(false);
  });
});

describe('what a blur by depth saw, the photo itself', () => {
  const itself: AnswerLook = { saw: 'photo' };
  const side = (id: string, kind: string, values = {}): Step => ({
    ...step(id, kind, values),
    photoSide: true,
  });
  const shot = doc([
    side('lens', 'lens-correction', { distortion: 5 }),
    step('light', 'adjust', { exposure: 10 }),
    step('soft', 'blur', { method: 'depth' }),
  ]);
  const at = (b: Doc) => holds(shot, b, 'soft', itself);
  const cropped = (doc: Doc, ...canvas: Step[]): Doc => ({
    ...doc,
    steps: [doc.steps[0], ...canvas, ...doc.steps.slice(1)],
  });

  it('is the same whatever crops it, turns it or is laid over it', () => {
    for (const same of [
      shot,
      set(shot, 'light', { exposure: -40 }),
      set(shot, 'soft', { focalDepth: 60 }),
      cropped(
        shot,
        step('turn', 'transform', { rotate: 90 }),
        step('crop', 'crop', { aspect: '1:1' }),
      ),
      over(shot, step('spot', 'heal', { strokes: [] })),
    ]) {
      expect(at(same)).toBe(true);
    }
  });

  it('is another once the lens, or the noise, is', () => {
    expect(at(set(shot, 'lens', { distortion: 6 }))).toBe(false);
    expect(at(change(shot, 'lens', { enabled: false }))).toBe(false);
    expect(
      at({ ...shot, steps: [side('fine', 'denoise'), ...shot.steps] }),
    ).toBe(false);
  });
});

/** The sky replaced: one hidden layer, its mask the sky, that others clip by. */
const replaced = doc(
  [
    step('light', 'adjust', { exposure: 5 }),
    step('m0', 'board', { ...SKY, maskFeather: 1 }, 'm'),
    step('fill', 'fill', { color: '#000000' }, 'm'),
    step('s0', 'board', { mask: 'layer', maskLayer: 'm' }, 's'),
    step('clouds', 'image', { photos: ['clouds'] }, 's'),
    step('tint', 'adjust', { mask: 'layer', maskLayer: 'm', saturation: 3 }),
  ],
  board('m', { enabled: false }),
  board('s'),
);

describe('what a layer drawn alone for others saw', () => {
  const there: AnswerLook = { saw: 'photo', of: 'm0' };

  it('is the photo where that layer lies: its own soft edge, and it shown, change nothing', () => {
    for (const same of [
      set(replaced, 'm0', { maskFeather: 20 }),
      { ...replaced, groups: { ...replaced.groups, m: board('m') } },
      set(replaced, 's0', { opacity: 50 }),
      set(replaced, 'clouds', { fit: 'stretch' }),
    ]) {
      expect(holds(replaced, same, 'm0', there, 's0')).toBe(true);
      expect(holds(replaced, same, 'm0', there, 'tint')).toBe(true);
    }
    const brighter = set(replaced, 'light', { exposure: 50 });
    expect(holds(replaced, brighter, 'm0', there, 's0')).toBe(false);
    // Whoever drew it so is gone.
    expect(
      holds(replaced, without(replaced, 'tint'), 'm0', there, 'tint'),
    ).toBe(false);
  });

  it('is what the step that clips by it is drawn on, when that layer lies over it', () => {
    const user: AnswerLook = { saw: 'user' };
    const [light, , , , , tint] = replaced.steps;
    const above: Doc = {
      ...replaced,
      steps: [light, tint, ...replaced.steps.slice(1, 3)],
    };
    expect(
      holds(above, set(above, 'm0', { maskFeather: 2 }), 'm0', user, 'tint'),
    ).toBe(true);
    expect(
      holds(above, set(above, 'light', { exposure: 1 }), 'm0', user, 'tint'),
    ).toBe(false);
  });

  it('is what is on it, for what is on it; all of the photo there where it reads that', () => {
    const inside = doc(
      [
        step('light', 'adjust', { exposure: 5 }),
        step('m0', 'board', {}, 'm'),
        step('pic', 'image', { photos: ['p2'] }, 'm'),
        step('shade', 'adjust', { mask: 'subject' }, 'm'),
        step('again', 'instance', { of: 'm' }),
      ],
      board('m'),
    );
    const at = (b: Doc) => holds(inside, b, 'shade', UNDER, 'again');
    expect(at(inside)).toBe(true);
    expect(at(set(inside, 'light', { exposure: 1 }))).toBe(true);
    expect(at(set(inside, 'm0', { opacity: 1 }))).toBe(true);
    expect(at(set(inside, 'pic', { fit: 'stretch' }))).toBe(false);
  });

  it('is another layer, and what that lies on, for a mask that looks at it', () => {
    const layer: AnswerLook = { saw: 'layer', of: 'pic' };
    const looks = doc([
      step('light', 'adjust', { exposure: 5 }),
      step('pic', 'image', { photos: ['p2'] }),
      step('dim', 'adjust', {
        mask: 'area',
        maskSelection: {
          parts: [{ op: 'add', shape: { kind: 'subject', from: 'pic' } }],
          feather: 0,
          invert: false,
        },
      }),
    ]);
    expect(
      holds(looks, set(looks, 'dim', { saturation: 9 }), 'dim', layer),
    ).toBe(true);
    expect(
      holds(looks, set(looks, 'pic', { fit: 'stretch' }), 'dim', layer),
    ).toBe(false);
    expect(
      holds(looks, set(looks, 'light', { exposure: 9 }), 'dim', layer),
    ).toBe(false);
    expect(photosSeen(looks, { step: 'dim', look: layer })).toEqual(['p2']);
    // A hole cut by a layer: that layer too.
    const hole = doc([
      step('light', 'adjust', {}),
      step('shape', 'shape', { shape: 'ellipse' }),
      step('erase', 'inpaint', {
        fill: 'model',
        mask: 'layer',
        maskLayer: 'shape',
      }),
    ]);
    const by: AnswerLook = { saw: 'under', with: ['shape'] };
    expect(holds(hole, set(hole, 'erase', { opacity: 5 }), 'erase', by)).toBe(
      true,
    );
    expect(
      holds(hole, set(hole, 'shape', { shape: 'rect' }), 'erase', by),
    ).toBe(false);
  });
});

describe('a photo another reads', () => {
  it('shows the same while its shown layers are the same', () => {
    const photo = doc([
      step('light', 'adjust', { exposure: 5 }),
      { ...step('off', 'adjust', { saturation: 5 }), enabled: false },
    ]);
    expect(showTheSame(photo, set(photo, 'off', { saturation: 9 }))).toBe(true);
    expect(showTheSame(photo, set(photo, 'light', { exposure: 9 }))).toBe(
      false,
    );
  });
});
