import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

const NONE = {
  format: null,
  quality: null,
  limitKB: null,
  fit: null,
  width: null,
  height: null,
  long: null,
  short: null,
  megapixels: null,
  percent: null,
  unit: null,
  enlarge: null,
  ppi: null,
  colorSpace: null,
  bits: null,
  sharpen: null,
  sharpenAmount: null,
  metadata: null,
  place: null,
  watermark: null,
  noWatermark: null,
  names: null,
  start: null,
};

describe('export with settings', () => {
  test('a preset, changed, made for the photos given or every open one', async () => {
    const window = createMemoryWindow(['a.jpg', 'b.png']);
    const { call } = await connectAgent(window, 'ask');
    const { data } = await call('export_photos', {
      photoIds: null,
      preset: 'for email',
      settings: {
        ...NONE,
        long: 800,
        names: '{name}-{n:2}',
        watermark: {
          text: '© Ana',
          picture: null,
          color: null,
          opacity: 60,
          size: null,
          anchor: 'bottom-left',
          inset: null,
        },
      },
      save: true,
    });
    expect(data.files.map((file: { photoId: string }) => file.photoId)).toEqual(
      ['a.jpg', 'b.png'],
    );
    const [made] = window.exportedWith;
    expect(made.save).toBe(true);
    expect(made.settings).toMatchObject({
      quality: 70,
      size: { fit: 'long', long: 800 },
      sharpen: { for: 'screen' },
      watermark: { text: '© Ana', opacity: 60, anchor: 'bottom-left' },
      naming: { template: '{name}-{n:2}' },
    });
  });

  test('a size past a canvas is kept as asked, and the file says it came out smaller', async () => {
    const window = createMemoryWindow(['a.jpg']);
    const { call } = await connectAgent(window, 'ask');
    const { data } = await call('export_photos', {
      photoIds: null,
      preset: null,
      settings: { ...NONE, fit: 'long', long: 30000, enlarge: true },
      save: null,
    });
    // Not cut on the way in (it was 16,384).
    expect(window.exportedWith[0].settings.size).toMatchObject({
      fit: 'long',
      long: 30000,
    });
    const [file] = data.files;
    expect(file).toMatchObject({ width: 16384, height: 12288 });
    expect(file.note).toContain('Asked 30000 × 22500 px');
  });

  test('at a bit depth, kept by a preset', async () => {
    const window = createMemoryWindow(['a.jpg']);
    const { call, attempt } = await connectAgent(window, 'propose');
    await call('export_photos', {
      photoIds: null,
      preset: 'for print',
      settings: { ...NONE, bits: 16 },
      save: null,
    });
    expect(window.exportedWith[0].settings).toMatchObject({
      format: 'tiff',
      bits: 16,
    });
    // Not given: the preset's, Auto.
    await call('export_photos', {
      photoIds: null,
      preset: null,
      settings: NONE,
      save: null,
    });
    expect(window.exportedWith[1].settings.bits).toBe('auto');
    // Only the depths the output layer has.
    const odd = await attempt('export_photos', {
      photoIds: null,
      preset: null,
      settings: { ...NONE, bits: 12 },
      save: null,
    });
    expect(odd.result.isError).toBe(true);
    const saved = await call('export_presets', {
      action: 'save',
      name: 'Deep TIFF',
      from: 'For print',
      settings: { ...NONE, bits: 32 },
    });
    expect(
      saved.data.presets.find(
        (preset: { name: string }) => preset.name === 'Deep TIFF',
      ).settings,
    ).toMatchObject({ format: 'tiff', bits: 32 });
    await call('export_photos', {
      photoIds: null,
      preset: 'deep tiff',
      settings: null,
      save: null,
    });
    expect(window.exportedWith[2].settings.bits).toBe(32);
  });

  test('words of any size, screens to 1000×; a picture past the photo’s width refused, not cut (RT-139)', async () => {
    const window = createMemoryWindow(['a.jpg', 'logo.png']);
    const { call, attempt } = await connectAgent(window, 'ask');
    const mark = {
      text: '© Ana',
      picture: null,
      color: null,
      opacity: null,
      size: 80,
      anchor: null,
      inset: null,
    };
    await call('export_photos', {
      photoIds: ['a.jpg'],
      preset: null,
      settings: {
        ...NONE,
        watermark: mark,
        screens: [{ scale: 1000, suffix: '@1000x', format: 'png' }],
      },
      save: null,
    });
    expect(window.exportedWith[0].settings).toMatchObject({
      watermark: { text: '© Ana', size: 80 },
      screens: [{ scale: 1000, suffix: '@1000x' }],
    });
    const wide = await attempt('export_photos', {
      photoIds: ['a.jpg'],
      preset: null,
      settings: {
        ...NONE,
        watermark: { ...mark, text: null, picture: 'logo.png', size: 150 },
      },
      save: null,
    });
    expect(wide.result.isError).toBe(true);
    expect(wide.text).toContain('1–100%');
  });

  test('an unknown preset or photo is refused, saying what there is', async () => {
    const { attempt } = await connectAgent(
      createMemoryWindow(['a.jpg']),
      'ask',
    );
    const { result, text } = await attempt('export_photos', {
      photoIds: ['a.jpg'],
      preset: 'Nope',
      settings: null,
      save: null,
    });
    expect(result.isError).toBe(true);
    expect(text).toContain('For email');
    const missing = await attempt('export_photos', {
      photoIds: ['zz.jpg'],
      preset: null,
      settings: null,
      save: null,
    });
    expect(missing.result.isError).toBe(true);
  });

  test('a preset keeps its picture watermark’s logo: it marks photos once that photo is closed', async () => {
    const window = createMemoryWindow(['a.jpg', 'logo.png']);
    const { call, attempt } = await connectAgent(window, 'auto');
    const mark = {
      text: null,
      picture: 'logo.png',
      color: null,
      opacity: 60,
      size: 20,
      anchor: null,
      inset: null,
    };
    const saved = await call('export_presets', {
      action: 'save',
      name: 'Signed',
      from: null,
      settings: { ...NONE, watermark: mark },
    });
    const signed = saved.data.presets.find(
      (preset: { name: string }) => preset.name === 'Signed',
    );
    // The logo, not the photo's id, is what the preset names.
    expect(signed.settings.watermark).toMatchObject({
      picture: null,
      text: null,
      opacity: 60,
      size: 20,
      logo: { id: 'logo-logo-png', width: 1600, height: 1200 },
    });

    await call('close_photo', { photoId: 'logo.png' });
    await call('export_photos', {
      photoIds: ['a.jpg'],
      preset: 'Signed',
      settings: null,
      save: null,
    });
    expect(window.exportedWith[0].settings.watermark?.logo?.id).toBe(
      'logo-logo-png',
    );
    // Changed on the way, it keeps the logo; words in its place take it off.
    await call('export_photos', {
      photoIds: ['a.jpg'],
      preset: 'Signed',
      settings: {
        ...NONE,
        watermark: { ...mark, picture: null, opacity: 30 },
      },
      save: null,
    });
    expect(window.exportedWith[1].settings.watermark).toMatchObject({
      opacity: 30,
      logo: { id: 'logo-logo-png' },
    });
    await call('export_photos', {
      photoIds: ['a.jpg'],
      preset: 'Signed',
      settings: {
        ...NONE,
        watermark: { ...mark, picture: null, text: '© Ana' },
      },
      save: null,
    });
    expect(window.exportedWith[2].settings.watermark).toMatchObject({
      text: '© Ana',
      logo: null,
      picture: null,
    });

    // A closed photo can't be kept; a full disk says why; the presets stay.
    const closed = await attempt('export_presets', {
      action: 'save',
      name: 'Other',
      from: null,
      settings: { ...NONE, watermark: mark },
    });
    expect(closed.result.isError).toBe(true);
    expect(closed.text).toContain('The watermark’s picture is not open.');
    window.exportPresetsFailing = 'The disk is full.';
    const full = await attempt('export_presets', {
      action: 'save',
      name: 'Signed',
      from: 'For email',
      settings: null,
    });
    expect(full.result.isError).toBe(true);
    expect(full.text).toContain('Couldn’t save the preset: The disk is full.');
    expect(window.presets.map((preset) => preset.name)).toEqual(['Signed']);
    expect(window.presets[0].settings.watermark?.logo?.id).toBe(
      'logo-logo-png',
    );
  });

  test('keeps settings as a preset, and forgets it', async () => {
    const window = createMemoryWindow(['a.jpg']);
    const { call, attempt } = await connectAgent(window, 'propose');
    const saved = await call('export_presets', {
      action: 'save',
      name: 'Client proofs',
      from: 'For the web',
      settings: { ...NONE, format: 'webp', noWatermark: true },
    });
    const mine = saved.data.presets.find(
      (preset: { name: string }) => preset.name === 'Client proofs',
    );
    expect(mine).toMatchObject({
      builtIn: false,
      settings: { format: 'webp', size: { fit: 'long', long: 2048 } },
    });
    // A built-in name stays the app's.
    const clash = await attempt('export_presets', {
      action: 'save',
      name: 'Instagram',
      from: null,
      settings: null,
    });
    expect(clash.result.isError).toBe(true);
    await call('export_presets', {
      action: 'remove',
      name: 'Client proofs',
      from: null,
      settings: null,
    });
    expect(window.presets).toEqual([]);
    // Looking only: listed, not kept.
    const looking = await connectAgent(window, 'ask');
    const { data } = await looking.call('export_presets', {
      action: 'list',
      name: null,
      from: null,
      settings: null,
    });
    expect(data.presets.length).toBeGreaterThan(0);
    const refused = await looking.attempt('export_presets', {
      action: 'save',
      name: 'Mine',
      from: null,
      settings: null,
    });
    expect(refused.result.isError).toBe(true);
  });
});

test('folders kept up with are told, and brought up to date once what changed there is answered', async () => {
  const window = createMemoryWindow();
  const { call, attempt } = await connectAgent(window, 'auto');
  const preset = { from: null, settings: null };
  const told = await call('export_presets', {
    action: 'folders',
    name: null,
    ...preset,
  });
  expect(told.data.folders).toEqual([
    { id: 'prints', name: 'Prints', photos: 3, edited: 1 },
  ]);
  const keepUp = { action: 'keep_up', name: 'prints', ...preset };
  window.changedThere = ['a.jpg'];
  expect((await call('export_presets', keepUp)).data).toMatchObject({
    changed: ['a.jpg'],
  });
  expect(
    (await call('export_presets', { ...keepUp, changedThere: 'leave' })).data,
  ).toEqual({ files: 1, failed: [] });
  const gone = await attempt('export_presets', { ...keepUp, name: 'x' });
  expect(gone.result.isError).toBe(true);

  // Files of the person's are written over: not by one that only suggests.
  const asked = await connectAgent(window, 'propose');
  const no = await asked.attempt('export_presets', keepUp);
  expect(no.text).toContain('Auto');
});
