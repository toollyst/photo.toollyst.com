/*
 * What the G5 bench's numbers say (docs/high-bit-pipeline.md §4): each row
 * within its budget, over it, failed, or not judged and why. Pure, on the
 * results file alone, so a file measured before can be judged again. The
 * verdicts are the words the document's table has.
 */

/** G5's budgets, in ms: the user's (2026-10-25), and merges' (2026-10-26). */
export const BUDGET = {
  /** A layer at 24 MP, at any setting; a merge's 2048 px preview of any number of shots. */
  layer: 1000,
  /** A frame of the preview while a slider is dragged. */
  live: 16,
  /** Full size once it is let go. */
  settle: 250,
  /** A merge at full size: this many shots a second. */
  shotsASecond: 16,
};

/** Kinds that give the picture back on purpose, and why: not a row without work to find a setting for. */
export const NOTHING_TO_DO: Record<string, string> = {
  encode: '출력 설정: 파일을 쓸 때 씀',
  split: '출력 설정: 파일을 쓸 때 씀',
  pdf: '출력 설정: 파일을 쓸 때 씀',
  artboards: '출력 설정: 파일을 쓸 때 씀',
  animation: '그림을 바꾸지 않음: 프레임의 정보',
  timeline: '그림을 바꾸지 않음: 시간의 정보',
  audio: '그림을 바꾸지 않음: 소리의 정보',
};

/**
 * Kinds G5's second does not hold at 24 MP, and when the user said so
 * (`LONG_RUNNING` in the web's gates says why): their time there is told,
 * their previews are held to it.
 */
const EXCEPTED: Record<string, string> = {
  denoise: '2026-10-26',
  upscale: '2026-12-24',
};

/** The machine as a row starts or ends. */
export type MachineState = {
  load: number;
  freeGB: number;
  /** Swap in use, in MB; null where it can't be read. */
  swapMB: number | null;
};

/** One row of one pass over the table. */
export type BenchRow = {
  pass: number;
  /** 0 as the table was first taken; 1 and 2: the row taken again, as it was too noisy to judge by. */
  round?: number;
  section:
    | 'layers'
    | 'heavy'
    | 'gallery'
    | 'chain'
    | 'live'
    | 'settle'
    | 'export'
    | 'denoise'
    | 'screen';
  /** The layer's kind, or the heavy setting's name. */
  name: string;
  /** The size: `24mp`, `preview` (2048 px), or another, which G5 says nothing of. */
  at: string;
  /** Each timed run, in ms, and their median. */
  ms?: number[];
  median?: number;
  error?: string;
  passthrough?: boolean;
  /** How many times a model ran in the warm-up, then in each timed run. */
  models?: number[];
  /** How many strokes were painted in the warm-up, then in each timed run. */
  strokes?: number[];
  shots?: { given: number; own: number };
  banded?: boolean;
  /** The share of the picture that was clear for the layer to fill, 0–1. */
  empty?: number;
  before: MachineState;
  after: MachineState;
};

export type BenchMeta = {
  commit: string;
  date: string;
  /** `mac`: the user's; `runner`: GitHub's. */
  where: 'mac' | 'runner' | 'other';
  machine: Record<string, unknown>;
  browser: string;
  /** The adapter computes on the CPU. */
  software: boolean;
  [more: string]: unknown;
};

export type BenchResults = {
  meta: BenchMeta;
  /** How many passes over the table were asked for. */
  passes: number;
  rows: BenchRow[];
  /** How long each section of each pass took, in ms. */
  sections?: { pass: number; section: string; ms: number }[];
};

export type Verdict = '기준 안' | '넘음' | '오류' | '판정하지 않음';

export type JudgedRow = {
  section: BenchRow['section'];
  name: string;
  at: string;
  /** The passes' medians: their median, least and most. */
  median: number | null;
  min: number | null;
  max: number | null;
  /** Null: G5 has none for it. */
  budget: number | null;
  verdict: Verdict;
  why: string;
  notes: string[];
};

/** When a machine was quiet enough to judge by. */
export const QUIET = {
  /**
   * The user's Mac: the load, and no swap more by the row's end. The
   * memory free is told, never judged by: the merges' rows put 8 GiB on
   * the GPU themselves, and too little of it only makes a row slower
   * (`scripts/bench-engine.sh` looks once, before anything).
   */
  mac: { load: 20 },
  /**
   * GitHub's runner (7 GB: never 8 free): the swap a row may add, and the
   * passes' spread (most ÷ least). Set on the first run's 314 rows, before
   * any was judged (docs/build/items/E-04.md): 300 of them added no swap,
   * three under 53 MB, and the rest 177 or more; 259 spread 1.5 times or
   * less. Null: not set, no row judged.
   */
  runner: { swapMB: 64, spread: 1.5 } as {
    swapMB: number;
    spread: number;
  } | null,
};

/** The verdicts take three passes. */
const PASSES = 3;

/** A row's budget; a string: why it has none. */
export function budgetOf(
  row: Pick<BenchRow, 'section' | 'name' | 'at' | 'shots'>,
) {
  const { section, name, at, shots } = row;
  if (section === 'live') return BUDGET.live;
  if (section === 'settle') return BUDGET.settle;
  if (section === 'denoise') return BUDGET.layer;
  if (section === 'screen') return '적기만 함: 화면까지, 사람이 기다리는 시간';
  if (section === 'chain' || section === 'export') {
    return 'G5에 기준이 없음(§3의 제안)';
  }
  if (at === 'preview') {
    return name === 'denoise' ? '우리 몫은 `denoise` 절의 줄' : BUDGET.layer;
  }
  if (EXCEPTED[name]) return `1초의 예외(사용자, ${EXCEPTED[name]})`;
  if (at !== '24mp') return '24 MP가 아님';
  return Math.max(
    BUDGET.layer,
    shots ? (shots.given / BUDGET.shotsASecond) * 1000 : 0,
  );
}

const middleOf = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Why the rows (one of each pass) were taken on a machine too busy to judge by; null: quiet. */
export function noiseOf(
  rows: Pick<BenchRow, 'before' | 'after' | 'median'>[],
  where: BenchMeta['where'],
  quiet = QUIET,
): string | null {
  const grown = Math.max(
    ...rows.map(({ before, after }) =>
      before.swapMB === null || after.swapMB === null
        ? 0
        : after.swapMB - before.swapMB,
    ),
  );
  if (where === 'mac') {
    const states = rows.flatMap(({ before, after }) => [before, after]);
    const load = Math.max(...states.map((state) => state.load));
    if (load >= quiet.mac.load) return `바쁨: 부하 ${load}`;
    if (grown > 0) return `스왑이 ${Math.round(grown)} MB 늘어남`;
    return null;
  }
  if (where === 'runner') {
    if (!quiet.runner) return '러너의 문턱을 아직 정하지 않음';
    if (grown > quiet.runner.swapMB) {
      return `스왑이 ${Math.round(grown)} MB 늘어남`;
    }
    const medians = rows.map((row) => row.median ?? 0);
    const spread = Math.max(...medians) / Math.max(0.1, Math.min(...medians));
    // A tenth or two of a ms either way is not noise.
    if (
      spread > quiet.runner.spread &&
      Math.max(...medians) - Math.min(...medians) > 1
    ) {
      return `세 번이 ${spread.toFixed(2)}배로 퍼짐`;
    }
    return null;
  }
  return '사용자의 Mac도 러너도 아님';
}

/** What a row's settings are, where its name does not say. */
const SET: Record<string, string> = {
  cutout: 'Refine edge·Defringe·Shadow를 모두 켠 누끼',
  panorama: '펴기 25%',
};

/** One row's passes judged. */
function judged(
  rows: BenchRow[],
  { meta, passes }: BenchResults,
  quiet: typeof QUIET,
): JudgedRow {
  const [first] = rows;
  const { section, name, at } = first;
  const medians = rows.flatMap(({ median }) =>
    median === undefined ? [] : [median],
  );
  const budget = budgetOf(first);
  const notes: string[] = SET[name] ? [SET[name]] : [];
  const shots = rows.find((row) => row.shots)?.shots;
  if (rows.some((row) => row.models?.some(Boolean))) {
    notes.push('대역 모델, 우리 몫');
  }
  if (shots) {
    notes.push(`${shots.given}장, 서로 다른 장 ${shots.own}`);
    if (at === '24mp' && shots.own < shots.given) {
      notes.push('디스크를 재지 않음');
    }
  }
  if (rows.some((row) => row.banded)) notes.push('띠로 나눔');
  if (first.empty !== undefined) {
    notes.push(`빈 곳 ${(first.empty * 100).toFixed(2)}%`);
  }
  if (section === 'live' || section === 'settle') {
    notes.push('값을 바꾼 뒤 워커가 프레임을 낼 때까지');
  }
  const result = (verdict: Verdict, why = ''): JudgedRow => ({
    section,
    name,
    at,
    median: medians.length ? middleOf(medians) : null,
    min: medians.length ? Math.min(...medians) : null,
    max: medians.length ? Math.max(...medians) : null,
    budget: typeof budget === 'number' ? budget : null,
    verdict,
    why,
    notes,
  });
  const failed = rows.find((row) => row.error);
  if (failed) return result('오류', failed.error?.split('\n')[0]);
  if (typeof budget === 'string') return result('판정하지 않음', budget);
  if (rows.some((row) => row.passthrough)) {
    return result('판정하지 않음', NOTHING_TO_DO[name] ?? NO_WORK);
  }
  if (rows.some((row) => row.models?.[0] && row.models.includes(0))) {
    return result('판정하지 않음', '모델이 다시 돌지 않은 실행이 있음');
  }
  if (rows.length < Math.max(PASSES, passes)) {
    return result('판정하지 않음', `세 번 재지 않음(${rows.length}번)`);
  }
  if (meta.software) return result('판정하지 않음', '소프트웨어 GPU');
  // The runner's budget is 3.8 GB: the user's Mac holds in memory what is banded there.
  if (meta.where === 'runner' && rows.some((row) => row.banded)) {
    return result('판정하지 않음', '띠로 나눔: 러너의 작은 예산');
  }
  const noise = noiseOf(rows, meta.where, quiet);
  if (noise) return result('판정하지 않음', noise);
  return result(middleOf(medians) <= budget ? '기준 안' : '넘음');
}

/** Why a row that did nothing is not judged, where no reason is written (`NOTHING_TO_DO`). */
const NO_WORK = '할 일이 없었음';

/** The file's rows by what they are of, in the order first measured. */
function byName(results: BenchResults) {
  const all = new Map<string, BenchRow[]>();
  for (const row of results.rows) {
    const key = `${row.section} ${row.name} ${row.at}`;
    all.set(key, [...(all.get(key) ?? []), row]);
  }
  return [...all.values()];
}

/**
 * The passes a row is judged by: the first round's quiet enough, else the
 * last one's. A row judged once is never judged again by a later round.
 */
function roundOf(rows: BenchRow[], { meta }: BenchResults, quiet = QUIET) {
  const rounds = [...new Set(rows.map((row) => row.round ?? 0))].map((round) =>
    rows.filter((row) => (row.round ?? 0) === round),
  );
  return (
    rounds.find((each) => !noiseOf(each, meta.where, quiet)) ??
    rounds[rounds.length - 1]
  );
}

/** Every row of the file, in the order first measured. */
export const judge = (results: BenchResults, quiet = QUIET): JudgedRow[] =>
  byName(results).map((rows) =>
    judged(roundOf(rows, results, quiet), results, quiet),
  );

/** What `PERF_ROWS` calls a row. */
export function askedAs({ section, name }: Pick<BenchRow, 'section' | 'name'>) {
  if (section === 'live' || section === 'settle') return 'slider';
  return section === 'export' ? 'export' : name;
}

/** The rows with a budget that were too noisy to judge by, as `PERF_ROWS` calls them: to be taken again. */
export function noisyRows(results: BenchResults, quiet = QUIET): string[] {
  return [
    ...new Set(
      byName(results).flatMap((all) => {
        const rows = roundOf(all, results, quiet);
        const noisy =
          typeof budgetOf(rows[0]) === 'number' &&
          !rows.some((row) => row.error || row.passthrough) &&
          noiseOf(rows, results.meta.where, quiet) !== null;
        return noisy ? [askedAs(rows[0])] : [];
      }),
    ),
  ];
}

/**
 * Work still to do before the table counts: a row with a budget that is
 * not within it, whatever the reason, but one that gives the picture back
 * on purpose (`NOTHING_TO_DO`); and any that failed.
 */
export const isOpen = (row: JudgedRow) =>
  row.verdict === '오류' ||
  (row.budget !== null &&
    row.verdict !== '기준 안' &&
    !(row.why && row.why === NOTHING_TO_DO[row.name]));

const cell = (ms: number | null) => (ms === null ? '—' : ms.toFixed(1));
const line = (row: JudgedRow) =>
  `| ${row.name} | ${row.at} | ${cell(row.median)} | ${cell(row.min)}–${cell(row.max)} | ${row.budget ?? '—'} | ${row.verdict} | ${[row.why, ...row.notes].filter(Boolean).join('. ')} |`;
const HEAD =
  '| 줄 | 크기 | 중앙값 ms | 최소–최대 | 기준 | 판정 | 까닭과 적을 것 |\n| --- | --- | --- | --- | --- | --- | --- |';

/** The table in Markdown, then what is over, what failed and what was not judged, each apart. */
export function report(results: BenchResults, quiet = QUIET): string {
  const rows = judge(results, quiet);
  const open = rows.filter(isOpen);
  const { meta } = results;
  const listed = (title: string, of: JudgedRow[]) =>
    `\n## ${title}: ${of.length}\n${of.length ? `\n${HEAD}\n${of.map(line).join('\n')}\n` : ''}`;
  const reasons = new Map<string, string[]>();
  for (const { verdict, why, name, at } of rows) {
    if (verdict !== '판정하지 않음') continue;
    reasons.set(why, [...(reasons.get(why) ?? []), `${name} (${at})`]);
  }
  return [
    `# G5 벤치: ${meta.where}, ${meta.commit}, ${meta.date}`,
    '',
    `${results.passes}번 돌린 값(번마다의 중앙값)의 중앙값, 최소와 최대. ${meta.browser}${meta.software ? ', 소프트웨어 GPU' : ''}.`,
    '',
    HEAD,
    ...rows.map(line),
    listed(
      '넘은 줄',
      rows.filter((row) => row.verdict === '넘음'),
    ),
    listed(
      '오류(있으면 끝나지 않은 것)',
      rows.filter((row) => row.verdict === '오류'),
    ),
    `\n## 판정하지 않은 줄: ${[...reasons.values()].flat().length}\n`,
    ...[...reasons].map(([why, names]) => `- ${why}: ${names.join(', ')}`),
    `\n## 남은 것(기준 안이 아닌데 까닭이 적혀 있지 않은 줄): ${open.length}\n`,
    ...open.map(
      (row) =>
        `- ${row.name} (${row.at}): ${[row.verdict, row.why].filter(Boolean).join(', ')}`,
    ),
    '',
  ].join('\n');
}

/** A row before and after a change, each measured more than once by turns (A→B→A→B). */
export type Compared = {
  name: string;
  at: string;
  before: number[];
  after: number[];
  /** The medians' ratio, before ÷ after. */
  ratio: number;
  /** The slowest after is quicker than the quickest before. */
  quicker: boolean;
};

/** Rows both have, from the files of each turn in the order run. */
export function compared(
  before: BenchResults[],
  after: BenchResults[],
): Compared[] {
  const medians = (files: BenchResults[], of: BenchRow) =>
    files.flatMap(({ rows }) =>
      rows.flatMap((row) =>
        row.section === of.section &&
        row.name === of.name &&
        row.at === of.at &&
        row.median !== undefined
          ? [row.median]
          : [],
      ),
    );
  const seen = new Set<string>();
  return (before[0]?.rows ?? []).flatMap((row) => {
    const key = `${row.section} ${row.name} ${row.at}`;
    if (seen.has(key)) return [];
    seen.add(key);
    const a = medians(before, row);
    const b = medians(after, row);
    if (!a.length || !b.length) return [];
    return [
      {
        name: row.name,
        at: row.at,
        before: a,
        after: b,
        ratio: middleOf(a) / Math.max(0.1, middleOf(b)),
        quicker: Math.max(...b) < Math.min(...a),
      },
    ];
  });
}
