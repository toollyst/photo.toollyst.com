import { describe, expect, it } from 'vitest';

import {
  carriedChanges,
  carryChanges,
  editStepProp,
  type PhotoDocument,
  removeStep,
  syncPartsOf,
  syncSettings,
  toggleStep,
} from '../../src';
import { add, after, EMPTY, tools } from '../fixtures';

const own = (photo: PhotoDocument, toolId: string) =>
  photo.steps.find((step) => step.toolId === toolId && !step.groupId);

const idOf = (photo: PhotoDocument, toolId: string) =>
  own(photo, toolId)?.id ?? '';

/** A value of a photo's own step set, as a slider does. */
const set = (
  photo: PhotoDocument,
  toolId: string,
  prop: string,
  value: unknown,
) =>
  after(
    photo,
    editStepProp(photo, idOf(photo, toolId), `layer.${prop}`, value),
  );

/** One change carried from `before` → `now` of one photo onto `target`. */
function carried(
  before: PhotoDocument,
  now: PhotoDocument,
  target: PhotoDocument,
  parts?: Parameters<typeof carriedChanges>[2],
) {
  const edit = carryChanges(
    target,
    carriedChanges(before, now, parts),
    'lead.jpg',
  );
  return { edit, photo: edit ? after(target, edit) : target };
}

describe('auto sync', () => {
  it('carries the slider moved, not the rest of its part', () => {
    const lead = add(EMPTY, 'layer:adjust', { values: { exposure: 10 } });
    // Each photo's own exposure, matched apart.
    const other = add(EMPTY, 'layer:adjust', { values: { exposure: -30 } });
    const moved = set(lead, 'layer:adjust', 'contrast', 25);
    expect(carriedChanges(lead, moved)).toEqual([
      { toolId: 'layer:adjust', nth: 0, values: { contrast: 25 } },
    ]);
    const { edit, photo } = carried(lead, moved, other);
    expect(edit?.label).toBe('Auto sync from lead.jpg');
    expect(own(photo, 'layer:adjust')?.values).toMatchObject({
      contrast: 25,
      exposure: -30,
    });
    // The same step, nothing else moves.
    expect(photo.steps.map((step) => step.id)).toEqual(
      other.steps.map((step) => step.id),
    );
  });

  it('adds what the other photo lacks under its layers, with only the values set', () => {
    const lead = add(EMPTY, 'layer:adjust');
    const moved = set(lead, 'layer:adjust', 'temperature', 40);
    const other = add(EMPTY, 'layer:text');
    const { photo } = carried(EMPTY, moved, other);
    expect(tools(photo)).toEqual(['layer:adjust', 'layer:board', 'layer:text']);
    expect(own(photo, 'layer:adjust')?.values).toMatchObject({
      temperature: 40,
      exposure: 0,
    });
    // A step added carries as it is, e.g. a vignette.
    const vignetted = add(moved, 'layer:vignette');
    const second = carried(moved, vignetted, photo).photo;
    expect(tools(second)).toEqual([
      'layer:adjust',
      'layer:vignette',
      'layer:board',
      'layer:text',
    ]);
  });

  it('hides and takes away the same step on the other photo', () => {
    const lead = add(add(EMPTY, 'layer:tone'), 'layer:vignette');
    const other = add(add(EMPTY, 'layer:tone'), 'layer:vignette');
    const at = (photo: PhotoDocument, toolId: string) =>
      photo.steps.findIndex((step) => step.toolId === toolId);
    const hidden = after(lead, toggleStep(lead, at(lead, 'layer:vignette')));
    const once = carried(lead, hidden, other).photo;
    expect(own(once, 'layer:vignette')?.enabled).toBe(false);
    const gone = after(hidden, removeStep(hidden, at(hidden, 'layer:tone')));
    expect(tools(carried(hidden, gone, once).photo)).toEqual([
      'layer:vignette',
    ]);
  });

  it('carries only the parts chosen, and never layers or a face', () => {
    const lead = add(EMPTY, 'layer:adjust');
    const other = add(EMPTY, 'layer:adjust', { values: { exposure: 15 } });
    let moved = set(lead, 'layer:adjust', 'temperature', 30);
    moved = set(moved, 'layer:adjust', 'exposure', 50);
    const { photo } = carried(lead, moved, other, ['white-balance']);
    expect(own(photo, 'layer:adjust')?.values).toMatchObject({
      temperature: 30,
      exposure: 15,
    });
    const crop = add(lead, 'layer:crop');
    expect(carriedChanges(lead, crop, ['tone'])).toEqual([]);
    // Text on a layer is the photo's own; a face's points are where its face is.
    expect(carriedChanges(lead, add(lead, 'layer:text'))).toEqual([]);
    expect(carriedChanges(lead, add(lead, 'layer:face'))).toEqual([]);
  });

  it('carries a local adjustment to the other’s local one, not its Adjust', () => {
    const sky = {
      mask: 'area',
      maskSelection: {
        parts: [{ op: 'add', shape: { kind: 'sky' } }],
        feather: 0,
        invert: false,
      },
    };
    const lead = add(EMPTY, 'layer:adjust', { values: { exposure: 10 } });
    const other = add(EMPTY, 'layer:adjust', { values: { exposure: -30 } });
    // The sky darkened on the lead goes on the other as a local one.
    const masked = add(lead, 'layer:adjust', {
      values: { exposure: -50, ...sky },
    });
    const { photo } = carried(lead, masked, other);
    expect(
      photo.steps.map((step) => [step.values.exposure, step.values.mask]),
    ).toEqual([
      [-30, 'none'],
      [-50, 'area'],
    ]);
    // Moved again, it moves there, the other's own Adjust kept.
    const deeper = {
      ...masked,
      steps: masked.steps.map((step, index) =>
        index === 1
          ? { ...step, values: { ...step.values, exposure: -70 } }
          : step,
      ),
    };
    expect(carriedChanges(masked, deeper)).toEqual([
      {
        toolId: 'layer:adjust',
        masked: 'layer:adjust on sky',
        nth: 0,
        values: { exposure: -70 },
      },
    ]);
    const next = carried(masked, deeper, photo).photo;
    expect(next.steps.map((step) => step.values.exposure)).toEqual([-30, -70]);
  });

  it('has nothing to do when nothing carried changes the other photo', () => {
    const lead = add(EMPTY, 'layer:adjust', { values: { contrast: 20 } });
    const moved = set(lead, 'layer:adjust', 'contrast', 30);
    const other = add(EMPTY, 'layer:adjust', { values: { contrast: 30 } });
    expect(carried(lead, moved, other).edit).toBeNull();
    expect(carryChanges(other, [], 'a')).toBeNull();
  });
});

describe('profiles in sync', () => {
  it('are their own part: Adjust’s profile and amount', () => {
    const lead = add(EMPTY, 'layer:adjust', {
      values: { profile: 'vivid', profileAmount: 140 },
    });
    expect(syncPartsOf(lead)).toEqual(['profile']);
    const other = add(EMPTY, 'layer:adjust', { values: { exposure: 20 } });
    const synced = after(other, syncSettings(other, lead, ['profile'], 'a'));
    expect(own(synced, 'layer:adjust')?.values).toMatchObject({
      profile: 'vivid',
      profileAmount: 140,
      exposure: 20,
    });
  });
});
