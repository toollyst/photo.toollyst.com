import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  addLayer,
  changesBy,
  type Edit,
  historyWords,
  insertStep,
  labelWords,
  moveLayers,
  NAMED_LABELS,
  nameLayer,
  type PhotoDocument,
  removeGroup,
  type Step,
  settle,
  toggleGroup,
} from '@photo/doc';
import {
  defaultValues,
  FORMAT_OPTIONS,
  fieldSpec,
  fillText,
  type PropSpec,
  plainText,
  type Translate,
} from '@photo/engine';
import { getTool, layerTools } from '@photo/engine-tools';
import { ko } from '@photo/locale-ko';
import { describe, expect, it } from 'vitest';

import { srcOf } from './sources';

/** As the web's own: a text in its context, else alone, else its English. */
const korean: Translate = (text, values, context) =>
  fillText(
    (context && ko[`${text} {{${context}}}`]) || ko[text] || text,
    values,
  );

/** Written the same in Korean: units, axes, formats and standards. */
const SAME = new Set([
  ...FORMAT_OPTIONS.map((option) => option.label),
  ...'px pt mm fps p EV KB ppi s X Y Z R G B D P A US'.split(' '),
  ...'RGB sRGB Adobe Display CMYK HSL HSB HDR NTSC LBA'.split(' '),
  ...'LUT PDF SVG GIF MP RAW AI'.split(' '),
]);

/** English left in a Korean line; a color's value and an option of numbers aside. */
const english = (line: string) =>
  (
    line.replace(/#[0-9A-F]{3,8}\b/g, '').match(/[A-Za-z][A-Za-z’']*/g) ?? []
  ).filter((word) => !SAME.has(word));

const EMPTY: PhotoDocument = {
  steps: [],
  groups: {},
  selection: { kind: 'output' },
};

const line = (photo: PhotoDocument, edit: Edit<unknown>, t: Translate) =>
  historyWords(
    { label: edit.label, before: photo, after: settle(photo, edit) },
    { t },
  );

/** Another value of the same kind. */
function another(spec: PropSpec, value: unknown): unknown {
  switch (spec.type) {
    case 'number':
      return value === spec.min ? spec.min + 1 : spec.min;
    case 'boolean':
      return !value;
    case 'select':
      return spec.options.find((option) => option.value !== value)?.value;
    case 'color':
      return value === '#123456' ? '#654321' : '#123456';
    case 'text':
      return `${value} more`;
    default:
      return { other: value };
  }
}

// Fonts are called what they are called.
const isNamed = (spec: PropSpec) =>
  spec.type === 'select' && spec.preview === 'font';

describe('the history in Korean', () => {
  it('has a name for every edit', () => {
    const doc = srcOf('doc');
    const said = new Map<string, string>();
    const files = readdirSync(doc, {
      recursive: true,
      encoding: 'utf8',
    }).filter(
      (file) =>
        file.endsWith('.ts') &&
        !/^(features|library|culling|version|keywords|web-gallery|book|metadata-presets|psd-.*)\.ts$/.test(
          basename(file),
        ),
    );
    for (const file of files) {
      const code = readFileSync(join(doc, file), 'utf8');
      const add = (part: string) => {
        for (const [, , text] of part.matchAll(/(['"])((?:(?!\1).)+)\1/g)) {
          if (/^[A-Z0-9]/.test(text)) said.set(text, file);
        }
      };
      // `label: '…'`, one of two by a question, and the tables of labels.
      for (const [part] of code.matchAll(
        /\blabel(?::| =)[^;]*?(?:,\n|\n\s*\}|;)/g,
      ))
        add(part.replace(/\n\s+(?!\?|:|'|")\w+:[\s\S]*/, ''));
      for (const [, table] of code.matchAll(
        /LABELS\b[^=\n]*=\s*\{([\s\S]*?)\n\};/g,
      ))
        add(table);
      // Those handed to what makes the edit.
      for (const [part] of code.matchAll(
        /\b(?:areaEdit|channelEdit|withLayout|withComps|withPath|withMask|withLibrary|setCanvasStep|frameEdit|tracksEdit|variablesEdit)\([^;]*?\);/g,
      ))
        add(part);
    }
    expect(said.size).toBeGreaterThan(150);
    const missing = [...said]
      .filter(([text]) => !(text in ko))
      .map(([text, file]) => `${file}: ${text}`);
    expect(missing).toEqual([]);
  });

  it('has a name for those the editor and its agents make', () => {
    /** Said of something on the screen, not of an edit. */
    const others = /^(save-for|step-handles)\.ts$/;
    const bad: string[] = [];
    let seen = 0;
    for (const of of ['editor', 'editor-ai', 'editor-beginner'] as const) {
      const src = srcOf(of);
      const files = readdirSync(src, { recursive: true, encoding: 'utf8' });
      for (const file of files) {
        if (!file.endsWith('.ts') || others.test(basename(file))) continue;
        const code = readFileSync(join(src, file), 'utf8');
        for (const [, , text] of code.matchAll(
          /\blabel: (['"`])([A-Z](?:(?!\1).)*)\1/g,
        )) {
          seen += 1;
          // What stands in it is somebody's own name.
          const label = text.replace(/\$\{(?:[^{}]|\{[^}]*\})*\}/g, '이름');
          const said = labelWords(label, korean);
          if (english(said).length) bad.push(`${file}: ${text}: ${said}`);
        }
      }
    }
    expect(seen).toBeGreaterThan(0);
    expect(bad).toEqual([]);
    expect(labelWords(changesBy(2, 'Claude'), korean)).toBe(
      'Claude의 변경 2개',
    );
  });

  it('has a place for the name in those with one', () => {
    for (const text of NAMED_LABELS) expect(ko).toHaveProperty([text]);
    expect(labelWords('Add Text', korean)).toBe('텍스트 추가');
    expect(labelWords('Go back to 저녁 빛', korean)).toBe(
      '저녁 빛 상태로 되돌리기',
    );
    expect(labelWords('Go back to Snapshot 3', korean)).toBe(
      '스냅숏 3 상태로 되돌리기',
    );
    expect(labelWords('3 changes by Claude', korean)).toBe('Claude의 변경 3개');
  });

  it.each(layerTools.map(({ id }) => id))(
    'says what is done with %s, and to each of its values',
    (toolId) => {
      const tool = getTool(toolId);
      if (!tool) throw new Error(`no ${toolId}`);
      const added = addLayer(EMPTY, { toolId, name: tool.name }, []);
      if (!added) throw new Error('not added');
      const photo = settle(EMPTY, added);
      const step = photo.steps.find(({ id }) => id === added.result) as Step;
      const group = photo.groups[step.groupId ?? ''];
      const edits: Edit<unknown>[] = [added];
      if (group) {
        edits.push(
          toggleGroup(photo, group.id) as Edit,
          removeGroup(photo, group.id) as Edit,
          nameLayer(photo, group.id, '제목') as Edit,
        );
      }
      const two = insertStep(photo, { toolId, index: 0, others: [] });
      if (two) {
        const moved = settle(photo, two);
        const edit = moveLayers(moved, [moved.steps[0].id], {
          at: 'over',
          id: moved.steps.at(-1)?.id ?? '',
        });
        if (edit) edits.push(edit);
      }
      for (const edit of edits) {
        expect(line(photo, edit, plainText)).not.toBe('');
        expect(english(line(photo, edit, korean)), edit.label).toEqual([]);
      }

      const values = { ...defaultValues(tool), ...step.values };
      const bad: string[] = [];
      for (const key of Object.keys(tool.fields)) {
        const spec = fieldSpec(tool, key);
        const next = another(spec, values[key]);
        if (next === undefined) continue;
        const after: PhotoDocument = {
          ...photo,
          steps: photo.steps.map((each) =>
            each === step
              ? { ...each, values: { ...values, [key]: next } }
              : each,
          ),
        };
        const entry = { label: `${tool.name} settings`, before: photo, after };
        const words = historyWords(entry, { t: plainText });
        const said = historyWords(entry, { t: korean });
        if (!words.trim() || (english(said).length && !isNamed(spec))) {
          bad.push(`${key}: ${words} | ${said}`);
        }
      }
      expect(bad).toEqual([]);
    },
  );
});
