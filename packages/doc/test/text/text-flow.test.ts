import type { FormValues, Placement } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  type PhotoDocument,
  putTextInShape,
  setAreaTypeOptions,
  settle,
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
