# 레포 구조: 이름, 의존 방향, 시험 (2026-10-19)

> 사용자(2026-10-19): "레포들이 양방향 참조, 테스트 양방향 참조 이런 거 없이 단방향 참조로 하고 레포 이름도 구분 잘해 놔서 테스트 속도나 이런 것도 잘해야 해." video.toollyst.com의 규칙(그 레포 `docs/engine.md` §22, `scripts/check-crates.mjs`)을 photo의 패키지에 맞게 옮긴 것입니다. photo는 video를 기다리거나 맞추지 않고 규칙만 같은 모양으로 씁니다.

`scripts/check-packages.mjs`가 이 문서의 규칙을 검사하고 `pnpm verify`가 돌립니다. 패키지를 더하거나 의존을 바꾸는 일은 그 스크립트의 허용 목록에 한 줄(과 까닭)을 더하는 결정입니다.

## 1. 이름 짓기

패키지 이름은 `@photo/<영역>-<도메인>-<구현·다리·부분>`이고 폴더는 `packages/<앞붙이를 뗀 이름>`입니다.

1. **영역**(첫 마디): 아래 표의 영역 하나. 새 영역은 사용자에게 묻습니다.
2. **영역 이름 한 마디** = 그 영역의 중심(인터페이스, 다른 것이 기대는 바탕). 영역마다 0개 또는 1개.
3. **도메인**(둘째 마디): 표의 그 영역 줄에 있는 것. 새 도메인은 표에 한 줄을 더하는 결정입니다.
4. **셋째 마디**는 셋 중 하나:
   - **구현**: 구현 어휘 하나. 구현하는 인터페이스는 마지막 마디를 뗀 패키지에 있습니다(`platform-web` → `platform`, `director-mcp-http` → `director-mcp`). 구현에는 조립(`distribution-*`, `apps/*`)과 시험만 기댑니다. 예외는 시험용 가짜(`-memory`): 그 인터페이스에 기대는 패키지의 시험이 dev로 씁니다.
   - **다리**: 다른 도메인의 이름. 상대를 아는 쪽(위) 아래에 둡니다.
   - **부분**: 도메인 안의 한 책임.
5. **넷째 마디는 없습니다.**
6. **같은 것은 같은 말로**: "director"는 MCP 쪽만 뜻합니다(전에는 문서 편집 `engine-director`, MCP `director`, 창의 Director `editor-assistant`가 같은 말을 썼음).

구현 어휘: 플랫폼 `web`, `desktop`, `memory`; 전송 `http`; 제품 `claude`.

| 층 | 영역 | 도메인 | 뜻 |
| --- | --- | --- | --- |
| 바닥 | `config` | | 빌드 설정(tsconfig, Biome 규칙). dev로만 |
| 바닥 | `platform` | | 기기 인터페이스와 계약 시험 / `-web`, `-desktop`, `-memory` |
| 바닥 | `ui` | `fields`, `scene` | shadcn 컴포넌트 / 프로젝트 없는 컨트롤 / AI의 그림(구, 물) |
| 엔진 | `engine` | `tools` | 캔버스 엔진(레이어, 렌더·모델 워커) / 툴 카탈로그 |
| 문서 | `doc` | | 사진의 문서와 그 순수 편집·읽기·flow·이전(사람의 화면과 AI가 같이 씀) |
| 디렉터 | `director` | `mcp`, `tools` | MCP 기계(프로토콜, 서버, Caller와 scope) / `-mcp-http`(localhost), `-mcp-claude`(Claude Desktop 확장과 다리) / 사진의 도구(document, render, check, run, help) |
| 에디터 | `editor` | `home`, `beginner`, `ai` | 셸·사진 상태·함께 쓰는 기능 / 패널 하나씩 |
| 사이트 | `site` | | Start 글, 도구 페이지, SEO |
| 언어 | `locale` | `ko` | 언어 세트(데이터) |
| 조립 | `distribution` | | `-web`, `-desktop`: 패널·플랫폼·광고·분석을 고르는 곳 |
| 앱 | `apps/web`, `apps/desktop` | | 라우트와 Electron 껍데기(`@photo/web`, `@photo/desktop`) |
| 시험 | `test` | `assets`, `locale`, `director` | 시험만 쓰는 도우미와 여러 패키지를 맞대는 시험 |

## 2. 의존 규칙

- **의존은 한 방향입니다: 패키지끼리도, 도메인(첫 두 마디)끼리도, 일반·dev·peer 의존 모두.** 표의 아래 층이 위 층에 기댈 수 있고 거꾸로는 안 됩니다. 쌍방이 되어야만 풀리는 일은 만들지 말고 사용자에게 묻습니다.
- 쓰는 import는 `package.json`에 적은 것뿐입니다(pnpm이 올려 둔 것을 우연히 쓰지 않음). 다른 패키지의 파일을 상대 경로(`../../packages/…`)로 부르거나 `fs`로 읽지 않습니다: 그 패키지가 내놓은 진입점(`index.ts`, `./testing` 같은 하위 경로)으로만.
- 패키지 안의 경계(FSD 레이어, 엔진의 워커 전용 코드)는 지금처럼 Biome(`noRestrictedImports`)이 봅니다. 이 문서는 패키지 사이입니다.

## 3. 시험의 의존

- **패키지의 시험은 자기 기능을, 자기가 기대는 것으로만 봅니다.** dev 의존은 그 패키지가 일반 의존으로 기대는 것(아래로)과 `test-*` 도우미, 시험용 가짜(`platform-memory`)뿐입니다. 옆 패키지, 자기에게 기대는 패키지는 시험에도 쓰지 않습니다.
- **여러 패키지를 잇는 시험은 `test-<도메인>`에 모읍니다**(층의 맨 위: 무엇에든 기댈 수 있고, 아무도 일반 의존으로 기대지 않음). 그래서 turbo가 시험이 무엇에 달렸는지 알고, 캐시가 맞습니다.
  - `test-locale`: 코드의 모든 화면 글과 카탈로그에 한국어가 있는지(전에는 `locale-ko`의 시험이 모든 패키지의 `src`를 읽었는데 그것을 적지 않아, 에디터 글을 바꿔도 그 시험이 캐시에서 통과했음).
  - `test-director`: Claude Desktop 확장의 다리를 실제 HTTP 서버에 붙여 봄(`director-mcp-claude`는 의존이 없어야 해서 자기 시험이 서버를 쓸 수 없음).
  - `test-assets`: 코드로 만드는 시험 그림(PNG·JPEG·HEIC·EXIF 등), 웹·desktop E2E가 같이 씀. 브러시 파일(`./abr`)은 `doc`의 시험도, 카메라가 파일에 적는 것(`./camera-notes`)은 `editor`의 시험도 씀(아무것도 기대지 않는 끝이라 방향은 한쪽).
- 화면의 E2E는 그 앱에 남습니다(`apps/web/test-e2e`: 홈·편집기·샘플·사이트, `apps/desktop/test-e2e`: 창·메뉴·파일·에이전트 연결).
- 엔진의 동작(에이전트가 되어 도구를 부르고 숫자·픽셀로 봄)은 `apps/web/test-e2e/engine/`의 Playwright 프로젝트 `engine`입니다. 따로 패키지와 작은 페이지(`test-engine`)를 두려 했지만 Next 빌드는 9–16 s라 아끼는 것이 적고, 배포와 다른 번들 하나를 더 관리해야 해서 프로젝트로만 나눴습니다(사용자, 2026-10-19). 화면 요소를 하나도 건드리지 않습니다.

## 4. 시험 속도

- **바꾼 범위만, 끝에 전체**(사용자, 2026-10-19): 변경마다 영향받는 패키지의 시험만(`pnpm test:affected` = `turbo run test --affected`, E2E는 바뀐 화면·엔진의 것). 사이클·단계가 끝날 때 `pnpm verify`와 웹·desktop E2E 전체를 한 번.
- 시험은 다른 패키지의 typecheck를 기다리지 않습니다(`turbo.json`의 `test`에 `^typecheck` 없음). typecheck는 따로 돌고 `verify`가 둘 다 봅니다.
- **시험 파일은 그 패키지의 시험·typecheck에만 입력입니다**(2026-12-23): `turbo.json`의 `transit`·`build`·`build:site`의 `inputs`가 `test/`, `test-e2e/`, `bench/`와 시험 설정을 뺍니다. 그래서 `engine`의 시험 하나를 고치면 그 패키지의 시험과 typecheck만 다시 돌고, 기대는 패키지와 빌드는 캐시에서 나옵니다. 다른 패키지가 쓰는 도우미(`engine/testing`, `platform/contract`)는 입력으로 남습니다. 패키지끼리 이어지는 것은 `^transit` 하나이고, typecheck도 서로 기다리지 않습니다(소스를 그대로 읽으므로 앞선 결과가 필요 없음).
- **모든 패키지의 단위 시험은 파일끼리 모듈을 나눠 씁니다**(2026-12-31, `@photo/config/vitest`의 `unitTests`): 파일마다 엔진의 모듈 천 개를 새로 불러오는 것이 시간의 절반을 넘었습니다. 세상을 바꾸는 파일(`vi.mock`·`vi.stubGlobal`·`setState`·`registerPlatform`·`layerTool`)은 글을 읽어 저절로 자기 세상을 갖고, 그 밖의 까닭이면 주석에 `@vitest-isolate`라고 적습니다. 변환한 모듈은 디스크에 남아(`fsModuleCache`) 파일 하나를 다시 돌리면 3초입니다. 픽셀 배열의 `toEqual`은 바이트로 견줍니다.
- **느린 시험은 재서 고칩니다**(사용자, 2026-12-31: 시험 줄이기가 아니라 최적화): 제품의 셈이 느리면 제품을(렌즈 흐림 3배), 시험의 그림이나 재는 도구가 느리면 그것을(같은 답이 나오는지 옛것과 견준 뒤) 고칩니다.
- **CI의 E2E는 걸리는 시간으로 고르게 나눕니다**(`scripts/e2e-part.mjs`): Playwright의 `--shard`는 시험의 수로 나눠서 가장 긴 것이 가장 짧은 것의 1.5배였습니다. 스펙마다의 시간은 `apps/web/test-e2e/timings.json`이고, 새 스펙이 많아져 고르지 않으면 `node scripts/e2e-timings.mjs <CI 실행 번호>`로 다시 가져옵니다.
- E2E가 기다리는 것은 시간이 아니라 상태입니다: 바쁜지는 `notBusy(page)`(프레임마다 봄), 값은 `expect.poll`(20 ms부터), 알림의 Undo는 `undoSaid(page)`(독의 Undo와 헷갈리지 않음).
- 웹 E2E는 둘로 돕니다: `pnpm test:e2e:engine`(엔진 스펙 154개)과 `pnpm test:e2e:screens`(화면 119개: desktop·mobile·tablet 프로젝트). 화면만 바꿨으면 screens, 엔진·문서·도구만 바꿨으면 둘 다(화면도 엔진 위에 있음). turbo는 둘을 나누지 못하므로(둘 다 `@photo/web`) 고르는 것은 사람입니다.
- **웹 E2E는 테스트마다 trace를 녹화하지 않습니다**(2026-12-23, `trace: 'on-first-retry'`): 성공하는 테스트까지 녹화하느라 시간의 3분의 1이 들었습니다. 실패를 들여다볼 때는 그 테스트만 `--trace on`으로 다시 돌립니다. 엔진 스펙은 화면을 보지 않으므로 페이지 자신의 Google Fonts도 받지 않습니다(프로젝트 옵션 `pageFonts: false`). 엔진 스펙의 시간은 대부분 페이지를 여는 준비라서, 기계가 한가하면 `--workers`를 늘리는 것이 가장 빠릅니다(기본은 코어의 절반).
- **desktop E2E도 trace는 재시도만 녹화합니다**(2026-12-23). 화면이 없는 Linux(클라우드, CI)에서는 `xvfb-run -a`로 돌리면 시험이 스스로 창을 띄웁니다(2026-12-30, 전에는 변수를 손으로 주어야 해서 CI가 빠뜨림. 시험마다 5–7배 빨라짐): 숨긴 창은 거기서 초당 한 번쯤만 그려, Playwright가 클릭마다(두 프레임 동안 멈춰 있는지 봄) 2초를 기다립니다. 가상 화면이라 창이 떠도 보는 사람이 없습니다. Mac에서도 그런지는 재지 않았습니다.
- 잰 시간은 §5에 적고, 늘어나면 까닭을 봅니다(조용한 때 재기: 기계가 바쁘면 2–3배).

- **저절로 늘어나는 것은 `pnpm check:packages`가 막습니다**(`scripts/check-tidy.mjs`, 2026-12-31): 한 폴더에 바로 놓인 소스 60개, 밖에서 아무도 쓰지 않는 공개 이름(`--fix`가 거둠), `AGENTS.md`의 길이(200줄 25 KB).

## 5. 잰 것

| 날 | 무엇 | 시간 | 조건 |
| --- | --- | --- | --- |
| 2026-10-19 | 단위 시험 전부(`turbo run test --force`) | 32.6 s | load 50, 17 패키지 병렬 |
| 2026-10-19 | 웹 E2E(273, workers 4) | 2.5 min | 빌드 별도, load 50 안팎 |
| 2026-10-19 | desktop E2E(28) | 48 s | |
| 2026-10-19 | 단위 시험 전부, `^typecheck` 기다림 | 24 s | load 33–67, 캐시 끔 |
| 2026-10-19 | 단위 시험 전부, 기다리지 않음 | 13 s | load 45, 캐시 끔 |
| 2026-10-19 | `doc` 하나 바꾼 뒤 `pnpm test:affected`(11 패키지) | 4 s | load 45 |
| 2026-10-19 | 웹 E2E 빌드(Next, E2E 값) | 16 s 처음, 9 s `.next` 캐시 | load 40 |
| 2026-10-19 | `pnpm test:e2e:engine`(154, workers 4) | 58 s(빌드 포함 93 s) | load 30–55 |
| 2026-10-19 | `pnpm test:e2e:screens`(119, workers 4) | 1.6 min(빌드 포함 106 s) | load 55 |
| 2026-12-23 | `doc`의 시험(972), 파일마다 격리 → 나눠 씀 | 77 s → 32 s | 클라우드 CPU 4개, workers 2, 다른 시험과 함께 |
| 2026-12-23 | 엔진 스펙 71개, trace 모두 녹화 → 녹화 안 함 → 페이지 글꼴도 안 받음 | 90 s → 61 s → 54 s | 클라우드 CPU 4개, workers 2, 빌드 별도 |
| 2026-12-23 | 엔진 스펙 전부(620) | 6.5 min | 클라우드 CPU 4개, workers 4, 빌드 별도 |
| 2026-12-23 | desktop E2E(61), 숨긴 창 → 가상 화면에 띄운 창 | 17.6 min → 3.6 min | 클라우드 CPU 4개, workers 1(다른 시험과 함께) → 2, 빌드 별도 |

## 6. 바꾸는 순서

1. 이름 바꾸기(§1의 표, 패키지 하나에 커밋 하나): `engine-director` → `doc`, `director` → `director-mcp`, `director-http` → `director-mcp-http`, `director-providers` → `director-tools`, `claude-extension` → `director-mcp-claude`, `editor-assistant` → `editor-ai`, `ai-scene` → `ui-scene`.
2. `scripts/check-packages.mjs`와 그 시험, `pnpm verify`에. 아직 고치지 않은 것은 예외 목록에 두고 고치면 지움.
3. `test-locale`, `test-director`, `test-assets`; 웹 E2E는 `@photo/engine/testing`으로.
4. `test`의 `^typecheck`를 떼고 잼, `test:affected`.
5. 엔진 스펙을 Playwright 프로젝트 `engine`으로 나누고 잼(`test-engine` 패키지 대신, 위 §3).
