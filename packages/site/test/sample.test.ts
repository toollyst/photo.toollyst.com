import { describe, expect, it } from 'vitest';

import {
  checksOf,
  creditsOf,
  isCheck,
  LICENSES,
  SAMPLES,
  type Sample,
  type SampleStep,
  toolsOf,
} from '../src/entities/sample';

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

  it('names each person once, at their first photo', () => {
    const owens = {
      by: 'Jakob Owens',
      from: 'Unsplash',
      license: 'unsplash',
    } as const;
    expect(
      creditsOf({
        ...sample(),
        credit: [
          { ...owens, url: 'https://unsplash.com/photos/a' },
          { ...owens, url: 'https://unsplash.com/photos/b' },
        ],
      }).map((photo) => photo.url),
    ).toEqual(['https://unsplash.com/photos/a']);
    expect(creditsOf(sample())).toEqual([]);
  });
});
