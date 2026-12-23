// Judges the deep files' times (E-06, scripts/bench-deep-export.sh): each
// pair is the build before and the build after, one right after the other.
//   node scripts/judge-deep-export.mjs times.jsonl
// A format whose first three pairs are all over 1.10 (after ÷ before) is
// slower, all at most 1.10 it is not; when they part, nine pairs' median
// says. Exits 0 all fine, 1 one is slower, 3 more pairs are needed.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const MOST = 1.1;
const FEW = 3;
const MANY = 9;

const median = (values) =>
  [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** Each format's pairs as after ÷ before, and what they say. */
export function judge(lines) {
  const formats = new Map();
  for (const { build, pair, format, ms } of lines) {
    const pairs = formats.get(format) ?? new Map();
    formats.set(format, pairs.set(pair, { ...pairs.get(pair), [build]: ms }));
  }
  return [...formats].map(([format, pairs]) => {
    const times = [...pairs]
      .sort(([a], [b]) => a - b)
      .map(([, pair]) => pair)
      .filter(({ before, after }) => before && after);
    const ratios = times.map(({ before, after }) => after / before);
    const first = ratios.slice(0, FEW);
    const over = first.filter((ratio) => ratio > MOST).length;
    const verdict =
      ratios.length < FEW
        ? 'more'
        : over === 0
          ? 'fine'
          : over === FEW
            ? 'slower'
            : ratios.length < MANY
              ? 'more'
              : median(ratios.slice(0, MANY)) > MOST
                ? 'slower'
                : 'fine';
    return { format, times, ratios, verdict };
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const lines = readFileSync(process.argv[2], 'utf8')
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  const judged = judge(lines);
  console.log('| 파일 | 전 → 후 (ms), 쌍마다 | 후 ÷ 전 | 판정 |');
  console.log('| --- | --- | --- | --- |');
  const said = { fine: '통과', slower: '느려짐', more: '더 재야 함' };
  for (const { format, times, ratios, verdict } of judged) {
    console.log(
      `| ${format} | ${times.map((t) => `${t.before} → ${t.after}`).join(', ')} | ${ratios.map((r) => r.toFixed(2)).join(', ')} | ${said[verdict]} |`,
    );
  }
  const any = (verdict) => judged.some((each) => each.verdict === verdict);
  process.exit(any('more') || !judged.length ? 3 : any('slower') ? 1 : 0);
}
