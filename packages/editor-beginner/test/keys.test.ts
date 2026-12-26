import { AREA_KEYS, PHOTO_KEYS, toolCommand } from '@photo/editor';
import { expect, test } from 'vitest';

import { BEGINNER_KEYS } from '../src/pages/beginner-editor/model/keys';
import { EDITOR_TOOLS } from '../src/pages/beginner-editor/model/tools';

test('no key is two commands: one of them would never be heard', () => {
  const commands = new Map<string, readonly string[]>(
    [
      ...EDITOR_TOOLS.map(({ id, keys }) => ({ id: toolCommand(id), keys })),
      ...BEGINNER_KEYS.flatMap(({ keys }) => keys),
      ...Object.values(AREA_KEYS),
      ...Object.values(PHOTO_KEYS),
    ].flatMap(({ id, keys }) => (id ? [[id, keys] as const] : [])),
  );
  expect(commands.size).toBeGreaterThan(60);
  const heard = Map.groupBy(
    [...commands].flatMap(([id, keys]) => keys.map((key) => ({ id, key }))),
    ({ key }) => key,
  );
  expect(
    [...heard].flatMap(([key, all]) =>
      all.length > 1 ? [`${key}: ${all.map(({ id }) => id).join(', ')}`] : [],
    ),
  ).toEqual([]);
});
