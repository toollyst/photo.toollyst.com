import type { Translate } from '@photo/engine';
import { plainText } from '@photo/engine';
import { describe, expect, it } from 'vitest';

import {
  addArtboard,
  changesBy,
  type Edit,
  historyWords,
  insertStep,
  labelWords,
  type OwnWords,
  type PhotoDocument,
  removeStep,
  renameGroup,
  setCrop,
  setToolProp,
  settleOn,
  startCropOver,
  startOver,
  straightenAlong,
  straightenTo,
  toggleGroup,
  updateStepValues,
} from '../src';
import { add, after, EMPTY, layered } from './fixtures';

const SOURCE = { width: 200, height: 100 };

/** What the history says of an edit made as the editor's store makes it. */
const said = (
  photo: PhotoDocument,
  edit: Edit<unknown> | null,
  {
    t = plainText,
    own,
  }: {
    t?: Translate;
    own?: (toolId: string, key: string) => OwnWords | undefined;
  } = {},
) => {
  if (!edit) throw new Error('nothing to do');
  const after = settleOn(photo, edit, SOURCE);
  return historyWords(
    { label: edit.label, before: photo, after },
    { t, ...(own ? { own } : {}) },
  );
};

const set = (toolId: string, key: string, value: unknown) => ({
  toolId,
  path: `layer.${key}`,
  value,
  others: [],
});

describe('a line of the history', () => {
  it('says the value a first touch of the photo’s own set, not that a layer came', () => {
    const first = setToolProp(EMPTY, set('layer:adjust', 'exposure', 35));
    expect(said(EMPTY, first)).toBe('Exposure 0 → 35');
    const photo = settleOn(EMPTY, first as Edit<string>, SOURCE);
    expect(
      said(photo, setToolProp(photo, set('layer:adjust', 'exposure', -20))),
    ).toBe('Exposure 35 → −20');
  });

  it('calls a value as the panel does, and starts it where the panel does', () => {
    const own = (toolId: string, key: string) =>
      toolId === 'layer:vignette' && key === 'amount'
        ? { name: 'Vignette', group: 'Effects', start: 0 }
        : undefined;
    const edit = setToolProp(EMPTY, set('layer:vignette', 'amount', -30));
    expect(said(EMPTY, edit, { own })).toMatch(/^Vignette 0 → −30/);
  });

  it('says one and how many more where several were set', () => {
    const photo = add(EMPTY, 'layer:shape', { name: 'Badge' });
    const own = settleOn(
      EMPTY,
      setToolProp(EMPTY, set('layer:adjust', 'exposure', 5)) as Edit<string>,
      SOURCE,
    );
    const values = {
      ...own.steps[0].values,
      exposure: 20,
      contrast: 10,
      temperature: -4,
    };
    const group = () => ({ group: 'Light' });
    expect(
      said(own, updateStepValues(own, own.steps[0].id, values), { own: group }),
    ).toBe('Light · Exposure and 2 more');
    expect(said(own, updateStepValues(own, own.steps[0].id, values))).toBe(
      'Exposure and 2 more',
    );
    const layer = photo.steps.at(-1);
    expect(
      said(
        photo,
        updateStepValues(photo, layer?.id ?? '', {
          ...layer?.values,
          fill: '#00ff00',
          opacity: 40,
        }),
      ),
    ).toMatch(/^Badge · .+ and 1 more$/);
  });

  it('says a crop alone, whatever is laid over the photo and went with it', () => {
    let photo = EMPTY;
    for (let i = 0; i < 5; i++) {
      photo = layered(photo, 'layer:shape', {
        values: {
          placement: {
            x: i / 10,
            y: 0.1,
            width: 0.1,
            height: 0.1,
            rotation: 0,
          },
        },
      }).photo;
    }
    const crop = insertStep(photo, {
      toolId: 'layer:crop',
      index: 0,
      others: [],
      values: { area: { x: 0, y: 0, width: 0.5, height: 1 }, aspect: 'free' },
    });
    expect(said(photo, crop)).toBe('Crop');
    const turn = insertStep(photo, {
      toolId: 'layer:transform',
      index: 0,
      others: [],
      values: { rotate: 90 },
    });
    expect(said(photo, turn)).toBe('Rotate 0° → 90°');
  });

  it('says how far the photo was straightened, whatever is on it', () => {
    let photo = layered(EMPTY, 'layer:shape').photo;
    photo = settleOn(
      photo,
      setCrop(photo, {
        area: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
      }) as Edit<string>,
      SOURCE,
    );
    const first = straightenTo(photo, { angle: 3 });
    expect(said(photo, first)).toBe('Straighten 0 → 3°');
    photo = settleOn(photo, first as Edit<string>, SOURCE);
    const next = straightenTo(photo, { angle: 9 });
    expect(said(photo, next)).toBe('Straighten 3 → 9°');
    expect(said(photo, straightenTo(photo, { edges: 'expand' }))).toBe(
      'Edges Crop to fill → Expand canvas',
    );
    // By a line drawn on it.
    const along = straightenAlong(
      EMPTY,
      { x: 0, y: 0.5 },
      { x: 1, y: 0.5 + Math.tan((2 * Math.PI) / 180) * 2 },
      SOURCE,
    );
    expect(said(EMPTY, along)).toBe('Straighten 0 → −2°');
  });

  it('says a crop was taken back, alone or with how the photo was leveled', () => {
    const area = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };
    const made = (photo: PhotoDocument, edit: Edit<string> | null) =>
      settleOn(photo, edit as Edit<string>, SOURCE);
    for (const aspect of ['free', '4:5']) {
      const cropped = made(EMPTY, setCrop(EMPTY, { area, aspect }));
      expect(said(cropped, startCropOver(cropped))).toBe('Reset crop');
      const both = made(cropped, straightenTo(cropped, { angle: 3 }));
      expect(said(both, startCropOver(both))).toBe('Reset crop');
    }
    // Leveled alone, it is its angle that went back.
    const leveled = made(EMPTY, straightenTo(EMPTY, { angle: 3 }));
    expect(said(leveled, startCropOver(leveled))).toBe('Straighten 3 → 0°');
  });

  it('says a page was added, not how large the canvas grew for it', () => {
    let photo = EMPTY;
    for (let i = 0; i < 2; i++) {
      const frame = i ? { width: 500, height: 100 } : SOURCE;
      const edit = addArtboard(photo, frame);
      expect(said(photo, edit)).toBe('Add artboard');
      photo = settleOn(photo, edit as Edit<unknown>, SOURCE);
    }
  });

  it('says what a script did where that is one layer’s values, else how many edits and whose', () => {
    const words = (after: PhotoDocument) =>
      historyWords(
        { label: changesBy(2, 'Claude'), before: EMPTY, after },
        { t: plainText },
      );
    const lit = after(
      EMPTY,
      setToolProp(EMPTY, set('layer:adjust', 'exposure', 20)),
    );
    expect(words(lit)).toBe('Exposure 0 → 20');
    const both = setToolProp(lit, set('layer:adjust', 'contrast', 10));
    expect(words(after(lit, both))).toBe('Exposure and 1 more');
    // Anything besides, and that isn't all it did.
    const area = { x: 0, y: 0, width: 0.5, height: 1 };
    for (const more of [
      add(lit, 'layer:text'),
      after(lit, setCrop(lit, { area })),
      { ...lit, layout: { ppi: 300 } },
    ]) {
      expect(words(more)).toBe('2 changes by Claude');
    }
  });

  it('says what happened to a layer by its name', () => {
    const { photo } = layered(EMPTY, 'layer:text', { name: 'Title' });
    const [groupId] = Object.keys(photo.groups);
    const text = photo.steps.find((step) => step.toolId === 'layer:text');
    if (!text) throw new Error('no text');
    expect(said(photo, toggleGroup(photo, groupId))).toBe('Hide Title');
    expect(said(photo, renameGroup(photo, groupId, 'Name'))).toBe(
      'Rename Title',
    );
    const size = updateStepValues(photo, text.id, {
      ...text.values,
      opacity: 50,
    });
    expect(said(photo, size)).toBe('Title · Opacity 100 → 50%');
    // What can't be read is known by its name.
    const words = updateStepValues(photo, text.id, {
      ...text.values,
      text: 'Hello',
    });
    expect(said(photo, words)).toBe('Title · Text');
    const added = insertStep(photo, {
      toolId: 'layer:shape',
      index: photo.steps.length,
      others: [],
    });
    expect(said(photo, added)).toMatch(/^Add /);
  });

  it('says a value put back, and that a layer without one to read went', () => {
    const adjust = settleOn(
      EMPTY,
      setToolProp(EMPTY, set('layer:adjust', 'exposure', 35)) as Edit<string>,
      SOURCE,
    );
    const values = [{ toolId: 'layer:adjust', key: 'exposure', value: 0 }];
    expect(said(adjust, startOver(adjust, values))).toBe('Exposure 35 → 0');
    const gray = settleOn(
      EMPTY,
      insertStep(EMPTY, {
        toolId: 'layer:black-white',
        index: 0,
        others: [],
      }) as Edit<string>,
      SOURCE,
    );
    expect(said(gray, removeStep(gray, 0))).toBe('Remove Black & white');
  });
});

describe('an edit’s name in another language', () => {
  const KO: Record<string, string> = {
    'Rotate left': '왼쪽으로 회전',
    'Add {name}': '{name} 추가',
    Text: '글자',
    'Go back to {name}': '{name}(으)로 돌아가기',
  };
  const t: Translate = (text, values) =>
    Object.entries(values ?? {}).reduce(
      (all, [key, value]) => all.replace(`{${key}}`, String(value)),
      KO[text] ?? text,
    );

  it('is said whole, or around the name in it, which stays a person’s own', () => {
    expect(labelWords('Rotate left', t)).toBe('왼쪽으로 회전');
    expect(labelWords('Add Text', t)).toBe('글자 추가');
    expect(labelWords('Go back to Add me', t)).toBe('Add me(으)로 돌아가기');
    expect(labelWords('Add Text, Rotate left', t)).toBe(
      '글자 추가, 왼쪽으로 회전',
    );
    expect(labelWords('Something new', t)).toBe('Something new');
    expect(labelWords('Add Text', plainText)).toBe('Add Text');
  });
});
