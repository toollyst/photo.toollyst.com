import {
  type FormValues,
  fieldSpec,
  type Placement,
  startValues,
} from '@photo/engine';
import { getTool, layerTools } from '@photo/engine-tools';
import { describe, expect, it } from 'vitest';

import {
  BOX_STARTS,
  changedValues,
  distortStep,
  editStepProp,
  groupIntoBoard,
  isResettable,
  KEPT_NAMES,
  KEPT_TYPES,
  makeFrame,
  ownValues,
  type PhotoDocument,
  RESET_TEXTS,
  RESET_TYPES,
  resetStepValues,
  updateStepValues,
  warpStep,
} from '../src';
import { after, EMPTY, layered } from './fixtures';

const FRAME = { width: 1000, height: 1000 };
const BOX = { x: 0.2, y: 0.1, width: 0.4, height: 0.5, rotation: 0 };

const stepOf = (photo: PhotoDocument, id: string) => {
  const step = photo.steps.find((each) => each.id === id);
  if (!step) throw new Error(`no step ${id}`);
  return step;
};
const valueAt = (photo: PhotoDocument, id: string, key: string) =>
  stepOf(photo, id).values[key];
const set = (photo: PhotoDocument, id: string, values: FormValues) =>
  after(
    photo,
    updateStepValues(
      photo,
      id,
      { ...stepOf(photo, id).values, ...values },
      FRAME,
    ),
  );
const changed = (photo: PhotoDocument, id: string) =>
  Object.fromEntries(changedValues(photo, stepOf(photo, id)));

describe('what is a setting', () => {
  const props = layerTools.flatMap((tool) =>
    Object.keys(tool.fields).map((key) => ({
      tool,
      kind: tool.id.slice('layer:'.length),
      key,
      type: fieldSpec(tool, key).type,
      told: fieldSpec(tool, key).told,
    })),
  );

  it('sorts every type of prop into a setting or something made', () => {
    const neither = props
      .filter(({ type }) => type !== 'text')
      .filter(({ type }) => RESET_TYPES.has(type) === KEPT_TYPES.has(type))
      .map(({ kind, key, type }) => `${kind}.${key}: ${type}`);
    expect(neither).toEqual([]);
  });

  it('sorts every text, by name', () => {
    const neither = props
      .filter(({ type }) => type === 'text')
      .filter(({ kind, key }) => {
        const is = (names: ReadonlySet<string>) =>
          names.has(key) || names.has(`${kind}.${key}`);
        return is(RESET_TEXTS) === is(KEPT_NAMES);
      })
      .map(({ kind, key }) => `${kind}.${key}`);
    expect(neither).toEqual([]);
  });

  it('names only props there are', () => {
    const there = new Set(
      props.flatMap(({ kind, key }) => [key, `${kind}.${key}`]),
    );
    expect(
      [...KEPT_NAMES, ...RESET_TEXTS].filter((name) => !there.has(name)),
    ).toEqual([]);
  });

  it('knows where every kind with a box starts', () => {
    const boxed = props
      .filter(({ type, told }) => type === 'transform' && !told)
      .map(({ kind }) => kind);
    expect([...new Set(boxed)].sort()).toEqual(Object.keys(BOX_STARTS).sort());
  });
});

describe('every layer kind', () => {
  it.each(layerTools.map((tool) => [tool.id] as const))(
    '%s: nothing differs as it is, and every setting changed goes back',
    (toolId) => {
      const tool = getTool(toolId);
      if (!tool) throw new Error(toolId);
      const { photo, id } = layered(EMPTY, toolId, {
        values: startValues(tool),
      });
      expect(changed(photo, id)).toEqual({});
      expect(resetStepValues(photo, id, { within: ownValues(toolId) })).toBe(
        null,
      );
      // Every own number, switch and select changed at once.
      const other: FormValues = {};
      const own = new Set(ownValues(toolId));
      for (const key of Object.keys(tool.fields)) {
        const spec = fieldSpec(tool, key);
        const start = stepOf(photo, id).values[key];
        if (spec.type === 'boolean') other[key] = !start;
        if (spec.type === 'number')
          other[key] = start === spec.min ? spec.min + 1 : spec.min;
        if (spec.type === 'select')
          other[key] =
            spec.options.find((option) => option.value !== start)?.value ??
            start;
      }
      const moved = set(photo, id, other);
      const edit = resetStepValues(moved, id, { within: [...own] });
      const back = edit ? after(moved, edit) : moved;
      // No own setting that shows still differs; nothing else moved.
      expect(
        Object.keys(changed(back, id)).filter((key) => own.has(key)),
      ).toEqual([]);
      for (const key of Object.keys(tool.fields)) {
        if (own.has(key) && isResettable(toolId, key)) continue;
        expect(valueAt(back, id, key), key).toEqual(valueAt(moved, id, key));
      }
    },
  );
});

describe('resetting', () => {
  it('puts one value back, as one undo apart from the drag before it', () => {
    const { photo, id } = layered(EMPTY, 'layer:adjust');
    const dragged = set(photo, id, { exposure: 40, contrast: 10 });
    expect(changed(dragged, id)).toEqual({
      exposure: 'value',
      contrast: 'value',
    });
    const edit = resetStepValues(dragged, id, { keys: ['exposure'] });
    expect(edit?.key).toBeUndefined();
    expect(edit?.live).toBeUndefined();
    const back = after(dragged, edit);
    expect(valueAt(back, id, 'exposure')).toBe(0);
    expect(valueAt(back, id, 'contrast')).toBe(10);
    // Written, not left out: actions and synced settings carry it.
    expect(Object.hasOwn(stepOf(back, id).values, 'exposure')).toBe(true);
    expect(resetStepValues(back, id, { keys: ['exposure'] })).toBe(null);
  });

  it('puts back a value an old document kept as an override', () => {
    const { photo, id } = layered(EMPTY, 'layer:adjust');
    const old: PhotoDocument = {
      ...photo,
      steps: photo.steps.map((step) =>
        step.id === id
          ? { ...step, overrides: { 'layer.exposure': 40, 'layer.tint': 5 } }
          : step,
      ),
    };
    expect(changed(old, id)).toEqual({ exposure: 'value', tint: 'value' });
    const back = after(old, resetStepValues(old, id, { keys: ['exposure'] }));
    expect(changed(back, id)).toEqual({ tint: 'value' });
    expect(stepOf(back, id).overrides).toBeUndefined();
  });

  it('puts back the values an option hid, once they show again', () => {
    const { photo, id } = layered(EMPTY, 'layer:blur');
    const made = set(set(photo, id, { radius: 40 }), id, { method: 'motion' });
    expect(changed(made, id)).toEqual({ method: 'value' });
    const all = after(
      made,
      resetStepValues(made, id, { within: ownValues('layer:blur') }),
    );
    expect(valueAt(all, id, 'method')).toBe('gaussian');
    expect(valueAt(all, id, 'radius')).toBe(1.5);
    // The method alone: the radius shows again, as it was set.
    const one = after(made, resetStepValues(made, id, { keys: ['method'] }));
    expect(changed(one, id)).toEqual({ radius: 'value' });
  });

  it('keeps where it is, how it blends and its mask when its own values go back', () => {
    const { photo, id } = layered(EMPTY, 'layer:text');
    const made = set(photo, id, {
      position: 'free',
      placement: BOX,
      opacity: 40,
      mask: 'rect',
      lineHeight: 2,
      text: 'Hello',
      margin: 9,
    });
    const back = after(
      made,
      resetStepValues(made, id, { within: ownValues('layer:text') }),
    );
    expect(stepOf(back, id).values).toMatchObject({
      position: 'free',
      opacity: 40,
      mask: 'rect',
      lineHeight: 1.2,
      text: 'Hello',
      margin: 9,
    });
    expect(valueAt(back, id, 'placement')).toMatchObject(BOX);
  });

  it('takes a mask off and keeps what was painted', () => {
    const { photo, id } = layered(EMPTY, 'layer:adjust');
    const strokes = [{ points: [0.1, 0.1, 0.2, 0.2], size: 10 }];
    const made = set(photo, id, { mask: 'brush', maskStrokes: strokes });
    const back = after(
      made,
      resetStepValues(made, id, { within: ['mask', 'maskStrokes'] }),
    );
    expect(valueAt(back, id, 'mask')).toBe('none');
    expect(valueAt(back, id, 'maskStrokes')).toEqual(
      valueAt(made, id, 'maskStrokes'),
    );
  });
});

describe('a box', () => {
  const moved = { x: 0.1, y: 0.3, width: 0.3, height: 0.2, rotation: 30 };
  const middle = (box: Placement) => [
    box.x + box.width / 2,
    box.y + box.height / 2,
  ];

  const boxed = Object.entries(BOX_STARTS).filter(([kind]) => kind !== 'board');
  it.each(boxed)('%s goes back to where it starts (%s)', (kind, start) => {
    const toolId = `layer:${kind}`;
    const { photo, id } = layered(EMPTY, toolId, {
      values: kind === 'text' ? { position: 'free' } : {},
    });
    const at = set(photo, id, { placement: BOX });
    // Where what was made is: not a change.
    if (start === 'turn') expect(changed(at, id).placement).toBeUndefined();
    const away = set(at, id, { placement: { ...moved, flipX: true } });
    expect(changed(away, id).placement).toBe(
      start === 'turn' ? 'turn' : 'value',
    );
    const edit = resetStepValues(away, id, { keys: ['placement'] }, FRAME);
    const back = valueAt(after(away, edit), id, 'placement') as Placement;
    expect(back.flipX).toBe(true);
    expect(back.rotation).toBe(0);
    if (start === 'turn') {
      expect(middle(back)).toEqual(middle(moved));
      expect([back.width, back.height]).toEqual([moved.width, moved.height]);
    } else {
      const tool = getTool(toolId);
      expect(back).toMatchObject(
        startValues(tool as NonNullable<typeof tool>).placement as object,
      );
    }
  });

  /** A shape on a layer: the layer's own step moves it all. */
  const onBoard = (toolId = 'layer:shape') => {
    const made = layered(EMPTY, toolId, { values: { placement: BOX } });
    const { id } = made;
    const photo = stepOf(made.photo, id).groupId
      ? made.photo
      : after(made.photo, groupIntoBoard(made.photo, [id], 'Smart object'));
    const board = photo.steps.find((step) => step.toolId === 'layer:board');
    if (!board) throw new Error('no board');
    return { photo, id, board: board.id };
  };

  it('of a layer is the whole picture', () => {
    const { photo, board } = onBoard();
    const away = set(photo, board, { placement: moved });
    expect(changed(away, board)).toEqual({ placement: 'value' });
    const back = after(
      away,
      resetStepValues(away, board, { keys: ['placement'] }),
    );
    expect(valueAt(back, board, 'placement')).toMatchObject({
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      rotation: 0,
    });
  });

  it('of a smart object, a warped layer and a bent box only turns back', () => {
    const smart = onBoard('layer:bitmap');
    const placed = set(smart.photo, smart.board, {
      placement: { ...moved, rotation: 0 },
    });
    expect(changed(placed, smart.board)).toEqual({});

    const { photo, board } = onBoard();
    const mesh = {
      columns: 2,
      rows: 2,
      points: [0, 0, 1, 0.2, 0, 1, 1, 1],
    };
    const warped = after(photo, warpStep(photo, board, mesh, FRAME));
    expect(changed(warped, board)).toEqual({});
    // Taken off again, its box is still its art's, not the whole picture.
    const flat = after(warped, warpStep(warped, board, null, FRAME));
    expect(changed(flat, board)).toEqual({});
    const turned = after(
      flat,
      editStepProp(flat, board, 'layer.placement', {
        ...(valueAt(flat, board, 'placement') as Placement),
        rotation: 20,
      }),
    );
    expect(changed(turned, board)).toEqual({ placement: 'turn' });

    const image = layered(EMPTY, 'layer:image', { values: { placement: BOX } });
    const bent = after(
      image.photo,
      distortStep(
        image.photo,
        image.id,
        [0.2, 0.1, 0.6, 0.2, 0.6, 0.6, 0.2, 0.6],
        FRAME,
      ),
    );
    expect(changed(bent, image.id).placement).toBeUndefined();
  });

  it('of a picture in a frame only turns back', () => {
    const { photo, id } = onBoard();
    const framed = after(
      photo,
      makeFrame(photo, { stepId: id, photoId: 'beach.jpg' }),
    );
    const fill = framed.steps.find((step) => step.toolId === 'layer:image');
    if (!fill) throw new Error('no fill');
    expect(changed(framed, fill.id).placement).toBeUndefined();
  });
});
