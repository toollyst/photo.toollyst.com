export const meta = {
  name: 'build-item',
  description:
    'One item of docs/build taken through the loop: plan, look into code and web, settle the plan, build, check against the plan',
  whenToUse:
    'Building the next item of docs/build/README.md. args: { id, dir, branch, from?, notes?, found?, detached?, until? }. Up to three items that touch no file of each other run at once, each a run of this with its own dir',
  phases: [
    { title: '기획', detail: 'the item’s written plan with criteria that can be checked' },
    { title: '조사', detail: 'code and web, side by side' },
    { title: '확정', detail: 'a critic holds the plan to what was found, again until nothing is new' },
    { title: '개발', detail: 'built by the plan, a commit and push a unit; what is said to be done comes with proof' },
    { title: '검증', detail: 'checked by one who did not build it, again until nothing is left' },
    { title: '마무리', detail: 'docs, the progress table, pushed' },
  ],
}

const ORDER = ['기획', '조사', '확정', '개발', '검증']
const MOST_SETTLE = 6
// The whole list twice; from then on only what the last round changed, or it never ends.
const WHOLE_LOOKS = 2
// Building takes as long as it needs (the user, 2026-12-24): these only stop a loop that never ends.
const MOST_CHECKS = 5
const MOST_BUILDS = 12

if (!args || !args.id || !args.dir || !args.branch) {
  throw new Error('args: { id, dir, branch, from?, notes?, hints? }')
}
// found: files holding what a research that was cut short had learnt, for from: '조사'.
const { id, dir, branch, notes = '', found: kept = [] } = args
// detached: dir is a worktree of its own beside others on the same branch. until: '확정' ends there (what the person must choose comes before building).
const { detached = false, until = '' } = args
const from = Math.max(0, ORDER.indexOf(args.from || '기획'))
const runs = (name) => from <= ORDER.indexOf(name)

const COMMON = `항목 ${id}. 작업 폴더 ${dir}(브랜치 ${branch}, 이미 체크아웃됨). 셸은 호출마다 다른 폴더에서 시작할 수 있으니 절대 경로를 쓴다.
먼저 ${dir}/docs/build/README.md(루프, 미비점 목록, 진행 규칙), 그 단계 파일의 "${id}" 절, 있으면 ${dir}/docs/build/items/${id}.md를 읽는다. 기록의 틀은 items/_template.md이고 한국어로 짧고 분명하게 쓴다.
규칙:
- 네가 맡은 단계의 일만 한다. 앞 단계의 기록이 모자라면 메우지 말고 모자란다고 돌려준다.
- 하지 않은 확인, 열어 보지 않은 출처를 적지 않는다. 실패는 실패로 적는다. 시험을 끄거나 기준을 낮추지 않는다.
- gh는 이 저장소(toollyst/photo.toollyst.com)에만 쓴다. 다른 저장소를 부르지 않고, 막힌 것을 다른 길로 돌아가 읽지 않는다.
- 사용자에게만 물을 것(화면의 안 고르기, 품질·성능의 천장, 기능 빼기, 돈이 들거나 밖으로 공개하는 일)은 정하지 말고 돌려준다.
- 진행표(README)와 기록의 "상태"를 네 단계 이름으로 같이 바꾸고 node scripts/check-build-loop.mjs가 통과해야 한다.
- 커밋은 논리 단위로, 영어 Conventional Commits. 메시지 끝에 빈 줄 하나와 다음 두 줄:
Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01HxRo3PmhsyMMfVB3Fa9Y2M
  커밋마다 바로 git push origin ${branch}. PR은 만들지 않는다. 강제 push, 배포, pnpm assets:publish는 하지 않는다. 네가 바꾸지 않은 파일은 커밋하지 않고, 다른 사람의 바뀐 것을 되돌리지 않는다.
- 이 컴퓨터는 Linux, CPU 4개, GPU 없음(WebGPU는 소프트웨어). 무거운 시험을 함께 여러 개 돌리지 않는다. 웹 E2E는 bash scripts/e2e-web.sh <스펙 …> --project=engine|desktop|mobile|tablet(빌드 뒤 시험, NOBUILD=1이면 시험만). GitHub Actions(gh api repos/toollyst/photo.toollyst.com/actions/runs)가 push마다 전체 시험과 실제 Mac GPU의 시험을 돌린다: 여기서 못 하는 확인은 그 결과로 한다.
- 범위는 기획서의 "할 것"과 완료 기준뿐이다. 그 밖에서 찾은 것(같은 빈틈이 있는 다른 기능, 더 드문 조합, 고치면 좋은 것)은 만들지 않고 기록의 "다음에 넘기는 것"에 한 줄로 적고 later로 돌려준다.
- 정해진 시간만큼 기다리지 않는다(sleep 300 같은 것 금지). 시험은 앞에서 돌려 끝나면 바로 다음으로 간다. 10분을 넘을 것만 백그라운드로 돌리고 끝난 것을 2초마다 보아 바로 이어 간다.
- 여기서는 바꾼 것의 시험만 돌린다. 전체는 GitHub Actions가 돌리고, 그 결과가 아직이면 기다리지 말고 waitsFor에 적는다.${
  detached
    ? `\n- 이 폴더는 브랜치 이름 없이 떨어진 작업 폴더이고, 같은 브랜치에 다른 항목의 담당도 올린다. 올릴 때는 git push origin ${branch} 대신 git fetch, git rebase origin/${branch}, git push origin HEAD:${branch}이고 밀리면 다시 맞춘다. 진행표에서 부딪치면 두 항목의 줄을 모두 살린다. 다른 항목의 파일은 고치지 않고, 꼭 고쳐야 하면 하지 말고 돌려준다. 빌드와 E2E는 어느 단계에서든 flock /tmp/photo-heavy.lock timeout 900 <명령>으로 차례를 받는다.`
    : ''
}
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

const BUILT = object({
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
  // hints: what the main session tells one stage by its label, when a stopped run is resumed; the stages before it keep their answers.
  const hint = args.hints?.[opts.label]
  const answer = await agent(`${COMMON}\n\n${prompt}${hint ? `\n\n메인 세션이 이 단계에 더하는 것: ${hint}` : ''}`, opts)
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
        `[조사: 웹] 포토샵·일러스트레이터·라이트룸과 이 일을 가장 잘하는 제품의 공식 문서(동작, 키, 한계), 사용자의 불만, 쓰려는 기술의 원문과 라이선스를 찾아 연다. 파일을 고치지 않는다. 20분 안에 답한다: 물음에 답이 나오면 멈추고, 실험이 오래 걸리는 것은 notFound에 무엇을 재면 되는지 적는다. 열어 본 쪽만 source에 링크로 적는다. 사용자나 프로젝트의 개인 정보를 검색어에 넣지 않는다. 특히 볼 물음: ${listed(questions)}`,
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
    `[기획] items/_template.md를 items/${id}.md로 복사해 "1. 기획서"를 쓴다(왜, 사람이 하는 순서, 할 것, 안 할 것과 까닭, 완료 기준). 쓰기 전에 이 일을 가장 잘하는 제품을 웹에서 먼저 찾아본다. 다른 항목이 이 항목에 넘긴 것을 git grep -n "${id}" -- docs/build/items 로 모두 찾아, 하나씩 "할 것"에 넣거나 "안 할 것"에 까닭과 함께 적는다. 완료 기준은 모두 시험이나 눈으로 확인할 수 있는 문장. 코드는 고치지 않는다. 상태는 "기획". 커밋하고 올린다. questions에는 조사에서 풀 물음을 준다.`,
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

// Critics only ever add: a small item had grown to 21 criteria (2026-12-23). The size holds it.
const SIZED = '완료 기준의 수는 항목의 크기(단계 파일)를 넘지 않는다: 작음 8, 보통 14, 큼 22. 단계 파일의 "만들 것"과 "완료 기준"을 이루는 데 필요한 것만 남기고, 드문 조합·다른 코드 다듬기·같은 것을 여러 번 보는 기준은 "다음에 넘기는 것"으로 옮긴다.'

/** Holds the plan to what was found, round after round, till one finds nothing. */
async function settle(because) {
  phase('확정')
  let told = because
  for (let round = 1; round <= MOST_SETTLE; round++) {
    const critic = await must(
      `[확정: 비평] 너는 기획서를 쓰지 않은 사람이다. ${
        round <= WHOLE_LOOKS
          ? '기획서를 조사 표와 README의 "미비점 목록"에 한 줄씩 대어, 빠진 것·틀린 것·확인할 수 없는 완료 기준·근거 없는 결정을 찾는다.'
          : '기획서 전체는 앞 회차들이 이미 보았다. "3. 기획서 확정" 표의 마지막 회차가 고친 자리(git diff)만 보고, 제대로 들어갔는지와 그것이 만든 모순만 낸다. 개발하며 정하면 되는 세부는 내지 않는다.'
      } 이미 "3. 기획서 확정" 표에서 까닭을 들어 안 하기로 한 것은 다시 내지 않는다. 실제로 결과를 바꾸는 것만 낸다: 보통으로 쓰는 사람이 겪거나 작업을 잃는 것. 보태기만 하지 않고 넘치는 것을 빼라고도 낸다. ${SIZED} 파일을 고치지 않는다. 상태만 "확정"인지 본다.${told.length ? ` 뒤 단계에서 드러난 것: ${listed(told)}` : ''}`,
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
      `[확정: 고침] ${SIZED} 새로 넣어 상한을 넘으면 덜 중요한 것을 옮긴다. 아래 나온 것마다 기획서에 넣거나, 안 하는 까닭을 적거나, 단계 파일과 진행표에 새 항목을 더한다. "3. 기획서 확정" 표에 이번 회차의 줄로 적고, 새로 조사한 것은 "2. 조사" 표에 더한다. 코드는 고치지 않는다. 상태는 "확정". 커밋하고 올린다.\n나온 것: ${listed([...told, ...critic.gaps])}\n조사: ${listed(more)}`,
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

const HEAVY = `빌드와 E2E처럼 무거운 것은 한 번에 하나만 돈다: \`flock /tmp/photo-heavy.lock timeout 900 <명령>\`으로 감싸 차례를 받는다(백그라운드로 돌리고 끝나면 바로 이어 간다). 차례를 쥔 채 멈추면 다른 담당이 모두 선다: 15분에 다 못 도는 것은 파일로 나눠 여러 번 차례를 받고, 확인하려고 만든 임시 E2E의 시험 시간 제한은 60초를 넘기지 않는다. 속도를 여러 번 재는 것은 한 회차(전·후 한 쌍, 길어도 3분)마다 차례를 새로 받아 그 사이에 다른 담당의 시험이 돌게 하고, 회차 수는 기준이 적은 만큼만 하고 문턱을 넘은 줄만 더 잰다. 기다리는 동안은 다른 할 일을 한다. 다른 항목의 담당도 이 컴퓨터를 함께 쓴다. 단위 시험·lint·typecheck는 바뀐 패키지만, 잠그지 않고 돌린다.`

const build = (round, todo, claimed) =>
  must(
    `[개발 ${round}] ${
      todo.length
        ? `검증에서 나온 것이나 못 마친 것만 만든다. 옆의 비슷한 것까지 넓히지 않는다: ${listed(todo)}`
        : '확정한 기획서의 "할 것"을 모두 만든다.'
    }${
      claimed.length
        ? ` 지난번에 개발이 됐다고 한 말은 이렇다: ${listed(claimed)}. 그런데 위의 것이 나왔다. 문제를 먼저 그대로 재현하고, 고친 뒤 같은 방법으로 사라진 것을 본다.`
        : ''
    } 작업 폴더에 이 항목의 커밋하지 않은 것이 있으면 확인하고 먼저 커밋한다. 순서: 엔진·doc → 에디터 → 화면 → 에이전트 도구 → 한국어 → docs/features. 순수 계산과 버그는 시험을 먼저 만들고 실패하는지 본다. 바뀐 패키지와 그것을 쓰는 패키지의 lint·typecheck·시험이 통과한 단위마다 커밋하고 올리고 "4. 개발" 표에 적는다. 올리는 커밋만으로도 main이 빌드돼야 한다: 커밋하기 전에 git diff --cached --stat으로 그 단위의 것만 들었는지 보고(파일 지우기는 그것을 쓰던 곳과 같은 커밋에), git stash push -u --keep-index -m ${id}-rest로 나머지를 치운 채 typecheck가 통과하는지 본 뒤 되돌린다(보관함은 이 저장소의 모든 작업 폴더가 함께 쓴다: 맨 위의 것이 아니라 git stash list에서 ${id}-rest를 찾아 그것만 꺼낸다). 상태는 "개발". 기획서가 틀렸으면 둘로 가른다. 할 것·완료 기준·사람이 보는 동작이 바뀌어야 하면 멋대로 바꾸지 말고 planWrong으로 돌려준다(기획서를 처음부터 다시 검토하게 되므로 이런 것만). 그대로이고 만드는 법이나 사실만 다르면(세는 횟수, 시험을 둔 파일, 함수 이름) 기획서의 그 줄을 지금 고치고 "4. 개발"에 까닭 한 줄을 적는다. 완료 기준은 네가 체크하지 않는다.
done에는 정말 된 것만, 그것을 확인한 명령과 그 출력의 핵심 줄을 그대로 적는다. notDone은 기획서의 "할 것"인데 아직 안 만들었거나 일부만 된 것만이다: 하나라도 있으면 개발을 다시 시작한다. 개발에는 시간 제한이 없다: 할 것이 끝날 때까지 만든다. 대신 기획서의 할 것에 없는 것은 필요해 보여도 만들지 않고 later에 적는다. 만들었으나 여기서 볼 수 없는 확인(실제 기기, GitHub Actions)은 waitsFor, 돌리지 않은 전체 시험은 적지 않아도 된다(검증과 GitHub Actions의 일), 원인만 궁금한 것은 later. 검증이 그 명령을 다시 돌려 보고, 다르면 돌려보낸다.
${HEAVY}`,
    { label: `${id} 개발 ${round}`, phase: '개발', schema: BUILT },
  )

const check = (round, fixed, claimed) =>
  must(
    `[검증 ${round}] 너는 이것을 만들지 않은 사람이고, 확정한 기획서대로 됐는지 보는 것이 일이다. ${
      round === 1
        ? '한 번에 다 찾는다: 완료 기준마다 관련된 경우를 먼저 적어 놓고 모두 본 뒤에 답한다. 다음 회차는 새로 찾는 자리가 아니다.'
        : `다시 처음부터 찾지 않는다. 지난 회차의 문제가 고쳐졌는지와 그 고침이 망가뜨린 것만 본다: ${listed(fixed)}`
    } 개발이 됐다고 한 말을 믿지 않는다. 그 가운데 중요한 명령을 다시 돌려, 증거가 없거나 다르거나 시험·허용치를 느슨하게 했으면 "됐다고 했으나 …"로 problems에 낸다: ${listed(claimed)}
40분 안에 답한다: 이미 통과한 것을 조건만 바꿔 다시 재거나 기준에 없는 경우를 새로 찾지 않는다. problems에는 kind의 셋만 낸다. 나머지는 later에 둔다. 코드를 고치지 않는다(시험 스펙을 임시로 만들었으면 지운다). 기획서의 완료 기준과 할 것을 하나씩, 커밋 글이나 기록의 말이 아니라 코드와 돌려 본 결과로 확인한다. 바뀐 화면이면 실제 앱을 띄워 라이트·다크, 데스크톱·태블릿·폰의 화면을 찍어 눈으로 본다. 바뀐 엔진·화면의 E2E와 이 커밋의 GitHub Actions 결과를 본다(이 항목과 상관없는 실패는 그렇다고 가려 적는다). README의 미비점 목록을 결과물에 댄다. "5. 검증" 표에 이번 회차를 적고(고칠 것 칸은 문제가 없으면 정확히 0), 확인한 완료 기준만 [x]로 한다. 고칠 것이 0이면 "나란히 놓고 보면"에 가장 잘하는 제품보다 나은 점과 모자란 점을 쓴다. 상태는 "검증". 커밋하고 올린다. 이 기기에서 못 하는 확인은 waitsFor에. 할 것·완료 기준이 틀렸으면 planWrong에, 그 밖의 틀린 사실은 기획서의 그 줄을 바로 고친다.
${HEAVY}`,
    { label: `${id} 검증 ${round}`, phase: '검증', schema: CHECKED },
  )

if (until === '확정') return { id, done: false, where: '확정', why: '여기까지만 하기로 함', asks, later }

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
    const built = await build(++builds, todo, claimed)
    claimed = built.done
    asks.push(...built.waitsFor)
    later.push(...built.later)
    fixed = [...fixed, ...todo]
    if (built.planWrong.length && !(await settle(built.planWrong))) {
      return stopped('확정', '개발에서 드러난 것을 풀지 못함')
    }
    const left = [
      ...asTodo(built.notDone, '개발이 못 마쳤다고 함'),
      ...asTodo(built.planWrong, '기획서를 고쳤음: 고친 대로 만든다'),
    ]
    if (left.length) log(`개발 ${builds}: 남은 것 ${left.length}개, 다시 개발`)
    todo = left.length ? left : null
  }
  phase('검증')
  const checked = await check(round, fixed, claimed)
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
        : `[마무리] docs/features의 그 절이 지금 코드와 같은지 보고 고친다. 상태를 진행표와 기록 모두 "끝"으로, 끝난 날을 적는다. node scripts/check-build-loop.mjs가 통과하는지 본다. 통과하지 않으면 기록을 꾸미지 말고 무엇이 모자란지 돌려준다. 커밋하고 올린다. 사용자에게 보일 말로 무엇이 달라졌는지 세 문장으로 돌려준다.`,
      { label: `${id} 마무리`, phase: '마무리' },
    )
    return { id, done: !waits.length, waits, asks, later, summary: end }
  }
  log(`검증 ${round}: 고칠 것 ${checked.problems.length}개`)
  todo = [...checked.problems, ...asTodo(checked.planWrong, '기획서를 고쳤음: 고친 대로 만든다')]
}
return stopped('검증', `${MOST_CHECKS}회차에도 고칠 것이 남음`)
