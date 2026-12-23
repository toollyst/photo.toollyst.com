import { describe, expect, it } from 'vitest';

import {
  addLayer,
  jobsOf,
  loopThrough,
  otherPhotosOf,
  type PhotoDocument,
  photosShowing,
  settle,
  withoutLoops,
} from '../src';
import { add, EMPTY, layered } from './fixtures';

/** A photo showing `ids`, each on an image layer. */
const showing = (...ids: string[]) =>
  ids.reduce(
    (photo, id) => add(photo, 'layer:image', { values: { photos: [id] } }),
    EMPTY,
  );

const off = (photo: PhotoDocument, stepId: string): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) =>
    step.id === stepId ? { ...step, enabled: false } : step,
  ),
});

const sorted = (ids: Iterable<string>) => [...ids].sort();

describe('the photos that show a photo', () => {
  it('are itself, those that show it and those that show them', () => {
    const open = { a: showing('b'), b: showing('c'), c: EMPTY, d: EMPTY };
    expect(sorted(photosShowing(open, 'a'))).toEqual(['a']);
    expect(sorted(photosShowing(open, 'b'))).toEqual(['a', 'b']);
    expect(sorted(photosShowing(open, 'c'))).toEqual(['a', 'b', 'c']);
  });

  it('are found once each when they already go round', () => {
    const open = { a: showing('b'), b: showing('c'), c: showing('a') };
    expect(sorted(photosShowing(open, 'b'))).toEqual(['a', 'b', 'c']);
  });

  it('are not those with it only on a PDF’s pages, or on a hidden layer', () => {
    const { photo, id } = layered(EMPTY, 'layer:image', {
      values: { photos: ['p'] },
    });
    const open = {
      p: EMPTY,
      pages: add(EMPTY, 'layer:pdf', { values: { photos: ['p'] } }),
      hidden: off(photo, id),
    };
    expect(sorted(photosShowing(open, 'p'))).toEqual(['p']);
  });

  it('are those with it on a hidden layer another is clipped by', () => {
    const image = layered(EMPTY, 'layer:image', { values: { photos: ['p'] } });
    const clipped = add(off(image.photo, image.id), 'layer:fill', {
      values: { mask: 'layer', maskLayer: image.id },
    });
    expect(sorted(photosShowing({ p: EMPTY, clipped }, 'p'))).toEqual([
      'clipped',
      'p',
    ]);
    // In the loop, the layer drawn by it goes, not the hidden one.
    const { cut } = withoutLoops(jobsOf(clipped), new Set(['p']));
    expect(cut).toEqual([clipped.steps.at(-1)?.id]);
  });
});

describe('an edit that would make a loop', () => {
  const open = { a: showing('b'), b: EMPTY };

  it('is known by the photo it starts to show, itself too', () => {
    const showsB = photosShowing(open, 'b');
    expect(loopThrough(EMPTY, showing('a'), showsB)).toBe('a');
    expect(loopThrough(EMPTY, showing('b'), showsB)).toBe('b');
    expect(loopThrough(EMPTY, showing('c'), showsB)).toBeNull();
  });

  it('is not one of a photo already in a loop that shows nothing new', () => {
    const before = showing('a');
    expect(
      loopThrough(
        before,
        add(before, 'layer:adjust'),
        photosShowing(open, 'b'),
      ),
    ).toBeNull();
  });

  it('is not a PDF’s page, and a page is no reason to let a layer through', () => {
    const pages = add(EMPTY, 'layer:pdf', { values: { photos: ['a'] } });
    const showsB = photosShowing(open, 'b');
    expect(loopThrough(EMPTY, pages, showsB)).toBeNull();
    const both = add(pages, 'layer:image', { values: { photos: ['a'] } });
    expect(loopThrough(pages, both, showsB)).toBe('a');
  });
});

describe('the layers of a loop', () => {
  it('are off, and the others as they were', () => {
    const photo = add(showing('a', 'c'), 'layer:adjust');
    const jobs = jobsOf(photo);
    const made = withoutLoops(jobs, new Set(['a', 'b']));
    const looping = photo.steps.find(
      (step) => (step.values.photos as string[] | undefined)?.[0] === 'a',
    );
    expect(made.cut).toEqual([looping?.id]);
    for (const [i, job] of made.jobs.entries()) {
      if (job.id === looping?.id) expect(job.enabled).toBe(false);
      else expect(job).toBe(jobs[i]);
    }
    expect(withoutLoops(jobs, new Set(['x'])).jobs).toBe(jobs);
  });
});

describe('a layer that starts with the other open photos', () => {
  const open = { a: showing('b'), b: EMPTY, c: EMPTY };
  const startsWith = (toolId: string) => {
    const edit = addLayer(
      EMPTY,
      { toolId, name: toolId },
      otherPhotosOf(['a', 'b', 'c'], open, 'b'),
    );
    if (!edit) throw new Error('nothing to do');
    const { steps } = settle(EMPTY, edit);
    return steps.find((step) => step.toolId === toolId)?.values.photos;
  };

  it('leaves out one that would make a loop, unless only its file has it', () => {
    expect(startsWith('layer:collage')).toEqual(['c']);
    expect(startsWith('layer:pdf')).toEqual(['a', 'c']);
  });
});
