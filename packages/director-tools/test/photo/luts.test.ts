import { describe, expect, test } from 'vitest';

import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

/*
 * The LUTs the person keeps on the device, as an agent finds one and puts
 * it on by its name: the same step in the same place as a press on it.
 */

const steps = (window: ReturnType<typeof createMemoryWindow>) =>
  window.committed.get('a.jpg')?.steps ?? [];

const LUTS = { photoId: 'a.jpg', find: null, name: null, folder: null };

function windowOf() {
  const window = createMemoryWindow(['a.jpg']);
  window.luts = [
    { id: '1', name: 'Kodak', folder: 'V-Log / Film', star: true },
    { id: '2', name: 'Fuji', folder: 'V-Log / Film' },
    { id: '3', name: 'Kodak', folder: 'Rec709' },
    { id: '4', name: 'Loose', folder: '', title: 'Teal and orange' },
    { id: '5', name: 'Moved', folder: '', gone: true },
  ];
  return window;
}

describe('the LUTs kept on the device', () => {
  test('are listed by their folders, or those found', async () => {
    const { call } = await connectAgent(windowOf(), 'ask');
    const all = await call('luts', { ...LUTS, action: 'list' });
    expect(all.data).toEqual({
      starred: ['Kodak'],
      folders: {
        'V-Log / Film': ['Kodak', 'Fuji'],
        Rec709: ['Kodak'],
        '': ['Loose', 'Moved'],
      },
    });
    const found = await call('luts', {
      ...LUTS,
      action: 'list',
      find: 'teal',
    });
    expect(found.data).toEqual({ folders: { '': ['Loose'] } });
  });

  test('one is put on by its name, the photo’s one LUT, and the next in its place at its strength', async () => {
    const window = windowOf();
    const { call } = await connectAgent(window, 'auto');
    const { data } = await call('luts', {
      ...LUTS,
      action: 'use',
      name: 'fuji',
    });
    expect(data).toMatchObject({ changed: true, stepId: expect.any(String) });
    expect(steps(window)).toMatchObject([
      {
        toolId: 'layer:lut',
        values: { lut: { name: 'Fuji', asset: 'lut-2' } },
      },
    ]);
    expect(window.assets.has('lut-2')).toBe(true);
    await call('set_values', {
      photoId: 'a.jpg',
      stepId: data.stepId,
      values: { opacity: 40 },
      props: null,
    });
    await call('luts', {
      ...LUTS,
      action: 'use',
      name: 'Kodak',
      folder: 'Rec709',
    });
    expect(steps(window)).toMatchObject([
      { values: { lut: { asset: 'lut-3' }, opacity: 40 } },
    ]);
  });

  test('a name two have needs its folder; one not kept, or whose file is gone, says so', async () => {
    const window = windowOf();
    const { attempt } = await connectAgent(window, 'auto');
    const use = async (name: string | null) =>
      (await attempt('luts', { ...LUTS, action: 'use', name })).text;
    expect(await use('Kodak')).toContain('V-Log / Film');
    expect(await use('Portra')).toContain('no LUT named “Portra”');
    expect(await use('Moved')).toContain('isn’t where it was');
    expect(await use(null)).toContain('`name`');
    expect(steps(window)).toEqual([]);
  });

  test('looking may list, not put one on', async () => {
    const window = windowOf();
    const { attempt } = await connectAgent(window, 'ask');
    const refused = await attempt('luts', {
      ...LUTS,
      action: 'use',
      name: 'Fuji',
    });
    expect(refused.text).toContain('Not allowed');
    expect(steps(window)).toEqual([]);
  });

  test('on an empty canvas it lies on top of what is there', async () => {
    const window = windowOf();
    window.blanks.add('a.jpg');
    const { call } = await connectAgent(window, 'auto');
    await call('add_layer', {
      photoId: 'a.jpg',
      toolId: 'layer:text',
      values: { text: 'Poster' },
      layerId: null,
    });
    await call('luts', { ...LUTS, action: 'use', name: 'Fuji' });
    expect(steps(window).at(-1)?.toolId).toBe('layer:lut');
    expect(steps(window).at(-1)?.groupId).toBeUndefined();
  });
});
