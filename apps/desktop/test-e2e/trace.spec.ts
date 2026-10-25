import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { PROTOCOL_VERSION } from '@photo/director-mcp';
import { connectHttp, post } from '@photo/director-mcp-http/testing';
import { pixelPng } from '@photo/test-assets';

import {
  connectClaudeCode,
  expect,
  leaveConnect,
  openPhotos,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Image Trace runs in the engine's trace worker, in the app as in a
 * browser: the app's content policy lets it start and load VTracer (here
 * from node_modules, the very file), and an agent that cancels its call
 * (notifications/cancelled) stops a trace of minutes: the worker ends,
 * nothing is added, and the window says so.
 */

const VTRACER = readFileSync(
  join(
    dirname(require.resolve('@visioncortex/vtracer/package.json')),
    'pkg/vtracer_wasm_bg.wasm',
  ),
);

/** A grainy picture: every pixel its own color, as a trace of minutes is. */
function grainy(name: string, width: number, height: number) {
  let seed = 7;
  const next = () => {
    seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
    return seed % 256;
  };
  return {
    name,
    mimeType: 'image/png',
    buffer: pixelPng(width, height, () => [next(), next(), next()] as const),
  };
}

test('a trace runs in its own worker, and the agent’s cancel stops it', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await app
    .context()
    .route('https://cdn.jsdelivr.net/npm/@visioncortex/vtracer@*/**', (route) =>
      route.fulfill({
        contentType: 'application/wasm',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: VTRACER,
      }),
    );
  await openPhotos(page, [
    solidPhoto('logo.png', 120, 80, [200, 30, 30]),
    grainy('grain.png', 2400, 1800),
  ]);
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  await leaveConnect(page);
  const agent = await connectHttp(url, token);
  const listed = (await agent.callTool('list_photos')).structuredContent as {
    photos: { photoId: string; name: string }[];
  };
  const idOf = (name: string) =>
    listed.photos.find((photo) => photo.name === name)?.photoId ?? null;

  // The small one traces through the worker.
  const small = await agent.callTool('trace', {
    photoId: idOf('logo.png'),
    preset: 'logo',
    colors: null,
    from: null,
  });
  expect(small.isError, JSON.stringify(small.content)).toBeFalsy();
  expect(small.structuredContent).toMatchObject({ did: 'Image trace' });

  // The grainy one takes minutes: the agent cancels it.
  const headers = {
    Authorization: `Bearer ${token}`,
    'Mcp-Session-Id': agent.session,
    'MCP-Protocol-Version': PROTOCOL_VERSION,
  };
  const tracing = post(
    url,
    {
      jsonrpc: '2.0',
      id: 900,
      method: 'tools/call',
      params: {
        name: 'trace',
        arguments: {
          photoId: idOf('grain.png'),
          preset: 'logo',
          colors: null,
          from: null,
        },
      },
    },
    headers,
  );
  await expect(
    page.locator('[data-slot="toast-action"]', { hasText: 'Cancel' }),
  ).toBeVisible({ timeout: 30_000 });
  await post(
    url,
    {
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: { requestId: 900, reason: 'Taking too long.' },
    },
    headers,
  );
  await expect(
    page.getByText('The trace was stopped', { exact: true }),
  ).toBeVisible();
  // MCP: a canceled call gets no answer.
  expect((await tracing).body?.result).toBeUndefined();
  const grain = await agent.callTool('get_photo', {
    photoId: idOf('grain.png'),
    detail: null,
  });
  expect(JSON.stringify(grain.structuredContent)).not.toContain('Image trace');
  await agent.close();
});
