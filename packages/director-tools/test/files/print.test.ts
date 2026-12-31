import { describe, expect, test } from 'vitest';

import { paperSize, printCheck } from '../../src/check/print';
import { createMemoryWindow } from '../../testing';
import { connectAgent } from '../connect';

describe('paper sizes', () => {
  test('by name, photo print or size with a unit', () => {
    expect(paperSize('A4')).toEqual([210, 297]);
    expect(paperSize(' a3 ')).toEqual([297, 420]);
    expect(paperSize('Letter')).toEqual([215.9, 279.4]);
    expect(paperSize('4x6')).toEqual([101.6, 152.4]);
    expect(paperSize('4×6 in')).toEqual([101.6, 152.4]);
    expect(paperSize('20x30cm')).toEqual([200, 300]);
    expect(paperSize('8.5 x 11 in')).toEqual([215.9, 279.4]);
    expect(paperSize('100x150mm')).toEqual([100, 150]);
  });

  test('none for what it doesn’t know', () => {
    expect(paperSize('20x30')).toBeNull();
    expect(paperSize('huge')).toBeNull();
    expect(paperSize('constructor')).toBeNull();
    expect(paperSize('0x10cm')).toBeNull();
  });
});

describe('printing a picture', () => {
  test('A4 at 150 dpi is acceptable, and 2× reaches 300', () => {
    expect(printCheck({ width: 1240, height: 1754 }, 'A4')).toEqual({
      paper: 'A4',
      cm: [21, 29.7],
      dpi: 150,
      verdict: 'acceptable',
      upscale: { factor: 2, dpi: 300 },
    });
  });

  test('turns the paper to the picture, and fills it', () => {
    // Landscape on A4: the long side is 29.7 cm; the short side limits it.
    const check = printCheck({ width: 3508, height: 2000 }, 'A4');
    expect(check?.cm).toEqual([29.7, 21]);
    expect(check?.dpi).toBe(242);
    expect(check?.verdict).toBe('acceptable');
  });

  test('says good at 300 or more, and the most there is when 4× is short', () => {
    expect(printCheck({ width: 3600, height: 5400 }, '4x6')).toEqual({
      paper: '4x6',
      cm: [10.2, 15.2],
      dpi: 900,
      verdict: 'good',
    });
    const tiny = printCheck({ width: 300, height: 400 }, 'A3');
    expect(tiny?.verdict).toBe('low');
    expect(tiny?.upscale).toEqual({ factor: 4, dpi: 97 });
  });
});

describe('check with a paper', () => {
  test('reports the dpi of the photo as it comes out', async () => {
    const window = createMemoryWindow([]);
    const { call } = await connectAgent(window, 'auto');
    await call('new_canvas', {
      width: 1240,
      height: 1754,
      background: '#ffffff',
      name: null,
      pages: null,
      gap: null,
    });
    const { data } = await call('check', { photoId: null, print: 'A4' });
    expect(data.print).toMatchObject({
      dpi: 150,
      verdict: 'acceptable',
      upscale: { factor: 2, dpi: 300 },
    });
    // Without a paper, nothing about printing.
    expect(
      (await call('check', { photoId: null, print: null })).data.print,
    ).toBeUndefined();
    await expect(
      call('check', { photoId: null, print: 'huge' }),
    ).rejects.toThrow('Unknown paper');
  });
});
