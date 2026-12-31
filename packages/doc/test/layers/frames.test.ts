import { describe, expect, it } from 'vitest';

import {
  clippedBy,
  fillFrame,
  frameOf,
  jobsOf,
  makeFrame,
  type PhotoDocument,
} from '../../src';
import { after as commit, EMPTY, layered } from '../fixtures';

const BOX = { x: 0.2, y: 0.1, width: 0.4, height: 0.5, rotation: 0 };

/** An ellipse, and a text beside it, each on a layer of its own. */
function page() {
  const ellipse = layered(EMPTY, 'layer:shape', {
    values: { shape: 'ellipse', fill: '#ff000000', placement: BOX },
  });
  const text = layered(ellipse.photo, 'layer:text', { values: { text: 'A' } });
  return { photo: text.photo, ellipse: ellipse.id, text: text.id };
}

const stepOf = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id);

describe('frames', () => {
  it('turns a shape into a frame filled by an open photo, in one edit', () => {
    const { photo, ellipse } = page();
    const edit = makeFrame(photo, { stepId: ellipse, photoId: 'beach.jpg' });
    expect(edit?.label).toBe('Convert to frame');
    const framed = commit(photo, edit);
    const parts = frameOf(framed, ellipse);
    expect(parts).toEqual(edit?.result);
    expect(parts?.frameId).toBe(ellipse);
    // Hidden, and filled solid so all of it shows the picture.
    expect(stepOf(framed, ellipse)).toMatchObject({
      enabled: false,
      values: { fillStyle: 'solid', fill: '#000000' },
    });
    const [fill] = parts?.fills ?? [];
    expect(stepOf(framed, fill)).toMatchObject({
      toolId: 'layer:image',
      groupId: parts?.groupId,
      values: {
        photos: ['beach.jpg'],
        fit: 'cover',
        placement: {
          x: expect.closeTo(BOX.x),
          y: expect.closeTo(BOX.y),
          width: expect.closeTo(BOX.width),
          height: expect.closeTo(BOX.height),
        },
      },
    });
    expect(clippedBy(framed, fill)).toBe(ellipse);
    // The picture is drawn clipped by the hidden frame.
    const job = jobsOf(framed).find((each) => each.id === fill);
    expect(Object.keys(job?.clips ?? {})).toEqual([ellipse]);
    // The same id from the layer or the fill.
    expect(frameOf(framed, parts?.groupId as string)).toEqual(parts);
    expect(frameOf(framed, fill)).toEqual(parts);
  });

  it('puts a new photo in a frame in place of the one there', () => {
    const { photo, ellipse } = page();
    const framed = commit(
      photo,
      makeFrame(photo, { stepId: ellipse, photoId: 'beach.jpg' }),
    );
    const before = frameOf(framed, ellipse);
    const edit = fillFrame(framed, ellipse, 'city.jpg');
    expect(edit?.result).toBe(before?.fills[0]);
    const after = commit(framed, edit);
    expect(stepOf(after, before?.fills[0] as string)?.values.photos).toEqual([
      'city.jpg',
    ]);
    expect(frameOf(after, ellipse)?.fills).toHaveLength(1);
  });

  it('makes an empty frame of text, the photo going in after', () => {
    const { photo, text } = page();
    const empty = commit(photo, makeFrame(photo, { stepId: text }));
    expect(frameOf(empty, text)).toMatchObject({ frameId: text, fills: [] });
    const filled = commit(empty, fillFrame(empty, text, 'beach.jpg'));
    expect(frameOf(filled, text)?.fills).toHaveLength(1);
  });

  it('makes a frame of a step that shares its layer on a layer of its own', () => {
    const { photo: alone, id: ellipse } = layered(EMPTY, 'layer:shape', {
      values: { shape: 'ellipse', placement: BOX },
    });
    const { photo: shared, id: text } = layered(alone, 'layer:text', {
      onSelected: true,
    });
    const framed = commit(shared, makeFrame(shared, { stepId: ellipse }));
    const parts = frameOf(framed, ellipse);
    expect(framed.groups[parts?.groupId as string]?.name).toBe('Frame');
    expect(stepOf(framed, text)?.groupId).not.toBe(parts?.groupId);
  });

  it('leaves what can’t be a frame alone', () => {
    const { photo, ellipse } = page();
    const line = layered(photo, 'layer:shape', { values: { shape: 'line' } });
    expect(makeFrame(line.photo, { stepId: line.id })).toBeNull();
    const fill = layered(photo, 'layer:fill');
    expect(makeFrame(fill.photo, { stepId: fill.id })).toBeNull();
    // Already a frame; and a shown shape is no frame to fill.
    const framed = commit(photo, makeFrame(photo, { stepId: ellipse }));
    expect(makeFrame(framed, { stepId: ellipse })).toBeNull();
    expect(fillFrame(photo, ellipse, 'beach.jpg')).toBeNull();
  });
});
