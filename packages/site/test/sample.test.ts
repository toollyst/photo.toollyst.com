import { describe, expect, it } from 'vitest';

import {
  checksOf,
  creditsOf,
  finalImage,
  isCheck,
  LICENSES,
  SAMPLES,
  type Sample,
  type SampleStep,
  sharesAlike,
  toolsOf,
} from '../src/entities/sample';
import { sampleMetadata } from '../src/pages/sample/model/content';

const step = (tool: string): SampleStep => ({ name: 'A step', say: '', tool });
const sample = (...tools: string[]): Sample => ({
  id: 'a-sample',
  kind: 'design',
  title: 'A sample',
  request: '',
  width: 1080,
  height: 1080,
  widest: 1,
  credit: 'no photo',
  steps: tools.map(step),
});

describe('a sample’s steps', () => {
  it('counts a step as a check when check is among its tools', () => {
    expect(isCheck(step('check'))).toBe(true);
    expect(isCheck(step('variables, check'))).toBe(true);
    expect(isCheck(step('check, set_values'))).toBe(true);
    expect(isCheck(step('add_layer · text'))).toBe(false);
    expect(checksOf(sample('open_file', 'check', 'check, select_area'))).toBe(
      2,
    );
  });

  it('lists the tools and the layers as recorded, once each', () => {
    expect(
      toolsOf(
        sample(
          'open_file',
          'add_layer · fill, pattern',
          'set_values, add_layer · adjust',
          'add_layer · shape …',
          'check',
          'check',
        ),
      ),
    ).toEqual([
      'open_file',
      'add_layer',
      'fill',
      'pattern',
      'set_values',
      'adjust',
      'shape',
      'check',
    ]);
  });

  it('never fills in what a record cut short', () => {
    for (const each of SAMPLES)
      for (const tool of toolsOf(each)) {
        expect(tool).not.toContain('…');
        expect(tool.trim()).toBe(tool);
        expect(tool).not.toBe('');
      }
  });
});

describe('a sample’s photos', () => {
  it('says whose photo each sample works on, where from and under what license, or that it has none', () => {
    for (const each of SAMPLES) {
      if (each.credit === 'no photo') continue;
      expect(each.credit.length, each.id).toBeGreaterThan(0);
      for (const photo of each.credit) {
        expect(photo.by.trim(), each.id).not.toBe('');
        expect(photo.url, each.id).toMatch(/^https:\/\//);
        expect(LICENSES[photo.license], each.id).toBeDefined();
        // A share-alike license asks for what was changed to be said.
        if (photo.license === 'cc-by-sa-3.0')
          expect(photo.changed, each.id).toBeTruthy();
      }
    }
  });

  it('names each person once, at their first photo, with every photo’s page', () => {
    const owens = {
      by: 'Jakob Owens',
      from: 'Unsplash',
      license: 'unsplash',
    } as const;
    const lines = creditsOf({
      ...sample(),
      credit: [
        { ...owens, url: 'https://unsplash.com/photos/a' },
        { ...owens, by: 'Someone else', url: 'https://unsplash.com/photos/c' },
        { ...owens, url: 'https://unsplash.com/photos/b' },
      ],
    });
    expect(lines.map((line) => [line.by, line.urls])).toEqual([
      [
        'Jakob Owens',
        ['https://unsplash.com/photos/a', 'https://unsplash.com/photos/b'],
      ],
      ['Someone else', ['https://unsplash.com/photos/c']],
    ]);
    expect(creditsOf(sample())).toEqual([]);
  });

  it('keeps a share-alike sample’s pictures to where its credit goes', () => {
    for (const each of SAMPLES)
      expect(sharesAlike(each), each.id).toBe(
        each.credit !== 'no photo' &&
          each.credit.some((photo) => photo.license === 'cc-by-sa-3.0'),
      );
    const cathedral = SAMPLES.find((each) => each.id === 'cathedral-panorama');
    expect(cathedral && sharesAlike(cathedral)).toBe(true);
    const shared = cathedral && sampleMetadata(cathedral).openGraph?.images;
    expect(shared ?? []).not.toContain(cathedral && finalImage(cathedral));
  });
});
