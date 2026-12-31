import type { FormValues, Placement } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addTextBox,
  type PhotoDocument,
  pathOnPicture,
  putPathOnPicture,
  putTextInShape,
  putTextOnPath,
  removeTextBox,
  setAreaTypeOptions,
  setTextBox,
  settle,
  takeTextOff,
  textBoxes,
  textStepProps,
  threadText,
  toggleLock,
  unthreadText,
} from '../../src';
import { after as applied, EMPTY, layered } from '../fixtures';

const FRAME = { width: 1000, height: 500 };

const add = (photo: PhotoDocument, toolId: string, values: FormValues) =>
  layered(photo, toolId, { values });

const BOX: Placement = { x: 0.1, y: 0.1, width: 0.3, height: 0.5, rotation: 0 };
const OTHER: Placement = {
  x: 0.6,
  y: 0.1,
  width: 0.3,
  height: 0.5,
  rotation: 0,
};

describe('putTextInShape', () => {
  it('wraps the text inside the shape’s outline and takes the shape in', () => {
    const text = add(EMPTY, 'layer:text', { text: 'Inside', size: 4 });
    const circle = add(text.photo, 'layer:shape', {
      shape: 'ellipse',
      placement: BOX,
    });
    const edit = putTextInShape(circle.photo, text.id, circle.id, FRAME);
    if (!edit) throw new Error('no edit');
    const after = settle(circle.photo, edit);
    expect(after.steps.some((step) => step.id === circle.id)).toBe(false);
    const props = textStepProps(after, text.id);
    expect(props).toMatchObject({
      position: 'free',
      fit: 'wrap',
      placement: BOX,
    });
    const area = props?.areaPath as { closed: boolean }[];
    expect(area.length).toBe(1);
    expect(area[0].closed).toBe(true);
  });

  it('keeps vertical type vertical: its columns run in the shape', () => {
    const text = add(EMPTY, 'layer:text', {
      text: '縦書き',
      orientation: 'vertical',
    });
    const circle = add(text.photo, 'layer:shape', {
      shape: 'ellipse',
      placement: BOX,
    });
    const edit = putTextInShape(circle.photo, text.id, circle.id, FRAME);
    const props = textStepProps(settle(circle.photo, edit as never), text.id);
    expect(props?.orientation).toBe('vertical');
  });

  it('leaves locked shapes and other text alone', () => {
    const text = add(EMPTY, 'layer:text', { text: 'Inside' });
    const other = add(text.photo, 'layer:text', { text: 'Not a shape' });
    expect(putTextInShape(other.photo, text.id, other.id, FRAME)).toBeNull();
    const circle = add(text.photo, 'layer:shape', { shape: 'ellipse' });
    const locked = applied(
      circle.photo,
      toggleLock(circle.photo, { stepId: circle.id }),
    );
    expect(putTextInShape(locked, text.id, circle.id, FRAME)).toBeNull();
  });
});

describe('threadText', () => {
  it('runs on into another box, its words joining the story', () => {
    const text = add(EMPTY, 'layer:text', {
      text: 'First part',
      position: 'free',
      placement: BOX,
    });
    const next = add(text.photo, 'layer:text', {
      text: 'second part',
      position: 'free',
      placement: OTHER,
    });
    const edit = threadText(next.photo, text.id, next.id);
    if (!edit) throw new Error('no edit');
    const after = settle(next.photo, edit);
    expect(after.steps.some((step) => step.id === next.id)).toBe(false);
    expect(textStepProps(after, text.id)).toMatchObject({
      text: 'First part\nsecond part',
      fit: 'wrap',
      frames: [OTHER],
    });
    const released = applied(after, unthreadText(after, text.id));
    expect(textStepProps(released, text.id)?.frames).toEqual([]);
    expect(unthreadText(released, text.id)).toBeNull();
  });

  it('threads into a shape’s box, and not into itself', () => {
    const text = add(EMPTY, 'layer:text', { text: 'Story' });
    const square = add(text.photo, 'layer:shape', {
      shape: 'rect',
      placement: OTHER,
    });
    const after = applied(
      square.photo,
      threadText(square.photo, text.id, square.id),
    );
    expect(textStepProps(after, text.id)?.frames).toEqual([OTHER]);
    expect(threadText(after, text.id, text.id)).toBeNull();
  });
});

describe('setAreaTypeOptions', () => {
  it('cuts area type into columns, and leaves point text', () => {
    const area = add(EMPTY, 'layer:text', {
      text: 'Two columns',
      size: 4,
      position: 'free',
      fit: 'wrap',
      placement: BOX,
    });
    const edit = setAreaTypeOptions(area.photo, area.id, {
      columns: 2,
      gutter: 200,
    });
    const props = textStepProps(applied(area.photo, edit), area.id);
    expect(props).toMatchObject({ areaColumns: 2, areaGutter: 200 });
    expect(edit?.label).toBe('Area type options');
    // As it is already: nothing to do.
    expect(
      setAreaTypeOptions(applied(area.photo, edit), area.id, { columns: 2 }),
    ).toBe(null);
    const point = add(EMPTY, 'layer:text', { text: 'Point', size: 4 });
    expect(setAreaTypeOptions(point.photo, point.id, { columns: 2 })).toBe(
      null,
    );
  });

  it('sets where the lines sit in the box and its first baseline', () => {
    const area = add(EMPTY, 'layer:text', {
      text: 'Low',
      size: 4,
      position: 'free',
      fit: 'wrap',
      placement: BOX,
    });
    const edit = setAreaTypeOptions(area.photo, area.id, {
      align: 'bottom',
      baseline: 'cap-height',
      baselineMin: 50,
    });
    expect(textStepProps(applied(area.photo, edit), area.id)).toMatchObject({
      areaAlign: 'bottom',
      areaBaseline: 'cap-height',
      areaBaselineMin: 50,
    });
  });
});

describe('a text’s boxes', () => {
  const text = add(EMPTY, 'layer:text', {
    text: 'One two three',
    position: 'free',
    fit: 'wrap',
    placement: BOX,
  });
  const THIRD = { ...OTHER, y: 0.7, height: 0.2 };
  const three = applied(
    applied(text.photo, addTextBox(text.photo, text.id, OTHER)),
    addTextBox(
      applied(text.photo, addTextBox(text.photo, text.id, OTHER)),
      text.id,
      THIRD,
    ),
  );

  it('are drawn, moved and dropped one by one', () => {
    expect(textBoxes(text.photo, text.id)).toEqual([BOX]);
    expect(textBoxes(three, text.id)).toEqual([BOX, OTHER, THIRD]);
    const wide = { ...OTHER, width: 0.35 };
    const moved = applied(three, setTextBox(three, text.id, 1, wide));
    expect(textBoxes(moved, text.id)).toEqual([BOX, wide, THIRD]);
    expect(setTextBox(three, text.id, 3, wide)).toBeNull();
    const without = applied(three, removeTextBox(three, text.id, 1));
    expect(textBoxes(without, text.id)).toEqual([BOX, THIRD]);
  });

  it('go on without the first: the next is the text’s own', () => {
    const without = applied(three, removeTextBox(three, text.id, 0));
    expect(textBoxes(without, text.id)).toEqual([OTHER, THIRD]);
    expect(removeTextBox(text.photo, text.id, 0)).toBeNull();
  });

  it('end at the photo’s edge as the text first runs on, however far down it was typed', () => {
    const typed = add(EMPTY, 'layer:text', {
      text: 'One two three',
      position: 'free',
      fit: 'wrap',
      placement: { ...BOX, y: 0.25, height: 1.5 },
    });
    const on = applied(typed.photo, addTextBox(typed.photo, typed.id, OTHER));
    expect(textBoxes(on, typed.id)).toEqual([
      { ...BOX, y: 0.25, height: 0.75 },
      OTHER,
    ]);
  });

  it('aren’t there for text that fills its box, or runs on a line', () => {
    const filled = add(EMPTY, 'layer:text', { text: 'A', position: 'free' });
    expect(textBoxes(filled.photo, filled.id)).toEqual([]);
    expect(addTextBox(filled.photo, filled.id, OTHER)).toBeNull();
  });
});

describe('a text on a line or in a shape', () => {
  const circle = add(EMPTY, 'layer:shape', {
    shape: 'ellipse',
    placement: BOX,
  });
  const text = add(circle.photo, 'layer:text', {
    text: 'Round and round',
    position: 'free',
    size: 5,
    placement: OTHER,
  });
  const ids = (photo: PhotoDocument) => photo.steps.map(({ id }) => id);

  it('leaves the shape where it is when it is to be kept', () => {
    for (const put of [putTextOnPath, putTextInShape]) {
      const kept = applied(
        text.photo,
        put(text.photo, text.id, circle.id, FRAME, { keep: true }),
      );
      expect(ids(kept)).toContain(circle.id);
      expect(textStepProps(kept, text.id)?.placement).toEqual(BOX);
      const used = applied(
        text.photo,
        put(text.photo, text.id, circle.id, FRAME),
      );
      expect(ids(used)).not.toContain(circle.id);
    }
  });

  it('comes off it in lines, as big as it was', () => {
    const on = applied(
      text.photo,
      putTextOnPath(text.photo, text.id, circle.id, FRAME, { keep: true }),
    );
    const off = applied(on, takeTextOff(on, text.id));
    expect(textStepProps(off, text.id)).toMatchObject({
      path: [],
      fit: 'wrap',
      size: 5,
      placement: BOX,
    });
    expect(takeTextOff(off, text.id)).toBeNull();
  });

  it('has a line whose points are moved as a path’s are', () => {
    const on = applied(
      text.photo,
      putTextOnPath(text.photo, text.id, circle.id, FRAME, { keep: true }),
    );
    expect(pathOnPicture(on, text.id, FRAME)).toBeNull();
    const line = pathOnPicture(on, text.id, FRAME, true);
    if (!line) throw new Error('no line');
    const moved = applied(
      on,
      putPathOnPicture(
        on,
        text.id,
        line.map((subpath) => ({
          ...subpath,
          points: subpath.points.map((point, i) =>
            i ? point : { ...point, x: point.x + 50 },
          ),
        })),
        FRAME,
      ),
    );
    const now = pathOnPicture(moved, text.id, FRAME, true);
    expect(now?.[0].points[0].x).toBeCloseTo(line[0].points[0].x + 50, 1);
    expect(now?.[0].points[1].x).toBeCloseTo(line[0].points[1].x, 1);
    expect(textStepProps(moved, text.id)?.text).toBe('Round and round');
    // A text in lines has no line of its own.
    expect(pathOnPicture(text.photo, text.id, FRAME, true)).toBeNull();
  });
});
