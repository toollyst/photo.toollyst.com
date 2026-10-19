import { describe, expect, it } from 'vitest';

import {
  addFrame,
  animationOf,
  frameDocument,
  framePlan,
  moveFrame,
  removeFrame,
  setAnimation,
  setFrame,
  tweenFrames,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

/** A photo with a shape on a layer: its document, the shape's step and its layer. */
function scene() {
  const shape = layered(EMPTY, 'layer:shape', {
    values: {
      shape: 'rect',
      fill: '#ff0000',
      placement: { x: 0.1, y: 0.1, width: 0.2, height: 0.2, rotation: 0 },
    },
  });
  const step = shape.photo.steps.find((each) => each.id === shape.id);
  return { photo: shape.photo, id: shape.id, layer: step?.groupId as string };
}

describe('frame animation', () => {
  it('starts with the document as it is, then a copy of the frame before', () => {
    const { photo, id } = scene();
    expect(animationOf(photo)).toBeNull();
    const added = addFrame(photo, { delay: 200 });
    expect(added?.result).toBe(1);
    const two = after(photo, added);
    expect(animationOf(two)?.animation.frames).toEqual([
      { delay: 200, changes: [] },
      { delay: 200, changes: [] },
    ]);
    const hidden = after(
      two,
      setFrame(two, 1, { changes: [{ id, hidden: true }] }),
    );
    const three = after(hidden, addFrame(hidden));
    expect(animationOf(three)?.animation.frames[2].changes).toEqual([
      { id, hidden: true },
    ]);
    // Removing every frame removes the animation.
    let gone = three;
    for (let i = 2; i >= 0; i--) gone = after(gone, removeFrame(gone, i));
    expect(animationOf(gone)).toBeNull();
    expect(gone.steps.some((step) => step.toolId === 'layer:animation')).toBe(
      false,
    );
  });

  it('merges changes by layer, and a bare id takes them away', () => {
    const { photo, id } = scene();
    const two = after(photo, addFrame(photo));
    const moved = after(two, setFrame(two, 1, { changes: [{ id, dx: 0.5 }] }));
    const faded = after(
      moved,
      setFrame(moved, 1, {
        delay: 80,
        changes: [{ id, opacity: 40, dx: null }],
      }),
    );
    expect(animationOf(faded)?.animation.frames[1]).toEqual({
      delay: 80,
      changes: [{ id, opacity: 40 }],
    });
    const plain = after(faded, setFrame(faded, 1, { changes: [{ id }] }));
    expect(animationOf(plain)?.animation.frames[1].changes).toEqual([]);
    expect(setFrame(plain, 5, { delay: 10 })).toBeNull();
  });

  it('shows a frame: layers hidden, moved and faded, the document untouched', () => {
    const { photo, id, layer } = scene();
    const two = after(photo, addFrame(photo));
    const set = after(
      two,
      setFrame(two, 1, {
        changes: [
          { id, dx: 0.5, dy: 0.25 },
          { id: layer, opacity: 30 },
        ],
      }),
    );
    const shown = frameDocument(set, 1);
    const shape = shown.steps.find((each) => each.id === id);
    expect(shape?.values.placement).toMatchObject({ x: 0.6, y: 0.35 });
    const own = shown.steps.find(
      (each) => each.groupId === layer && each.toolId === 'layer:board',
    );
    expect(own?.values.opacity).toBe(30);
    // The first frame is the document.
    expect(frameDocument(set, 0)).toEqual(set);
    const hide = after(
      set,
      setFrame(set, 1, { changes: [{ id: layer, hidden: true }] }),
    );
    expect(frameDocument(hide, 1).groups[layer].enabled).toBe(false);
    expect(hide.groups[layer].enabled).toBe(true);
    // The worker draws the whole picture, the layer's steps with it.
    const plan = framePlan(hide, 1);
    expect(plan.draw).toEqual([]);
    expect(plan.under.some((job) => job.id === id)).toBe(true);
  });

  it('tweens place and opacity between two frames, fading what appears', () => {
    const { photo, id } = scene();
    const two = after(photo, addFrame(photo));
    const end = after(
      two,
      setFrame(two, 1, { changes: [{ id, dx: 0.4, opacity: 0 }] }),
    );
    const tweened = tweenFrames(end, 0, 1, 3);
    expect(tweened?.result).toEqual([1, 2, 3]);
    const frames = animationOf(after(end, tweened))?.animation.frames ?? [];
    expect(frames).toHaveLength(5);
    expect(frames[2].changes).toEqual([{ id, dx: 0.2, opacity: 50 }]);
    // A layer hidden at the start fades in.
    const hiddenFirst = after(
      end,
      setFrame(end, 0, { changes: [{ id, hidden: true }] }),
    );
    const fade = animationOf(
      after(hiddenFirst, tweenFrames(hiddenFirst, 0, 1, 1)),
    )?.animation.frames[1].changes[0];
    expect(fade).toMatchObject({ id, hidden: false });
  });

  it('moves frames and sets how it saves', () => {
    const { photo, id } = scene();
    const two = after(photo, addFrame(photo));
    const marked = after(
      two,
      setFrame(two, 1, { changes: [{ id, hidden: true }] }),
    );
    const swapped = after(marked, moveFrame(marked, 1, 0));
    expect(animationOf(swapped)?.animation.frames[0].changes).toEqual([
      { id, hidden: true },
    ]);
    const saved = after(
      swapped,
      setAnimation(swapped, { format: 'apng', loop: 3 }),
    );
    expect(animationOf(saved)?.animation).toMatchObject({
      format: 'apng',
      loop: 3,
    });
    expect(setAnimation(saved, { format: 'apng', loop: 3 })).toBeNull();
  });
});
