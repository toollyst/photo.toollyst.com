import { describe, expect, it } from 'vitest';

import {
  applyDevelopPreset,
  developPresetAssets,
  developPresetOf,
  type PhotoDocument,
  readDevelopPreset,
} from '../../src';
import { add, after, EMPTY, tools } from '../fixtures';

/** Warmer and brighter in Adjust, the highlights down, a vignette, a crop, text. */
function developed(): PhotoDocument {
  let photo = add(EMPTY, 'layer:adjust', {
    values: { temperature: 30, exposure: 20, saturation: 10 },
  });
  photo = add(photo, 'layer:tone', { values: { highlights: -40 } });
  photo = add(photo, 'layer:vignette');
  photo = add(photo, 'layer:crop');
  return add(photo, 'layer:text', { values: { text: 'Hello' } });
}

const own = (photo: PhotoDocument, toolId: string) =>
  photo.steps.find((step) => step.toolId === toolId && !step.groupId);

const SKY = {
  mask: 'area',
  maskSelection: {
    parts: [{ op: 'add', shape: { kind: 'sky' } }],
    feather: 0,
    invert: false,
  },
};

describe('develop presets', () => {
  it('keep chosen parts of a photo’s own settings, never its layers', () => {
    const preset = developPresetOf(developed(), {
      name: ' Warm ',
      parts: ['white-balance', 'tone', 'layers'],
    });
    expect(preset?.name).toBe('Warm');
    expect(preset?.parts).toEqual(['white-balance', 'tone']);
    expect(preset?.steps.map((step) => step.toolId)).toEqual([
      'layer:adjust',
      'layer:tone',
    ]);
    // Read back as kept; what does not read, does not.
    expect(readDevelopPreset(JSON.parse(JSON.stringify(preset)))).toEqual(
      preset,
    );
    expect(readDevelopPreset({ name: 'x', parts: ['layers'], steps: [] })).toBe(
      null,
    );
    expect(developPresetOf(developed(), { name: ' ' })).toBeNull();
  });

  it('go on another photo: their parts set, the rest kept', () => {
    const preset = developPresetOf(developed(), {
      name: 'Warm',
      parts: ['white-balance', 'tone'],
    });
    if (!preset) throw new Error('no preset');
    const target = add(EMPTY, 'layer:adjust', {
      values: { temperature: -10, saturation: 50 },
    });
    const done = after(target, applyDevelopPreset(target, preset));
    expect(tools(done)).toEqual(['layer:adjust', 'layer:tone']);
    expect(own(done, 'layer:adjust')?.values).toMatchObject({
      temperature: 30,
      exposure: 20,
      // Presence is not in the preset: the photo's own.
      saturation: 50,
    });
    expect(own(done, 'layer:tone')?.values.highlights).toBe(-40);
    // Once on, again changes nothing.
    expect(applyDevelopPreset(done, preset)).toBeNull();
  });

  it('carry local adjustments, adaptive: the mask found on each photo, the amount on the settings', () => {
    let photo = add(EMPTY, 'layer:adjust', { values: { exposure: 20 } });
    photo = add(photo, 'layer:adjust', {
      values: { exposure: -40, ...SKY, maskFeather: 4 },
    });
    const preset = developPresetOf(photo, {
      name: 'Deep sky',
      parts: ['masks'],
    });
    if (!preset) throw new Error('no preset');
    // The photo's Adjust comes along for its parts' values: none are chosen.
    expect(
      preset.steps.map((step) => [step.values.exposure, step.values.mask]),
    ).toEqual([
      [20, 'none'],
      [-40, 'area'],
    ]);
    const target = add(EMPTY, 'layer:adjust', { values: { exposure: 5 } });
    const half = after(target, applyDevelopPreset(target, preset, 50));
    expect(
      half.steps.map((step) => [step.values.exposure, step.values.mask]),
    ).toEqual([
      [5, 'none'],
      // Half of the sky's own, from none.
      [-20, 'area'],
    ]);
    // The mask as kept.
    expect(half.steps[1].values.maskFeather).toBe(4);
  });

  it('go on as much as asked: none, half, twice as far', () => {
    const preset = developPresetOf(developed(), {
      name: 'Warm',
      parts: ['white-balance', 'tone'],
    });
    if (!preset) throw new Error('no preset');
    const target = add(EMPTY, 'layer:adjust', {
      values: { temperature: -10 },
    });
    const half = after(target, applyDevelopPreset(target, preset, 50));
    expect(own(half, 'layer:adjust')?.values).toMatchObject({
      temperature: 10,
      exposure: 10,
    });
    // A kind the photo lacks starts from its defaults.
    expect(own(half, 'layer:tone')?.values.highlights).toBe(-20);
    const twice = after(target, applyDevelopPreset(target, preset, 200));
    expect(own(twice, 'layer:adjust')?.values).toMatchObject({
      temperature: 70,
      exposure: 40,
    });
    expect(own(twice, 'layer:tone')?.values.highlights).toBe(-80);
    // None: the photo as it was.
    expect(applyDevelopPreset(target, preset, 0)).toBeNull();
  });

  it('come in by their opacity where no value is halfway', () => {
    const photo = add(add(EMPTY, 'layer:vignette'), 'layer:curve');
    const preset = developPresetOf(photo, { name: 'Dark' });
    if (!preset) throw new Error('no preset');
    const half = after(EMPTY, applyDevelopPreset(EMPTY, preset, 50));
    for (const kind of ['layer:vignette', 'layer:curve']) {
      expect(own(half, kind)?.values).toMatchObject({
        ...own(photo, kind)?.values,
        opacity: 50,
      });
    }
  });

  it('keep the files their settings name, and bring them when put on (RT-165)', () => {
    const table = new Blob(['float32 table'], {
      type: 'application/octet-stream',
    });
    let photo = add(EMPTY, 'layer:lut', {
      values: { lut: { name: 'Film.cube', asset: 'table-1' } },
    });
    // A local adjustment brushed and graded by hand: it draws itself.
    const painted = {
      mask: 'area',
      maskSelection: {
        parts: [
          { op: 'add', shape: { kind: 'sky' } },
          {
            op: 'subtract',
            shape: {
              kind: 'paint',
              strokes: [
                { erase: false, size: 5, points: [0.1, 0.1, 0.4, 0.2] },
              ],
            },
          },
        ],
        feather: 2,
        invert: false,
      },
    };
    photo = add(photo, 'layer:adjust', {
      values: { exposure: -30, ...painted },
    });
    const preset = developPresetOf(photo, {
      name: 'Film',
      parts: ['color', 'masks'],
    });
    if (!preset) throw new Error('no preset');
    expect(developPresetAssets(preset)).toEqual(['table-1']);
    // As a device keeps it: JSON, the table apart.
    const kept = readDevelopPreset(JSON.parse(JSON.stringify(preset)));
    if (!kept) throw new Error('not read');

    const target = add(EMPTY, 'layer:adjust', { values: { exposure: 5 } });
    const made = applyDevelopPreset(target, kept, 100, {
      'table-1': table,
      other: new Blob(['not named']),
    });
    expect(made?.assets).toEqual({ 'table-1': table });
    const done = after(target, made);
    const lut = own(done, 'layer:lut');
    expect(lut?.values.lut).toEqual({ name: 'Film.cube', asset: 'table-1' });
    const local = done.steps.find((step) => step.values.mask === 'area');
    expect(local?.values.maskSelection).toEqual(painted.maskSelection);
    expect(local?.values.exposure).toBe(-30);
    // Without its files, the settings still go on, naming the same ids.
    expect(applyDevelopPreset(target, kept)?.assets).toBeUndefined();
  });

  it('leave a mask of the photo’s own pixels or layers with that photo (RT-165)', () => {
    const area = (shape: Record<string, unknown>) => ({
      mask: 'area',
      maskSelection: {
        parts: [
          { op: 'add', shape: { kind: 'sky' } },
          { op: 'add', shape },
        ],
        feather: 0,
        invert: false,
      },
    });
    let photo = add(EMPTY, 'layer:adjust', {
      values: { exposure: -10, ...area({ kind: 'pixels', asset: 'alpha-1' }) },
    });
    photo = add(photo, 'layer:adjust', {
      values: { exposure: -20, ...area({ kind: 'layer', id: 'logo' }) },
    });
    photo = add(photo, 'layer:adjust', {
      values: { exposure: -30, ...area({ kind: 'subject', from: 'logo' }) },
    });
    photo = add(photo, 'layer:adjust', { values: { exposure: -40, ...SKY } });
    const preset = developPresetOf(photo, { name: 'Sky', parts: ['masks'] });
    expect(
      preset?.steps
        .filter((step) => step.values.mask === 'area')
        .map((step) => step.values.exposure),
    ).toEqual([-40]);
    expect(preset && developPresetAssets(preset)).toEqual([]);
  });
});
