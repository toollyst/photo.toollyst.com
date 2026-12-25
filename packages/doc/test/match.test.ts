import { describe, expect, test } from 'vitest';

import {
  matchReferences,
  type PhotoDocument,
  type Step,
  setMatchReference,
} from '../src';
import { after, EMPTY } from './fixtures';

const matching = (values: Step['values']): PhotoDocument => ({
  ...EMPTY,
  steps: [{ id: 'm', toolId: 'layer:match', values, enabled: true }],
});

describe('the reference of a Match color layer', () => {
  test('picked first, it turns off the Neutralize that stood for it, one undo', () => {
    const alone = matching({ photos: [], neutralize: true, color: 80 });
    const done = after(alone, setMatchReference(alone, 'm', 'beach'));
    expect(done.steps[0].values).toMatchObject({
      photos: ['beach'],
      neutralize: false,
      color: 80,
    });
  });

  test('changed later, it leaves Neutralize as the person set it', () => {
    const kept = matching({ photos: ['beach'], neutralize: true });
    const done = after(kept, setMatchReference(kept, 'm', 'dunes'));
    expect(done.steps[0].values).toMatchObject({
      photos: ['dunes'],
      neutralize: true,
    });
  });

  test('is nothing to do when it is that one already', () => {
    const photo = matching({ photos: ['beach'] });
    expect(setMatchReference(photo, 'm', 'beach')).toBeNull();
    expect(setMatchReference(photo, 'gone', 'dunes')).toBeNull();
  });

  test('is read from every Match color layer, hidden ones too', () => {
    const image: Step = {
      id: 'i',
      toolId: 'layer:image',
      values: { photos: ['logo'] },
      enabled: true,
    };
    const { steps } = matching({ photos: ['beach'] });
    expect(
      matchReferences([
        image,
        ...steps,
        { ...steps[0], id: 'n', enabled: false, values: { photos: ['dunes'] } },
        { ...steps[0], id: 'o' },
      ]),
    ).toEqual(['beach', 'dunes']);
  });
});
