import { flowField as after } from './path-blur';
import { flowField as before } from './path-blur-a';

// The flow of a path on 24 MP, before and after, by turns: the median of five, ms.
const bent = (count: number, middle = 0.5, tall = 0.35, start = 0) => ({
  closed: false,
  points: Array.from({ length: count }, (_, k) => {
    const x = 0.05 + (0.9 * k) / (count - 1);
    const y = middle + tall * Math.sin(k * 1.1 + start);
    const reach = 0.3 / (count - 1);
    return {
      x,
      y,
      in: { x: x - reach, y: y - tall / 7 },
      out: { x: x + reach, y: y + tall / 7 },
    };
  }),
});
const lines = (count: number) =>
  Array.from({ length: count }, (_, k) =>
    bent(5, (k + 0.5) / count, 0.45 / count, k),
  );
const took = (flow: typeof after, path: ReturnType<typeof lines>) => {
  const start = performance.now();
  flow(6000, 4000, path);
  return performance.now() - start;
};
const middle = (times: number[]) =>
  Math.round(times.sort((a, b) => a - b)[times.length >> 1]);
for (const [name, path] of Object.entries({
  'twenty points': [bent(20)],
  'five lines': lines(5),
  'ten lines': lines(10),
  'forty lines': lines(40),
})) {
  const was: number[] = [];
  const is: number[] = [];
  for (let k = 0; k < 5; k++) {
    was.push(took(before, path));
    is.push(took(after, path));
  }
  console.log(`${name}: before ${middle(was)}, after ${middle(is)}`);
}
