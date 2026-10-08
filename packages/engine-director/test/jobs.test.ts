import { describe, expect, it } from 'vitest';

import { aloneJobs, BOARD_TOOL, type PhotoDocument } from '../src';
import { EMPTY, layered } from './fixtures';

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

const props = (job: { layers: { props: Record<string, unknown> }[] }) =>
  job.layers[0].props;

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
