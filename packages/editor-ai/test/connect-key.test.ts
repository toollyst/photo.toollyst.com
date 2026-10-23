import { registerPlatform } from '@photo/editor/platform';
import type { Platform } from '@photo/platform';
import { afterEach, expect, test } from 'vitest';

import { closeConnect, maskedCommand, useConnect } from '../src/model/connect';
import { workspaceDeps } from '../src/model/workspace';

const COMMAND =
  'claude mcp add --scope user --transport http toollyst-photo http://127.0.0.1:17468/mcp --header "Authorization: Bearer s3cret-token_42"';

afterEach(() => closeConnect());

test('the setup line shows without its key', () => {
  const shown = maskedCommand(COMMAND);
  expect(shown).not.toContain('s3cret-token_42');
  expect(shown).toMatch(
    /^claude mcp add --scope user --transport http toollyst-photo http:\/\/127\.0\.0\.1:17468\/mcp --header "Authorization: Bearer •+"$/,
  );
});

test('no agent pictures the window while a pairing’s key shows in it', async () => {
  registerPlatform({
    windowCapture: {
      capture: async () => ({
        data: new Uint8Array([1, 2, 3]),
        type: 'image/png',
        width: 1,
        height: 1,
      }),
    },
  } as unknown as Platform);
  const deps = workspaceDeps(() => ({ photos: [], activeId: null }) as never);
  const capture = deps.capture;
  if (!capture) throw new Error('The window can be pictured here.');
  const context = {} as Parameters<typeof capture>[0];

  useConnect.setState({ screen: 'waiting', command: COMMAND, revealed: true });
  await expect(capture(context)).rejects.toThrow(/key/);

  // Hidden again (as it first shows), the window may be pictured.
  useConnect.setState({ revealed: false });
  await expect(capture(context)).resolves.toMatchObject({ width: 1 });
});
