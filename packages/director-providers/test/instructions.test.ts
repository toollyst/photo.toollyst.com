import { describe, expect, test } from 'vitest';

import {
  createDocumentProvider,
  createFilesProvider,
  createRenderProvider,
  createWorkspaceProvider,
  DIRECTOR_INSTRUCTIONS,
} from '../src';
import { createMemoryWindow } from '../testing';

describe('the instructions in initialize', () => {
  test('are short, and name only tools that exist', () => {
    // A client may put them in every conversation.
    expect(new TextEncoder().encode(DIRECTOR_INSTRUCTIONS).length).toBeLessThan(
      1536,
    );
    const window = createMemoryWindow();
    const unused = async () => {
      throw new Error('not in this test');
    };
    const names = new Set(
      [
        createDocumentProvider(window),
        createRenderProvider(window),
        createWorkspaceProvider(window),
        createFilesProvider({
          photos: window.photos,
          openFile: unused,
          saveFile: unused,
        }),
      ].flatMap((provider) => provider.tools.map((tool) => tool.name)),
    );
    const named = DIRECTOR_INSTRUCTIONS.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];
    expect(named.length).toBeGreaterThan(3);
    for (const name of named) expect(names, name).toContain(name);
  });
});
