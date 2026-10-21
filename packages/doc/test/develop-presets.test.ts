import { describe, expect, it } from 'vitest';

import {
  applyDevelopPreset,
  developPresetOf,
  type PhotoDocument,
  readDevelopPreset,
} from '../src';
import { add, after, EMPTY, tools } from './fixtures';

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
    // None: the photo as it was, but for parts the preset resets.
    const none = after(target, applyDevelopPreset(target, preset, 0));
    expect(own(none, 'layer:adjust')?.values.temperature).toBe(-10);
  });
});
