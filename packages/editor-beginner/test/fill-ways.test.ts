import type { Photo } from '@photo/editor';
import { registerPlatform } from '@photo/editor/platform';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { applyFill, startFill } from '../src/features/area-work/ui/fill-form';
import { EDITOR_FILL_WAYS } from '../src/pages/beginner-editor';
import {
  fillWay,
  fillWays,
  registerFillWays,
} from '../src/shared/lib/fill-ways';

/*
 * The ways a selection is filled are a list: one more line is one more way,
 * with its own values, and nothing else changes for it. The way used last,
 * and what it keeps, are there the next time.
 */

const PHOTO = { id: 'p' } as Photo;

beforeEach(() => {
  const kept = new Map<string, string>();
  registerPlatform({
    settings: {
      get: (key: string) => kept.get(key) ?? null,
      set: (key: string, value: string) => void kept.set(key, value),
    },
  } as unknown as Parameters<typeof registerPlatform>[0]);
});
afterEach(() => registerFillWays([]));

test('the editor has seven, a color first', () => {
  expect(EDITOR_FILL_WAYS.map(({ id }) => id)).toEqual([
    'color',
    'pattern',
    'around',
    'smooth',
    'model',
    'photo',
    'reflection',
  ]);
});

describe('one more line', () => {
  const fill = vi.fn(async () => true);
  const generate = fillWay<{ words: string }>({
    id: 'generate',
    name: 'Generate',
    start: (_, kept) => ({ words: typeof kept === 'string' ? kept : '' }),
    keep: ({ words }) => words,
    Values: () => null,
    fill,
  });

  test('is a way as the others: picked, set, applied and there again', async () => {
    registerFillWays([...EDITOR_FILL_WAYS, generate]);
    expect(fillWays().at(-1)?.id).toBe('generate');
    const start = startFill(PHOTO);
    expect(start.way).toBe('color');
    expect(start.values.generate).toEqual({ words: '' });
    const pick = {
      way: 'generate',
      values: { ...start.values, generate: { words: 'a boat' } },
    };
    expect(await applyFill(PHOTO, pick)).toBe(true);
    expect(fill).toHaveBeenCalledWith(PHOTO, { words: 'a boat' });
    const next = startFill(PHOTO);
    expect(next.way).toBe('generate');
    expect(next.values.generate).toEqual({ words: 'a boat' });
  });

  test('a way kept that is gone starts as the first', () => {
    registerFillWays(EDITOR_FILL_WAYS);
    expect(startFill(PHOTO).way).toBe('color');
  });
});
