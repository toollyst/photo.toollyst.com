import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import type { JsonObject } from '@photo/director-mcp';
import { connectHttp } from '@photo/director-mcp-http/testing';
import { decodeTiffFloat } from '@photo/engine/testing';
import { pixelPng } from '@photo/test-assets';

import {
  answerDialogs,
  closeSettings,
  connectClaudeCode,
  expect,
  leaveConnect,
  openConnections,
  test,
} from './fixtures';

/*
 * An HDR photo's files in the app (E-09): Claude Code merges a bracket by
 * its light, saves it as a JPEG and an AVIF beside it, and opens each
 * again with its light past white. The AVIF's encoder starts in its own
 * worker under the app's content policy (from node_modules here, the very
 * files).
 */

const WIDTH = 240;
const HEIGHT = 120;

/** Light from 1/16 of white to four times it, left to right. */
const lightAt = (x: number) => 2 ** (-4 + (6 * x) / (WIDTH - 1));

const encoded = (l: number) =>
  l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055;
const linear = (v: number) =>
  v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;

const AVIF = dirname(require.resolve('@jsquash/avif/package.json'));

test('an HDR photo saved as a JPEG and an AVIF opens again with its light past white', async ({
  launch,
}) => {
  const { app, page } = await launch();
  await app
    .context()
    .route('https://cdn.jsdelivr.net/npm/@jsquash/avif@*/**', (route) => {
      const file = new URL(route.request().url()).pathname.replace(
        /^\/npm\/@jsquash\/avif@[^/]+\//,
        '',
      );
      return route.fulfill({
        contentType: file.endsWith('.wasm')
          ? 'application/wasm'
          : 'text/javascript',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: readFileSync(join(AVIF, file)),
      });
    });
  const folder = mkdtempSync(join(tmpdir(), 'hdr-'));
  const { url, token } = await connectClaudeCode(page, 'Make changes');
  await leaveConnect(page);
  await answerDialogs(app, { open: [folder], save: null });
  const sheet = await openConnections(app, page);
  await sheet.getByRole('button', { name: 'Add a folder…' }).click();
  await expect(
    sheet.getByRole('button', {
      name: `Stop letting Claude Code use ${folder}`,
    }),
  ).toBeVisible();
  await closeSettings(page);
  const agent = await connectHttp(url, token);

  const call = async (name: string, args: JsonObject) => {
    const result = await agent.callTool(name, args);
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy();
    const [{ text }] = result.content as { text: string }[];
    return JSON.parse(text);
  };
  const open = async (name: string): Promise<string> =>
    (await call('open_file', { path: join(folder, name) })).photoId;
  const save = async (photoId: string, name: string, bits: 32 | null) => {
    const path = join(folder, name);
    await call('save_file', {
      photoId,
      path,
      saveFor: 'original',
      format: null,
      ...(bits ? { bits } : {}),
    });
    return new Uint8Array(readFileSync(path));
  };
  /** The brightest channel's light, half way down, from a 32-bit file. */
  const lightOf = async (photoId: string, name: string) => {
    const tiff = await decodeTiffFloat(await save(photoId, name, 32));
    expect([tiff.width, tiff.height]).toEqual([WIDTH, HEIGHT]);
    const row = (HEIGHT / 2) * WIDTH;
    return Array.from({ length: WIDTH }, (_, x) => {
      const value = tiff.data[(row + x) * 4];
      return tiff.linear ? value : linear(value);
    });
  };

  const shots: string[] = [];
  for (const stops of [0, 2, -2]) {
    const name = `sky ${stops}.png`;
    writeFileSync(
      join(folder, name),
      pixelPng(WIDTH, HEIGHT, (x) => {
        const level = Math.round(
          255 * encoded(Math.min(1, lightAt(x) * 2 ** stops)),
        );
        return [level, level, level];
      }),
    );
    shots.push(await open(name));
  }
  const [photo, ...others] = shots;
  await call('add_layer', {
    photoId: photo,
    toolId: 'layer:stack',
    values: { photos: others, mode: 'light', align: false },
    layerId: null,
  });
  const light = await lightOf(photo, 'light.tif');
  expect(Math.max(...light)).toBeGreaterThan(3.5);

  for (const [name, format, start] of [
    ['sky.jpg', 'image/jpeg', '\xff\xd8'],
    ['sky.avif', 'image/avif', 'ftypavif'],
  ]) {
    const { stepId } = await call('add_layer', {
      photoId: photo,
      toolId: 'layer:encode',
      values: { format, quality: 92, hdr: true },
      layerId: null,
    });
    const file = await save(photo, name, null);
    expect(Buffer.from(file.subarray(0, 12)).toString('latin1')).toContain(
      start,
    );
    await call('remove', { photoId: photo, id: stepId });
    const back = await lightOf(await open(name), `${name}.tif`);
    const apart = light
      .flatMap((l, x) => (l > 1.05 ? [Math.abs(Math.log2(back[x] / l))] : []))
      .sort((a, b) => a - b);
    expect(apart.length).toBeGreaterThan(50);
    expect(apart[Math.floor(apart.length * 0.95)]).toBeLessThan(0.1);
  }
});
