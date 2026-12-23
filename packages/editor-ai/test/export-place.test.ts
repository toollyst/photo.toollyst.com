import type { Caller, ToolContext } from '@photo/director-mcp';
import { usePhotoStore } from '@photo/editor';
import { registerPlatform } from '@photo/editor/platform';
import type { Platform } from '@photo/platform';
import {
  createMemoryAgentHost,
  createMemoryFileStore,
  createMemorySettings,
} from '@photo/platform-memory';
import { afterEach, describe, expect, it } from 'vitest';

import { exportForAgent } from '../src/lib/render';
import { agentCaller, serveAgents, useAgents } from '../src/model/agents';
import { filesDeps } from '../src/model/files';

/*
 * What `export` and `save_file` hand a paired agent the person keeps from
 * where photos were taken (Settings › AI; RT-172): an unedited photo's
 * file is the one the person opened, and it reaches the agent without its
 * GPS; one that is told gets the file as it is.
 */

registerPlatform({
  settings: createMemorySettings(),
  files: createMemoryFileStore(),
} as unknown as Platform);

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

/** A JPEG whose EXIF names its camera (Canon) and where it was taken (GPS). */
function placedJpeg(): Uint8Array<ArrayBuffer> {
  const tiff = new Uint8Array(128);
  const view = new DataView(tiff.buffer);
  tiff.set(ascii('II*\0'), 0);
  view.setUint32(4, 8, true);
  const entry = (at: number, tag: number, type: number, count: number) => {
    view.setUint16(at, tag, true);
    view.setUint16(at + 2, type, true);
    view.setUint32(at + 4, count, true);
  };
  view.setUint16(8, 2, true);
  entry(10, 0x010f, 2, 6);
  view.setUint32(18, 120, true);
  entry(22, 0x8825, 4, 1);
  view.setUint32(30, 40, true);
  view.setUint16(40, 2, true);
  entry(42, 1, 2, 2);
  tiff[50] = ascii('N')[0];
  entry(54, 2, 5, 3);
  view.setUint32(62, 80, true);
  [37, 1, 30, 1, 0, 1].forEach((value, i) => {
    view.setUint32(80 + i * 4, value, true);
  });
  tiff.set(ascii('Canon\0'), 120);
  const exif = [...ascii('Exif\0\0'), ...tiff];
  return new Uint8Array([
    0xff,
    0xd8,
    ...[0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff],
    ...exif,
    ...[0xff, 0xda, 0, 2, 1, 2, 3, 0xff, 0xd9],
  ]);
}

/** The GPS latitude's values as the file holds them: 37/1, 30/1. */
const LATITUDE = String.fromCharCode(37, 0, 0, 0, 1, 0, 0, 0, 30, 0, 0, 0);

const latin = (bytes: Uint8Array) => new TextDecoder('latin1').decode(bytes);

/** An open photo of the JPEG with no layers, its result as the worker leaves it. */
function openPhoto(id: string) {
  const blob = new Blob([placedJpeg()], { type: 'image/jpeg' });
  usePhotoStore.setState((state) => ({
    results: { ...state.results, [id]: { steps: {}, output: null } },
  }));
  usePhotoStore.getState().addPhotos([
    {
      id,
      name: `${id}.jpg`,
      source: {
        blob,
        url: '',
        thumbUrl: '',
        thumbBlob: new Blob(),
        width: 1,
        height: 1,
        type: 'image/jpeg',
        size: blob.size,
      },
      steps: [],
      groups: {},
      selection: { kind: 'output' as const },
      createdAt: 1,
      updatedAt: 1,
    },
  ]);
}

let stop = () => {};
afterEach(() => stop());

/** A paired agent, told where photos were taken or not. */
async function pairedAgent(shareLocation: boolean) {
  const host = createMemoryAgentHost();
  stop = serveAgents(host, async () => {
    throw new Error('no sessions here');
  });
  const { agent } = await host.pair('Claude Code', 'auto');
  await host.setShareLocation(agent.id, shareLocation);
  await expect
    .poll(() => useAgents.getState().agents[0]?.shareLocation)
    .toBe(shareLocation);
  const caller: Caller = agentCaller({
    principal: { userId: 'local' },
    client: { id: agent.id, kind: 'external', name: agent.name },
    scopes: ['read', 'render', 'propose', 'write'],
  });
  return { host, context: { caller } as ToolContext };
}

const exported = async (context: ToolContext, photoId: string) => {
  const file = await exportForAgent(context, photoId, 'original', null);
  return Uint8Array.from(atob(file.data), (char) => char.charCodeAt(0));
};

describe('a file handed to an agent kept from where photos were taken (RT-172)', () => {
  it('export gives an unedited photo’s file without its GPS, its camera kept', async () => {
    openPhoto('kept-from');
    const { context } = await pairedAgent(false);
    const text = latin(await exported(context, 'kept-from'));
    expect(text).not.toContain(LATITUDE);
    expect(text).toContain('Canon');
  });

  it('save_file writes it without its GPS where the agent reads it', async () => {
    openPhoto('saved-for');
    const { host, context } = await pairedAgent(false);
    let written: Uint8Array = new Uint8Array();
    const files = filesDeps(
      {
        ...host,
        saveFile: async (_agent, path, data) => {
          written = new Uint8Array(await data.arrayBuffer());
          return path;
        },
      },
      {} as never,
    );
    await files.saveFile(
      context,
      'saved-for',
      '/out/photo.jpg',
      'original',
      null,
    );
    expect(latin(written)).not.toContain(LATITUDE);
    expect(latin(written)).toContain('Canon');
  });

  it('an agent that is told gets the file as it is', async () => {
    openPhoto('told');
    const { context } = await pairedAgent(true);
    expect([...(await exported(context, 'told'))]).toEqual([...placedJpeg()]);
  });
});
