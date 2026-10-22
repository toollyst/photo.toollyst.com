// The token benchmark: each task launches the app on its own data folder
// and port, connects "Claude Code" in Make changes, lets it use one folder,
// opens the task's photos, and hands the task to Claude Code headless
// (`claude -p`). Then a checker reads the document over MCP and says
// whether it was done. One result file per task; global-teardown.ts sums
// them up. It costs the person's Claude usage: run it on purpose
// (docs/bench/README.md).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { connectHttp } from '@photo/director-mcp-http/testing';
import {
  FACE_RUNTIME_URLS,
  keptFaceModel,
  standInRuntime,
} from '@photo/engine/testing';
import type { ElectronApplication } from '@playwright/test';

import {
  closeSettings,
  connectClaudeCode,
  test as e2e,
  expect,
  leaveConnect,
  openConnections,
  openPhotos,
} from '../test-e2e/fixtures';
import { checkPhoto, facesOf, listPhotos } from './app';
import { runClaude } from './claude';
import { resultsFolder, type TaskResult } from './report';
import { TASKS } from './tasks';

/** How long a task may take, and how many turns, unless it says. */
const TIMEOUT = 10 * 60_000;
const MAX_TURNS = 40;

const test = e2e.extend({
  // The app's console errors are recorded, not a failure: the run is judged
  // by its result.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
  consoleErrors: async ({}, use) => {
    await use([]);
  },
  // Apart from the end-to-end tests' ports.
  // biome-ignore lint/correctness/noEmptyPattern: Playwright reads a fixture's needs from this pattern.
  mcpPort: async ({}, use, testInfo) => {
    await use(18_900 + testInfo.workerIndex);
  },
});

/**
 * The system's dialogs: the first open dialog picks `folder` (the folder
 * the agent may use), every other one is cancelled, so a run never waits
 * on a person.
 */
async function answerDialogs(app: ElectronApplication, folder: string) {
  await app.evaluate(({ dialog }, folder) => {
    let open: string[] | null = [folder];
    dialog.showOpenDialog = (async () => {
      const filePaths = open;
      open = null;
      return filePaths
        ? { canceled: false, filePaths }
        : { canceled: true, filePaths: [] };
    }) as typeof dialog.showOpenDialog;
    dialog.showSaveDialog = (async () => ({
      canceled: true,
      filePath: '',
    })) as typeof dialog.showSaveDialog;
  }, folder);
}

// Electron's own Node mode (VS Code's shell sets it) would start no window.
delete process.env.ELECTRON_RUN_AS_NODE;

const only = process.env.BENCH_TASKS?.split(',').map((id) => id.trim());

for (const task of TASKS) {
  if (only && !only.includes(task.id)) continue;

  test(task.id, async ({ launch, dataFolder, consoleErrors }, testInfo) => {
    const timeoutMs = task.timeoutMs ?? TIMEOUT;
    testInfo.setTimeout(timeoutMs + 5 * 60_000);
    const results = resultsFolder();
    mkdirSync(results, { recursive: true });

    if (task.faces) {
      // The face model as a past download left it, so nothing downloads.
      const kept = join(dataFolder, 'files', ...keptFaceModel.path);
      mkdirSync(dirname(kept), { recursive: true });
      writeFileSync(kept, new Uint8Array(keptFaceModel.bytes));
    }
    const { app, page } = await launch();
    if (task.faces) {
      const runtime = standInRuntime(task.faces);
      await app.context().route(FACE_RUNTIME_URLS, (route) =>
        route.fulfill({
          contentType: 'text/javascript',
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: runtime,
        }),
      );
    }
    const folder = mkdtempSync(join(tmpdir(), 'photo-bench-files-'));
    await answerDialogs(app, folder);
    const { url, token } = await connectClaudeCode(page, 'Make changes');
    await leaveConnect(page);
    const sheet = await openConnections(app, page);
    await sheet.getByRole('button', { name: 'Add a folder…' }).click();
    await expect(
      sheet.getByRole('button', {
        name: `Stop letting Claude Code use ${folder}`,
      }),
    ).toBeVisible();
    await closeSettings(page);

    const photos = task.photos?.() ?? [];
    if (photos.length) await openPhotos(page, photos);
    const agent = await connectHttp(url, token);
    const context = { agent, page, folder, photos };
    await task.setup?.(context);
    if (task.faces) {
      // The stand-in answers, as the model would.
      const found = await facesOf(agent, (await listPhotos(agent))[0].photoId);
      if (found.length !== task.faces.length) {
        throw new Error(`The stand-in found ${found.length} faces.`);
      }
    }

    const prompt = task.prompt(context);
    const run = await runClaude({
      prompt,
      url,
      token,
      maxTurns: task.maxTurns ?? MAX_TURNS,
      timeoutMs,
      log: join(results, `${task.id}.jsonl`),
    });

    let problems: string[];
    try {
      problems = await task.check(context);
    } catch (error) {
      problems = [`checker: ${(error as Error).message}`];
    }
    if (!run.connected) problems.unshift('Claude Code never connected');
    const read =
      run.tokens.input + run.tokens.cacheCreation + run.tokens.cacheRead;
    if (read > task.budget) {
      problems.push(
        `over budget: ${Math.round(read / 1000)}k input tokens, ${task.budget / 1000}k allowed`,
      );
    }

    const findings = await Promise.all(
      (await listPhotos(agent)).map(async ({ photoId }) => ({
        photoId,
        findings: (await checkPhoto(agent, photoId)).findings,
      })),
    ).catch(() => undefined);

    const result: TaskResult = {
      task: task.id,
      title: task.title,
      prompt,
      ok: problems.length === 0,
      problems,
      findings,
      ...run,
      consoleErrors: [...consoleErrors],
    };
    writeFileSync(
      join(results, `${task.id}.json`),
      `${JSON.stringify(result, null, 2)}\n`,
    );
    testInfo.annotations.push({
      type: result.ok ? 'done' : 'not done',
      description: problems.join('; ') || run.said,
    });
    await agent.close().catch(() => {});
  });
}
