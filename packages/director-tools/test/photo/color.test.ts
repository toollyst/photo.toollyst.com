import { rgbProfile, writeIcc } from '@photo/engine';
import { describe, expect, test } from 'vitest';

import { gamutOf } from '../../src/check/gamut';
import { averageColor } from '../../src/check/sample';
import { createMemoryWindow, type MemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const documentOf = (window: MemoryWindow, photoId = 'beach.jpg') =>
  window.drafts.get(photoId) ?? window.committed.get(photoId);

const pixels = (width: number, ...colors: number[][]) => ({
  width,
  height: colors.length / width,
  data: new Uint8ClampedArray(colors.flat()),
});

const NONE = {
  photoId: null,
  reset: null,
  cmyk: null,
  intent: null,
  blackPoint: null,
  proof: null,
};

describe('color management for agents', () => {
  test('color_settings sets the press and the proof, and reset puts back the defaults', async () => {
    const window = createMemoryWindow();
    const { call } = await connectAgent(window, 'auto');
    const set = await call('color_settings', {
      ...NONE,
      cmyk: {
        dotGain: 15,
        separation: 'ucr',
        blackGeneration: null,
        blackLimit: null,
        totalLimit: 280,
      },
      proof: { paper: true, ink: null },
    });
    expect(set.data.color).toMatchObject({
      cmyk: {
        dotGain: 15,
        separation: 'ucr',
        totalLimit: 280,
        blackGeneration: 'medium',
      },
      intent: 'relative',
      blackPoint: true,
      proof: { paper: true, ink: true },
    });
    expect(documentOf(window)?.layout?.color).toEqual({
      cmyk: { dotGain: 15, separation: 'ucr', totalLimit: 280 },
      proof: { paper: true },
    });
    const reset = await call('color_settings', {
      ...NONE,
      reset: true,
      intent: 'perceptual',
    });
    expect(documentOf(window)?.layout?.color).toEqual({ intent: 'perceptual' });
    expect(reset.data.color).toMatchObject({
      intent: 'perceptual',
      cmyk: { dotGain: 17 },
    });
  });

  test('the gamut reading says how much will not print, and where', () => {
    const blue = [0, 0, 255, 255];
    const skin = [200, 160, 140, 255];
    const read = gamutOf(pixels(2, skin, blue, skin, skin), {});
    expect(read.outside).toBe(25);
    expect(read.box).toEqual({ x: 0.5, y: 0, width: 0.5, height: 0.5 });
    expect(gamutOf(pixels(1, skin), {})).toEqual({ outside: 0 });
  });

  test('a sample says its ink by the settings', () => {
    const white = averageColor(pixels(1, [255, 255, 255, 255]), {});
    expect(white?.cmyk).toEqual([0, 0, 0, 0]);
    const red = averageColor(pixels(1, [220, 30, 40, 255]), {});
    const [c, m, y] = red?.cmyk ?? [];
    expect(m).toBeGreaterThan(70);
    expect(y).toBeGreaterThan(50);
    expect(c).toBeLessThan(20);
  });

  test('a printer’s own profile is the press until taken away', async () => {
    const inkjet = writeIcc({
      ...rgbProfile('adobe-rgb').spec,
      deviceClass: 'prtr',
      name: 'Glossy paper',
    });
    const base64 = btoa(String.fromCharCode(...inkjet));
    const window = createMemoryWindow();
    const { call, attempt } = await connectAgent(window, 'auto');
    const set = await call('color_settings', { ...NONE, profile: base64 });
    expect(set.data.color).toMatchObject({ press: 'Glossy paper' });
    const kept = documentOf(window)?.layout?.color;
    expect(kept?.press?.name).toBe('Glossy paper');
    // An RGB printer has no ink to say.
    expect(
      averageColor(pixels(1, [220, 30, 40, 255]), kept ?? {})?.cmyk,
    ).toBeUndefined();
    const gone = await call('color_settings', { ...NONE, profile: '' });
    expect(gone.data.color).toMatchObject({ press: null });
    const wrong = await attempt('color_settings', {
      ...NONE,
      profile: btoa('not a profile at all, not at all, no'),
    });
    expect(wrong.result.isError).toBe(true);
  });
});
