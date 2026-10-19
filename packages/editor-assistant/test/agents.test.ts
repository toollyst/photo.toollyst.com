import {
  DirectorServer,
  PROTOCOL_VERSION,
  scopesFor,
  textResult,
  tool,
} from '@photo/director-mcp';
import { createMemoryAgentHost } from '@photo/platform-memory';
import { afterEach, expect, test } from 'vitest';
import { z } from 'zod';

import { serveAgents, useAgents } from '../src/model/agents';
import { useScene } from '../src/model/scene';

const whoami = tool({
  name: 'whoami',
  title: 'Who am I',
  description: 'Says who called.',
  scope: 'read',
  readOnly: true,
  input: z.object({}),
  run: async (_, context) => textResult(context.caller.client.name),
});

let stop = () => {};
afterEach(() => stop());

test('an agent’s session reaches the Director as that agent, until it is stopped', async () => {
  const host = createMemoryAgentHost();
  const director = new DirectorServer({
    name: 'test',
    version: '1',
    providers: [{ name: 'test', tools: [whoami] }],
    async authenticate(agentId) {
      const agent = (await host.agents()).find((one) => one.id === agentId);
      if (!agent) throw new Error('unknown');
      return {
        principal: { userId: 'local' },
        client: { id: agent.id, kind: 'external', name: agent.name },
        scopes: scopesFor(agent.mode),
      };
    },
  });
  stop = serveAgents(host, (agentId) => director.connect(agentId));
  const { token } = await host.pair('Claude Code', 'ask');
  await expect.poll(() => useAgents.getState().agents.length).toBe(1);

  const agent = await host.connect(token);
  await agent.send({
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: PROTOCOL_VERSION, capabilities: {} },
  });
  await agent.send({ jsonrpc: '2.0', method: 'notifications/initialized' });
  const answer = (await agent.send({
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'whoami', arguments: {} },
  })) as { result: { content: { text: string }[] } };
  expect(answer.result.content[0]?.text).toBe('Claude Code');
  await expect.poll(() => useAgents.getState().agents[0]?.sessions).toBe(1);
  // The person watches it work: its turn began with the call, and the
  // call is over.
  expect(useScene.getState().turn).toMatchObject({
    by: 'Claude Code',
    busy: 0,
    ended: false,
  });

  stop();
  await expect(host.connect(token)).rejects.toThrow();
});
