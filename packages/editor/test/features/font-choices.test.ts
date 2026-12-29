import type { FontFamily } from '@photo/engine';
import type { InstalledFont } from '@photo/platform';
import { describe, expect, it } from 'vitest';

import {
  choiceOf,
  type FontFilter,
  fontChoices,
  fontName,
  fontSections,
  scriptOf,
} from '../../src/features/step-form/lib/font-choices';

const family = (
  name: string,
  kind: FontFamily['kind'],
  scripts: string[],
): FontFamily => ({
  family: name,
  kind,
  weights: [400],
  italic: false,
  scripts,
});
const face = (name: string, familyName: string, style: string) =>
  ({ name, family: familyName, fullName: name, style }) as InstalledFont;

const choices = fontChoices({
  google: [
    family('Inter', 'sans-serif', ['latin', 'latin-ext']),
    family('Nanum Myeongjo', 'serif', ['latin', 'korean']),
    family('Noto Serif', 'serif', ['latin']),
    family('Noto Serif KR', 'serif', ['latin', 'korean']),
    family('Zen Dots', 'display', ['latin']),
  ],
  installed: [
    face('Avenir-BookOblique', 'Avenir', 'Book Oblique'),
    face('Avenir-Heavy', 'Avenir', 'Heavy'),
    face('Avenir-Book', 'Avenir', 'Book'),
    face('Zapfino', 'Zapfino', 'Regular'),
  ],
  files: [{ id: 'f1', name: 'Our Sans' }] as never,
});
const ALL: FontFilter = { query: '', from: 'all', kind: null, script: null };
const NONE = { recent: [], starred: [] };
const listed = (filter: Partial<FontFilter>, kept = NONE as never) =>
  fontSections(choices, { ...ALL, ...filter }, kept).map(
    ({ id, choices: found }) => [id, found.map(({ name }) => name)],
  );
const names = (filter: Partial<FontFilter>) =>
  listed(filter).flatMap(([, found]) => found);

describe('the fonts to pick from', () => {
  it('have a family on the device once, by its upright regular face', () => {
    expect(choices.device.map(({ name, value }) => [name, value])).toEqual([
      ['Avenir', 'l:Avenir-Book'],
      ['Zapfino', 'l:Zapfino'],
    ]);
    // A text in any of its faces is in that family.
    expect(choiceOf(choices, 'l:Avenir-Heavy')?.name).toBe('Avenir');
    expect(choiceOf(choices, 'l:Missing')).toBeNull();
    expect(choiceOf(choices, 'a:f1')?.name).toBe('Our Sans');
  });

  it('are the usual ones before the rest, and none twice', () => {
    const sections = listed({});
    expect(sections.map(([id]) => id)).toEqual([
      'files',
      'picks',
      'device',
      'google',
    ]);
    const all = sections.flatMap(([, found]) => found);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toContain('Zen Dots');
  });

  it('while Google’s list isn’t here are the ones offered first', () => {
    const early = fontChoices({ google: [], installed: [], files: [] });
    expect(early.google.length).toBeGreaterThan(10);
  });
});

describe('a font found', () => {
  it('by the start of its name, then of a word in it, then anywhere', () => {
    expect(names({ query: 'zen' })).toEqual(['Zen Dots']);
    expect(names({ query: 'noto serif' })).toEqual([
      'Noto Serif',
      'Noto Serif KR',
    ]);
    expect(names({ query: 'serif noto' }).sort()).toEqual([
      'Noto Serif',
      'Noto Serif KR',
    ]);
    expect(names({ query: 'notoserifkr' })).toEqual(['Noto Serif KR']);
    expect(names({ query: 'xyzzy' })).toEqual([]);
  });

  it('by its name in its own language', () => {
    expect(names({ query: '나눔명조' })).toEqual(['Nanum Myeongjo']);
    expect(names({ query: '본명조' })).toEqual(['Noto Serif KR']);
  });

  it('by what it looks like and whose letters it has', () => {
    expect(names({ kind: 'serif', script: 'korean' })).toContain(
      'Nanum Myeongjo',
    );
    expect(names({ kind: 'serif', script: 'korean' })).not.toContain(
      'Noto Serif',
    );
    expect(names({ script: 'korean' })).not.toContain('Zen Dots');
    // What the device's fonts have isn't known: they stay.
    expect(names({ from: 'device', script: 'korean' })).toEqual([
      'Avenir',
      'Zapfino',
    ]);
  });

  it('among those starred and those used last', () => {
    const kept = { recent: ['g:Zen Dots'], starred: ['l:Zapfino', 'g:Gone'] };
    expect(listed({ from: 'starred' }, kept as never)).toEqual([
      ['starred', ['Zapfino']],
    ]);
    expect(listed({}, kept as never)[0]).toEqual(['recent', ['Zen Dots']]);
    expect(listed({ query: 'zen' }, kept as never)).toEqual([
      ['found', ['Zen Dots']],
    ]);
  });
});

it('a font is called by its family without a list', () => {
  expect(fontName('g:Noto Serif KR')).toBe('Noto Serif KR');
  expect(fontName('l:Avenir-Book')).toBe('Avenir-Book');
  expect(fontName('serif')).toBe('Serif');
});

it('says whose letters a text needs', () => {
  expect(scriptOf('Sale 세일')).toBe('korean');
  expect(scriptOf('東京タワー')).toBe('japanese');
  expect(scriptOf('北京')).toBe('chinese-simplified');
  expect(scriptOf('Sale 50%')).toBeNull();
});
