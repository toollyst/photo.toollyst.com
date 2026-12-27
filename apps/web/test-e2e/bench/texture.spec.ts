import { addLayer, exported, setValues } from '../engine/agent';
import { stubEraseModel, test } from '../fixtures';
import { openWall } from './wall';

/*
 * What the photo's own texture over a fill adds on a photo of 24 MP
 * (docs/build/items/S-47.md): the time to choose and lay it, the model's
 * drawing there already; to lay it again, the places kept; and how long the
 * render worker goes without looking up. Run by hand, alone on the machine.
 *
 *   BENCH=1 bash scripts/e2e-web.sh bench/texture --project=bench
 */

test.beforeEach(() => test.setTimeout(600_000));

const [W, H] = [6000, 4000];

type Traced = {
  name: string;
  ts: number;
  dur?: number;
  pid: number;
  tid: number;
  args?: { name?: string };
};

for (const wide of [720, 1500]) {
  test(`${wide} px of 24 MP`, async ({ page, browser }) => {
    // The thing, and the margin a tool erases round it.
    const hole = wide + 2 * 0.012 * H;
    await stubEraseModel(page);
    await openWall(page, [W, H]);
    /** How long a value takes until the file has it, and the longest a worker of it didn't look up, ms. */
    const set = async (detail: number) => {
      await browser.startTracing(page, {
        categories: ['toplevel', '__metadata'],
      });
      const from = Date.now();
      await setValues(page, stepId, null, { 'layer.detail': detail });
      await exported(page, { saveFor: 'small' });
      const took = Date.now() - from;
      const { traceEvents } = JSON.parse(
        (await browser.stopTracing()).toString(),
      ) as { traceEvents: Traced[] };
      const workers = new Set(
        traceEvents
          .filter(
            ({ name, args }) =>
              name === 'thread_name' && args?.name?.includes('Worker'),
          )
          .map(({ pid, tid }) => `${pid} ${tid}`),
      );
      const tasks = traceEvents
        .filter(
          ({ name, pid, tid }) =>
            name.endsWith('RunTask') && workers.has(`${pid} ${tid}`),
        )
        .map(({ dur = 0 }) => dur / 1000)
        .sort((a, b) => b - a);
      return { took, longest: tasks.slice(0, 6).map(Math.round) };
    };
    const { stepId } = (await addLayer(page, 'layer:inpaint', {
      fill: 'model',
      mask: 'ellipse',
      maskArea: { x: 0.4, y: 0.4, width: hole / W, height: hole / H },
      maskFeather: 0,
    })) as { stepId: string };
    await exported(page, { saveFor: 'small' });
    const told: string[] = [];
    for (const [name, detail] of [
      ['none', 0],
      ['chosen and laid', 100],
      ['none', 0],
      ['laid', 100],
      ['none', 0],
      ['laid', 50],
    ] as const) {
      const { took, longest } = await set(detail);
      told.push(`${name}: ${took} ms, a worker's longest ${longest.join(' ')}`);
    }
    console.log(`\n  ${wide} px:\n    ${told.join('\n    ')}`);
  });
}
