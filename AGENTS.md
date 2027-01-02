# AGENTS.md

photo.toollyst.com 에서 작업하는 모든 에이전트가 반드시 지켜야 하는 규칙입니다. 늘 알아야 하는 것만 여기 있고, 자리마다의 규칙은 [.claude/rules/](.claude/rules)에 있습니다. **그 자리의 파일을 고치기 전에 그 규칙을 먼저 읽습니다**(Claude Code는 그 자리의 파일을 읽을 때 저절로 받습니다).

| 고치는 곳 | 규칙 |
| --- | --- |
| `packages/engine`, `engine-tools` | [engine.md](.claude/rules/engine.md): 레이어, 속성 스키마, 워커, 새 능력을 더하는 순서 |
| `packages/doc`, 에디터의 `entities/photo` | [doc.md](.claude/rules/doc.md): 편집은 순수 함수, 창의 포트와 flow |
| `packages/editor`, `editor-*` | [editor.md](.claude/rules/editor.md): 셸, 패널, 주소, 떠나기, 설정 |
| 홈과 비기너 편집기의 화면 | [editor-screens.md](.claude/rules/editor-screens.md): 화면의 틀, 태블릿과 폰 |
| 모든 화면(`*.tsx`), `ui*` | [ui.md](.claude/rules/ui.md): UI/UX 원칙, 토큰, shadcn |
| 화면의 글, `locale-ko` | [language.md](.claude/rules/language.md): 영어와 한국어 |
| `packages/director-*`, `editor-ai` | [director.md](.claude/rules/director.md): 에이전트의 도구, 제안, 연결 |
| `packages/platform*`, `apps/desktop` | [platform.md](.claude/rules/platform.md): 기기의 인터페이스, Electron |
| `packages/site`, `distribution-web`, `apps/web` | [site.md](.claude/rules/site.md): 사이트, 광고, 분석, 검색, 에셋 |
| 시험 | [tests.md](.claude/rules/tests.md): 단위 시험과 E2E |

기능이 무엇을 하는지는 [docs/features/](docs/features/README.md)에 영역마다 있습니다. **기능을 더하거나 바꾸면 그 파일의 그 절을 고칩니다**(사용자, 2026-10-22: 규칙은 규칙에, 기능의 설명은 docs). 이 파일은 200줄 25 KB를 넘지 않습니다(`pnpm check:packages`): 길어지면 자리의 규칙이나 docs로 옮깁니다.

## 제품

- **사진 편집 기능을 제공하는 서비스입니다.** 툴 개념은 없습니다(사용자, 2026-10-19): 엔진은 할 수 있는 일(레이어 종류와 `doc`의 편집)만 갖고, 기능은 대상(사진·글자·모양·레이어·영역·여러 사진)에 붙고, 편집기가 문서가 담은 것과 고른 것의 기능을 조합해 화면을 만듭니다([docs/features-by-object.md](docs/features-by-object.md)).
- **로그인과 결제는 없습니다.** 수익원은 광고뿐입니다.
- **서버가 없습니다.** 사진 처리는 기기에서 하고 사용자의 사진을 서버로 올리지 않습니다. 예외는 사람이 직접 짝지은 AI 에이전트 하나이고 opt-in입니다: 무엇이 어디로 가는지 먼저 보여 줍니다.
- **기능은 포토샵·일러스트레이터·라이트룸만큼, 에디터는 우리 것**(사용자, 2026-10-11, 2026-10-19): 세 프로그램의 기능을 충실히 지원하되 화면을 따라 만들지 않고, 경험(UI·UX·DX)을 앞에 두고 더 쉽게 만듭니다([docs/roadmap.md](docs/roadmap.md) §0). **UI/UX는 최고 수준이어야 합니다.**
- **한계는 포토샵이 바닥, 기반의 천장은 먼저 묻습니다**(사용자, 2026-10-23): 어떤 한계(문서 크기, 비트 수, 색역, 브러시·레이어·기록 수 …)도 세 프로그램 중 가장 큰 것보다 작게 두지 않고, 브라우저·기기의 한도(캔버스 16384 px 등)는 타일·디스크로 넘습니다. 기반 기술(엔진, 라이브러리, 파일 형식, 런타임)의 품질·성능 천장과 성능 예산은 마음대로 정하지 않고 AskUserQuestion으로 먼저 묻습니다.
- **모든 것은 손으로, AI·ML은 그것을 더 잘 쓰게**(사용자, 2026-10-19): 세 프로그램의 일은 모두 사람이 손으로 할 수 있어야 합니다. AI·ML은 우리 기능을 설정해 주는 것이라 AI가 한 것은 모두 사람이 열어 손으로 고칠 수 있고, AI만 할 수 있는 일은 두지 않습니다.
- **파일의 사본은 사람이 고른 동작으로만**(사용자, 2026-10-08, 2026-10-19): 작업은 원본의 참조 + 우리 설정이고, 사본은 Export에서만 생깁니다. 앱이 만든 픽셀과 건 LUT의 색 표는 사본이 아니라 앱의 자기 파일입니다(사용자, 2026-12-25).
- **다시 열면 하던 그대로 바로 이어집니다**(사용자, 2026-12-25): 모델의 답처럼 다시 셈하는 데 오래 걸리는 것은 설정과 함께 작업과 프로젝트 파일에 무손실로 두고, 열 때 모델을 다시 돌리지 않습니다. 모델을 쓰는 새 레이어는 엔진의 `answering.ts`의 `answered`에 물음과 두는 법을 주고, 판 아래를 읽는 레이어는 spec에 `seesThrough`를 적습니다.
- **엔진을 WebGPU 32비트로 옮기는 중입니다**(사용자, 2026-10-23, [docs/high-bit-pipeline.md](docs/high-bit-pipeline.md)): `feat/gpu-engine`에서 자라고, 모든 레이어가 기준을 넘으면 한 번에 바꿉니다.

## 일하는 법

- **지금 하는 일은 [docs/build/README.md](docs/build/README.md)의 진행표입니다**(사용자, 2026-12-23, 반드시 지킴): 항목마다 메인 세션이 혼자, 서브에이전트 없이(사용자, 2026-12-26) 기획서 쓰기 → 코드와 웹 조사 → 확정(모자라면 다시 조사) → 개발 → 기획서대로 됐는지 검증(모자라면 다시)으로 끝까지 만들고, 단위마다 올리고, 멈추지 않고 다음 항목으로 갑니다. 건너뛴 단계는 `pnpm check:loop`와 GitHub Actions가 실패로 만듭니다. 생성 AI는 가장 마지막입니다. **새 세션은 [docs/build/HANDOFF.md](docs/build/HANDOFF.md)부터 읽습니다**: 지금의 자리, 바로 다음 할 일, 도구와 함정이 있습니다.
- 계획과 결정이 있는 곳: 저장소·AI(MCP)·플랫폼 [docs/ai-and-platform.md](docs/ai-and-platform.md), 에이전트가 사람만큼 [docs/agent-parity.md](docs/agent-parity.md), desktop 전략 [docs/desktop-strategy.md](docs/desktop-strategy.md), 기기의 모델 [docs/local-models.md](docs/local-models.md), 1·2차의 범위 [docs/release-plan.md](docs/release-plan.md), 무엇을 언제 넣었는지 [docs/releases.md](docs/releases.md). 차수는 사용자가 정합니다.
- **화면의 기준은 디자인 캔버스 하나입니다**([Toollyst Photo · 프로덕션](https://claude.ai/artifact/YGX9VctCHKqzJ9mxWQpT95)): 고치는 법은 [ui.md](.claude/rules/ui.md)에 있습니다.

## 대전제: Vercel 무료(Hobby) 플랜 배포

모든 변경은 아래를 만족해야 합니다. 자세한 것은 [site.md](.claude/rules/site.md)에 있습니다.

1. **항상 최적화한다.** 라우트는 정적 렌더링(`○ Static`)이 기본이고, 번들·폰트·네트워크 요청을 최소화합니다. **첫 화면에 필요 없는 코드는 나중에 불러옵니다**: 편집기와 큰 대화상자는 홈이 그려진 뒤에 오고(`laterPanel`, `StudioDialogs`), 패키지는 `package.json`의 `sideEffects`로 안 쓰는 모듈이 빠지게 합니다(불러오기만 해도 무언가를 등록하는 파일은 거기 적음).
2. **서버 함수를 쓰지 않는다.** `output: 'export'`(완전 정적 빌드)라 middleware, Server Action, 동적 Route Handler, 요청 시점 렌더링을 쓸 수 없습니다. 정말 필요해지면 임의로 빼지 말고 먼저 사용자와 상의합니다.
3. **에셋을 Vercel에서 처리하지 않는다.** `images.unoptimized: true`를 유지합니다. **폰트는 반드시 Google Fonts에서**(`next/font`와 `public/`의 폰트 금지: 장애가 난 적이 있음), 무거운 코드(WASM, 모델, 디코더)는 버전을 고정한 공개 CDN에서 필요할 때(`fetch`로 받는 것은 SHA-256 확인), 우리 이미지는 `toollyst/assets`에서 불러옵니다.

## 저장소의 구조

Turborepo와 pnpm 워크스페이스이고, 소스(TypeScript) 그대로 씁니다. 패키지의 이름과 의존 방향은 [docs/repo-structure.md](docs/repo-structure.md)를 따릅니다(사용자, 2026-10-19).

```text
apps/web        라우트와 시작만(조립). E2E는 test-e2e/. 루트 pages/에는 절대 코드를 넣지 않음
apps/desktop    Electron: 같은 정적 빌드를 app://photo/로, electron/은 main
packages/
  engine            캔버스 엔진: 속성 스키마, 레이어 종류, 렌더 워커와 그 밖의 워커
  engine-tools      레이어의 이름·아이콘·요약, Add 메뉴, 글자 모양, 자리
  doc               사진의 문서를 읽고 고치는 순수 함수. 사람의 화면과 AI가 같이 씀
  editor            셸, 사진 상태, 패널들이 함께 쓰는 기능 (안은 FSD)
  editor-<화면>      홈, 비기너 편집기, AI (안은 FSD)
  director-*        MCP 기계, 전송, 에이전트의 도구
  platform*         기기의 인터페이스와 그 구현(web, desktop, memory)
  distribution-*    웹과 desktop에서 내놓는 것의 조립: 패널·플랫폼·호스트의 등록
  site              웹 사이트 (안은 FSD). 웹은 사이트만 내놓고, 스튜디오는 테스트 빌드에만
  ui, ui-fields, ui-scene   shadcn, 프로젝트 없이 쓰는 컨트롤, AI의 그림
  locale-ko         한국어 세트
  config, test-*    빌드·시험 설정, 여러 패키지를 잇는 시험
```

- **의존은 한 방향입니다**(패키지끼리, 도메인끼리, dev 의존까지). 쌍방이어야만 풀리면 멈추고 묻습니다. 다른 패키지는 이름으로만 가져오고 상대 경로나 `fs`로 읽지 않습니다. `pnpm check:packages`와 Biome이 봅니다.
- 패키지마다 공개 API는 `src/index.ts` 하나입니다(서버 컴포넌트용 등의 하위 경로는 각 규칙에). 밖에서 쓰지 않는 이름은 내놓지 않습니다. 필요한 것이 없으면 한 줄 더합니다.
- **한 폴더에 바로 놓인 소스는 60개까지입니다.** 넘으면 주제로 나눕니다(`check:packages`가 봄).
- **FSD**: 레이어는 `app → pages → widgets → features → entities → shared`이고 위만 아래를 import합니다. 같은 레이어의 슬라이스끼리는 import하지 않고, 슬라이스는 `index.ts`로만 내놓습니다. 한 슬라이스는 한 가지 일을 하고, 한 슬라이스만 쓰는 코드는 그 슬라이스에 둡니다. 패키지 안은 상대 경로, 앱의 alias는 `@/src/...`입니다.
- 패널 패키지끼리는 서로 import하지 않습니다. 에디터와 패널은 라우터도, 브라우저 저장소·다운로드·클립보드도 직접 부르지 않고 등록된 호스트와 플랫폼을 씁니다.
- 워커 전용 코드(머리 주석이 "Worker only")는 메인 스레드에서 import하지 않습니다.

## 설계 원칙 (사용자, 2026-10-08)

기능은 계속 늘어나고 서로 맞물려야 하므로, **새 기능은 있는 조각을 조합해 만들고 같은 일을 두 번 쓰지 않습니다.** 코드를 쓰기 전에 그 일을 이미 하는 인터페이스·등록부를 찾고 그것을 넓힙니다.

- **단일 책임**: 순수 계산(엔진 `core/`, `doc`)과 부작용(워커, 스토어, 플랫폼)을 섞지 않습니다.
- **개방·폐쇄**: 종류가 늘어나는 것은 등록부나 종류마다의 정의로 늘리고 여러 파일의 `switch`를 고치게 만들지 않습니다. 확장점: 레이어 spec과 그 능력(`vector`·`outline`·`picture`·`content`·`retouch`·`size`·`places`), `renderers.ts`, `layerMenu`·`LOOKS`, `FEATURES`, 도구·칸·폼의 등록(`registerTools`·`registerOwnParts`·`registerFeatureForms`·`registerFillWays`), MCP provider, 패널 레지스트리.
- **치환과 분리**: 같은 인터페이스의 구현은 같게 동작하고(계약 테스트), 부르는 쪽은 자기가 쓰는 것만 받습니다.
- **의존 역전**: 위는 아래의 구현이 아니라 인터페이스에 기댑니다(에디터 → 플랫폼, director-tools → 창이 채우는 `Deps`, 엔진 → `RenderContext`).
- 새 출력 형식은 있는 계획에 자기 writer를, 새 편집은 있는 순수 편집을 이어 만들고, 같은 기하(상자·윤곽·아핀)는 엔진 `core/`의 한 곳을 씁니다. 두 곳이 같은 일을 하게 되면 그때 하나로 뽑습니다.

## 기술 스택과 명령어

Next.js 16 (App Router, React Compiler), React 19, Tailwind CSS 4, TypeScript 7, pnpm 11. 린트와 포맷은 **Biome**만 씁니다. 상태는 zustand이고 슬라이스의 `model/`에 둡니다.

```bash
pnpm dev            # apps/web 개발 서버 (turbo)
pnpm build          # 정적 export → apps/web/out, 타입 체크 포함
pnpm typecheck
pnpm test           # Vitest: 패키지마다 test/
pnpm lint           # biome check   (pnpm format: --write)
pnpm check:packages # 의존 방향, 폴더의 크기, 안 쓰는 공개 이름
pnpm check:loop     # 개발 루프의 기록
pnpm test:e2e       # 빌드 후 Playwright E2E, 웹과 desktop (…:engine, …:screens, …:site)
pnpm verify         # lint → check → typecheck → test → build
```

**바꾼 범위만, 끝에 전체**(사용자, 2026-10-19): 변경마다 영향받는 패키지의 시험(`turbo run test --affected`)과 그 화면·엔진의 E2E만 돌리고, 사이클·단계가 끝날 때 `pnpm verify`와 `pnpm test:e2e`를 한 번 돌립니다([docs/repo-structure.md](docs/repo-structure.md) §4).

- **기능 자체에 오류가 없어야 합니다.** 화면 동작을 바꾸면 E2E를 함께 더하거나 고치고, 버그는 먼저 그것을 재현하는 시험을 만들어 고치기 전에 실패하는지 봅니다.
- **시험이 느리면 줄이지 않고 빠르게 합니다**(사용자, 2026-12-31): 무엇이 시간을 쓰는지 재고, 제품의 셈이면 제품을, 시험의 도구면 도구를 고칩니다. 시험의 수와 보는 것은 그대로입니다.
- **사진 하나에 맞춘 코드를 쓰지 않습니다**(사용자, 2026-10-21): 샘플이나 시험 사진을 통과시키려고 그 사진에 맞춘 규칙·상수를 넣지 않습니다.
- 화면 글이나 레이어를 더하면 한국어(`packages/locale-ko`)도, 사람의 새 동작을 더하면 에이전트의 도구(`director-tools`)도 같이 더합니다.

## 커밋

- Conventional Commits 형식을 따릅니다(`feat`, `fix`, `refactor`, `chore`, `style`, `perf`, ...). 메시지는 영어로 씁니다.
- 논리 단위로 쪼개 커밋합니다. 의존성 업그레이드, 설정 변경, 포맷팅, 기능 변경을 한 커밋에 섞지 않습니다.

## 작업 원칙 (Behavioral guidelines)

These guidelines bias toward caution over speed. For trivial tasks, use judgment.

1. **Think before coding.** State assumptions; if several readings exist, say so instead of picking silently; if a simpler way exists, say so; if something is unclear, stop and name it.
2. **Simplicity first.** The least code that solves the problem: no features beyond what was asked, no abstraction for single-use code, no configurability nobody asked for, no error handling for what cannot happen. If 200 lines could be 50, rewrite.
3. **Surgical changes.** Touch only what you must and match the style around it. Remove what YOUR change left unused; mention other dead code, don't delete it. Every changed line traces to the request.
4. **Goal-driven execution.** Turn the task into something that can be verified ("fix the bug" → a test that reproduces it, then passes), plan the steps with a check for each, and loop until they pass.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
