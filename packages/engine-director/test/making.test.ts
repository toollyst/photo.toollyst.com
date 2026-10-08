import { FULL_RECT } from '@photo/engine';
import { describe, expect, it } from 'vitest';
import {
  insertStep,
  makingAssets,
  readMaking,
  sampleOnPhoto,
  savedMaking,
} from '../src';
import { bitmapStep } from '../src/bake';
import { add, after, EMPTY, layered, tools } from './fixtures';

describe('making', () => {
  const text = layered(EMPTY, 'layer:text', { values: { text: 'Hi' } });

  it('keeps each moment and reads it back as it was', () => {
    const making = {
      by: 'ai' as const,
      asked: 'A poster for our party',
      steps: [
        {
          label: 'Title',
          tool: 'add_layer',
          say: 'Title low.',
          document: text.photo,
        },
      ],
    };
    const kept = JSON.parse(JSON.stringify(savedMaking(making)));
    expect(readMaking(kept)).toEqual(making);
  });

  it('reads what is not a making as none', () => {
    expect(readMaking(null)).toBeNull();
    expect(readMaking({ by: 'robot', steps: [] })).toBeNull();
    expect(readMaking({ by: 'hand', steps: [{ label: '' }] })).toBeNull();
    expect(
      readMaking({
        by: 'hand',
        steps: [{ label: 'x', document: { steps: 1 } }],
      }),
    ).toBeNull();
  });

  it('keeps no request for a photo made by hand', () => {
    const kept = savedMaking({
      by: 'hand',
      steps: [{ label: 'Text', document: text.photo }],
    });
    expect(readMaking({ ...kept, asked: 'ignored' })?.asked).toBeUndefined();
  });

  it('packs the assets of every moment, once', () => {
    const step = bitmapStep({
      assetId: 'a1',
      placement: { x: 0, y: 0, width: 1, height: 1, rotation: 0 },
    });
    if (!step) throw new Error('no Pixels layer');
    const pixels = { ...EMPTY, steps: [step] };
    expect(
      makingAssets({
        by: 'hand',
        steps: [
          { label: 'one', document: pixels },
          { label: 'two', document: pixels },
          { label: 'three', document: text.photo },
        ],
      }),
    ).toEqual(['a1']);
  });

  describe('on a photo of my own', () => {
    const cropped = after(
      EMPTY,
      insertStep(EMPTY, {
        toolId: 'crop-image',
        index: 0,
        values: {
          aspect: '1:1',
          area: { x: 0.2, y: 0.1, width: 0.5, height: 0.5 },
        },
        others: [],
      }),
    );
    const sample = add(cropped, 'layer:text', { values: { text: 'Hi' } });

    it('copies the layers fresh and cuts the frame again for this photo', () => {
      const edit = sampleOnPhoto(sample, 'Poster');
      expect(edit.steps.map((s) => s.toolId)).toEqual(tools(sample));
      const crop = edit.steps.find((s) => s.toolId === 'crop-image');
      expect(crop?.values.area).toEqual(FULL_RECT);
      expect(crop?.values.aspect).toBe('1:1');
      expect(
        edit.steps.some((s) => sample.steps.some((t) => t.id === s.id)),
      ).toBe(false);
      expect(
        edit.steps.find((s) => s.toolId === 'layer:text')?.values.text,
      ).toBe('Hi');
    });
  });
});
