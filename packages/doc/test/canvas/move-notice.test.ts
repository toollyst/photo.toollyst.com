import type { FormValues } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  CROP_TOOL,
  moveNotice,
  PERSPECTIVE_CROP_TOOL,
  type Step,
  TURN_TOOL,
} from '../../src';

const PHOTO = { width: 1200, height: 800 };

const step = (toolId: string, values: FormValues = {}, more = {}): Step => ({
  id: toolId,
  toolId,
  values,
  enabled: true,
  ...more,
});
const lens = (values: FormValues) =>
  step('layer:lens-correction', values, { photoSide: true });
const text = step('layer:text', {
  text: 'Hi',
  position: 'free',
  placement: { x: 0.1, y: 0.1, width: 0.3, height: 0.1, rotation: 0 },
});
const tone = step('layer:adjust', { exposure: 1 });
const corners = (x: number) => ({
  top: { x1: x, y1: 0.1, x2: 0.9, y2: 0 },
  bottom: { x1: 0, y1: 0.9, x2: 1, y2: 1 },
});
const quad = (x: number) => step(PERSPECTIVE_CROP_TOOL, corners(x));

const said = (before: Step[], after: Step[]) => {
  const notice = moveNotice(
    { steps: before, groups: {} },
    { steps: after, groups: {} },
    PHOTO,
  );
  if (!notice) return null;
  const steps = notice.steps.map(({ toolId }) => toolId);
  return notice.kind === 'moved'
    ? [notice.by, ...steps]
    : [notice.kind, ...steps];
};

describe('what is said when the photo moves under what is on it', () => {
  it('is the same when it comes on and when it goes: a lens, a wide angle, corners, a trim, what it holds kept', () => {
    for (const each of [
      lens({ vertical: 20 }),
      step('layer:wide-angle', {}, { photoSide: true }),
      quad(0.1),
      step('layer:trim'),
      step('layer:content-aware-scale', { width: 80 }),
      step('layer:framing'),
    ]) {
      expect(said([text], [each, text])).toEqual(['on', each.toolId]);
      expect(said([each, text], [text])).toEqual(['off', each.toolId]);
      const hidden = { ...each, enabled: false };
      expect(said([each, text], [hidden, text])).toEqual(['off', each.toolId]);
      expect(said([hidden, text], [each, text])).toEqual(['on', each.toolId]);
      // Nothing with a place on the photo: nothing to say.
      expect(said([], [each])).toBeNull();
      expect(said([tone], [each, tone])).toBeNull();
    }
  });

  it('is nothing for a lens that leaves the picture where it is', () => {
    const plain = lens({ vignette: 40 });
    expect(said([text], [plain, text])).toBeNull();
    expect(said([plain, text], [text])).toBeNull();
    expect(said([plain, text], [lens({ vertical: 10 }), text])).toEqual([
      'on',
      'layer:lens-correction',
    ]);
  });

  it('is nothing over what stays: a crop and a turn, over straight corners and a lens too', () => {
    const crop = step(CROP_TOOL, {
      area: { x: 0.5, y: 0, width: 0.5, height: 1 },
    });
    const turn = step(TURN_TOOL, { rotate: 90, angle: 5 });
    for (const under of [[], [quad(0.1)], [lens({ vertical: 20 })]]) {
      expect(said([...under, text], [...under, crop, text])).toBeNull();
      expect(said([...under, text], [...under, turn, crop, text])).toBeNull();
    }
  });

  it('is said where a frame round the subject follows the crop', () => {
    const framing = step('layer:framing');
    const crop = step(CROP_TOOL, {
      area: { x: 0.5, y: 0, width: 0.5, height: 1 },
    });
    expect(said([framing, text], [crop, framing, text])).toEqual([
      'under',
      CROP_TOOL,
    ]);
    expect(said([crop, framing, text], [framing, text])).toEqual([
      'under',
      CROP_TOOL,
    ]);
  });

  it('is by what was set another way, a lens on already or its own frame', () => {
    const bent = (vertical: number) => lens({ vertical });
    expect(said([bent(12), text], [bent(20), text])).toEqual([
      'under',
      'layer:lens-correction',
    ]);
    const trim = step('layer:trim');
    expect(said([bent(12), trim, text], [bent(20), trim, text])).toEqual([
      'under',
      'layer:lens-correction',
    ]);
  });

  it('names the layers that work in a frame when the photo leans', () => {
    const blur = step('layer:blur', {
      scope: 'inside',
      area: { x: 0.2, y: 0.2, width: 0.3, height: 0.3 },
    });
    const all = { ...step('layer:pixelate', { scope: 'all' }), id: 'all' };
    const lean = (angle: number) => step(TURN_TOOL, { angle });
    expect(said([blur, all, text], [lean(3), blur, all, text])).toEqual([
      'level',
      'layer:blur',
    ]);
    // Said as it began to lean, not at each angle after, and not for turns.
    expect(said([lean(3), blur], [lean(4), blur])).toBeNull();
    expect(said([blur], [step(TURN_TOOL, { rotate: 90 }), blur])).toBeNull();
    expect(said([text], [lean(3), text])).toBeNull();
  });
});
