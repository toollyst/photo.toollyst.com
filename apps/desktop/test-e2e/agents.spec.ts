import { request } from 'node:http';
import { createServer } from 'node:net';

import { connectHttp, post } from '@photo/director-mcp-http/testing';

import {
  closeSettings,
  connectClaudeCode,
  expect,
  layerRows,
  leaveConnect,
  openConnections,
  openPhotos,
  photoName,
  quit,
  solidPhoto,
  startWithAi,
  test,
} from './fixtures';

/*
 * An outside agent (Claude Code, Claude Desktop) reaches the app over
 * localhost MCP. Here the tests are the agent: they speak MCP over HTTP with
 * the token the person got from Start with AI, as Claude Code does.
 */

const RED: [number, number, number] = [200, 40, 40];

/** An inverting filter over the whole photo (on no layer of its own). */
const INVERT = {
  photoId: null,
  toolId: 'layer:filter',
  values: { look: 'invert' },
  layerId: null,
};

/** The AI's orb at the dock's end, named by its state. */
const orb = (page: import('@playwright/test').Page) =>
  page
    .getByRole('toolbar', { name: 'Tools', exact: true })
    .getByRole('button', {
      name: /^AI · /,
    });

test('Claude Code connects with the line Start with AI gives, and its suggestion waits for Keep all', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);
  await expect(orb(page)).toHaveAccessibleName('AI · not connected');
  const { url, token, command, waiting } = await connectClaudeCode(page);
  expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);
  await waiting.getByRole('button', { name: 'Copy' }).click();
  await expect(page.getByText('Copied the setup')).toBeVisible();
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toBe(
    command,
  );

  // Its hello over the open photo: the waiting screen steps aside.
  const agent = await connectHttp(url, token);
  await expect(waiting).toBeHidden();
  await expect(
    page.getByText('Connected. I can see red.png. What should we make?'),
  ).toBeVisible();
  await expect(orb(page)).toHaveAccessibleName('AI · connected');

  // A few tools are listed (the desktop app's picture of its window among
  // them); every other one is still called by name, and is run's method.
  const tools = (await agent.listTools()).map((tool) => tool.name);
  expect(tools).toEqual(
    expect.arrayContaining([
      'list_photos',
      'run',
      'help',
      'render_photo',
      'capture_window',
    ]),
  );
  expect(tools).not.toContain('add_layer');
  const photos = await agent.callTool('list_photos');
  expect(JSON.stringify(photos.structuredContent)).toContain('red.png');

  // Suggest changes: the edit waits on the review screen. Discard drops it.
  const added = await agent.callTool('add_layer', INVERT);
  expect(added.isError).toBeFalsy();
  expect(added.structuredContent).toMatchObject({ proposed: true });
  const review = page.getByRole('status').filter({ hasText: 'Suggested' });
  await expect(review).toHaveText('Suggested · 1 change');
  await expect(layerRows(page)).toHaveCount(1);
  // The orb's words call the AI the AI, and name the app only where the
  // person asks in it (RT-67). The review screen's way back covers the
  // dock, so the orb is opened from the keyboard.
  await orb(page).focus();
  await page.keyboard.press('Enter');
  await expect(
    page.getByText('The AI’s suggestion waits: 1 change.'),
  ).toBeVisible();
  await expect(page.getByText('Claude Code is connected')).toBeVisible();
  await expect(page.getByText(/Claude’s|Claude is/)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Discard' }).click();
  await expect(review).toBeHidden();
  await expect(layerRows(page)).toHaveCount(1);

  // Keep all makes it the photo's: one layer more.
  await agent.callTool('add_layer', INVERT);
  await expect(review).toHaveText('Suggested · 1 change');
  await page.getByRole('button', { name: 'Keep all' }).click();
  await expect(page.getByText('Kept 1 change from Claude Code')).toBeVisible();
  await expect(layerRows(page)).toHaveCount(2);

  // It can look at the result: pictures leave only when it asks.
  const look = await agent.callTool('render_photo', {
    photoId: null,
    longestSide: 64,
    region: null,
  });
  expect(look.isError, JSON.stringify(look.content)).toBeFalsy();
  expect(look.content[0]).toMatchObject({
    type: 'image',
    mimeType: 'image/webp',
  });

  // In the app it can also see the window as the person does.
  const window = await agent.callTool('capture_window');
  expect(window.content[0]).toMatchObject({
    type: 'image',
    mimeType: 'image/jpeg',
  });

  // Connections says it is connected, and when it goes, that it was.
  const sheet = await openConnections(app, page);
  await expect(sheet).toContainText('Connected');
  // And about how much it was given to read today, the two pictures too.
  await expect(sheet).toContainText(
    /Today this app gave Claude about [\d.]+k? tokens and 2 pictures to read/,
  );
  expect(await agent.close()).toBe(204);
  await expect(sheet).toContainText('Last connected');
  await closeSettings(page);
  await expect(orb(page)).toHaveAccessibleName('AI · not connected');
});

test('what the AI may do changes at once, and removing it cuts it off', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  const agent = await connectHttp(url, token);

  // Make changes: straight in, told with an Undo once its turn is over.
  await agent.callTool('add_layer', INVERT);
  await expect(layerRows(page)).toHaveCount(2);
  await expect(page.getByText('Claude Code made 1 change')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Keep all' })).toHaveCount(0);

  const sheet = await openConnections(app, page);
  const look = sheet
    .getByRole('radiogroup', { name: 'What Claude can do' })
    .getByRole('radio', { name: /^Look only/ });
  await look.click();
  await expect(look).toBeChecked();
  const refused = await agent.callTool('add_layer', INVERT);
  expect(refused.isError).toBe(true);
  expect(JSON.stringify(refused.content)).toContain('Not allowed');

  await sheet.getByRole('button', { name: 'Remove Claude Code' }).click();
  await page
    .getByRole('alertdialog', { name: 'Remove Claude Code?' })
    .getByRole('button', { name: 'Remove' })
    .click();
  await expect(sheet).toContainText('No AI is connected.');
  await closeSettings(page);
  await expect(agent.listTools()).rejects.toThrow(/401/);
  await expect(connectHttp(url, token)).rejects.toThrow(/401/);
  // Back on the photo, as it was; nothing else opens (a toast is no dialog,
  // though it has the role: the turn's "made 1 change" may still show).
  await expect(
    page.getByRole('dialog').and(page.locator(':not([data-slot="toast"])')),
  ).toHaveCount(0);
  await expect(page.getByText('Connected to Claude Code')).toHaveCount(0);
  await expect(layerRows(page)).toHaveCount(2);
  await expect(orb(page)).toHaveAccessibleName('AI · not connected');
});

test('where photos were taken is kept from the AI once the person turns it off, from its next call (RT-172)', async ({
  launch,
  dataFolder,
}) => {
  const first = await launch();
  await openPhotos(first.page, [solidPhoto('placed.png', 80, 60, RED)]);
  const { url, token } = await connectClaudeCode(first.page, 'Make changes');
  const agent = await connectHttp(url, token);
  const listed = (await agent.callTool('list_photos')).structuredContent as {
    photos: { photoId: string }[];
  };
  const id = listed.photos[0]?.photoId ?? '';
  const said = await agent.callTool('set_metadata', {
    ids: [id],
    rating: null,
    flag: null,
    label: null,
    keywords: null,
    addKeywords: null,
    removeKeywords: null,
    title: null,
    caption: null,
    creator: null,
    copyright: null,
    location: { latitude: 37.5665, longitude: 126.978 },
  });
  expect(said.isError).toBeFalsy();
  const read = async () =>
    JSON.stringify(
      (await agent.callTool('get_metadata', { ids: [id] })).structuredContent,
    );
  // On unless the person turns it off.
  expect(await read()).toContain('37.5665');

  const sheet = await openConnections(first.app, first.page);
  const share = sheet.getByRole('switch', {
    name: 'Share where photos were taken',
  });
  await expect(share).toBeChecked();
  await share.click();
  await expect(share).not.toBeChecked();
  const kept = await read();
  expect(kept).toContain('placed.png');
  expect(kept).not.toMatch(/location|gps|37\.5665/);
  const near = await agent.callTool('list_recent', {
    name: null,
    limit: null,
    filter: { near: { latitude: 37.5665, longitude: 126.978, km: 5 } },
  });
  expect(near.isError).toBe(true);
  expect(JSON.stringify(near.content)).toContain('Settings › AI');
  await closeSettings(first.page);
  await quit(first.app);

  // Kept with the pairing.
  const second = await launch({ dataFolder });
  const again = await openConnections(second.app, second.page);
  await expect(
    again.getByRole('switch', { name: 'Share where photos were taken' }),
  ).not.toBeChecked();
});

test('an agent that hangs up mid-call has its change finished, and the person told it went away', async ({
  launch,
}) => {
  const { page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  const agent = await connectHttp(url, token);
  // A script that works a moment before it adds a layer; the agent hangs
  // up while it does (a disconnect is not a cancel).
  const hangUp = new AbortController();
  const call = fetch(url, {
    method: 'POST',
    signal: hangUp.signal,
    headers: {
      Authorization: `Bearer ${token}`,
      'Mcp-Session-Id': agent.session,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 9,
      method: 'tools/call',
      params: {
        name: 'run',
        arguments: {
          code: `const end = Date.now() + 1500;
while (Date.now() < end) {}
await photo.addLayer(${JSON.stringify(INVERT)});`,
          timeoutSeconds: null,
        },
      },
    }),
  });
  await new Promise((resolve) => setTimeout(resolve, 300));
  hangUp.abort();
  await call.catch(() => undefined);
  await expect(layerRows(page)).toHaveCount(2);
  await expect(
    page.getByText('Claude Code went away, but made 1 change'),
  ).toBeVisible();
});

test('pairings and works survive a restart', async ({ launch, dataFolder }) => {
  const first = await launch();
  await openPhotos(first.page, [solidPhoto('kept.png', 80, 60, RED)]);
  const { url, token } = await connectClaudeCode(first.page);
  await leaveConnect(first.page);
  // Home's Recent keeps the work, in the app's data folder.
  await first.page.getByRole('button', { name: 'Toollyst Photo' }).click();
  const recent = (page: import('@playwright/test').Page) =>
    page.getByRole('list', { name: 'Recent' }).getByRole('button');
  await expect(recent(first.page)).toHaveCount(1);
  await quit(first.app);

  const second = await launch({ dataFolder });
  await expect(recent(second.page)).toHaveCount(1);
  await expect(recent(second.page)).toHaveAccessibleName(/^kept\.png, /);
  const agent = await connectHttp(url, token);
  await recent(second.page).click();
  await expect(photoName(second.page)).toHaveText('kept.png');
  const photos = await agent.callTool('list_photos');
  expect(JSON.stringify(photos.structuredContent)).toContain('kept.png');
  await openConnections(second.app, second.page);
});

test('a web page cannot call the endpoint, even with a token', async ({
  page,
}) => {
  const { url, token } = await connectClaudeCode(page);
  const hello = {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-11-25', capabilities: {} },
  };
  const fromPage = await post(url, hello, {
    Authorization: `Bearer ${token}`,
    Origin: 'https://example.com',
  });
  expect(fromPage.status).toBe(403);

  // Nor a name that only points here (DNS rebinding).
  const { port } = new URL(url);
  const rebound = await new Promise<number>((resolve, reject) => {
    const body = JSON.stringify(hello);
    const sent = request(
      url,
      {
        method: 'POST',
        headers: {
          Host: `attacker.example:${port}`,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (reply) => {
        reply.resume();
        resolve(reply.statusCode ?? 0);
      },
    );
    sent.on('error', reject);
    sent.end(body);
  });
  expect(rebound).toBe(403);
});

test('Start with AI says so when the port is taken', async ({
  launch,
  mcpPort,
}) => {
  const blocker = createServer();
  await new Promise<void>((resolve) =>
    blocker.listen(mcpPort, '127.0.0.1', resolve),
  );
  try {
    const { page } = await launch();
    await startWithAi(page);
    await page.getByRole('button', { name: /^Claude Code/ }).click();
    await page.getByRole('button', { name: 'Connect Claude Code' }).click();
    await expect(page.getByText('Could not connect Claude Code')).toBeVisible();
    await expect(
      page.getByText(`port ${mcpPort} is in use`, { exact: false }),
    ).toBeVisible();
  } finally {
    blocker.close();
  }
});

test('with an AI paired, something else on the port is said at once (RT-40)', async ({
  launch,
  mcpPort,
}) => {
  const first = await launch();
  await connectClaudeCode(first.page);
  await leaveConnect(first.page);
  await quit(first.app);
  const blocker = createServer();
  await new Promise<void>((resolve) =>
    blocker.listen(mcpPort, '127.0.0.1', resolve),
  );
  try {
    const { page } = await launch();
    await expect(page.getByText('AI apps can’t reach this app')).toBeVisible();
    await expect(
      page.getByText('remove your AI connections', { exact: false }),
    ).toBeVisible();
  } finally {
    blocker.close();
  }
});
