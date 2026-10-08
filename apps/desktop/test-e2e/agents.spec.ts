import { createServer } from 'node:net';

import { connectHttp, post } from '@photo/director-http/testing';

import {
  expect,
  openConnections,
  openPhotos,
  pairAgent,
  solidPhoto,
  test,
} from './fixtures';

/*
 * An outside agent (Claude Code, Claude Desktop) reaches the app over
 * localhost MCP. Here the tests are the agent: they speak MCP over HTTP with
 * the token the person got in Connections, as Claude Code does.
 */

const RED: [number, number, number] = [200, 40, 40];

const proposal = (page: import('@playwright/test').Page) =>
  page.getByRole('region', { name: 'Proposed changes' });

const layerRows = (page: import('@playwright/test').Page) =>
  page
    .getByRole('region', { name: 'Layers', exact: true })
    .getByRole('listitem');

test('a paired agent sees the open photos, and its edit waits for Accept', async ({
  page,
}) => {
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);
  const { url, token } = await pairAgent(page, 'Claude Code');
  expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/mcp$/);

  // The header's Connections button shows a dot while an agent is on.
  const status = page.getByRole('banner').getByRole('button', {
    name: /^Connections/,
  });
  await expect(status).toHaveAccessibleName('Connections');
  const agent = await connectHttp(url, token);
  await expect(page.getByText('Claude Code connected')).toBeVisible();
  await expect(status).toHaveAccessibleName(
    'Connections · Claude Code connected',
  );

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
  expect(tools).not.toContain('add_tool');
  const photos = await agent.callTool('list_photos');
  expect(JSON.stringify(photos.structuredContent)).toContain('red.png');

  const added = await agent.callTool('add_tool', {
    photoId: null,
    toolId: 'invert-colors',
    values: null,
  });
  expect(added.isError).toBeFalsy();
  expect(added.structuredContent).toMatchObject({ proposed: true });
  await expect(proposal(page)).toContainText('1 proposed change');
  await expect(layerRows(page)).toHaveCount(1);

  await proposal(page).getByRole('button', { name: 'Accept' }).click();
  await expect(proposal(page)).toBeHidden();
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

  // Connections lists it as connected.
  await openConnections(page);
  const row = page.getByTestId('paired-agent');
  await expect(row).toContainText('Claude Code');
  await expect(row).toContainText('Connected');
  expect(await agent.close()).toBe(204);
  await expect(row).toContainText('Last connected');
  await page.keyboard.press('Escape');
  await expect(status).toHaveAccessibleName('Connections');
  await status.click();
  await expect(page.getByRole('dialog', { name: 'Connections' })).toBeVisible();
});

test('what an agent may do changes at once, and removing it cuts it off', async ({
  page,
}) => {
  await openPhotos(page, [solidPhoto('red.png', 80, 60, RED)]);
  const { url, token } = await pairAgent(
    page,
    'Claude Desktop',
    'Change directly',
  );
  const agent = await connectHttp(url, token);

  // Change directly: no Accept.
  await agent.callTool('add_tool', {
    photoId: null,
    toolId: 'invert-colors',
    values: null,
  });
  await expect(layerRows(page)).toHaveCount(2);
  await expect(proposal(page)).toBeHidden();

  await openConnections(page);
  const row = page.getByTestId('paired-agent');
  const mode = row.getByLabel('What Claude Desktop may do');
  await mode.selectOption({ label: 'Look only' });
  await expect(mode).toHaveValue('ask');
  const refused = await agent.callTool('add_tool', {
    photoId: null,
    toolId: 'invert-colors',
    values: null,
  });
  expect(refused.isError).toBe(true);
  expect(JSON.stringify(refused.content)).toContain('Not allowed');

  await row.getByRole('button', { name: 'Remove Claude Desktop' }).click();
  await expect(row).toBeHidden();
  await expect(agent.listTools()).rejects.toThrow(/401/);
  await expect(connectHttp(url, token)).rejects.toThrow(/401/);
  await page.keyboard.press('Escape');
  await expect(layerRows(page)).toHaveCount(2);
});

test('pairings and kept photos survive a restart', async ({
  launch,
  dataFolder,
}) => {
  const first = await launch();
  await openPhotos(first.page, [solidPhoto('kept.png', 80, 60, RED)]);
  const { url, token } = await pairAgent(first.page, 'Claude Code');
  // History keeps the open photos in the app's data folder.
  const history = first.page
    .locator('footer')
    .getByRole('button', { name: /History/ });
  await history.click();
  // The app's own words: its data folder, not a browser's storage.
  await expect(first.page.getByRole('alertdialog')).toContainText(
    'Keep history in this app?',
  );
  await expect(first.page.getByRole('alertdialog')).toContainText(
    'the app’s data folder on this computer',
  );
  await first.page.getByRole('button', { name: 'Turn on history' }).click();
  await expect(history).toHaveText('History on · Saved', {
    useInnerText: true,
  });
  await first.app.close();

  const second = await launch({ dataFolder });
  await expect(
    second.page
      .getByRole('region', { name: 'Photos', exact: true })
      .getByRole('listitem'),
  ).toContainText(['kept.png']);
  const agent = await connectHttp(url, token);
  const photos = await agent.callTool('list_photos');
  expect(JSON.stringify(photos.structuredContent)).toContain('kept.png');
});

test('a web page cannot call the endpoint, even with a token', async ({
  page,
}) => {
  const { url, token } = await pairAgent(page);
  const reply = await post(
    url,
    {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25', capabilities: {} },
    },
    { Authorization: `Bearer ${token}`, Origin: 'https://example.com' },
  );
  expect(reply.status).toBe(403);
});

test('Connections says so when the port is taken', async ({
  launch,
  mcpPort,
}) => {
  const blocker = createServer();
  await new Promise<void>((resolve) =>
    blocker.listen(mcpPort, '127.0.0.1', resolve),
  );
  try {
    const { page } = await launch();
    await page
      .getByRole('main')
      .getByRole('button', { name: 'Connections' })
      .click();
    await expect(page.getByRole('alert')).toContainText(
      `port ${mcpPort} is in use`,
    );
  } finally {
    blocker.close();
  }
});
