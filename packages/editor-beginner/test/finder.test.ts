import { addLayer, FEATURES, type PhotoDocument, settle } from '@photo/doc';
import { definePanel, msg, type Photo, registerPanels } from '@photo/editor';
import { registerPlatform } from '@photo/editor/platform';
import { plainText, type Translate } from '@photo/engine';
import { SearchIcon } from 'lucide-react';
import { beforeAll, describe, expect, test } from 'vitest';

import { ADD_ITEMS, findItems } from '../src/features/add-items';
import { EDITOR_FORMS, EDITOR_TOOLS } from '../src/pages/beginner-editor';
import { BEGINNER_KEYS } from '../src/pages/beginner-editor/model/keys';
import {
  featureFormOf,
  registerFeatureForms,
} from '../src/shared/lib/feature-forms';
import { commandsFor, waits } from '../src/widgets/finder/model/commands';
import { WHERE } from '../src/widgets/finder/model/where';

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};
const asPhoto = (photo: PhotoDocument) =>
  ({ ...photo, id: 'p', source: { width: 400, height: 300 } }) as Photo;
const holding = (toolId: string) => {
  const edit = addLayer(EMPTY, { toolId, name: 'Layer' }, []);
  if (!edit) throw new Error('nothing added');
  return asPhoto(settle(EMPTY, edit));
};

beforeAll(() => {
  registerPlatform({
    settings: { get: () => null },
  } as unknown as Parameters<typeof registerPlatform>[0]);
  registerFeatureForms(EDITOR_FORMS);
  registerPanels([
    definePanel({
      id: 'editor',
      title: msg('Editor'),
      icon: SearchIcon,
      places: {},
      keys: BEGINNER_KEYS,
    }),
  ]);
});

const names = (
  typed: string,
  photo = asPhoto(EMPTY),
  t: Translate = plainText,
) => findItems(commandsFor(photo), typed, t).map(({ name }) => name);

describe('finding a command by its name', () => {
  test('every feature is there, but for those whose screens are to be made', () => {
    const found = new Set(
      commandsFor(asPhoto(EMPTY)).flatMap(({ features }) => features ?? []),
    );
    expect(
      FEATURES.filter(({ id }) => !found.has(id) && !waits(id)).map(
        ({ id }) => id,
      ),
    ).toEqual([]);
    // Nor any that is said to wait and is there.
    expect([...found].filter(waits)).toEqual([]);
  });

  test('every tool, everything there is to add, and every key', () => {
    const all = commandsFor(asPhoto(EMPTY));
    const ids = new Set(all.map(({ id }) => id));
    expect(ids.size).toBe(all.length);
    for (const { id } of EDITOR_TOOLS) expect(ids).toContain(`tool:${id}`);
    for (const { id } of ADD_ITEMS) expect(ids).toContain(`add:${id}`);
    const keys = new Set(all.flatMap(({ key }) => key ?? []));
    for (const id of ['edits.copy', 'view.rulers', 'photo.undo', 'layer.up']) {
      expect(keys).toContain(id);
    }
  });

  test('what opens a form has one, and what takes a tool has it', () => {
    const tools = new Set(EDITOR_TOOLS.map(({ id }) => id));
    for (const [id, where] of Object.entries(WHERE)) {
      if (where === 'form') expect(featureFormOf(id), id).toBeTruthy();
      else if ('tool' in where) expect(tools, id).toContain(where.tool);
    }
  });

  test('by its own name first, then by what others call it', () => {
    expect(names('crop')[0]).toBe('Crop');
    expect(names('exposure')[0]).toBe('Exposure');
    expect(names('magic wand')[0]).toBe('Color');
    expect(names('spot healing')[0]).toBe('Erase');
    expect(names('sync')).toContain('Paste edits…');
    expect(names('rulers')[0]).toBe('Rulers');
    expect(names('no such thing')).toEqual([]);
  });

  test('says what is missing for what can’t be done now', () => {
    const why = (id: string, photo = asPhoto(EMPTY)) =>
      commandsFor(photo).find((each) => each.id === id)?.why;
    expect(why('do:frame')).toBe('Select a layer first.');
    expect(why('do:fill-area')).toBe('Select a part of the photo first.');
    expect(why('combine:unite')).toBe('Select two or more layers first.');
    expect(why('add:image:photo')).toBe('Open another photo too.');
    expect(why('tool:crop')).toBeUndefined();
    const text = holding('layer:text');
    expect(why('align:left', text)).toBeUndefined();
    expect(why('case:upper', text)).toBeUndefined();
    expect(why('case:upper')).toBe('Add a text first.');
    expect(why('do:variable-font')).toBe('Select a text first.');
  });

  test('the values of what is selected, by the layer they are of', () => {
    const all = commandsFor(holding('layer:blur'));
    const blur = all.filter(({ id }) => id.startsWith('layer-value:blur.'));
    expect(blur.length).toBeGreaterThan(2);
    expect(new Set(blur.map(({ place }) => place)).size).toBe(1);
  });

  test('in Korean while a syllable is still being typed, and by its first letters', () => {
    const KO: Record<string, string> = { Crop: '자르기', Exposure: '노출' };
    const ko: Translate = (text, vars) => plainText(KO[text] ?? text, vars);
    for (const typed of ['자', '자ㄹ', '자르', '자르ㄱ', '자르기', 'ㅈㄹㄱ']) {
      expect(names(typed, undefined, ko)[0], typed).toBe('Crop');
    }
    expect(names('ㄴㅊ', undefined, ko)[0]).toBe('Exposure');
  });
});
