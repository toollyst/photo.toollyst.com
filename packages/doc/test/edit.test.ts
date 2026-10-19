import { describe, expect, it } from 'vitest';

import {
  BOARD_TOOL,
  chained,
  mixValues,
  type PhotoDocument,
  renameGroup,
  replaceStep,
  type Step,
  withoutSteps,
} from '../src';
import { EMPTY, layered, tools } from './fixtures';

describe('mixValues', () => {
  it('takes how a layer mixes, and nothing it draws', () => {
    const values = {
      text: 'SALE',
      color: '#ff0000',
      opacity: 40,
      blend: 'multiply',
      mask: 'brush',
      maskStrokes: [{ points: [0.1, 0.2], size: 3, erase: false }],
      maskFeather: 5,
    };
    const mix = mixValues(values);
    expect(mix).toEqual({
      opacity: 40,
      blend: 'multiply',
      mask: 'brush',
      maskStrokes: values.maskStrokes,
      maskFeather: 5,
    });
    // A copy: the new layer's strokes are its own.
    expect(mix.maskStrokes).not.toBe(values.maskStrokes);
  });
});

describe('replaceStep', () => {
  it('puts a new step where one was, without the old tool’s pins', () => {
    const step: Step = {
      id: 'old',
      toolId: 'layer:shape',
      values: { shape: 'rect' },
      enabled: false,
      groupId: 'board',
      locked: true,
      knobs: { shape: {} },
      overrides: { 'shape.fill': '#000000' },
    };
    const made = replaceStep(step, 'layer:path', { fill: '#ffffff' });
    expect(made).toEqual({
      id: made.id,
      toolId: 'layer:path',
      values: { fill: '#ffffff' },
      enabled: false,
      groupId: 'board',
      locked: true,
    });
    expect(made.id).not.toBe('old');
  });
});

describe('withoutSteps', () => {
  /** Text, then a shape on a layer of its own, then a second shape on the shape's layer. */
  function three() {
    const text = layered(EMPTY, 'layer:text');
    const shape = layered(text.photo, 'layer:shape');
    const more = layered(
      {
        ...shape.photo,
        selection: { kind: 'step', stepId: shape.id },
      },
      'layer:shape',
      { onSelected: true },
    );
    return { photo: more.photo, text: text.id, shapes: [shape.id, more.id] };
  }

  it('takes the steps out, keeping a layer something is still on', () => {
    const { photo, shapes } = three();
    const kept = withoutSteps(photo, [shapes[1]]);
    expect(kept.map((step) => step.toolId)).toEqual([
      BOARD_TOOL,
      'layer:text',
      BOARD_TOOL,
      'layer:shape',
    ]);
  });

  it('drops a layer they leave with nothing on it', () => {
    const { photo, shapes } = three();
    const kept: PhotoDocument = {
      ...photo,
      steps: withoutSteps(photo, shapes),
    };
    expect(tools(kept)).toEqual([BOARD_TOOL, 'layer:text']);
  });

  it('leaves a layer that was empty before', () => {
    const empty = layered(EMPTY, BOARD_TOOL).photo;
    const text = layered(empty, 'layer:text');
    const kept = withoutSteps(text.photo, [text.id]);
    // The text's own layer goes; the empty one under it stays.
    expect(kept).toEqual([empty.steps[0]]);
  });
});

describe('chained', () => {
  it('makes each edit on what the last one left, as one', () => {
    const text = layered(EMPTY, 'layer:text');
    const layerId =
      text.photo.steps.find((step) => step.id === text.id)?.groupId ?? '';
    const edit = chained(text.photo, [
      (now) => renameGroup(now, layerId, 'Title'),
      () => null,
      // Sees the name the first one gave.
      (now) => renameGroup(now, layerId, `${now.groups[layerId].name} 2`),
    ]);
    expect(edit?.label.split(', ')).toHaveLength(2);
    expect(edit?.groups?.[layerId].name).toBe('Title 2');
    expect(chained(text.photo, [() => null])).toBeNull();
  });
});
