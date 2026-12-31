import { describe, expect, it } from 'vitest';

import {
  changeCase,
  fontsInText,
  type PhotoDocument,
  replaceFont,
  smartPunctuation,
} from '../../src';
import { after, EMPTY, layered } from '../fixtures';

const text = (photo: PhotoDocument, values: Record<string, unknown>) =>
  layered(photo, 'layer:text', { values });

const textIn = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id)?.values.text;

describe('Change Case', () => {
  it('changes the letters, each keeping its style', () => {
    const one = text(EMPTY, {
      text: 'the QUICK fox. a dog',
      runs: [{ start: 4, end: 9, color: '#ff0000' }],
    });
    const upper = after(one.photo, changeCase(one.photo, 'upper'));
    expect(textIn(upper, one.id)).toBe('THE QUICK FOX. A DOG');
    const title = after(one.photo, changeCase(one.photo, 'title'));
    expect(textIn(title, one.id)).toBe('The Quick Fox. A Dog');
    const sentence = after(one.photo, changeCase(one.photo, 'sentence'));
    expect(textIn(sentence, one.id)).toBe('The quick fox. A dog');
    // The red run is still on QUICK.
    const lower = after(one.photo, changeCase(one.photo, 'lower'));
    expect(textIn(lower, one.id)).toBe('the quick fox. a dog');
    expect(
      lower.steps.find((step) => step.id === one.id)?.values.runs,
    ).toMatchObject([{ start: 4, end: 9, color: '#ff0000' }]);
    expect(changeCase(upper, 'upper')).toBeNull();
  });
});

describe('Smart Punctuation', () => {
  it('curls quotes and makes dashes, ellipses, fractions and one space', () => {
    const one = text(EMPTY, {
      text: `"It's 1/2 done..." -- she said.   Go---now`,
    });
    const done = after(one.photo, smartPunctuation(one.photo));
    expect(textIn(done, one.id)).toBe('“It’s ½ done…” – she said. Go—now');
    const quoted = text(EMPTY, { text: `say 'hi' to the '90s` });
    expect(
      textIn(after(quoted.photo, smartPunctuation(quoted.photo)), quoted.id),
    ).toBe('say ‘hi’ to the ’90s');
    // Only what is asked for.
    const dashes = after(
      one.photo,
      smartPunctuation(one.photo, { quotes: false, fractions: false }),
    );
    expect(textIn(dashes, one.id)).toBe(`"It's 1/2 done…" – she said. Go—now`);
    expect(smartPunctuation(done)).toBeNull();
  });
});

describe('Find Font', () => {
  it('lists the fonts the text is set in and changes one for another', () => {
    const a = text(EMPTY, {
      text: 'Head',
      font: 'g:Inter',
      runs: [{ start: 0, end: 2, font: 'g:Lora' }],
    });
    const b = text(a.photo, { text: 'Body', font: 'g:Lora' });
    expect(fontsInText(b.photo)).toEqual([
      { font: 'g:Lora', stepIds: [a.id, b.id] },
      { font: 'g:Inter', stepIds: [a.id] },
    ]);
    const edit = replaceFont(b.photo, 'g:Lora', 'serif');
    expect(edit?.result).toBe(2);
    const done = after(b.photo, edit);
    expect(
      fontsInText(done)
        .map((each) => each.font)
        .sort(),
    ).toEqual(['g:Inter', 'serif']);
    expect(replaceFont(done, 'g:Lora', 'serif')).toBeNull();
  });
});
