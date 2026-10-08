import {
  DirectorClient,
  DirectorServer,
  type JsonObject,
  type Mode,
  scopesFor,
} from '@photo/director';

import {
  createCheckProvider,
  createDocumentProvider,
  createRenderProvider,
  createWorkspaceProvider,
} from '../src';
import type { MemoryWindow } from '../testing';

/**
 * An agent connected to a window in memory: `call` gives a tool's data, the
 * text the model reads, and how many bytes that text is.
 */
export async function connectAgent(
  window: MemoryWindow,
  mode: Mode = 'propose',
) {
  const server = new DirectorServer({
    name: 'photo',
    version: '0',
    providers: [
      createDocumentProvider(window),
      createRenderProvider(window),
      createCheckProvider(window),
      createWorkspaceProvider(window),
    ],
    authenticate: async () => ({
      principal: { userId: 'local' },
      client: { id: 'test', kind: 'external', name: 'Test agent' },
      scopes: scopesFor(mode),
    }),
  });
  const client = await DirectorClient.connect(server, mode, {
    name: 'test',
    version: '0',
  });
  const call = async (name: string, args: JsonObject) => {
    const result = await client.callTool(name, args);
    const text = result.content
      .map((part) => (part.type === 'text' ? part.text : ''))
      .join('');
    if (result.isError) throw new Error(`${name}: ${text}`);
    return {
      // biome-ignore lint/suspicious/noExplicitAny: test data, read freely
      data: (result.structuredContent ?? JSON.parse(text)) as any,
      text,
      bytes: new TextEncoder().encode(text).length,
    };
  };
  return { client, call };
}
