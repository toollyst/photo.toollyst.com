import { describe, expect, it } from 'vitest';
import { makingAssets, readMaking, savedMaking } from '../../src';
import { bitmapStep } from '../../src/retouch/bake';
import { EMPTY, layered } from '../fixtures';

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

  it('reads every step back, and all that was asked and said (RT-139; were 200 steps and 400 letters)', () => {
    const words = 'word '.repeat(400).trim();
    const making = {
      by: 'ai' as const,
      asked: words,
      steps: Array.from({ length: 250 }, (_, i) => ({
        label: `Step ${i + 1}`,
        say: words,
        document: text.photo,
      })),
    };
    const read = readMaking(JSON.parse(JSON.stringify(savedMaking(making))));
    expect(read?.steps).toHaveLength(250);
    expect(read?.asked).toBe(words);
    expect(read?.steps.at(-1)?.say).toBe(words);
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
});
