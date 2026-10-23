import { describe, expect, test } from 'vitest';
import { z } from 'zod';

import { AuthError, type Caller, type Scope, scopesFor } from '../src/caller';
import { DirectorClient, DirectorError } from '../src/client';
import { ErrorCode } from '../src/protocol';
import { type CallRecord, DirectorServer } from '../src/server';
import { CanceledError, cancellation } from '../src/signal';
import { jsonResult, type Provider, textResult, tool } from '../src/tool';

const principal = { userId: 'user-1' };

function callerWith(scopes: Scope[]): Caller {
  return {
    principal,
    client: {
      id: 'conversation-1',
      kind: 'assistant',
      name: 'Assistant',
    },
    scopes,
  };
}

/** A director whose credentials are scope lists, as JSON. */
function director(providers: Provider[], records: CallRecord[] = []) {
  return new DirectorServer({
    name: 'photo-director',
    version: '1.0.0',
    instructions: 'Edits the photos.',
    providers,
    async authenticate(credential) {
      if (typeof credential !== 'string') throw new AuthError();
      return callerWith(JSON.parse(credential) as Scope[]);
    },
    onCall: (record) => records.push(record),
  });
}

const echo = tool({
  name: 'echo',
  title: 'Echo',
  description: 'Says back what it is given.',
  scope: 'read',
  readOnly: true,
  input: z
    .object({ text: z.string().min(1).describe('What to say back.') })
    .describe('The text.'),
  run: async ({ text }, context) =>
    jsonResult({ text, user: context.caller.principal.userId }),
});

const change = tool({
  name: 'change_it',
  title: 'Change it',
  description: 'Changes the photo.',
  scope: 'propose',
  readOnly: false,
  input: z.object({}).describe('Nothing.'),
  run: async () => textResult('Changed.'),
});

const boom = tool({
  name: 'boom',
  title: 'Boom',
  description: 'Always fails.',
  scope: 'read',
  readOnly: true,
  input: z.object({}).describe('Nothing.'),
  run: async () => {
    throw new Error('The camera is gone.');
  },
});

const sample: Provider = {
  name: 'sample',
  tools: [echo, change, boom],
  resources: [
    {
      uri: 'photo://summary',
      name: 'summary',
      title: 'Summary',
      description: 'The photos in short.',
      mimeType: 'application/json',
      scope: 'read',
      read: async () => '{"name":"Sneaker"}',
    },
  ],
  resourceTemplates: [
    {
      uriTemplate: 'photo://tools/{id}',
      name: 'tool',
      title: 'Entity',
      description: 'One tool.',
      mimeType: 'application/json',
      scope: 'read',
      read: async ({ id }) => JSON.stringify({ id }),
    },
  ],
};

const connect = (server: DirectorServer, scopes: Scope[]) =>
  DirectorClient.connect(server, JSON.stringify(scopes), {
    name: 'test',
    version: '0',
  });

describe('connecting', () => {
  test('a connection without a good credential is refused', async () => {
    await expect(director([sample]).connect(undefined)).rejects.toThrow(
      AuthError,
    );
  });

  test('initialize names the server and what it serves', async () => {
    const connection = await director([sample]).connect('["read"]');
    const response = await connection.handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {} },
    });
    expect(response).toEqual({
      jsonrpc: '2.0',
      id: 1,
      result: {
        protocolVersion: '2025-06-18',
        capabilities: {
          tools: { listChanged: false },
          resources: { listChanged: false, subscribe: false },
        },
        serverInfo: { name: 'photo-director', version: '1.0.0' },
        instructions: 'Edits the photos.',
      },
    });
    expect(connection.caller.principal).toEqual(principal);
  });

  test('requests before initialization are refused', async () => {
    const connection = await director([sample]).connect('["read"]');
    const response = await connection.handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/list',
    });
    expect(response).toMatchObject({
      error: { code: ErrorCode.InvalidRequest },
    });
  });

  test('two tools may not share a name', () => {
    expect(() => director([sample, { name: 'again', tools: [echo] }])).toThrow(
      'Two tools are named "echo".',
    );
  });

  test('unknown methods are not found', async () => {
    const client = await connect(director([sample]), ['read']);
    const connection = (
      client as unknown as {
        connection: {
          handle: (m: unknown) => Promise<unknown>;
        };
      }
    ).connection;
    expect(
      await connection.handle({
        jsonrpc: '2.0',
        id: 9,
        method: 'prompts/list',
      }),
    ).toMatchObject({ error: { code: ErrorCode.MethodNotFound } });
  });
});

describe('tools', () => {
  test('are listed with their whole input schemas and the scope they need', async () => {
    const client = await connect(director([sample]), ['read']);
    const tools = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(['echo', 'change_it', 'boom']);
    const listed = tools[0];
    expect(listed).toMatchObject({
      title: 'Echo',
      annotations: { readOnlyHint: true, destructiveHint: false },
      _meta: { 'photo/scope': 'read', 'photo/strict': true },
    });
    // Every constraint, as Zod has it: a client takes out what it cannot use.
    expect(listed?.inputSchema).toEqual({
      type: 'object',
      description: 'The text.',
      properties: {
        text: {
          type: 'string',
          minLength: 1,
          description: 'What to say back.',
        },
      },
      required: ['text'],
    });
  });

  test('only the listed ones are listed; every one can be called and reached', async () => {
    const reach = tool({
      name: 'reach',
      title: 'Reach',
      description: 'Names every tool, and calls one that is not listed.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) =>
        jsonResult({
          tools: context.tools().map((each) => each.name),
          echoed: (await context.call('echo', { text: 'in' }))
            .structuredContent as never,
        }),
    });
    const server = new DirectorServer({
      name: 'photo-director',
      version: '1.0.0',
      providers: [sample, { name: 'reach', tools: [reach] }],
      listed: ['reach', 'boom', 'gone'],
      authenticate: async () => callerWith(['read']),
    });
    const client = await DirectorClient.connect(server, null, {
      name: 'test',
      version: '0',
    });
    // In provider order; a listed name no tool has is left out.
    expect((await client.listTools()).map((each) => each.name)).toEqual([
      'boom',
      'reach',
    ]);
    expect(
      (await client.callTool('echo', { text: 'hi' })).structuredContent,
    ).toEqual({ text: 'hi', user: 'user-1' });
    expect((await client.callTool('reach', {})).structuredContent).toEqual({
      tools: ['echo', 'change_it', 'boom', 'reach'],
      echoed: { text: 'in', user: 'user-1' },
    });
  });

  test('run as the caller and are recorded', async () => {
    const records: CallRecord[] = [];
    const client = await connect(director([sample], records), ['read']);
    const result = await client.callTool(
      'echo',
      { text: 'hi' },
      { meta: { 'photo/turn': 't1' } },
    );
    expect(result.structuredContent).toEqual({ text: 'hi', user: 'user-1' });
    expect(records).toEqual([
      expect.objectContaining({
        tool: 'echo',
        input: { text: 'hi' },
        outcome: 'ok',
        meta: { 'photo/turn': 't1' },
        caller: expect.objectContaining({ principal }),
      }),
    ]);
  });

  test('outside the caller’s scopes are refused, and say why', async () => {
    const records: CallRecord[] = [];
    const server = director([sample], records);
    const asking = await connect(server, scopesFor('ask'));
    const refused = await asking.callTool('change_it', {});
    expect(refused.isError).toBe(true);
    expect(refused.content[0]).toMatchObject({
      text: expect.stringContaining('Propose or Auto'),
    });
    expect(records.at(-1)?.outcome).toBe('denied');
    expect(records.at(-1)?.result?._meta).toEqual({
      'photo/outcome': 'denied',
    });

    const proposing = await connect(server, scopesFor('propose'));
    expect((await proposing.callTool('change_it', {})).isError).toBeFalsy();
  });

  test('wrong input comes back as an error the model can fix', async () => {
    const records: CallRecord[] = [];
    const client = await connect(director([sample], records), ['read']);
    const result = await client.callTool('echo', { text: '' });
    expect(result.isError).toBe(true);
    expect(result.content[0]).toMatchObject({
      text: expect.stringContaining('text:'),
    });
    expect(records.at(-1)?.outcome).toBe('invalid');
    expect(records.at(-1)?.result?._meta).toEqual({
      'photo/outcome': 'invalid',
    });
  });

  test('a tool that throws returns its reason as an error result', async () => {
    const records: CallRecord[] = [];
    const client = await connect(director([sample], records), ['read']);
    const result = await client.callTool('boom', {});
    expect(result).toEqual({
      content: [{ type: 'text', text: 'The camera is gone.' }],
      isError: true,
      // Every result says how the call went, for the client's record.
      _meta: { 'photo/outcome': 'error' },
    });
    expect(records.at(-1)?.outcome).toBe('error');
  });

  test('an unknown tool is a protocol error', async () => {
    const client = await connect(director([sample]), ['read']);
    await expect(client.callTool('nope', {})).rejects.toThrow(DirectorError);
  });

  test('report progress, and stop when canceled', async () => {
    const records: CallRecord[] = [];
    let seen: { aborted: boolean } | null = null;
    const slow = tool({
      name: 'slow',
      title: 'Slow',
      description: 'Takes a while.',
      scope: 'render',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: (_input, context) => {
        seen = context.signal;
        context.progress(1, 4, 'Rendering');
        return new Promise(() => {});
      },
    });
    const client = await connect(
      director([{ name: 'slow', tools: [slow] }], records),
      ['render'],
    );
    const progress: unknown[] = [];
    const { signal, cancel } = cancellation();
    const call = client.callTool(
      'slow',
      {},
      { signal, onProgress: (p) => progress.push(p) },
    );
    await Promise.resolve();
    expect(progress).toEqual([{ done: 1, total: 4, message: 'Rendering' }]);
    cancel();
    await expect(call).rejects.toThrow(CanceledError);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(seen).toMatchObject({ aborted: true });
    expect(records).toEqual([
      expect.objectContaining({
        tool: 'slow',
        outcome: 'canceled',
        result: null,
      }),
    ]);
  });

  test('a call made by a tool reports its progress as that tool’s, only growing', async () => {
    const step = tool({
      name: 'step',
      title: 'Step',
      description: 'Reports one and two of two.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        context.progress(1, 2, 'Generating');
        context.progress(2, 2, 'Generating');
        return jsonResult({});
      },
    });
    const script = tool({
      name: 'script',
      title: 'Script',
      description: 'Calls step twice.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        await context.call('step', {});
        await context.call('step', {});
        return jsonResult({});
      },
    });
    const client = await connect(
      director([{ name: 'both', tools: [step, script] }]),
      ['read'],
    );
    const progress: unknown[] = [];
    await client.callTool(
      'script',
      {},
      { onProgress: (p) => progress.push(p) },
    );
    expect(progress).toEqual([
      { done: 1, total: 2, message: 'Generating' },
      { done: 2, total: 2, message: 'Generating' },
      // The second call counts from 1 again: a step on, its total let go.
      { done: 3, message: 'Generating' },
      { done: 4, message: 'Generating' },
    ]);
  });

  test('a tool calls others as the same caller, checked and recorded', async () => {
    const records: CallRecord[] = [];
    const both = tool({
      name: 'both',
      title: 'Both',
      description: 'Calls echo, then change_it, then echo with nothing.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        const said = await context.call(
          'echo',
          { text: 'hi' },
          { meta: { 'photo/run': 'r1' } },
        );
        const changed = await context.call('change_it', {});
        const wrong = await context.call('echo', {});
        const missing = await context.call('nope', {});
        return jsonResult({
          said: said.structuredContent ?? null,
          changed: changed.isError ?? false,
          wrong: wrong.isError ?? false,
          missing: missing.isError ?? false,
        });
      },
    });
    const client = await connect(
      director([sample, { name: 'both', tools: [both] }], records),
      scopesFor('ask'),
    );
    const result = await client.callTool(
      'both',
      {},
      { meta: { 'photo/turn': 't1' } },
    );
    expect(result.structuredContent).toEqual({
      said: { text: 'hi', user: 'user-1' },
      changed: true,
      wrong: true,
      missing: true,
    });
    expect(
      records.map(({ tool, outcome, meta }) => ({ tool, outcome, meta })),
    ).toEqual([
      {
        tool: 'echo',
        outcome: 'ok',
        meta: { 'photo/turn': 't1', 'photo/run': 'r1' },
      },
      { tool: 'change_it', outcome: 'denied', meta: { 'photo/turn': 't1' } },
      { tool: 'echo', outcome: 'invalid', meta: { 'photo/turn': 't1' } },
      { tool: 'both', outcome: 'ok', meta: { 'photo/turn': 't1' } },
    ]);
  });

  // RT-77: `photo/run` says a call is a script's, so the window counts
  // nothing it sent and merges its edits into one undo. Only a tool's own
  // call (ToolContext.call) may say so; a client that writes it is ignored.
  test('a client cannot claim the meta only the server sets', async () => {
    const records: CallRecord[] = [];
    const seen: Record<string, unknown>[] = [];
    const look = tool({
      name: 'look',
      title: 'Look',
      description: 'Says what meta it was called with, and calls echo.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        seen.push({ ...context.meta });
        await context.call('echo', { text: 'in' });
        return textResult('Looked.');
      },
    });
    const client = await connect(
      director([sample, { name: 'look', tools: [look] }], records),
      ['read'],
    );
    await client.callTool(
      'look',
      {},
      {
        meta: {
          'photo/turn': 't1',
          'photo/run': 'forged',
          'photo/edit': 'forged',
          'photo/outcome': 'ok',
        },
      },
    );
    expect(seen).toEqual([{ 'photo/turn': 't1' }]);
    expect(records.map(({ tool, meta }) => ({ tool, meta }))).toEqual([
      { tool: 'echo', meta: { 'photo/turn': 't1' } },
      { tool: 'look', meta: { 'photo/turn': 't1' } },
    ]);
  });

  test('a call made by a tool stops with its own signal', async () => {
    const wait = tool({
      name: 'wait',
      title: 'Wait',
      description: 'Waits.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: () => new Promise(() => {}),
    });
    const outer = tool({
      name: 'outer',
      title: 'Outer',
      description: 'Waits on wait, and gives up.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: async (_input, context) => {
        const { signal, cancel } = cancellation();
        const waiting = context.call('wait', {}, { signal });
        cancel();
        await waiting.catch(() => {});
        return textResult('Gave up.');
      },
    });
    const client = await connect(
      director([{ name: 'w', tools: [wait, outer] }]),
      ['read'],
    );
    expect((await client.callTool('outer', {})).content[0]).toMatchObject({
      text: 'Gave up.',
    });
  });

  test('closing the connection cancels what runs', async () => {
    let signal: { aborted: boolean } | null = null;
    const wait = tool({
      name: 'wait',
      title: 'Wait',
      description: 'Waits.',
      scope: 'read',
      readOnly: true,
      input: z.object({}).describe('Nothing.'),
      run: (_input, context) => {
        signal = context.signal;
        return new Promise(() => {});
      },
    });
    const client = await connect(director([{ name: 'w', tools: [wait] }]), [
      'read',
    ]);
    const call = client.callTool('wait', {});
    await Promise.resolve();
    client.close();
    await expect(call).rejects.toThrow(CanceledError);
    expect(signal).toMatchObject({ aborted: true });
  });
});

describe('an agent that hangs up', () => {
  test('leaves its calls to finish, each told when it does; closed so, the connection takes no more', async () => {
    const hungUp: unknown[] = [];
    const finish: (() => void)[] = [];
    const held = tool({
      name: 'held',
      title: 'Held',
      description: 'Finishes when the test lets it.',
      scope: 'write',
      readOnly: false,
      input: z.object({}).describe('Nothing.'),
      run: () =>
        new Promise((done) => finish.push(() => done(textResult('done')))),
    });
    const server = new DirectorServer({
      name: 'photo-director',
      version: '1.0.0',
      providers: [{ name: 'h', tools: [held] }],
      authenticate: async () => callerWith(['read', 'write']),
      onHungUp: (call) => hungUp.push(call),
    });
    const connection = await server.connect('x');
    await connection.handle({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-06-18', capabilities: {} },
    });
    await connection.handle({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    const callOf = (id: number) =>
      connection.handle({
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name: 'held', arguments: {} },
      });
    // Its request's answer went nowhere: the call still finishes.
    const first = callOf(7);
    await Promise.resolve();
    connection.hangUp(7);
    finish[0]();
    expect(await first).toMatchObject({
      id: 7,
      result: { content: [{ text: 'done' }] },
    });
    expect(hungUp).toMatchObject([
      { tool: 'held', scope: 'write', outcome: 'ok' },
    ]);
    // Its session ended: what runs finishes, nothing more is taken.
    const second = callOf(8);
    await Promise.resolve();
    connection.close('finish');
    finish[1]();
    expect(await second).toMatchObject({
      id: 8,
      result: { content: [{ text: 'done' }] },
    });
    expect(hungUp).toHaveLength(2);
    expect(await callOf(9)).toMatchObject({ error: { code: -32600 } });
  });
});

describe('resources', () => {
  test('are listed and read, from fixed URIs and templates', async () => {
    const client = await connect(director([sample]), ['read']);
    expect(await client.listResources()).toEqual([
      expect.objectContaining({ uri: 'photo://summary' }),
    ]);
    expect(await client.listResourceTemplates()).toEqual([
      expect.objectContaining({ uriTemplate: 'photo://tools/{id}' }),
    ]);
    expect(await client.readResource('photo://summary')).toEqual([
      {
        uri: 'photo://summary',
        mimeType: 'application/json',
        text: '{"name":"Sneaker"}',
      },
    ]);
    expect(await client.readResource('photo://tools/cam%201')).toEqual([
      expect.objectContaining({ text: '{"id":"cam 1"}' }),
    ]);
  });

  test('need their scope, and unknown ones are not found', async () => {
    const client = await connect(director([sample]), ['render']);
    await expect(client.readResource('photo://summary')).rejects.toThrow(
      'Not allowed',
    );
    const reader = await connect(director([sample]), ['read']);
    await expect(reader.readResource('photo://nothing')).rejects.toMatchObject({
      code: ErrorCode.ResourceNotFound,
    });
  });
});
