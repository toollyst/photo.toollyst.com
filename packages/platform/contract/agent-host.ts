import { describe, expect, it } from 'vitest';

import type { AgentHost } from '../src';

export function agentHostContract(name: string, make: () => AgentHost) {
  describe(`${name}: AgentHost`, () => {
    it('says where agents connect', async () => {
      const endpoint = await make().endpoint();
      expect(endpoint.url ?? endpoint.error).toBeTruthy();
    });

    it('pairs an agent with a token of its own, shown once', async () => {
      const host = make();
      const first = await host.pair('Claude Code', 'propose');
      const second = await host.pair('Claude Desktop', 'ask');
      expect(first.token).not.toBe(second.token);
      expect(first.agent).toMatchObject({
        name: 'Claude Code',
        mode: 'propose',
        lastSeenAt: null,
        sessions: 0,
        app: null,
        latency: null,
        shareLocation: true,
      });
      const agents = await host.agents();
      expect(agents.map((agent) => agent.name)).toEqual([
        'Claude Code',
        'Claude Desktop',
      ]);
      expect(JSON.stringify(agents)).not.toContain(first.token);
    });

    it('changes what an agent may do, and removes it', async () => {
      const host = make();
      const { agent } = await host.pair('Claude Code', 'ask');
      await host.setMode(agent.id, 'auto');
      expect((await host.agents())[0]?.mode).toBe('auto');
      await host.unpair(agent.id);
      expect(await host.agents()).toEqual([]);
    });

    it('keeps where photos were taken from an agent, and tells it again', async () => {
      const host = make();
      const { agent } = await host.pair('Claude Code', 'ask');
      await host.pair('Claude Desktop', 'ask');
      await host.setShareLocation(agent.id, false);
      expect((await host.agents()).map((each) => each.shareLocation)).toEqual([
        false,
        true,
      ]);
      await host.setShareLocation(agent.id, true);
      expect((await host.agents())[0]?.shareLocation).toBe(true);
    });

    it('keeps the folders the person lets an agent use', async () => {
      const host = make();
      const { agent } = await host.pair('Claude Code', 'ask');
      expect(agent.folders).toEqual([]);
      const folder = await host.addFolder(agent.id);
      if (folder === null) return; // The person canceled the picker.
      expect((await host.agents())[0]?.folders).toEqual([folder]);
      await host.removeFolder(agent.id, folder);
      expect((await host.agents())[0]?.folders).toEqual([]);
    });

    it('reads a folder an agent may use, its subfolders when asked', async () => {
      const host = make();
      const { agent } = await host.pair('Claude Code', 'auto');
      const folder = await host.addFolder(agent.id);
      if (folder === null) return; // The person canceled the picker.
      const bytes = new Blob([new Uint8Array([1, 2, 3])]);
      for (const name of ['b.jpg', 'a.jpg', 'notes.txt', 'day 2/c.jpg']) {
        await host.saveFile(agent.id, `${folder}/${name}`, bytes);
      }
      const options = { extensions: ['.jpg'], subfolders: false };
      expect(await host.openFolder(agent.id, folder, options)).toEqual({
        folder,
        paths: [`${folder}/a.jpg`, `${folder}/b.jpg`],
      });
      const all = await host.openFolder(agent.id, folder, {
        ...options,
        subfolders: true,
      });
      expect(all.paths).toEqual([
        `${folder}/a.jpg`,
        `${folder}/b.jpg`,
        `${folder}/day 2/c.jpg`,
      ]);
      const read = await host.openFile(agent.id, all.paths[2]);
      expect(read.file.name).toBe('c.jpg');
      expect([...new Uint8Array(await read.file.arrayBuffer())]).toEqual([
        1, 2, 3,
      ]);
    });

    it('installs the Claude Desktop extension only for a paired token', async () => {
      const host = make();
      const { token } = await host.pair('Claude Desktop', 'propose');
      await expect(host.installClaudeExtension(token)).resolves.toBeUndefined();
      await expect(
        host.installClaudeExtension('not-a-token'),
      ).rejects.toThrow();
      // From then on the app knows the agent runs in Claude Desktop.
      expect((await host.agents())[0]?.app).toBe('claude-desktop');
    });

    it('looks for Claude Desktop, and opens it only when it is there', async () => {
      const host = make();
      const found = await host.findClaudeDesktop();
      expect(found).toEqual({
        supported: expect.any(Boolean),
        installed: expect.any(Boolean),
      });
      if (found.installed) {
        await expect(host.openClaudeDesktop()).resolves.toBeUndefined();
      } else {
        await expect(host.openClaudeDesktop()).rejects.toThrow();
      }
    });

    it('tells its listeners about every change until they stop', async () => {
      const host = make();
      let changes = 0;
      const stop = host.onChange(() => changes++);
      const { agent } = await host.pair('Claude Code', 'ask');
      await host.setMode(agent.id, 'propose');
      await expect.poll(() => changes).toBeGreaterThanOrEqual(2);
      stop();
      const seen = changes;
      await host.unpair(agent.id);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(changes).toBe(seen);
    });
  });
}
