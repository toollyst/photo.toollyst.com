import { describe, expect, test } from 'vitest';

import {
  createCheckProvider,
  createDocumentProvider,
  createFilesProvider,
  createRenderProvider,
  createRunProvider,
  createWorkspaceProvider,
  DIRECTOR_INSTRUCTIONS,
  LISTED_TOOLS,
} from '../src';
import { createMemoryWindow, testSandbox } from '../testing';

const camel = (name: string) =>
  name.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());

describe('the instructions in initialize', () => {
  test('are short, name the listed tools, and only tools and methods that exist', () => {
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
        createCheckProvider(window),
        createWorkspaceProvider(window),
        createFilesProvider({
          photos: window.photos,
          openFile: unused,
          importFolder: unused,
          saveFile: unused,
        }),
        createRunProvider({ sandbox: testSandbox }),
      ].flatMap((provider) => provider.tools.map((tool) => tool.name)),
    );
    // What a model sees first is enough to start: every listed tool (the
    // desktop app's picture of its window aside) is named.
    for (const name of LISTED_TOOLS) {
      if (name === 'capture_window') continue;
      expect(names, name).toContain(name);
      expect(DIRECTOR_INSTRUCTIONS, name).toMatch(new RegExp(`\\b${name}\\b`));
    }
    const named = DIRECTOR_INSTRUCTIONS.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];
    expect(named.length).toBeGreaterThan(3);
    for (const name of named) expect(names, name).toContain(name);
    // Methods of run's `photo`, as help names them.
    const methods = new Set([...names].map(camel));
    const called = [...DIRECTOR_INSTRUCTIONS.matchAll(/photo\.([a-zA-Z]+)/g)];
    expect(called.length).toBeGreaterThan(1);
    for (const [, method] of called) expect(methods, method).toContain(method);
    for (const [, method] of DIRECTOR_INSTRUCTIONS.matchAll(
      /help\("([a-zA-Z]+)"\)/g,
    )) {
      expect(methods, method).toContain(method);
    }
  });
});
