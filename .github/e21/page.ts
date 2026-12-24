// biome-ignore-all lint: a timing page, gone once its values are read
/*
 * E-21's question for a Mac's GPU (docs/build/items/E-21.md, 기준 9): what a
 * row's submits are, in order, and how long each holds the GPU, for the rows
 * whose longest is past 100 ms. Bundled and run by `run.mjs`.
 */
import { runGate } from '../../packages/engine/src/render/bench-gates';

type Seen = { of: string; asked: number; done: number };
const labels = new WeakMap<GPUCommandBuffer, string>();
let seen: Seen[] = [];

const { finish } = GPUCommandEncoder.prototype;
GPUCommandEncoder.prototype.finish = function (given) {
  const buffer = finish.call(this, given);
  labels.set(buffer, this.label);
  return buffer;
};
const { submit, writeTexture } = GPUQueue.prototype;
const log = (queue: GPUQueue, of: string, work: () => void) => {
  const each: Seen = { of, asked: performance.now(), done: 0 };
  seen.push(each);
  work();
  queue.onSubmittedWorkDone().then(() => {
    each.done = performance.now();
  });
};
GPUQueue.prototype.submit = function (buffers) {
  const of = [...buffers].map((each) => labels.get(each)).join('+');
  log(this, of, () => submit.call(this, buffers));
};
GPUQueue.prototype.writeTexture = function (to, data, layout, size) {
  log(this, `(write ${data.byteLength / 1e6} MB)`, () =>
    writeTexture.call(this, to, data, layout, size),
  );
};

Object.assign(globalThis, {
  info: async () => 'ready',
  async submits(name: string, width: number, height: number, runs: number) {
    type Heavy = { name: string; kind: string; given?: object; work?: string };
    const { heavy } = (await runGate('performance-plan', {})) as {
      heavy: Heavy[];
    };
    const { kind, given, work } = heavy.find((h) => h.name === name)!;
    seen = [];
    const said = await runGate('performance-asks', {
      kind,
      given,
      work,
      runs,
      width,
      height,
    });
    await new Promise((done) => setTimeout(done, 200));
    const from = seen[0].asked;
    let before = 0;
    const lines: string[] = [];
    let same = { of: '', count: 0, sum: 0, most: 0, at: 0, idle: 0 };
    const say = () => {
      if (same.count)
        lines.push(
          `  ${same.at.toFixed(0).padStart(7)} ${same.count} x ${same.of}: ${same.sum.toFixed(1)}, most ${same.most.toFixed(1)}${same.idle > 20 ? `, idle before ${same.idle.toFixed(0)}` : ''}`,
        );
    };
    for (const { of, asked, done } of seen) {
      const start = Math.max(asked, before);
      const ms = done - start;
      const idle = asked - before;
      before = Math.max(before, done);
      if (of !== same.of || ms > 60 || same.most > 60) {
        say();
        same = { of, count: 0, sum: 0, most: 0, at: start - from, idle };
      }
      same.count++;
      same.sum += ms;
      same.most = Math.max(same.most, ms);
    }
    say();
    // The spots' submits repeat: the last run's first and its longest.
    const shown =
      lines.length > 260
        ? [
            ...lines.slice(0, 60),
            '  …',
            ...lines
              .slice(60)
              .filter((l) => Number(/most ([\d.]+)/.exec(l)![1]) > 30),
          ]
        : lines;
    return `${JSON.stringify(said)}\n${shown.join('\n')}`;
  },
});
