import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ko, koSets } from '@photo/locale-ko';
import { describe, expect, it } from 'vitest';

import { saidIn } from './said';
import { srcOf } from './sources';

/** The packages whose texts the web says in Korean. */
const SPEAKERS = [
  'editor',
  'editor-home',
  'editor-beginner',
  'distribution-web',
  'site',
];

// A key may end in its context, "Black {{color}}": not a place.
const places = (text: string) =>
  (text.replace(/ \{\{[\w-]+\}\}$/, '').match(/\{\w+\}/g) ?? []).sort();

describe('the Korean set', () => {
  it.each(SPEAKERS)('says every text of %s', (name) => {
    const missing = saidIn(name)
      .filter(({ text }) => !text.includes('${') && !(text in ko))
      .map(({ file, text }) => `${file}: ${text}`);
    expect(missing).toEqual([]);
  });

  it.each(SPEAKERS)('finds no text of %s built from parts', (name) => {
    // `t(`Add ${name}`)` has no key: write t('Add {name}', { name }).
    const built = saidIn(name)
      .filter(({ text }) => text.includes('${'))
      .map(({ file, text }) => `${file}: ${text}`);
    expect(built).toEqual([]);
  });

  it('keeps the places of every text', () => {
    const changed = Object.entries(ko)
      .filter(
        ([english, korean]) => `${places(english)}` !== `${places(korean)}`,
      )
      .map(([english]) => english);
    expect(changed).toEqual([]);
  });

  it('says a text one way in every file', () => {
    const said = new Map<string, string>();
    const disagree: string[] = [];
    for (const [set, messages] of Object.entries(koSets)) {
      for (const [english, korean] of Object.entries(messages)) {
        const first = said.get(english);
        if (first === undefined) said.set(english, korean);
        else if (first !== korean) {
          disagree.push(`${set}: ${english} → ${korean} (elsewhere ${first})`);
        }
      }
    }
    expect(disagree).toEqual([]);
  });

  it('says what an SVG file leaves out', () => {
    // The editor says the engine's `skipped` phrases through `translate`.
    const reader = readFileSync(
      join(srcOf('engine'), 'svg', 'import', 'read.ts'),
      'utf8',
    );
    const phrases = [...reader.matchAll(/this\.skip\(\s*'([^']*)'/g)].map(
      (match) => match[1],
    );
    expect(phrases.length).toBeGreaterThan(5);
    expect(phrases.filter((phrase) => !(phrase in ko))).toEqual([]);
  });

  it('says what a Photoshop file leaves out', () => {
    // The editor says psdLayers' `skipped` phrases through `translate`,
    // the layer styles' among them.
    const mapper = [
      'psd-import.ts',
      'psd-style.ts',
      'psd-adjust.ts',
      'psd-shape.ts',
      'psd-smart.ts',
    ]
      .map((file) => readFileSync(join(srcOf('doc'), file), 'utf8'))
      .join('\n');
    const phrases = [
      ...mapper.matchAll(/(?:skip\(|reason: )\s*'([^']*)'/g),
    ].map((match) => match[1]);
    expect(phrases.length).toBeGreaterThan(10);
    expect(phrases.filter((phrase) => !(phrase in ko))).toEqual([]);
  });

  it('leaves no text empty', () => {
    const empty = Object.entries(ko)
      .filter(([, korean]) => !korean.trim())
      .map(([english]) => english);
    expect(empty).toEqual([]);
  });
});
