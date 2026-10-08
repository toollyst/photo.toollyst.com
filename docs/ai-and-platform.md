# 저장소 구조 · AI(MCP) · 플랫폼 계획

photo.toollyst.com을 video.toollyst.com(`../video.toollyst.com`)과 같은 구조로 옮기고, 그 위에 외부 에이전트(MCP)와 나중의 AI 패널을 얹는 계획입니다. 2026-10-01 사용자와 정했고, 같은 날 사용자가 시작하라고 해서 **실행 중입니다**("진행 기록" 참고). 이어서 할 때 이 문서를 먼저 읽고, 실행하면서 AGENTS.md에 규칙을 옮깁니다.

참고할 video 문서: `docs/architecture.md` §2 "플랫폼과 배포판", §6 "AI 어시스턴트", §12 "목표 구조"(이름 규칙, 창이 단위, 에디터 안의 슬라이스 점검), `docs/next-steps.md` "구조 정리"(S0–S9)와 A15–A19(외부 에이전트).

## 1. 정한 것 (2026-10-01 사용자 결정)

| 항목 | 결정 |
| --- | --- |
| 구조 | **video와 같은 구조로 전부 옮깁니다.** `apps/*`는 조립만 하고, 나가는 것은 모두 `packages/*`에 둡니다. 화면은 **창(패널)마다 패키지 하나**이고, 여러 패널이 함께 쓰는 것만 `editor`에 남깁니다(§3, §4). FSD는 패키지 안의 레이어로 씁니다. |
| 순서 | **구조 먼저, 그다음 AI.** 구조(S0–S4)는 끝났고, AI는 photo가 자기 속도로 만듭니다(2026-10-02: video를 기다리지 않음, 아래 "공용 코드"). |
| Vercel | 앱을 `apps/web`으로 옮기는 커밋을 배포하기 전에 알리면, **사용자가 대시보드에서 Root Directory를 `apps/web`으로 바꿉니다.** 다음 배포가 되는지 같이 확인합니다. |
| E2E | **일단 `apps/web`에 모읍니다**(지금 45개). 구조를 옮기는 동안 동작이 그대로인지 한 곳에서 확인합니다. 패키지는 Vitest 단위 테스트를 가집니다. 패키지별 화면 테스트는 나중입니다. |
| 공용 코드 | **video와 분리합니다**(2026-10-02 사용자 결정. 그 전 결정 "video가 원본, photo는 복사"는 photo가 video의 A18·A15·A16을 기다리게 해서 버림). `director`, `director-http`, `assistant`, `assistant-*`는 **photo의 패키지**입니다: 필요하면 video의 코드를 한 번 가져와 출발점으로 쓰되, 그 뒤로는 photo에서 고치고 맞춥니다. `pnpm shared:sync`는 만들지 않고, video의 변경을 따라가지 않습니다. 구조와 이름(패키지 계열, `editor-assistant`, `AgentHost`)은 지금처럼 비슷하게 두지만 맞출 의무는 없습니다. |
| AI 순서 | **외부의 Claude가 MCP로 photo를 부르는 것이 먼저입니다.** 먼저 맞출 클라이언트는 Claude Desktop과 Claude Code이고, 모델 비용은 그 사람의 Claude가 냅니다. 다른 MCP 클라이언트는 같은 구조로 나중에 확인합니다. **창 안의 AI 패널은 나중에** 더하고, 지금은 그것을 감안한 구조만 둡니다(§5). |
| 외부 연결 | **외부 MCP는 desktop 배포판에만 조합합니다.** 웹 배포판(브라우저만)에는 로컬 브리지 스크립트도 WebMCP도 없습니다. 외부 에이전트를 붙이려면 desktop 앱(`apps/desktop`, Electron)을 씁니다. |
| 연결과 승인 | desktop 앱의 Connections에서 "Add agent"를 누르면 토큰이 담긴 설정 한 줄이 복사되고, 에이전트에 붙여 넣습니다. 처음 부를 때 앱에서 범위(읽기 / 제안 / 바로 적용)를 고르고, 언제든 끊습니다(video A17). |
| desktop | **빌드를 앱에 싣고 자동 업데이트로 새 버전을 받습니다**(VS Code·Obsidian 방식: 서버가 없고 기기의 파일을 다루는 편집기라서). 광고·분석·SEO 페이지는 desktop에 조합하지 않습니다. **GitHub Releases + `electron-updater`, macOS 먼저**(Apple Developer ID로 서명·공증), Windows는 나중입니다(video A16). |
| AI 패널 | Pro는 **오른쪽 끝의 독립 패널**(Properties 오른쪽, 크기 조절, ⌘/Ctrl+I, 이 브라우저가 기억), 폰은 `mobile-nav`의 탭. 모델은 **나중에 BYOK 또는 우리가 제공하는 AI**: 어느 쪽이든 `AiPort` 구현 하나(`assistant-anthropic`, `assistant-toollyst`)이고 배포판이 조합합니다. 우리 AI는 프록시 서버가 필요해 대전제 2를 바꾸는 일이라 그때 정합니다. |
| 개인정보 | **AI만 opt-in이고 동의를 받습니다.** AI를 쓰지 않으면 "사진은 기기를 떠나지 않는다"는 약속은 그대로입니다. 외부 에이전트가 처음 붙을 때, AI 패널을 처음 열 때, 새 종류의 데이터(예: 렌더한 사진)를 처음 보낼 때 무엇이 어디로 가는지 안내하고 동의를 받습니다. 실행할 때 AGENTS.md "프로젝트 개요"에 이 예외를 한 줄 더합니다. 툴 페이지 FAQ("Are my photos uploaded?")는 툴의 동작이라 바꾸지 않습니다. |
| 시작 | 지금 진행 중인 Develop 작업(HANDOFF.md)을 커밋한 뒤, 사용자가 시작하라고 할 때 시작합니다. |

## 2. photo가 video와 다른 점

- **툴 카탈로그가 곧 MCP 도구입니다.** 모든 툴(`defineTool`), 수동 레이어(`layer:<kind>`), 프리셋이 `prop.*` 스키마로 정의되어 있어서, 스키마를 JSON Schema로 바꾸면 도구가 저절로 생깁니다(video A19가 같은 일을 `engine-tools`에 함).
- **Command 층이 없습니다.** 편집은 zustand 스토어 액션(`insertStep`, `updateStepValues`, `applySteps` …)이고 로직이 `change()` 안에 있습니다. 이 로직을 순수 함수(`engine-director`)로 빼는 일이 구조 정리(S4)와 AI(A1)에 함께 필요합니다.
- **Propose 모드의 부품이 거의 있습니다.** 고스트는 `renderSteps`(Samples, Quick 레시피 카드), Accept는 `applySteps`(Undo 한 번).
- **브라우저 창이 하나입니다.** 멀티 윈도우, SharedWorker, 프로젝트 디렉터리가 없어서 video의 `documents*`, `backend*`, `WindowManager`, `windows`·`files` provider는 가져오지 않습니다. 단위는 워크스페이스의 **창(패널)**입니다: Photos, Layers, Canvas, Tools, Properties, Quick, Samples.
- **모바일 우선입니다.** 패널은 폰의 `mobile-nav` 탭으로도 보여야 하므로, 패널 레지스트리가 데스크톱 배치와 폰 탭을 함께 정합니다.
- **테스트는 지금 E2E뿐입니다.** 패키지마다 Vitest 단위 테스트를 더합니다.

## 3. 목표 구조

이름 규칙은 video와 같습니다: `a-b`는 `a`에 의존하는 `a`의 구현 또는 확장이고, 계열은 표의 위에서 아래로만 의존합니다.

```text
apps/
  web/                    Next 라우트(app/), 폰트, 라우터 어댑터(Link, Image, Script). 조립만. Vercel Root Directory
  desktop/                Electron main·preload, 패키징, 자동 업데이트. 조립만
packages/
  engine                  렌더 엔진: 속성 스키마, 레이어, 렌더 워커 (지금 그대로)
  engine-tools            툴 신청서, 프리셋, 준비된 레이어 (지금 @photo/tools)
  engine-director         읽기·편집 순수 함수. 사람의 UI와 AI가 같이 씀 (스토어 로직을 옮김)
  director                MCP 기계                          ┐
  director-http           localhost MCP + 페어링 토큰        │ photo의 패키지 (video의 것을 출발점으로 쓸 수 있음)
  assistant, assistant-*  [나중] 에이전트 루프, AiPort 구현  ┘
  director-providers      document, render(나중에 assets) provider
  platform                인터페이스: Settings, FileSaver, PhotoLibrary, Clipboard, Resources, AgentHost …
  platform-web            브라우저 구현
  platform-desktop        Electron 구현 (preload 경유)
  platform-memory         테스트용 구현 (같은 계약 테스트)
  ui                      shadcn (지금 src/shared/ui/shadcn, CLI는 여기에 설치)
  ui-fields               필드·HelpTip·IconButton·ButtonGroup 등 프로젝트 없이 쓰는 컨트롤
  editor                  바탕: 셸(패널 레지스트리, 배치, 탭, 확장 자리), 사진 상태, 여러 패널이 함께 쓰는 기능
  editor-photos           Photos 창
  editor-layers           Layers 창
  editor-canvas           Canvas (무대, 핸들 표시, 캔버스 도구)
  editor-tools            Tools · Elements · Recipes 창
  editor-properties       Properties 창 (히스토그램 포함)
  editor-quick            Quick 보기
  editor-samples          Samples 탭
  editor-assistant        창의 Director 호스트, 제안 동의, Connections, [나중] AI 패널
  site                    SEO 페이지(Start 글, 도구 페이지, 도구 목록), 문구, seo.ts, sitemap·llms·robots·manifest 생성. next를 모름
  distribution-web        웹 조립: platform-web, 광고(AdSlot), 분석, PWA. AgentHost 없음
  distribution-desktop    데스크톱 조립: platform-desktop, AgentHost, 광고·분석·site 없음
  config                  공용 tsconfig
```

| 계열 | 패키지 | 의존 |
| --- | --- | --- |
| engine | `engine` | 없음 |
| | `engine-tools` | engine |
| | `engine-director` | engine, engine-tools |
| director | `director` | 없음(zod) |
| | `director-http` | director |
| | `director-providers` | director, engine-director, engine, engine-tools |
| assistant | `assistant`, `assistant-*` (나중) | director |
| platform | `platform` | 없음 |
| | `platform-web`, `platform-desktop`, `platform-memory` | platform |
| ui | `ui` | 없음 |
| | `ui-fields` | ui |
| editor | `editor` | engine*, platform, ui, ui-fields |
| | `editor-<창>` | editor (패널끼리는 import하지 않음) |
| | `editor-assistant` | editor, director, director-providers, [나중] assistant |
| site | `site` | editor(Start의 "도구 열기"가 쓰는 공개 API만), engine-tools, ui |
| distribution | `distribution-web`, `distribution-desktop` | 위 전부, 그 배포판의 구현 |
| apps | `apps/web` | distribution-web, site, next |
| | `apps/desktop` | distribution-desktop, director-http, electron |

규칙(실행할 때 AGENTS.md로 옮김):

- **패키지 안은 FSD입니다**(video의 `editor`, `site`와 같음). 레이어 방향과 같은 레이어 금지는 Biome이 패키지마다 검사합니다. 패키지는 `index.ts`로만 노출하고, 패키지 사이 경계도 Biome `noRestrictedImports`로 검사합니다.
- **패널끼리는 서로 모릅니다.** 패널은 셸의 레지스트리에 `definePanel({ id, title, icon, component, mobileTab, commands, shortcuts })`로 등록하고, 셸이 배치·탭·⌘K·단축키 목록을 레지스트리에서 만듭니다. 새 패널은 패키지 하나와 등록 한 줄입니다.
- **확장 자리**: 광고 슬롯(웹만), 제안 바, Connections, 나중의 AI 패널은 셸의 자리에 배포판이나 `editor-assistant`가 꽂습니다. 그래서 `editor`는 광고도 `assistant`도 import하지 않습니다.
- **에디터는 라우터와 플랫폼을 모릅니다.** `editor*`는 `next/*`, 구현 패키지(`platform-web`, `platform-desktop`), 브라우저 전역(`localStorage`, OPFS, `<a download>`, `navigator.clipboard` …)을 쓰지 않고, 호스트(`registerHost`: Link, 이동, 이미지)와 플랫폼(`registerPlatform`)에서 받습니다.
- **조립 지점은 배포판 하나**입니다. 구현을 바꾸는 일이 쓰는 쪽 코드를 고치는 일이 되면 경계가 잘못된 것입니다.
- 테스트는 `src/` 밖에 둡니다: `test/`(src와 같은 경로, Vitest), 다른 패키지의 테스트가 쓰는 코드는 `testing/`(하위 경로로 노출). E2E는 `apps/web/test-e2e`(§1).
- 정적 렌더링(`○ Static`), Vercel 대전제, 폰트·에셋 CDN 규칙은 그대로입니다. 구조를 바꿔도 `apps/web`의 빌드 결과가 같은 라우트를 정적으로 만들어야 합니다.

## 4. 패널 패키지 분리안 (1차 점검)

2026-10-01에 import 그래프로 슬라이스마다 어느 패널이 쓰는지 봤습니다(직접 import 기준, `pages/workspace`와 `command-palette`처럼 모든 것을 묶는 곳은 뺌). **video처럼 두 번 점검한 뒤에 옮깁니다.** 줄 수는 어림입니다.

| 슬라이스 | 줄 | 쓰는 곳 | 옮길 곳 |
| --- | --- | --- | --- |
| `widgets/photos-panel` | 202 | Photos | `editor-photos` |
| `widgets/steps-panel` | 615 | Layers | `editor-layers` |
| `widgets/photo-canvas`, `features/canvas-tools` | 908, 537 | Canvas | `editor-canvas` |
| `widgets/tools-panel`, `features/starred` | 397, 164 | Tools(⌘K) | `editor-tools` (⌘K는 레지스트리로) |
| `widgets/settings-panel`, `features/histogram` | 649, 146 | Properties | `editor-properties` |
| `widgets/quick-view` | 1,354 | Quick | `editor-quick` |
| `features/samples` | 1,148 | Samples, Start, Quick | `editor-samples` (Start·Quick은 공개 API로) |
| `pages/workspace`, `widgets/app-header`, `editor-tabs`, `status-bar`, `mobile-nav` | — | 셸 | `editor` (셸) |
| `widgets/command-palette`, `features/command-palette`, `shortcuts-help` | 645 | 셸 | `editor` (레지스트리에서 항목을 받음) |
| `features/workspace-layout`, `app-view`, `theme-toggle`, `guided-tour`, `send-feedback`, `undo-redo` | 1,078 | 셸 | `editor` |
| `entities/photo` | 2,380 | 전부 | 로직은 `engine-director`, 상태와 커밋·알림은 `editor` |
| `features/open-photo`, `edit-steps`, `add-layer`, `presets`, `download-image`, `photo-history` | 3,536 | 여러 패널 | `editor` |
| `features/canvas-handles`, `compare-view` | 2,304 | Canvas, Quick, Properties | `editor` (무대와 핸들 바탕) |
| `features/step-form` | 1,719 | Quick, Properties | 컨트롤은 `ui-fields`, 사진 상태를 쓰는 폼은 `editor` |
| `pages/home`, `tool`, `tools-index`, `not-found`, `widgets/tool-directory`, `src/app/seo` | 3,800+ | 사이트 | `site` |
| `shared/ui` | 8,174 | 전부 | shadcn은 `ui`, 컨트롤은 `ui-fields`, 광고 슬롯은 `distribution-web`, 나머지는 `editor` |
| `shared/config` | 70 | 여기저기 | 광고·분석은 `distribution-web`, 사이트 설정은 `site`, CDN 주소는 `editor`(호스트가 줌) |
| `shared/lib` | 958 | 여기저기 | 쓰는 곳을 따라 나눔 |
| `src/app/analytics` | — | 웹 | `distribution-web` |

**옮기기 전에 할 정리**(동작은 바꾸지 않음, video S1b와 같은 성격):

1. **패널 레지스트리와 셸**: `pages/workspace`가 모든 패널을 직접 엮는 것을 `definePanel` 레지스트리로 바꿉니다. 데스크톱 배치와 폰 탭, 확장 자리(광고, 제안 바, 나중의 AI 패널)를 셸이 정합니다.
2. **⌘K와 단축키를 레지스트리로**: 명령 팔레트와 `shortcuts-help`가 모든 기능을 import하는 대신, 패널과 기능이 명령·단축키를 등록합니다.
3. **편집 로직을 `engine-director`로**: 스토어의 `change()` 안 로직과 UI에 흩어진 단계 편집을 `(photos, input) → Edit { label, 바뀐 사진들, changed, result }` 순수 함수로 옮깁니다. 스토어는 커밋하고 알리는 얇은 층이 됩니다. 모델 파일이 토스트를 직접 부르지 않게 합니다(AI가 같은 함수를 다시 쓸 수 있게). Vitest 단위 테스트를 같이 둡니다.
4. **한 슬라이스 = 한 목적**: 두 가지 일을 하는 슬라이스는 나눕니다. `shared/ui`·`shared/config`·`shared/lib`은 쓰는 곳을 따라 나눕니다.

## 5. AI 구조: 외부 MCP 먼저, AI 패널은 나중에 끼움

```text
외부 Claude (Desktop, Code)              [나중] AI 패널 (창 안)
   │ MCP Streamable HTTP                     │ 같은 페이지 (MCP 메시지 그대로)
   │ localhost + 페어링 토큰                  │
   ▼                                         │
apps/desktop main ── director-http           │
   │ IPC (preload의 좁은 agentHost)           │
   ▼                                         ▼
editor-assistant: 창의 Director (DirectorServer, director) ── 창마다 하나
 ├ connect(credential) → Caller { kind: external | assistant, scopes(Ask/Propose/Auto) }
 └ providers (director-providers)
     document  읽기, 편집 → engine-director (순수 함수)
     render    render_photo → 렌더 워커 (Deps)
     assets    [나중] 첨부 → 새 사진, .cube → LUT
        │ 편집은 늘 제안으로
        ▼
editor의 proposal → 고스트(renderSteps) → Accept = applySteps (Undo 한 번)

[나중] AI 패널 = assistant (에이전트 루프, 대화)
                   └ AiPort ── assistant-anthropic (BYOK) | assistant-toollyst (우리 AI)
```

- **조합**: 웹 배포판은 `AgentHost`를 등록하지 않아서 외부 MCP도 Connections 화면도 없습니다. desktop 배포판은 preload의 `agentHost`를 `AgentHost`로 등록합니다. 나중의 AI 패널은 배포판이 고른 `AiPort`를 등록하고, 없으면 패널이 나오지 않습니다.
- **도구**: 툴마다 `prop.*` 스키마를 JSON Schema로 바꾼 입력(`propsJsonSchema`, 아래 표), 모든 필드에 설명(label + hint), `visible` 조건은 설명에 말로. strict로 보낼 수 있는 모양(선택 필드 대신 nullable, 맵 없음). 입력 검사는 엔진의 값 검사가 하고 Director의 Zod와는 변환 함수로 잇습니다.

  | prop | JSON Schema |
  | --- | --- |
  | `number` | `number`, min/max, unit을 설명에 |
  | `boolean` | `boolean` |
  | `select` | `enum`(값), 라벨을 설명에. `custom`이면 같은 타입도 받음 |
  | `color` | `string` `#rrggbb`(`alpha`면 `transparent`도) |
  | `text` | `string` |
  | `rect` / `transform` / `line` | 0–1 단위의 객체(`x, y, width, height`, `rotation`, `x1…y2`) |
  | `curve` | 채널별 0–1 점 목록 |
  | `photos` | 열린 사진 id 목록(`max`) |
  | `strokes`, `lut` | AI 도구에서 뺌. 브러시는 사람이 칠하고, LUT는 나중에 첨부한 `.cube`로 받음 |

- **document provider**: 읽기(열린 사진, 레이어·판·그룹·숨김·잠금, 툴 카탈로그와 knobs, 레시피, 지금 선택)와 쓰기(`add_tool`, `set_values`, `add_layer`, `add_ready_made`, `apply_recipe`, 숨기기·지우기·옮기기, `group_into_board`). 결과에 늘 사진·단계 id를 담습니다.
- **render provider**: `render_photo(photoId, longestSide?)`가 워커의 최신 결과를 WebP로 돌려줍니다(긴 변 기본 1024px, 최대값은 provider 옵션). `heavy` 레이어(누끼 모델)는 실행 전에 알립니다.

**AI 패널을 위해 지금 지키는 것**

1. Director는 누가 부르는지 모릅니다. 외부 에이전트와 AI 패널 모두 `connect(credential) → Caller`로 붙고, 다른 것은 `kind`뿐입니다.
2. 제안·Accept·Undo는 `editor`의 상태와 제안 바에 있고 Connections 화면에 있지 않습니다. AI 패널의 제안 카드가 같은 상태를 씁니다.
3. 동의는 "어느 Caller가 무엇을 내보내는가" 단위로 기록하고, 동의 화면 하나를 같이 씁니다.
4. 도구 설명은 특정 모델이나 공급자를 가정하지 않습니다.
5. 로컬 사용자(Principal)와 호출 기록은 A1부터 둡니다. 대화 저장, `AiPort`, `SecretStore`는 지금 만들지 않습니다(스텁 없음).
6. 테스트 빌드에 페이지 안의 MCP 클라이언트(`__photoE2E.callTool`)를 둡니다. 나중의 대본 `AiPort`도 같은 자리에 붙습니다.
7. 할 수 없는 것: claude.ai 웹·ChatGPT 웹의 원격 커넥터는 공개 HTTPS MCP 서버가 필요해서 붙지 않습니다. 필요해지면 대전제 2를 바꾸는 일이라 먼저 상의합니다.

## 6. 단계

한 줄 = 커밋 하나. 단계마다 `pnpm verify`(lint → typecheck → test → build, 라우트가 `○ Static` 그대로인지)를 통과하고, 화면을 건드린 단계는 E2E(`--repeat-each=3`)도 통과합니다. 구조를 옮기는 단계(S1–S4)는 **동작을 바꾸지 않습니다**: 기존 E2E가 그대로 통과해야 합니다.

| 단계 | 하는 일 | 기다리는 것 |
| --- | --- | --- |
| **S0 준비** | 진행 중인 Develop 작업 커밋, HANDOFF.md 정리 | — |
| **S1 도구** | Turborepo(`build`, `typecheck`, `test`, `test:e2e`), Vitest, `pnpm verify`, `test/` 규칙, `tools` → `engine-tools`, `packages/config`, Biome의 패키지 경계 | — |
| **S2 앱은 조립만** | `apps/web`(라우트, 폰트, 라우터 어댑터)으로 옮기고 `ui`, `site`, `editor`(지금의 `src` 통째로, 안은 FSD), `distribution-web`(광고, 분석, 조립)으로 나눔. E2E는 `apps/web/test-e2e`. **배포 전에 사용자가 Vercel Root Directory를 바꿈** | — |
| **S3 플랫폼** | `platform`·`platform-web`·`platform-memory`(계약 테스트). 직접 호출을 인터페이스로 바꿈: `localStorage` 13곳 → `Settings`(boot script가 첫 페인트 전에 읽는 값은 웹 구현이 그대로), OPFS → `PhotoLibrary`, 다운로드·공유 → `FileSaver`, 클립보드 → `Clipboard`, CDN 주소 → `Resources`. 그다음 Biome이 `editor*`에서 브라우저 전역을 막음 | — |
| **S4 패널마다 패키지** | 2차 점검 → §4의 정리 1–4(레지스트리, ⌘K, `engine-director`, 슬라이스 나누기) → `ui-fields` → 패널 하나에 커밋 하나(`editor-photos`, `-layers`, `-canvas`, `-tools`, `-properties`, `-quick`, `-samples`) | — |
| **A1 AI 기반** | `propsJsonSchema`, `director`(photo의 패키지), `director-providers`(document, render), `editor-assistant`(창의 Director, 로컬 Principal, 호출 기록), 제안 상태와 제안 바(`editor`), 테스트 빌드의 MCP 클라이언트. 웹에서는 페이지 안에서만 돌고 밖에 내놓지 않음 | — |
| **A2 외부 MCP + desktop** | `director-http`, `platform-desktop`, `distribution-desktop`(AgentHost), `apps/desktop`(빌드를 싣고 사용자 프로토콜로 서빙, preload의 `agentHost`, `electron-updater`, macOS 서명·공증), Connections와 동의, Playwright의 Electron E2E. Claude Desktop과 Claude Code로 직접 확인 | A1 |
| **W PWA** | 지금 있는 manifest에 `file_handlers`(OS에서 이미지를 바로 엶, **됨** 2026-10-02), 오프라인 캐시(서비스 워커: 사용자 결정 기다림) | — |
| **나중** | AI 패널(`assistant`, `AiPort` 구현, BYOK면 `SecretStore`, `editor-assistant`의 패널, 폰 탭), Quick의 자연어 레시피, assets provider, Windows 배포 | 사용자 결정 |

순서: A1 → A2. video의 일정과 묶여 있지 않습니다(2026-10-02). video의 `docs/next-steps.md` A15–A19에는 아직 "photo가 A18을 기다린다"고 적혀 있으니, 그쪽을 볼 때 이 문서가 맞는 것으로 봅니다.

## 진행 기록 (2026-10-01)

끝나서 커밋한 것(각각 lint·typecheck·build 통과, 정적 출력·CSS·크롤러 파일이 기준과 같음, E2E 241개 통과):

- S1 `b8bbda0` 패키지 소스를 `src/`로, `tools` → `engine-tools` · `6932add` 패키지마다 typecheck·Vitest(`packages/config`)
- S2 `db089db` 앱 → `apps/web`, Turborepo · `3c61535` `@photo/ui`(shadcn) · `388aabe` `@photo/editor`(호스트 Link·Image, `ads` prop, `/workspace`·`/config`·`/host` 진입점) · `8a6a3dc` `@photo/site` · `2c0d16e` `@photo/distribution-web`(광고·분석·Provider, `startWebDistribution`)
- **Vercel: `db089db` 이후를 배포하기 전에 Root Directory를 `apps/web`으로 바꿔야 합니다(사용자가 직접).**

- S3 플랫폼: `packages/platform`(`Settings`, `FileStore`, `FileSaver`, `Clipboard`, `Platform`, `./contract`의 계약 테스트), `platform-memory`(계약 통과), `platform-web`(localStorage, OPFS, 다운로드·공유, 클립보드). 에디터는 `src/shared/platform`(`registerPlatform`, `settings()`, `files()`, `saver()`, `clipboard()`, 진입점 `@photo/editor/platform`)만 쓰고, `startWebDistribution`이 `registerPlatform(createWebPlatform())`을 부릅니다. Biome이 에디터에서 브라우저 전역과 구현 패키지를 막습니다(`noRestrictedGlobals`, `packages/config/biome/editor-platform.grit`).
  - 계획과 다른 이름: `PhotoLibrary` 대신 `FileStore`(경로로 읽고 쓰는 파일 저장소, 사진 기록의 배치는 에디터의 `photo-history`가 정함).
  - **`Resources`(CDN 주소)는 A2로 미룸.** 웹에서는 CDN 주소가 상수이고(`packages/editor/src/shared/config/cdn.ts`, 엔진 레이어 폴더), 워커 안의 엔진도 같은 값을 받아야 해서, desktop이 모델·디코더를 앱에 실을지 정할 때 인터페이스를 만듭니다.

**S4 끝**(패널 레지스트리 → ⌘K·단축키 레지스트리 → `engine-director` → 슬라이스 나누기 → `ui-fields` → 패널마다 패키지). **다음은 A1**(video를 기다리지 않음, 2026-10-02).

**A1 진행 중**(2026-10-02, video와 분리해 photo가 직접 만듦):

- `packages/director`(`@photo/director`): MCP 기계. video의 것을 한 번 가져와 photo에 맞춤(scope는 `read`·`render`·`propose`·`write`, `_meta` 키는 `photo/…`, 창 하나, 로컬 Principal). 단위 테스트 18개.
- `packages/director-providers`: `schema.ts`(속성 스키마 → Zod → JSON Schema: 계획의 `propsJsonSchema`. `strokes`·`lut`는 뺌, 모든 필드에 설명, 선택 대신 nullable), document provider(읽기 `list_photos`·`get_photo`·`list_tools`·`get_tool`·`list_recipes`, 쓰기 `add_tool`·`add_layer`·`add_ready_made`·`apply_recipe`·`set_values`·`set_hidden`·`remove`·`move`·`group_into_layer`: 모두 `engine-director`의 편집을 만들어 창에 넘김), render provider(`render_photo`). 창이 채우는 `Deps`와 테스트용 메모리 창(`/testing`). 단위 테스트 125개(카탈로그의 모든 툴 스키마 포함).
- 제안 상태와 제안 바(`packages/editor/src/features/proposal`): 사진마다 초안 하나(문서에 편집을 적용한 것), 제안 바(Accept = 편집 하나·Undo 한 번, Discard, 눈 버튼을 누르고 있으면 지금 사진), 미리보기(초안을 `renderDocument`로 따로 렌더해 무대 위에 얹음. Pro와 Quick 둘 다 셸이 그림), 사람이 그 사진을 고치면 제안을 버림.
- `packages/editor-assistant`: 창의 Director(`windowDirector()`: provider를 스토어·제안 상태·렌더 워커에 묶음), 로컬 Principal, 페이지 안 자격(`pageCredential`), 호출 기록(`useCallLog`), 테스트 빌드의 MCP 클라이언트(`window.__photoE2E.callTool`). `write` scope의 Caller는 바로 커밋하고 사진을 있는 그대로 읽음. 그 밖의 Caller는 제안하고 초안을 읽음.
- 일반 웹 빌드는 Director를 싣지 않음: `NEXT_PUBLIC_E2E=true`(`pnpm test:e2e`)일 때만 `distribution-web`이 동적 import. JS 합계는 구조 정리 전 기준보다 작음(1.667 MB < 1.687 MB).
- E2E `apps/web/test-e2e/agent.spec.ts`·`agent.mobile.spec.ts`: 제안 → 미리보기 → Accept → Undo 한 번, Discard, 손으로 고치면 제안 버림, Auto, Ask 거절과 호출 기록, `render_photo`, Quick, 폰.
- **A1에서 남긴 것**: 미리보기는 셸이 무대 전체 위에 얹는 그림(패널 안의 캔버스에 겹쳐 그리는 고스트는 아님). `visible` 조건은 스키마 설명에 아직 없음(조건이 함수라 말로 옮길 원문이 없음: 필요한 필드에 `hint`로 적음). 동의 화면과 Connections는 외부 연결이 생기는 A2에서.

**A2 진행 중**(2026-10-02, 서명 없이 로컬 연결까지 먼저):

- `packages/director-http`: localhost MCP Streamable HTTP(`initialize`가 세션 `Mcp-Session-Id`를 열고, 요청마다 JSON으로 답함, GET 405, DELETE로 끝냄, 끊긴 요청은 취소). 모든 요청에 짝지은 에이전트의 bearer 토큰(매번 확인: 짝을 지우면 다음 메시지가 401), Origin·Host 검사(웹 페이지와 DNS rebinding 막음). 짝짓기(`createPairings`: 토큰은 해시만, 에이전트마다 모드). `./testing`의 `connectHttp`는 Claude Code가 붙는 것과 같은 HTTP 클라이언트. 단위 테스트 10개.
- `platform`의 `AgentHost`(+ 계약, 메모리 구현), `packages/platform-desktop`(preload 다리 위의 구현, `./main`은 데이터 폴더 파일: FileStore 계약 통과, 폴더 밖 경로 거부).
- `editor-assistant`: `startAgents()`(AgentHost의 세션을 창의 Director로; Caller의 scope는 지금 모드를 읽어 바꾸면 다음 호출부터), Connections(`connectionsPanel`: 패널 정의의 새 `overlay`로 그리는 대화상자, ⌘K).
- `packages/distribution-desktop`, `apps/desktop`(Electron 44, `app://photo/`로 정적 빌드 서빙, sandbox·contextIsolation, 텍스트 편집만 있는 메뉴(⌘Z·⌘R 등은 페이지로), 한 인스턴스, `electron-updater`(패키지된 앱에서만, GitHub Releases: 소스 저장소가 비공개라 공개 저장소 `toollyst/photo-desktop`), `electron-builder`(macOS universal dmg·zip, 아이콘 `build/icon.svg`). 포트 17468 고정(이미 쓰이면 Connections에 이유가 나옴).
- 에디터의 화면 글이 "this browser"를 직접 쓰지 않음: 호스트의 `words`(`hostWords()`), desktop은 "this app".
- Electron E2E `apps/desktop/test-e2e/agents.spec.ts`: 짝짓기 → HTTP로 붙기 → 제안 → Accept, `render_photo`, 모드 바꾸기·지우기(401), 다시 켜도 짝과 기록이 남음, 웹 페이지 Origin 403, 포트가 쓰일 때.
- **계획과 다른 것**: 모드는 "처음 부를 때"가 아니라 **짝지을 때** 고릅니다. 처음 부를 때 묻으면 에이전트의 연결 시간 제한(Claude Code 약 30초) 안에 사람이 답해야 해서입니다. 짝짓기 화면에서 무엇이 어디로 가는지 먼저 보여 주는 것이 동의입니다.
- 이어서(2026-10-02): CSP(실제 네트워크로 HEIC·배경 지우기·샘플 확인), `mailto:`를 메일 앱으로, 헤더의 Connections 버튼(에이전트가 붙어 있으면 점), 시스템이 넘긴 파일 열기(`platform`의 `OpenedFiles`: desktop은 File › Open·Finder·Dock·실행 인자와 `fileAssociations`, 웹은 W 단계의 `file_handlers`·`launchQueue`).
- **desktop은 Pro만, 웹은 Quick과 Pro**(2026-10-02 사용자 결정). 웹은 `/desktop` 페이지와 Start·헤더·⌘K에서 Mac 앱을 권함("더 하려면 앱을 받으세요"). 다운로드는 첫 릴리스 전까지 "Coming soon".
- 실제 Claude Code(`claude -p --mcp-config`)로 붙여 제안까지 확인함. Claude Desktop(`mcp-remote`)은 아직.
- **Claude Desktop 확장**(2026-10-08 사용자 결정: `npx mcp-remote` 설정 대신 .mcpb): `packages/claude-extension`(MCPB manifest_version 0.3, 의존성 없는 stdio↔HTTP 다리, Vitest 8개: 세션 다시 열기, 앱 재시작, 앱 없이 시작 → `tools/list_changed`, 401, event-stream, 실제 .mcpb를 `unzip`하고 `node`로 돌리기). Connections의 Install in Claude Desktop(`AgentHost.installClaudeExtension`, main이 파일을 만들어 `shell.openPath`), 예전 설정은 Manual setup. `initialize`의 `instructions`를 사용 요령으로(`DIRECTOR_INSTRUCTIONS`). desktop E2E `claude-extension.spec.ts`(설치 → 파일 풀기 → stdio로 initialize·tools/list·list_photos → Remove하면 파일 지움). 실제 Claude.app에 설치는 아직 안 해 봄.
- **남은 것**: macOS 서명·공증(Apple Developer ID 필요, 없으면 자동 업데이트도 안 됨), 첫 릴리스, Claude.app에 확장 설치해 확인, Windows.

- 2차 점검: import 그래프가 §4의 표와 같음(달라진 것 없음).
- 정리 1 패널 레지스트리: `packages/editor/src/shared/panels`(`definePanel`, `registerPanels`, `Place`, `windowPanels`, `mobileTabs`), 창마다 `panel.ts`, 등록은 `src/app/panels.ts`, 진입점 `@photo/editor/workspace`는 `src/app/workspace.tsx`(클라이언트 그래프에서 등록한 뒤 셸을 그림). 셸(`pages/workspace`의 `WorkspaceShell`)은 창을 import하지 않음. 패널 사이 콜백 prop은 `features/workspace-layout`의 `showCanvas`·`showTools`·`showNewStep`으로 바꿈. `stepHandles`·`freeWhereItWas`는 `entities/photo`로 옮김. 저장된 레이아웃의 `panes`는 "false일 때만 숨김"(새 패널은 저장값 없이 보임).
- 정리 2 ⌘K·단축키 레지스트리: 패널 정의에 `commands`(Tools 창의 Starred·Tools·Elements·Ready-made·Recipes 그룹은 `widgets/tools-panel/ui/tools-commands.tsx`), `shortcuts`(Canvas tools, Layers, Quick), `boot`(Starred boot script). 명령 팔레트와 단축키 목록은 셸의 것만 직접 가짐. 화면과 순서는 그대로.
- 정리 3 `engine-director`: `packages/engine-director`(문서 타입 `PhotoDocument`·`Step`·`StepGroup`·`Selection`, 읽기, `Edit`와 `settle`, 편집 23개와 `addLayer`, 워커 작업 `jobsOf`, Vitest 22개). 스토어(`entities/photo/model/store.ts` 1520 → 약 750줄)는 `edit()`으로 커밋만 함. `features/add-layer`의 규칙도 옮김. 토스트를 부르는 UI 쪽 동작(`features/presets/lib/apply.ts`, `edit-steps`의 `copyStepsToAll` 등)은 그대로 UI에 있고 편집은 스토어를 거쳐 같은 함수를 씀. Quick 레시피의 규칙(`features/presets/lib/quick.ts`)은 아직 기능 안에 있음: A1에서 `apply_recipe`를 만들 때 필요한 만큼 옮김.
- 정리 4 슬라이스 나누기와 `ui-fields`: 한 곳만 쓰던 `shared` 파일을 그 슬라이스로(`exif` → settings-panel, `zip` → download-image, `splitter` → pages/workspace, 안 쓰는 `use-mobile` 삭제). Samples를 상태(`features/samples`: 열림 상태, `uses.ts`)와 갤러리 패널(`widgets/samples-gallery`)로 나눔. `packages/ui-fields`(`IconButton`, `HelpTip`, `NumberInput`): `@photo/ui`만 의존. 엔진 스키마에 묶인 컨트롤(`PropControl` 등)은 에디터의 `features/step-form`에 남김(Quick과 Properties가 같이 씀).
- 패널 패키지 준비: 에디터의 공개 API를 `packages/editor/src/index.ts` 하나로 정함(패널이 쓰는 이름 약 140개). 패널 등록과 `Workspace`(셸 + 광고)를 `packages/distribution-web/src/workspace.tsx`로 옮기고 에디터의 `src/app`과 `/workspace` 진입점을 없앰. 패널 패키지용 Biome 규칙(`packages/editor-*/**`: 다른 패널, 라우터, 구현 패키지, 브라우저 전역 금지).
- 패널마다 패키지(커밋 하나씩): `editor-photos` `5e956be`, `editor-layers` `90c375c`, `editor-tools`(+ starred) `48dd4cf`, `editor-properties`(+ histogram) `0ee3f1d`, `editor-samples` `ecb9bf9`, `editor-canvas`(+ canvas-tools) `5b6cba7`, `editor-quick` `1a65571`. 안은 FSD 경로 그대로(`src/widgets/<창>`), 바깥으로 나가는 import는 `@photo/editor`(공개 API)·`/host`·`/platform`으로. 옮기는 스크립트는 세션 스크래치에 있었고 저장소에는 두지 않음(다시 필요하면 `git show 5e956be`의 모양대로).
- FSD 레이어 방향을 Biome으로 검사(에디터, 패널 패키지, 사이트의 `src/<레이어>/**`마다 블록 하나: 아래로만, 같은 레이어 금지). 위반은 없었음.

## 7. 아직 정하지 않은 것

- ~~툴마다 MCP 도구 하나인가, `add_tool` 하나 + 툴 스키마 조회인가~~ → **`add_tool` 하나 + `get_tool`로 조회**(2026-10-02). 모든 툴과 수동 레이어의 폼을 JSON Schema로 내면 합계 205 KB(107개)라 `tools/list`에 다 싣지 않습니다. 도구 15개의 목록은 16 KB 미만이고, `values`는 필드별 맵이라 그 세 도구(`add_tool`, `add_layer`, `set_values`)만 strict가 아닙니다(값은 툴의 Zod로 검사하고 맞지 않는 필드를 말해 줌).
- 패널 패키지의 최종 분리(S4의 2차 점검 뒤. 사용자에게 보이는 동작이 갈리면 묻습니다).
- Quick의 자연어 입력 자리. 화면을 만들 때 사용자에게 보여 주고 정합니다.
- AI 패널의 모델: BYOK, 우리 AI, 또는 둘 다. 우리 AI면 프록시 서버와 무료 한도(대전제 2를 바꾸는 일).
- Windows 배포와 서명을 언제 할지.
