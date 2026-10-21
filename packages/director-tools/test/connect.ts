import {
  type CallRecord,
  DirectorClient,
  DirectorServer,
  type JsonObject,
  type Mode,
  type Provider,
  scopesFor,
} from '@photo/director-mcp';

import {
  createCheckProvider,
  createDocumentProvider,
  createFilesProvider,
  createModelsProvider,
  createRenderProvider,
  createRunProvider,
  createWorkspaceProvider,
  LISTED_TOOLS,
  type RunNarrator,
} from '../src';
import { type MemoryWindow, testSandbox } from '../testing';

/** JSON text as its value; other text as it is (help's answers). */
const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

const unused = async () => {
  throw new Error('not in this test');
};

type Options = {
  desktop?: boolean;
  more?: Provider[];
  narrate?: RunNarrator;
};

/**
 * The providers as a window serves them: the desktop app also has files
 * and a picture of its window. `more` stands for a provider added later;
 * `narrate` hears what a script says it does.
 */
function providersOf(
  window: MemoryWindow,
  { desktop = false, more = [], narrate }: Options = {},
): Provider[] {
  return [
    createDocumentProvider(window),
    createRenderProvider(window),
    createCheckProvider(window),
    createWorkspaceProvider(
      desktop
        ? {
            ...window,
            capture: async () => ({
              data: '',
              mimeType: 'image/png',
              width: 1,
              height: 1,
            }),
          }
        : window,
    ),
    ...(desktop
      ? [
          createFilesProvider({
            photos: window.photos,
            openFile: unused,
            importFolder: unused,
            saveFile: unused,
          }),
        ]
      : []),
    createModelsProvider(window),
    ...more,
    createRunProvider({ sandbox: testSandbox, narrate }),
  ];
}

const textOf = (result: Awaited<ReturnType<DirectorClient['callTool']>>) =>
  result.content
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('');

/**
 * An agent connected to a window in memory, as the window serves it (the
 * listed tools, run and help), in `mode`. `call` gives a tool's data, the
 * text the model reads and how many bytes that is, and throws when the
 * call fails; `attempt` gives a failed call back to look at. Every call is
 * in `records`.
 */
export async function connectAgent(
  window: MemoryWindow,
  mode: Mode = 'propose',
  options: Options = {},
) {
  const records: CallRecord[] = [];
  const server = new DirectorServer({
    name: 'photo',
    version: '0',
    providers: providersOf(window, options),
    listed: LISTED_TOOLS,
    authenticate: async () => ({
      principal: { userId: 'local' },
      client: { id: 'test', kind: 'external', name: 'Test agent' },
      scopes: scopesFor(mode),
    }),
    onCall: (record) => records.push(record),
  });
  const client = await DirectorClient.connect(server, mode, {
    name: 'test',
    version: '0',
  });
  const attempt = async (name: string, args: JsonObject) => {
    const result = await client.callTool(name, args);
    return {
      result,
      data: (result.structuredContent ?? {}) as Record<string, never>,
      text: textOf(result),
    };
  };
  const call = async (name: string, args: JsonObject) => {
    const result = await client.callTool(name, args);
    const text = textOf(result);
    if (result.isError) throw new Error(`${name}: ${text}`);
    return {
      // biome-ignore lint/suspicious/noExplicitAny: test data, read freely
      data: (result.structuredContent ?? parsed(text)) as any,
      text,
      bytes: new TextEncoder().encode(text).length,
    };
  };
  /** help's text for a topic (null: the methods). */
  const help = async (topic: string | null) =>
    (await call('help', { topic })).text;
  /** A script, as `run` takes it; a failed one comes back to look at. */
  const run = (
    code: string | null,
    timeoutSeconds: number | null = null,
    told: JsonObject = {},
  ) => attempt('run', { code, timeoutSeconds, ...told });
  return { server, client, records, attempt, call, help, run };
}
