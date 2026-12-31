import type { LensProfile } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  carriedChanges,
  carryChanges,
  editStepProp,
  keptLensOf,
  LENS_TOOL,
  lensProfileOf,
  type PhotoDocument,
  setLensProfile,
  syncSettings,
} from '../../src';
import { add, after, EMPTY, tools } from '../fixtures';

const profile = (name: string, d2: number): LensProfile => ({
  name,
  distortion: [0, d2, 0, 0],
  red: [1, 0, 0],
  blue: [1, 0, 0],
  vignetting: [-0.3, 0, 0],
});

const WIDE = profile('Sony E 16mm f/2.8', -0.05);
const TELE = profile('Sony FE 85mm f/1.8', 0.01);

const lensStep = (photo: PhotoDocument) =>
  photo.steps.find((step) => step.toolId === LENS_TOOL && !step.groupId);

describe('lens profile', () => {
  it('goes on the photo’s own Lens correction, under its layers, one undo', () => {
    const photo = add(EMPTY, 'layer:text', { values: { text: 'Hi' } });
    const edit = setLensProfile(photo, WIDE, { vignetting: 50 });
    expect(edit?.label).toBe('Lens profile');
    const done = after(photo, edit);
    expect(tools(done)).toEqual([LENS_TOOL, 'layer:board', 'layer:text']);
    expect(lensProfileOf(done)).toEqual(WIDE);
    expect(lensStep(done)?.values.profileVignetting).toBe(50);
    expect(lensStep(done)?.values.profileDistortion).toBe(100);
    // Again: nothing to do.
    expect(setLensProfile(done, WIDE, { vignetting: 50 })).toBeNull();
    const off = after(done, setLensProfile(done, null));
    expect(lensProfileOf(off)).toBeNull();
    // Which it was is kept, and one turned on again is as it was.
    expect(keptLensOf(off)).toEqual({ ...WIDE, off: true });
    expect(setLensProfile(off, null)).toBeNull();
    expect(lensProfileOf(after(off, setLensProfile(off, WIDE)))).toEqual(WIDE);
    // Off where there is none: nothing.
    expect(setLensProfile(EMPTY, null)).toBeNull();
  });

  it('stays each photo’s own when settings sync', () => {
    const base = add(EMPTY, 'layer:adjust');
    const lead = after(base, setLensProfile(base, WIDE));
    const moved = after(
      lead,
      editStepProp(lead, lensStep(lead)?.id ?? '', 'layer.vertical', -30),
    );
    // Its own lens, already on.
    const other = after(EMPTY, setLensProfile(EMPTY, TELE));
    const synced = after(
      other,
      syncSettings(other, moved, ['lens'], 'lead.jpg'),
    );
    expect(lensStep(synced)?.values.vertical).toBe(-30);
    expect(lensProfileOf(synced)).toEqual(TELE);
    // A photo with none gets the sliders, not the lead's lens.
    const bare = after(EMPTY, syncSettings(EMPTY, moved, ['lens'], 'lead.jpg'));
    expect(lensStep(bare)?.values.vertical).toBe(-30);
    expect(lensProfileOf(bare)).toBeNull();
    // Auto sync carries the slider, not the lens.
    const changes = carriedChanges(lead, moved);
    expect(changes).toEqual([
      { toolId: LENS_TOOL, nth: 0, values: { vertical: -30 } },
    ]);
    const turned = after(EMPTY, setLensProfile(EMPTY, WIDE));
    const relensed = after(lead, setLensProfile(lead, TELE));
    expect(carriedChanges(lead, relensed)).toEqual([]);
    expect(
      lensProfileOf(after(turned, carryChanges(turned, changes, 'lead.jpg'))),
    ).toEqual(WIDE);
  });
});
