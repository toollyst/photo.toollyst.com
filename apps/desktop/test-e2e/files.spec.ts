import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { connectHttp } from '@photo/director-http/testing';

import {
  answerDialogs,
  connectClaudeCode,
  expect,
  leaveConnect,
  openConnections,
  openPhotos,
  photoName,
  solidPhoto,
  test,
} from './fixtures';

/*
 * Files on the computer go through the app: inside the folders the person
 * gave the AI in Connections at once, anywhere else only through the
 * system's dialog. The dialogs are stand-ins that record what they were
 * asked.
 */

const RED: [number, number, number] = [200, 40, 40];

/** Lets Claude Code use `folder`, in Connections, as a person does. */
async function allowFolder(
  app: import('@playwright/test').ElectronApplication,
  page: import('@playwright/test').Page,
  folder: string,
) {
  const sheet = await openConnections(app, page);
  await sheet.getByRole('button', { name: 'Add a folder…' }).click();
  await expect(
    sheet.getByRole('button', {
      name: `Stop letting Claude Code use ${folder}`,
    }),
  ).toBeVisible();
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toBeHidden();
}

test('inside an allowed folder files open and save without asking', async ({
  launch,
}) => {
  const { app, page } = await launch();
  const folder = mkdtempSync(join(tmpdir(), 'agent-folder-'));
  writeFileSync(
    join(folder, 'in.png'),
    solidPhoto('in.png', 60, 40, RED).buffer,
  );
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  await leaveConnect(page);
  const dialogs = await answerDialogs(app, { open: [folder], save: null });
  await allowFolder(app, page, folder);
  expect(await dialogs.asked()).toEqual(['open: A folder Claude Code may use']);

  const agent = await connectHttp(url, token);
  const opened = await agent.callTool('open_file', {
    path: join(folder, 'in.png'),
  });
  expect(opened.isError, JSON.stringify(opened.content)).toBeFalsy();
  await expect(photoName(page)).toHaveText('in.png');

  const saved = await agent.callTool('save_file', {
    photoId: null,
    path: join(folder, 'out.png'),
    saveFor: 'original',
    format: null,
  });
  expect(saved.isError, JSON.stringify(saved.content)).toBeFalsy();
  expect(existsSync(join(folder, 'out.png'))).toBe(true);
  // No dialog for either: the folder was allowed.
  expect(await dialogs.asked()).toHaveLength(1);

  // Taken back in Connections, the folder asks again.
  const sheet = await openConnections(app, page);
  await sheet
    .getByRole('button', { name: `Stop letting Claude Code use ${folder}` })
    .click();
  await expect(
    sheet.getByRole('button', { name: /^Stop letting/ }),
  ).toHaveCount(0);
  await sheet.getByRole('button', { name: 'Done' }).click();
  const again = await agent.callTool('save_file', {
    photoId: null,
    path: join(folder, 'again.png'),
    saveFor: 'original',
    format: null,
  });
  expect(again.isError).toBe(true);
  expect(existsSync(join(folder, 'again.png'))).toBe(false);
  expect(await dialogs.asked()).toEqual([
    'open: A folder Claude Code may use',
    'save: Claude Code wants to save a file',
  ]);
});

test('anywhere else the person decides in the dialog, or says no', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 60, 40, RED)]);
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  const agent = await connectHttp(url, token);
  const elsewhere = mkdtempSync(join(tmpdir(), 'elsewhere-'));
  const asked = join(elsewhere, 'asked.png');

  const dialogs = await answerDialogs(app, { open: null, save: null });
  const refused = await agent.callTool('save_file', {
    photoId: null,
    path: asked,
    saveFor: 'original',
    format: null,
  });
  expect(refused.isError).toBe(true);
  expect(JSON.stringify(refused.content)).toContain('did not allow');
  expect(existsSync(asked)).toBe(false);

  const chosen = join(elsewhere, 'chosen.png');
  await answerDialogs(app, { open: null, save: chosen });
  const saved = await agent.callTool('save_file', {
    photoId: null,
    path: asked,
    saveFor: 'original',
    format: null,
  });
  expect(saved.structuredContent).toMatchObject({ path: chosen });
  expect(existsSync(chosen)).toBe(true);
  expect(await dialogs.asked()).toEqual([
    'save: Claude Code wants to save a file',
  ]);
});

test('a path can’t reach out of an allowed folder', async ({ launch }) => {
  const { app, page } = await launch();
  await openPhotos(page, [solidPhoto('red.png', 60, 40, RED)]);
  const root = mkdtempSync(join(tmpdir(), 'escape-'));
  const allowed = join(root, 'allowed');
  const other = join(root, 'other');
  mkdirSync(allowed);
  mkdirSync(other);
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  await leaveConnect(page);
  await answerDialogs(app, { open: [allowed], save: null });
  await allowFolder(app, page, allowed);

  const dialogs = await answerDialogs(app, { open: null, save: null });
  const agent = await connectHttp(url, token);
  const sneaky = await agent.callTool('save_file', {
    photoId: null,
    path: join(allowed, '..', 'other', 'x.png'),
    saveFor: 'original',
    format: null,
  });
  expect(sneaky.isError).toBe(true);
  expect(existsSync(join(other, 'x.png'))).toBe(false);
  // It asked the person instead of writing.
  expect(await dialogs.asked()).toEqual([
    'save: Claude Code wants to save a file',
  ]);
  const relative = await agent.callTool('open_file', { path: 'x.png' });
  expect(JSON.stringify(relative.content)).toContain('full path');
});
