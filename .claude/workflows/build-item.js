export const meta = {
  name: 'build-item',
  description:
    'One item of docs/build taken through the loop: plan, look into code and web, settle the plan, build, check against the plan',
  whenToUse:
    'Building the next item of docs/build/README.md. args: { id, dir, branch, from?, notes?, found? }',
  phases: [
    { title: '기획', detail: 'the item’s written plan with criteria that can be checked' },
    { title: '조사', detail: 'code and web, side by side' },
    { title: '확정', detail: 'a critic holds the plan to what was found, again until nothing is new' },
    { title: '개발', detail: 'split among up to three, each in its own worktree; what each says is held to proof' },
    { title: '검증', detail: 'checked by up to three who did not build it, again until nothing is left' },
    { title: '마무리', detail: 'docs, the progress table, pushed' },
  ],
}

const ORDER = ['기획', '조사', '확정', '개발', '검증']
const MOST_SETTLE = 4
const MOST_CHECKS = 3
const MOST_BUILDS = 3
// At most three at once in a stage (the user's, 2026-12-23): the machine has four cores.
const MOST_AT_ONCE = 3

if (!args || !args.id || !args.dir || !args.branch) {
  throw new Error('args: { id, dir, branch, from?, notes? }')
}
// found: files holding what a research that was cut short had learnt, for from: '조사'.
const { id, dir, branch, notes = '', found: kept = [] } = args
const from = Math.max(0, ORDER.indexOf(args.from || '기획'))
const runs = (name) => from <= ORDER.indexOf(name)

const COMMON = `항목 ${id}. 작업 폴더 ${dir}(브랜치 ${branch}, 이미 체크아웃됨). 셸은 호출마다 다른 폴더에서 시작할 수 있으니 절대 경로를 쓴다.
먼저 ${dir}/docs/build/README.md(루프, 미비점 목록, 진행 규칙), 그 단계 파일의 "${id}" 절, 있으면 ${dir}/docs/build/items/${id}.md를 읽는다. 기록의 틀은 items/_template.md이고 한국어로 짧고 분명하게 쓴다.
규칙:
- 네가 맡은 단계의 일만 한다. 앞 단계의 기록이 모자라면 메우지 말고 모자란다고 돌려준다.
- 하지 않은 확인, 열어 보지 않은 출처를 적지 않는다. 실패는 실패로 적는다. 시험을 끄거나 기준을 낮추지 않는다.
- 사용자에게만 물을 것(화면의 안 고르기, 품질·성능의 천장, 기능 빼기, 돈이 들거나 밖으로 공개하는 일)은 정하지 말고 돌려준다.
- 진행표(README)와 기록의 "상태"를 네 단계 이름으로 같이 바꾸고 node scripts/check-build-loop.mjs가 통과해야 한다.
- 커밋은 논리 단위로, 영어 Conventional Commits. 메시지 끝에 빈 줄 하나와 다음 두 줄:
Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01HxRo3PmhsyMMfVB3Fa9Y2M
  커밋마다 바로 git push origin ${branch}. PR은 만들지 않는다. 강제 push, 배포, pnpm assets:publish는 하지 않는다. 네가 바꾸지 않은 파일은 커밋하지 않고, 다른 사람의 바뀐 것을 되돌리지 않는다.
- 이 컴퓨터는 Linux, CPU 4개, GPU 없음(WebGPU는 소프트웨어). 무거운 시험을 함께 여러 개 돌리지 않는다. 웹 E2E는 bash scripts/e2e-web.sh <스펙 …> --project=engine|desktop|mobile|tablet(빌드 뒤 시험, NOBUILD=1이면 시험만). GitHub Actions(gh api repos/toollyst/photo.toollyst.com/actions/runs)가 push마다 전체 시험과 실제 Mac GPU의 시험을 돌린다: 여기서 못 하는 확인은 그 결과로 한다.
- 범위는 기획서의 "할 것"과 완료 기준뿐이다. 그 밖에서 찾은 것(같은 빈틈이 있는 다른 기능, 더 드문 조합, 고치면 좋은 것)은 만들지 않고 기록의 "다음에 넘기는 것"에 한 줄로 적고 later로 돌려준다.
- 정해진 시간만큼 기다리지 않는다(sleep 300 같은 것 금지). 시험은 앞에서 돌려 끝나면 바로 다음으로 간다. 10분을 넘을 것만 백그라운드로 돌리고 끝난 것을 2초마다 보아 바로 이어 간다.
- 여기서는 바꾼 것의 시험만 돌린다. 전체는 GitHub Actions가 돌리고, 그 결과가 아직이면 기다리지 말고 waitsFor에 적는다.
${notes ? `이 항목에서 알아 둘 것: ${notes}` : ''}`

const text = { type: 'string' }
const texts = { type: 'array', items: text }
const object = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
})

const PLAN = object({ criteria: texts, questions: texts, askUser: texts })
const FOUND = object({
  facts: {
    type: 'array',
    items: object({ what: text, found: text, source: text, matters: text }),
  },
  notFound: texts,
})
const GAPS = object({
  gaps: {
    type: 'array',
    items: object({ what: text, why: text, needsResearch: { type: 'boolean' } }),
  },
  askUser: texts,
})
const BUILT = object({
  commits: texts,
  notDone: texts,
  planWrong: texts,
  waitsFor: texts,
  later: texts,
})
const CHECKED = object({
  met: texts,
  problems: {
    type: 'array',
    items: object({
      kind: { type: 'string', enum: ['기준에 어긋남', '고치다 망가뜨림', '사람의 작업을 잃음'] },
      criterion: text,
      problem: text,
      evidence: text,
    }),
  },
  planWrong: texts,
  waitsFor: texts,
  later: texts,
})

const PARTS = object({
  parts: {
    type: 'array',
    minItems: 1,
    maxItems: MOST_AT_ONCE,
    items: object({ name: text, what: texts, files: texts }),
  },
})
const PART_BUILT = object({
  done: {
    type: 'array',
    items: object({ what: text, commit: text, command: text, output: text }),
  },
  notDone: texts,
  planWrong: texts,
  waitsFor: texts,
  later: texts,
})

/** An agent that must answer: a stage that never ran is not a stage passed. */
async function must(prompt, opts) {
  const answer = await agent(`${COMMON}\n\n${prompt}`, opts)
  if (!answer) throw new Error(`${opts.label}: 답이 없어 멈춤`)
  return answer
}

const listed = (items) => JSON.stringify(items, null, 1)

const lookInto = (questions, label) =>
  parallel([
    () =>
      must(
        `[조사: 코드] 기획서를 코드에 비춰 본다. 파일을 고치지 않는다. 20분 안에 답한다: 원인을 가를 만큼만 재고, 고침을 만들어 보거나 앱을 여러 벌 빌드하지 않는다(개발의 일). 못 밝힌 것은 notFound에 어디까지 봤고 무엇을 재면 되는지 적는다. 이미 있는 함수·등록부·시험, docs/features의 그 절, 필요하면 실제로 돌려 본 결과. 문서와 코드가 다르면 코드를 믿는다. source는 \`파일:줄\`. 특히 볼 물음: ${listed(questions)}`,
        { label: `${label}: 코드`, phase: '조사', schema: FOUND },
      ),
    () =>
      must(
        `[조사: 웹] 포토샵·일러스트레이터·라이트룸과 이 일을 가장 잘하는 제품의 공식 문서(동작, 키, 한계), 사용자의 불만, 쓰려는 기술의 원문과 라이선스를 찾아 연다. 파일을 고치지 않는다. 열어 본 쪽만 source에 링크로 적는다. 사용자나 프로젝트의 개인 정보를 검색어에 넣지 않는다. 특히 볼 물음: ${listed(questions)}`,
        { label: `${label}: 웹`, phase: '조사', schema: FOUND },
      ),
  ])

const checkedFacts = (found) => {
  if (found.some((each) => !each)) throw new Error('조사 하나가 끝나지 않아 멈춤')
  return found
}

let asks = []
const later = []

if (runs('기획')) {
  phase('기획')
  const plan = await must(
    `[기획] items/_template.md를 items/${id}.md로 복사해 "1. 기획서"를 쓴다(왜, 사람이 하는 순서, 할 것, 안 할 것과 까닭, 완료 기준). 쓰기 전에 이 일을 가장 잘하는 제품을 웹에서 먼저 찾아본다. 완료 기준은 모두 시험이나 눈으로 확인할 수 있는 문장. 코드는 고치지 않는다. 상태는 "기획". 커밋하고 올린다. questions에는 조사에서 풀 물음을 준다.`,
    { label: `${id} 기획서`, phase: '기획', schema: PLAN },
  )
  asks.push(...plan.askUser)
  log(`기획서: 완료 기준 ${plan.criteria.length}개, 조사할 물음 ${plan.questions.length}개`)

  phase('조사')
  const found = checkedFacts(await lookInto(plan.questions, `${id} 조사`))
  await must(
    `[조사 기록] 아래 조사 결과를 기록의 "2. 조사" 표에 옮긴다(겹치면 하나로, 출처 그대로). 기획서는 고치지 않는다. 상태는 "조사". 커밋하고 올린다.\n${listed(found)}`,
    { label: `${id} 조사 기록`, phase: '조사', effort: 'low' },
  )
}

if (args.from === '조사') {
  phase('조사')
  if (!kept.length) throw new Error("from: '조사'에는 found가 있어야 함")
  await must(
    `[조사 기록] 도중에 끊은 조사의 기록 파일이다: ${listed(kept)}. journal의 result(웹)와 agent 기록의 명령·출력(코드)을 읽어, 확인된 것만 기록의 "2. 조사" 표에 옮긴다(출처는 링크나 \`파일:줄\`, 잰 것은 명령과 값). 출력에 없는 원인을 짐작해 적지 않는다. 답이 안 난 물음은 "아직 모름: 무엇을 재면 되는지"로 적는다. 새로 재거나 돌리지 않고 기획서도 고치지 않는다. 상태는 "조사". 커밋하고 올린다.`,
    { label: `${id} 조사 기록`, phase: '조사' },
  )
}

/** Holds the plan to what was found, round after round, till one finds nothing. */
async function settle(because) {
  phase('확정')
  let told = because
  for (let round = 1; round <= MOST_SETTLE; round++) {
    const critic = await must(
      `[확정: 비평] 너는 기획서를 쓰지 않은 사람이다. 기획서를 조사 표와 README의 "미비점 목록"에 한 줄씩 대어, 빠진 것·틀린 것·확인할 수 없는 완료 기준·근거 없는 결정을 찾는다. 이미 "3. 기획서 확정" 표에서 까닭을 들어 안 하기로 한 것은 다시 내지 않는다. 실제로 결과를 바꾸는 것만 낸다. 파일을 고치지 않는다. 상태만 "확정"인지 본다.${told.length ? ` 뒤 단계에서 드러난 것: ${listed(told)}` : ''}`,
      { label: `${id} 비평 ${round}`, phase: '확정', schema: GAPS },
    )
    asks.push(...critic.askUser)
    if (!critic.gaps.length && !told.length) {
      await must(
        `[확정: 마침] "3. 기획서 확정" 표에 다음 회차로 "| <회차> | 0 | 확정 |"을 더하고 상태를 "확정"으로 한다. 커밋하고 올린다.`,
        { label: `${id} 확정`, phase: '확정', effort: 'low' },
      )
      return true
    }
    log(`확정 ${round}회차: 새로 나온 것 ${critic.gaps.length + told.length}개`)
    const unknown = critic.gaps.filter((gap) => gap.needsResearch)
    const more = unknown.length
      ? checkedFacts(await lookInto(unknown.map((gap) => `${gap.what}: ${gap.why}`), `${id} 다시 조사 ${round}`))
      : []
    await must(
      `[확정: 고침] 아래 나온 것마다 기획서에 넣거나, 안 하는 까닭을 적거나, 단계 파일과 진행표에 새 항목을 더한다. "3. 기획서 확정" 표에 이번 회차의 줄로 적고, 새로 조사한 것은 "2. 조사" 표에 더한다. 코드는 고치지 않는다. 상태는 "확정". 커밋하고 올린다.\n나온 것: ${listed([...told, ...critic.gaps])}\n조사: ${listed(more)}`,
      { label: `${id} 기획서 고침 ${round}`, phase: '확정' },
    )
    told = []
  }
  return false
}

const stopped = (where, why) => ({ id, done: false, where, why, asks, later })

if (runs('확정') && !(await settle([]))) {
  return stopped('확정', `${MOST_SETTLE}회차에도 새로 나오는 것이 있음`)
}

const HEAVY = `빌드와 E2E처럼 무거운 것은 한 번에 하나만 돈다: \`flock /tmp/photo-heavy.lock <명령>\`으로 감싸 차례를 받는다(백그라운드로 돌리고 끝나면 바로 이어 간다). 기다리는 동안은 다른 할 일을 한다. 단위 시험·lint·typecheck는 바뀐 패키지만, 잠그지 않고 돌린다.`

/** The stage of building: split among up to three, then gathered and held to what each said. */
async function build(round, todo, claimed) {
  const { parts } = await must(
    `[개발 ${round}: 나누기] ${
      todo.length ? `검증에서 나온 것만 고친다: ${listed(todo)}` : '확정한 기획서의 "할 것"을 모두 만든다.'
    } 이것을 서로 기다리지 않고 할 수 있는 갈래로 나눈다. 최대 ${MOST_AT_ONCE}갈래이고, 같은 파일을 고치는 것은 한 갈래로 묶는다. 나눠서 빨라지지 않으면 하나로 둔다. 하나도 빠뜨리지 않고 새 일을 더하지 않는다. 작업 폴더에 이 항목의 커밋하지 않은 것이 있으면 바뀐 패키지의 lint·typecheck·시험을 확인하고 먼저 커밋하고 올린다. 상태를 "개발"로 하고 커밋하고 올린다. 둘 이상이면 갈래 k마다 ${dir}-part-k에 origin/${branch}의 작업 폴더를 만들고(git worktree add --detach, 있으면 git fetch 뒤 git checkout --detach origin/${branch}) pnpm install --frozen-lockfile --prefer-offline까지 해 둔다. 코드는 만들지 않는다. files에는 그 갈래가 고칠 파일이나 폴더.`,
    { label: `${id} 개발 ${round} 나누기`, phase: '개발', schema: PARTS },
  )
  log(`개발 ${round}: ${parts.length}갈래 (${parts.map((part) => part.name).join(', ')})`)
  const answers = await parallel(
    parts.map((part, k) => () => {
      const own = parts.length > 1 ? `${dir}-part-${k + 1}` : dir
      const others = parts.filter((other) => other !== part)
      return must(
        `[개발 ${round}: ${part.name}] 네 갈래만 만든다: ${listed(part.what)}
고칠 파일: ${listed(part.files)}.${others.length ? ` 다른 갈래의 것은 고치지 않는다: ${listed(others)}` : ''}
이 단계에서 네 작업 폴더는 ${own}이다${own === dir ? '' : `(${dir}가 아니다. 브랜치 이름 없이 떨어진 상태). 올릴 때는 git fetch, git rebase origin/${branch}, git push origin HEAD:${branch}이고, 밀리면 다시 맞춰 올린다`}. 기록(items/${id}.md)과 진행표는 고치지 않는다: 모으는 담당이 적는다.
${
  claimed.length && todo.length
    ? `지난 회차에 개발이 됐다고 한 것인데 검증에서 문제가 나왔다. 같은 일이 또 있으면 안 된다. 문제를 먼저 그대로 재현하고, 고친 뒤 같은 방법으로 사라진 것을 본다. 지난 말: ${listed(claimed)}`
    : ''
}
순서: 엔진·doc → 에디터 → 화면 → 에이전트 도구 → 한국어 → docs/features. 순수 계산과 버그는 시험을 먼저 만들고 실패하는지 본다. 바뀐 패키지의 lint·typecheck·시험이 통과한 단위마다 커밋하고 올린다. 옆의 비슷한 것까지 넓히지 않는다. 기획서가 틀렸으면 멋대로 바꾸지 말고 planWrong으로 돌려준다.
done에는 정말 된 것만, 그것을 확인한 명령과 그 출력의 핵심 줄을 그대로 적는다. 돌려 보지 않은 것, 일부만 된 것은 notDone이다. 모으는 담당과 검증이 그 명령을 다시 돌려 본다.
${HEAVY}`,
        { label: `${id} 개발 ${round}: ${part.name}`, phase: '개발', schema: PART_BUILT },
      )
    }),
  )
  const said = parts.map((part, k) => ({
    name: part.name,
    ...(answers[k] ?? { notDone: part.what, why: '담당이 답 없이 끝남' }),
  }))
  const built = await must(
    `[개발 ${round}: 모으기] 갈래들이 끝났다. ${dir}를 origin/${branch}에 맞추고(git pull --ff-only) 갈래의 말을 그대로 믿지 않고 확인한다: done의 커밋이 정말 있고 맡은 것만 바꿨는지 git show로 보고, 그 명령 가운데 갈래마다 가장 중요한 것을 다시 돌린다. 증거가 없거나, 다시 돌리니 다르거나, 시험을 느슨하게 한 것은 notDone에 "<갈래>: 됐다고 했으나 …"로 적는다. 합친 뒤의 lint·typecheck와 바뀐 패키지의 시험을 돌린다. 합치면서 깨진 작은 것은 고치되 못 마친 일을 대신 만들지 않는다. "4. 개발" 표에 커밋마다 적고 상태는 "개발". 커밋하고 올린다. 완료 기준은 체크하지 않는다. later·waitsFor·planWrong은 갈래의 것을 겹치지 않게 모은다.
갈래의 답: ${listed(said)}
${HEAVY}`,
    { label: `${id} 개발 ${round} 모으기`, phase: '개발', schema: BUILT },
  )
  return { built, claimed: said.flatMap((part) => part.done ?? []) }
}

const VIEWS = [
  '시험: 완료 기준을 하나씩 시험과 실제로 돌린 결과로 확인한다. 빌드와 E2E는 너만 한다. 임시 스펙을 만들었으면 지운다.',
  '코드: 기획서의 "할 것"을 하나씩 이 항목의 커밋(git diff)과 견준다. 빠진 것, 고치다 망가뜨린 것, 기획서에 없는데 만든 것, 시험·허용치를 느슨하게 한 것, 개발이 됐다고 했으나 아닌 것을 찾는다. README의 미비점 목록을 결과물에 댄다. 빌드와 E2E는 돌리지 않고 의심은 단위 시험으로 가른다.',
  '화면과 결과: 이 커밋의 GitHub Actions 결과를 읽고 이 항목과 상관없는 실패를 가린다. 바뀐 화면이 있으면 시험 담당의 빌드가 끝난 뒤 그 앱을 띄워 라이트·다크, 데스크톱·태블릿·폰을 찍어 눈으로 본다. 바뀐 화면이 없으면 그렇다고만 답한다.',
]

/** The stage of checking: three views at once the first time, then one of what was fixed. */
async function check(round, first, fixed) {
  const seen = first
    ? await parallel(
        VIEWS.map((view, k) => () =>
          must(
            `[검증 ${round}: ${k + 1}/${VIEWS.length}] 너는 이것을 만들지 않은 사람이고, 확정한 기획서대로 됐는지 보는 것이 일이다. 네가 볼 것은 ${view} 한 번에 다 찾는다: 관련된 경우를 먼저 적어 놓고 모두 본 뒤에 답한다. 다음 회차는 새로 찾는 자리가 아니다. 커밋 글이나 기록의 말이 아니라 코드와 돌려 본 결과로 본다. problems에는 kind의 셋만 내고 나머지는 later에 둔다. 이 기기에서 못 하는 확인은 waitsFor에, 기획서가 틀렸으면 planWrong에. 저장소의 파일과 기록을 고치거나 커밋하지 않는다.\n${HEAVY}`,
            { label: `${id} 검증 ${round}: ${view.split(':')[0]}`, phase: '검증', schema: CHECKED },
          ),
        ),
      )
    : []
  if (seen.some((each) => !each)) throw new Error('검증 하나가 끝나지 않아 멈춤')
  return must(
    `[검증 ${round}${first ? ': 모으기' : ''}] 너는 이것을 만들지 않은 사람이다. ${
      first
        ? `셋이 나눠 본 것을 모은다. 겹치는 문제는 하나로 하고, 증거가 약한 것은 직접 돌려 가린다. 새로 찾지 않는다: ${listed(seen)}`
        : `다시 처음부터 찾지 않는다. 지난 회차의 문제가 고쳐졌는지와 그 고침이 망가뜨린 것만, 코드와 돌려 본 결과로 본다: ${listed(fixed)}`
    } problems에는 kind의 셋만 낸다. 나머지는 later에 둔다. 코드를 고치지 않는다. "5. 검증" 표에 이번 회차를 적고(고칠 것 칸은 문제가 없으면 정확히 0), 확인한 완료 기준만 [x]로 한다. 고칠 것이 0이면 "나란히 놓고 보면"에 가장 잘하는 제품보다 나은 점과 모자란 점을 쓴다. 상태는 "검증". 커밋하고 올린다. 이 기기에서 못 하는 확인은 waitsFor에, 기획서가 틀렸으면 planWrong에.\n${HEAVY}`,
    { label: `${id} 검증 ${round}`, phase: '검증', schema: CHECKED },
  )
}

let todo = runs('개발') ? [] : null
let fixed = []
let claimed = []
let builds = 0
const asTodo = (whats, evidence) => whats.map((what) => ({ criterion: '할 것', problem: what, evidence }))
for (let round = 1; round <= MOST_CHECKS; round++) {
  // Built until those who gather say nothing is left: what isn't done never reaches the check.
  for (let tries = 1; todo; tries++) {
    if (tries > MOST_BUILDS) return stopped('개발', `${MOST_BUILDS}번 만들어도 못 마친 것: ${listed(todo)}`)
    phase('개발')
    const { built, claimed: said } = await build(++builds, todo, claimed)
    claimed = said
    asks.push(...built.waitsFor)
    later.push(...built.later)
    fixed = [...fixed, ...todo]
    if (built.planWrong.length && !(await settle(built.planWrong))) {
      return stopped('확정', '개발에서 드러난 것을 풀지 못함')
    }
    const left = [
      ...asTodo(built.notDone, '모으는 담당이 확인함'),
      ...asTodo(built.planWrong, '기획서를 고쳤음: 고친 대로 만든다'),
    ]
    if (left.length) log(`개발 ${builds}: 남은 것 ${left.length}개, 다시 개발`)
    todo = left.length ? left : null
  }
  phase('검증')
  const checked = await check(round, round === 1, fixed)
  fixed = []
  later.push(...checked.later)
  if (checked.planWrong.length && !(await settle(checked.planWrong))) {
    return stopped('확정', '검증에서 드러난 것을 풀지 못함')
  }
  if (!checked.problems.length && !checked.planWrong.length) {
    phase('마무리')
    const waits = checked.waitsFor
    const end = await must(
      waits.length
        ? `[마무리: 기다림] 할 수 있는 확인은 끝났고 다음을 기다린다: ${listed(waits)}. 상태를 진행표와 기록 모두 "기다림"으로, "기다리는 것"에 적는다. docs/features와 다르면 고친다. 커밋하고 올린다.`
        : `[마무리] docs/features의 그 절이 지금 코드와 같은지 보고 고친다. 갈래의 작업 폴더(${dir}-part-*)가 있으면 올리지 않은 커밋이 없는지 보고 git worktree remove로 지운다. 상태를 진행표와 기록 모두 "끝"으로, 끝난 날을 적는다. node scripts/check-build-loop.mjs가 통과하는지 본다. 통과하지 않으면 기록을 꾸미지 말고 무엇이 모자란지 돌려준다. 커밋하고 올린다. 사용자에게 보일 말로 무엇이 달라졌는지 세 문장으로 돌려준다.`,
      { label: `${id} 마무리`, phase: '마무리' },
    )
    return { id, done: !waits.length, waits, asks, later, summary: end }
  }
  log(`검증 ${round}: 고칠 것 ${checked.problems.length}개`)
  todo = [...checked.problems, ...asTodo(checked.planWrong, '기획서를 고쳤음: 고친 대로 만든다')]
}
return stopped('검증', `${MOST_CHECKS}회차에도 고칠 것이 남음`)
