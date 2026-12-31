import { describe, expect, it } from 'vitest';

import {
  aloneJobs,
  BOARD_TOOL,
  clipTo,
  jobOf,
  jobsOf,
  type PhotoDocument,
  type Step,
  samePicture,
  samePictureUpTo,
  stepsAreHeavy,
} from '../src';
import { after as commit, EMPTY, layered } from './fixtures';

/** Text at 40% on a hidden layer of its own. */
function hiddenText() {
  const made = layered(EMPTY, 'layer:text', {
    values: { opacity: 40, mask: 'rect' },
  });
  const step = made.photo.steps.find((each) => each.id === made.id);
  const layerId = step?.groupId ?? '';
  const photo: PhotoDocument = {
    ...made.photo,
    groups: {
      ...made.photo.groups,
      [layerId]: { ...made.photo.groups[layerId], enabled: false },
    },
  };
  return { photo, textId: made.id, layerId };
}

const props = (job: {
  layers: readonly { props: Record<string, unknown> }[];
}) => job.layers[0].props;

describe('aloneJobs', () => {
  it('draws a step on its own, shown, as it mixes', () => {
    const { photo, textId } = hiddenText();
    const [job] = aloneJobs(photo, textId);
    expect(job).toMatchObject({ id: textId, enabled: true });
    expect(job.board).toBeUndefined();
    expect(props(job)).toMatchObject({ opacity: 40, mask: 'rect' });
  });

  it('draws a step unmixed: full strength, without its mask', () => {
    const { photo, textId } = hiddenText();
    const [job] = aloneJobs(photo, textId, { unmixed: true });
    expect(job.enabled).toBe(true);
    expect(props(job)).toMatchObject({
      opacity: 100,
      blend: 'source-over',
      mask: 'none',
    });
  });

  it('draws a layer as a board, its own step too, though hidden', () => {
    const { photo, layerId } = hiddenText();
    const jobs = aloneJobs(photo, layerId);
    expect(jobs.map((job) => job.board)).toEqual([layerId, layerId]);
    expect(jobs.every((job) => job.enabled)).toBe(true);
    // Its own step stands for the layer.
    const own = photo.steps.find((step) => step.toolId === BOARD_TOOL);
    expect(aloneJobs(photo, own?.id ?? '')).toEqual(jobs);
  });

  it('draws a layer unmixed as its contents alone, loose', () => {
    const { photo, layerId, textId } = hiddenText();
    const jobs = aloneJobs(photo, layerId, { unmixed: true });
    expect(jobs.map((job) => job.id)).toEqual([textId]);
    expect(jobs[0]).toMatchObject({ enabled: true });
    expect(jobs[0].board).toBeUndefined();
  });

  it('draws nothing for what is not there', () => {
    expect(aloneJobs(EMPTY, 'nothing')).toEqual([]);
  });
});

describe('stepsAreHeavy', () => {
  it('sees a recipe that runs a model, by its tools and values', () => {
    expect(stepsAreHeavy([{ toolId: 'layer:adjust' }])).toBe(false);
    expect(stepsAreHeavy([{ toolId: 'layer:cutout' }])).toBe(true);
    expect(
      stepsAreHeavy([{ toolId: 'layer:fill', values: { mask: 'subject' } }]),
    ).toBe(true);
  });

  /** A shape clipped by text masked to the subject, the text hidden. */
  function clippedBySubject() {
    const text = layered(EMPTY, 'layer:text', { values: { mask: 'subject' } });
    const shape = layered(text.photo, 'layer:shape');
    const layerId =
      shape.photo.steps.find((step) => step.id === shape.id)?.groupId ?? '';
    const photo = commit(
      shape.photo,
      clipTo(shape.photo, { ids: [layerId], by: text.id, hide: true }),
    );
    return { photo, text: text.id };
  }

  it('sees a model in what a layer is clipped by, though it is hidden', () => {
    const { photo } = clippedBySubject();
    expect(stepsAreHeavy(photo.steps, photo.groups)).toBe(true);
  });

  it('leaves out what is hidden and clips nothing', () => {
    const { photo, text } = clippedBySubject();
    // Without the shape, the hidden text runs no model.
    const alone = photo.steps.filter(
      (step) =>
        step.id === text ||
        step.groupId === photo.steps.find((each) => each.id === text)?.groupId,
    );
    expect(stepsAreHeavy(alone, photo.groups)).toBe(false);
  });
});

describe("the document's resolution", () => {
  it('goes with a PDF output, so a page the same as the photo is that big', () => {
    const photo = layered(EMPTY, 'layer:pdf', {
      values: { size: 'fit' },
    }).photo;
    const pdf = (document: PhotoDocument) =>
      jobsOf(document).find((job) => job.layers[0]?.kind === 'pdf');
    expect(pdf(photo)?.layers[0].props.ppi).toBe(0);
    const printed = { ...photo, layout: { ppi: 300 } };
    expect(pdf(printed)?.layers[0].props.ppi).toBe(300);
    expect(samePicture(printed, photo)).toBe(false);
    expect(
      samePicture(printed, { ...photo, layout: { ppi: 300, units: 'mm' } }),
    ).toBe(true);
  });
});

it('two documents draw the same up to a step, whatever is over it', () => {
  const step = (id: string, more: Partial<Step> = {}): Step => ({
    id,
    toolId: 'layer:adjust',
    values: {},
    enabled: true,
    ...more,
  });
  const group = (name: string) => ({
    id: 'g',
    name,
    enabled: true,
    board: true,
  });
  const [a, b, c] = [step('a'), step('b', { groupId: 'g' }), step('c')];
  const made = { steps: [a, b, c], groups: { g: group('One') } };
  // The slider over it moves: the same up to there, not at it.
  const over = { ...made, steps: [a, b, { ...c }] };
  expect(samePictureUpTo(made, over, 'b')).toBe(true);
  expect(samePictureUpTo(made, over, 'c')).toBe(false);
  // One under it changed, came or went.
  expect(samePictureUpTo(made, { ...made, steps: [{ ...a }, b] }, 'b')).toBe(
    false,
  );
  expect(samePictureUpTo(made, { ...made, steps: [b, c] }, 'b')).toBe(false);
  // The layer one is on changed.
  const hidden = {
    ...made,
    groups: { g: { ...group('One'), enabled: false } },
  };
  expect(samePictureUpTo(made, hidden, 'b')).toBe(false);
  expect(samePictureUpTo(made, hidden, 'a')).toBe(true);
  expect(samePictureUpTo(made, made, 'gone')).toBe(false);
});

describe('jobsOf', () => {
  it('gives a step the very job it had while nothing of it changes', () => {
    const { photo, textId, layerId } = hiddenText();
    const before = jobsOf(photo);
    const again = jobsOf({ ...photo, steps: [...photo.steps] });
    for (const [i, job] of again.entries()) expect(job).toBe(before[i]);
    // Its layer shown: every step on it says otherwise.
    const shown = jobsOf({
      ...photo,
      groups: {
        ...photo.groups,
        [layerId]: { ...photo.groups[layerId], enabled: true },
      },
    });
    const own = shown.find(({ id }) => id === textId);
    expect(own?.enabled).toBe(true);
    expect(before.find(({ id }) => id === textId)?.enabled).toBe(false);
    // One of its values another: that one alone is a new job.
    const edited = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === textId
          ? { ...step, values: { ...step.values, opacity: 50 } }
          : step,
      ),
    };
    const jobs = jobsOf(edited);
    expect(
      props(jobs.find(({ id }) => id === textId) ?? jobs[0]),
    ).toMatchObject({ opacity: 50 });
  });

  it('is as if made anew, whatever the others became', () => {
    // Text, a shape that pushes it aside, a hue and the gray over it, one
    // that is clipped by another: each says what others are.
    const text = layered(EMPTY, 'layer:text', {
      values: { position: 'free', fit: 'wrap' },
    });
    const shape = layered(text.photo, 'layer:shape', {});
    const hue = layered(shape.photo, 'layer:mixer', {});
    const own = (step: Step): Step =>
      step.toolId === 'layer:mixer' ? { ...step, groupId: undefined } : step;
    const steps = hue.photo.steps.map(own);
    const gray: Step = {
      id: 'gray',
      toolId: 'layer:black-white',
      values: {},
      enabled: true,
    };
    const set = (id: string, values: Step['values']) => (each: Step) =>
      each.id === id
        ? { ...each, values: { ...each.values, ...values } }
        : each;
    const wrapping = steps.map(set(shape.id, { textWrap: true }));
    const clipped = steps.map(
      set(text.id, { mask: 'layer', maskLayer: shape.id }),
    );
    for (const now of [
      steps,
      wrapping,
      steps,
      wrapping.map(set(shape.id, { textWrapOffset: 9 })),
      steps,
      [...steps, gray],
      steps,
      clipped,
      clipped.map(set(shape.id, { fill: '#123456' })),
      steps,
    ]) {
      const photo = { ...hue.photo, steps: now };
      expect(jobsOf(photo)).toEqual(now.map((step) => jobOf(photo, step)));
    }
  });
});
