import { describe, expect, test } from 'vitest';

import {
  applyComp,
  changeComp,
  editStepProps,
  readDocument,
  removeComp,
  saveComp,
  savedDocument,
  toggleStep,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const box = (x: number) => ({
  x,
  y: 0.1,
  width: 0.2,
  height: 0.2,
  rotation: 0,
});

describe('layer comps', () => {
  const first = layered(EMPTY, 'layer:shape', {
    values: { placement: box(0.1) },
  });
  const second = layered(first.photo, 'layer:shape', {
    values: { placement: box(0.5) },
  });
  const photo = second.photo;
  const stepOf = (doc: typeof photo, id: string) =>
    doc.steps.find((step) => step.id === id);

  test('brings back what was shown, where and how it looked', () => {
    const saved = saveComp(photo, { name: 'Version A' });
    let now = after(photo, saved);
    expect(now.comps?.[0]).toMatchObject({
      id: saved.result,
      name: 'Version A',
    });
    // Changed since: hidden, moved, faded, given a shadow.
    now = after(
      now,
      toggleStep(
        now,
        now.steps.findIndex((s) => s.id === first.id),
      ),
    );
    now = after(
      now,
      editStepProps(now, second.id, [
        ['layer.placement', box(0.7)],
        ['layer.opacity', 40],
        ['layer.styleShadow', true],
      ]),
    );
    const back = after(now, applyComp(now, saved.result));
    expect(stepOf(back, first.id)?.enabled).toBe(true);
    expect(stepOf(back, second.id)?.values).toMatchObject({
      placement: box(0.5),
      opacity: 100,
    });
    expect(stepOf(back, second.id)?.values.styleShadow).toBeUndefined();
    expect(applyComp(back, saved.result)).toBeNull();
  });

  test('only what it uses; updated, renamed, removed; kept in the file', () => {
    const saved = saveComp(photo, {
      name: 'Places',
      uses: { visibility: false, appearance: false },
    });
    let now = after(photo, saved);
    now = after(
      now,
      toggleStep(
        now,
        now.steps.findIndex((s) => s.id === first.id),
      ),
    );
    now = after(
      now,
      editStepProps(now, second.id, [['layer.placement', box(0.7)]]),
    );
    const back = after(now, applyComp(now, saved.result));
    expect(stepOf(back, first.id)?.enabled).toBe(false);
    expect(stepOf(back, second.id)?.values.placement).toEqual(box(0.5));
    // Made again from now: the move stays.
    const updated = after(
      now,
      changeComp(now, saved.result, { update: true, name: 'Moved' }),
    );
    expect(applyComp(updated, saved.result)).toBeNull();
    const read = readDocument(
      JSON.parse(JSON.stringify(savedDocument(updated))),
    );
    expect(read.comps).toEqual(updated.comps);
    const gone = after(updated, removeComp(updated, saved.result));
    expect(gone.comps).toBeUndefined();
  });
});
