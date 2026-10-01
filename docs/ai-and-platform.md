# AI · MCP · 플랫폼 계획

video.toollyst.com(`../video.toollyst.com`)에서 만든 AI 어시스턴트(MCP Director), 플랫폼 인터페이스, 배포판 구성을 photo에 가져오는 계획입니다. 2026-10-01 사용자와 정했습니다. **아직 실행하지 않습니다**(사용자 결정). 시작할 때 이 문서를 먼저 읽고, 실행하면서 AGENTS.md에 규칙을 옮깁니다.

참고할 video 문서: `docs/architecture.md` §2 "플랫폼과 배포판", §6 "AI 어시스턴트"(설계와 구현 기록 A1–A13), §12 "목표 구조", `docs/next-steps.md` A15(브리지).

## 1. 정한 것 (2026-10-01 사용자 결정)

| 항목 | 결정 |
| --- | --- |
| 개인정보 | **AI만 opt-in이고 동의를 받습니다.** AI를 쓰지 않으면 "사진은 기기를 떠나지 않는다"는 약속은 그대로입니다. 외부 에이전트가 처음 붙을 때와 AI 패널을 처음 열 때, 그리고 새 종류의 데이터(예: 렌더한 사진)를 처음 보낼 때 무엇이 어디로 가는지 안내하고 동의를 받습니다(video의 동의 버전과 같은 방식). 실행할 때 AGENTS.md "프로젝트 개요"의 "사용자의 사진을 서버로 업로드하지 않습니다"에 이 예외를 한 줄 더합니다. 툴 페이지 FAQ("Are my photos uploaded?")는 툴의 동작이라 바꾸지 않습니다. |
| 코드 가져오기 | **복사한 뒤 이름만 바꿉니다.** video의 `director`, `assistant`, `assistant-anthropic`을 `@photo/director`, `@photo/assistant`, `@photo/assistant-anthropic`로 옮기고 `video/…` 메타 키와 `video://` URI를 `photo/…`, `photo://`로 바꿉니다. 파일 구성은 video와 같게 둡니다. 나중에 공용 패키지로 뺄 때 기계적으로 옮길 수 있게 하려는 것입니다. 한쪽에서 고친 버그는 다른 쪽에도 반영합니다. |
| 모델 비용과 순서 | **먼저 외부의 Claude·GPT가 MCP로 photo를 부르게 합니다.** 모델 비용은 그 사람이 쓰는 에이전트(자기 구독, 자기 키)가 냅니다. 우리 모델 호출(창 안의 어시스턴트)은 **같은 Director에 붙는 또 하나의 MCP 클라이언트**로 나중에 더합니다. 그래서 도구, scope, 동의, 제안·Undo는 외부 에이전트와 우리 모델이 똑같이 씁니다. 우리 모델을 누가 내는지(BYOK, 우리 프록시와 무료 한도)는 그 단계에서 정합니다. |
| 외부 연결 | **넷 다 합니다**: WebMCP, 로컬 브리지, PWA, Electron 데스크톱. 순서는 아래 §4. |
| 시작 시점 | **정리만 하고 실행은 나중입니다.** 지금 진행 중인 Develop 작업(HANDOFF.md)을 커밋한 뒤, 사용자가 시작하라고 할 때 시작합니다. |

## 2. photo가 video와 다른 점

- **툴 카탈로그가 곧 MCP 도구입니다.** video는 디렉터 API 33개를 손으로 썼습니다. photo는 모든 툴(`defineTool`)과 수동 레이어(`layer:<kind>`), 프리셋이 이미 `prop.*` 스키마로 정의되어 있으므로, 스키마를 JSON Schema로 바꾸면 도구가 저절로 생깁니다. 툴을 하나 추가하면 AI 도구도 하나 늘어납니다. AI 때문에 툴마다 따로 코드를 쓰지 않습니다.
- **Command 층이 없습니다.** 편집은 zustand 스토어 액션(`insertStep`, `updateStepValues`, `applySteps` …)이고, 로직이 `change()` 안에 있습니다. 초안(draft)에 시험 적용하려면 이 로직을 순수 함수로 빼야 합니다(§3 P0).
- **Propose 모드에 필요한 부품이 거의 있습니다.** 고스트 프리뷰는 `renderSteps`(Samples, Quick 레시피 카드)로, Accept는 `applySteps`(Undo 한 번)로 합니다.
- **창이 하나입니다.** SharedWorker, 멀티 윈도우, 프로젝트 디렉터리가 없으므로 video의 `windows`·`files` provider와 `WindowManager`, `documents`는 가져오지 않습니다.
- **모바일 우선입니다.** video의 AI 패널은 데스크톱 전용이지만, photo는 Pro의 오른쪽 패널과 함께 모바일 하단 탭에서도 동작해야 합니다.
- **테스트는 지금 E2E(Playwright)뿐입니다.** 새 패키지는 video처럼 Vitest 단위 테스트를 함께 둡니다(에이전트 루프는 대본 모델로 Node에서 시험).

## 3. 단계

각 단계는 따로 커밋하고, 끝날 때마다 `pnpm lint`, `pnpm build`(라우트가 `○ Static` 그대로인지), `pnpm test:e2e`를 통과합니다.

### P0. 기반: 도구가 되는 엔진

1. **JSON Schema 변환**: `@photo/engine`에 `propsJsonSchema(schema, values?)`. 모든 필드에 설명(label + hint)을 답니다. `visible`로 숨는 필드는 설명에 조건을 말로 적습니다.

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
   | `strokes`, `lut` | AI 도구에서 뺍니다. 브러시는 사람이 칠하고, LUT는 첨부한 `.cube`를 가져오는 도구로 따로 받습니다 |

   strict로 보낼 수 있는 모양(선택 필드 대신 nullable, 맵 없음)으로 짭니다. 입력 검사는 엔진의 기존 값 검사가 하고, Director가 Zod를 요구하는 부분은 변환 함수로 잇습니다(zod는 AI를 열 때만 불러옴).
2. **편집을 순수 함수로**: `src/entities/photo`의 스토어 로직을 `(photo, input) → photo` 함수로 빼고, 스토어는 그 함수를 `change()` 안에서 부릅니다. 동작은 바뀌지 않아야 하므로 기존 E2E가 그대로 통과해야 합니다. video의 `engine-director`에 해당하고, 사람의 UI와 AI가 같은 함수를 씁니다.
3. **`@photo/director`**: video의 `director`를 복사(§1). MCP 개정판, Caller와 scope, 진행률, 취소, `onCall` 기록은 그대로 둡니다.
4. **`@photo/director-providers`의 document provider**
   - 읽기(자원과 도구): 열린 사진 목록, 사진의 레이어(판, 그룹, 숨김·잠금), 툴 카탈로그(이름, 설명, 카테고리, knobs), 레시피(기본, 사용자), 지금 선택.
   - 쓰기: `add_tool(toolId, values)`, `set_values(stepId, values)`, `add_layer(kind, values, board?)`, `add_ready_made(presetId)`, `apply_recipe(presetId)`, `hide/show`, `remove`, `move`, `group_into_board`. 툴별 입력 스키마는 `get_tool(toolId)`로 받거나, 툴마다 도구 하나를 만들어 tool search로 찾게 합니다(툴이 80개가 넘음. 어느 쪽이 나은지는 요청 크기를 재 보고 정함).
   - 사진 id는 늘 결과에 담아 모델이 이름 대신 id로 행동하게 합니다.

### P1. 외부 에이전트가 photo를 부른다 (MCP)

외부의 Claude·GPT가 열린 photo 탭의 Director에 붙어 편집합니다. 모델 비용은 그 에이전트가 냅니다(§1).

1. **render provider**: `render_photo(photoId, longestSide?)`가 워커의 최신 결과를 WebP로 돌려줍니다(긴 변 기본 1024px, 최대값은 provider 옵션). 모델이 결과를 보고 스스로 고칩니다. `heavy` 레이어(누끼 모델)는 실행 전에 알립니다.
2. **제안과 Undo**: 외부 에이전트의 편집도 제안으로 받습니다. 한 번의 요청(또는 사용자가 정한 묶음)의 편집을 사진의 사본에 쌓고, 캔버스는 `renderSteps`로 고스트를 그리고, 화면의 Accept로 `applySteps`(Undo 한 번)에 커밋합니다. 사용자가 허락하면 바로 커밋(Auto)하고 Undo로 되돌립니다.
3. **연결 화면**: 어떤 에이전트가 붙어 있는지, 허락한 scope(읽기·렌더 / 제안 / 바로 적용), 끊기. 처음 붙을 때와 사진을 처음 내보낼 때(`render_photo`) 동의를 받습니다(§1 개인정보). Caller는 `kind: 'external'`이고 모든 호출을 기록합니다.
4. **WebMCP**: Director의 도구를 `document.modelContext`에 등록해 브라우저 안의 에이전트가 바로 부릅니다(`navigator.modelContext`는 Chrome 150부터 deprecated). 기능 감지로만 켜고 정적 export에 영향이 없습니다. Chrome은 149–156 origin trial이라 토큰 등록이 필요합니다(외부 서비스 등록이므로 실행 전에 사용자 확인).
5. **로컬 브리지**: 데스크톱 앱이나 CLI의 에이전트(Claude Desktop, Claude Code, MCP를 받는 GPT 클라이언트 등) ↔ MCP(stdio) ↔ 로컬 스크립트 ↔ localhost ↔ 열린 탭의 Director. 페어링 토큰(scope, 취소)으로 붙습니다. video A15와 **같은 설계**로 하고, photo가 먼저 만들면 video가 복사합니다(스크립트 위치, 배포 형태(npx 등), 전송은 만들 때 사용자와 정함).
6. **할 수 없는 것**: claude.ai 웹이나 ChatGPT 웹의 원격 커넥터는 공개 HTTPS MCP 서버가 필요해서, 서버가 없는 지금 구조로는 붙지 않습니다. 필요해지면 서버를 두는 일이라 사용자와 먼저 상의합니다(AGENTS.md 대전제 2).
7. 광고 슬롯 규칙과 레이아웃 테스트(`single-line`, `layout-shift`, 넘침)를 새 화면(연결 화면, 제안 바)에도 적용합니다. E2E는 실제 에이전트 대신 테스트 빌드의 MCP 클라이언트로 도구를 부릅니다(video의 `__videoE2E.callTool`과 같은 방식).

### P2. 우리 모델 호출 (창 안의 어시스턴트)

같은 Director에 붙는 MCP 클라이언트 하나를 더하는 일입니다. 도구, 제안, 동의는 P1의 것을 그대로 씁니다.

1. `@photo/assistant`, `@photo/assistant-anthropic` 복사(SDK 동적 import, tool search, strict 예산). 모델 공급자는 `AiPort` 뒤에 있으므로 GPT 등 다른 공급자는 `assistant-<공급자>` 패키지를 더합니다.
2. **누가 내는가는 이 단계에서 정합니다**: BYOK(서버 없음, 키는 `SecretStore`: 이 기기에만, 웹은 localStorage `toollyst:` 접두사) 또는 우리 프록시와 무료 한도(서버 필요, 대전제 2를 바꾸는 일).
3. **assets provider**: 첨부한 이미지를 새 사진으로 열기, `.cube` 첨부를 LUT로 넣기(`handleLutFiles`와 같은 경로).
4. **AI 패널**: Pro는 오른쪽 창(⌘/Ctrl+I, 기존 단축키와 겹치지 않는지 `shortcuts-help`와 함께 확인), 폰은 `mobile-nav`의 탭. 모드는 Ask / Propose / Auto. 대화는 OPFS(`photo-history`와 같은 저장소)에 둡니다. 패널, SDK, zod는 열 때만 동적 import합니다.

### P3. Quick의 자연어 레시피

- Quick에 한 줄 입력("필름 느낌에 날짜 넣어줘"). 모델이 `quick: true` 레시피 그룹을 만들고 핀(knobs) 1–3개를 고릅니다. 모든 열린 사진에 들어가는 Quick 규칙은 그대로입니다.
- 만든 레시피는 "Save as recipe"로 저장하고 링크(`#recipe=`)로 공유할 수 있습니다.
- P2의 모델 호출을 씁니다.

### P4. 플랫폼 인터페이스와 배포판

video처럼 인터페이스는 `@photo/platform`, 웹 구현은 `@photo/platform-web`, 메모리 구현은 `@photo/platform-memory`(테스트용, 같은 계약 테스트를 통과)에 두고, 구현은 앱의 조립 지점(`src/app/`) 한 곳에서만 고릅니다. Biome `noRestrictedImports`로 다른 곳에서 구현을 import하지 못하게 합니다.

지금 브라우저를 직접 부르는 곳과 옮길 인터페이스:

| 직접 호출 | 지금 있는 곳 | 인터페이스 |
| --- | --- | --- |
| API 키(새로) | — | `SecretStore` (P2에서 BYOK로 정하면 먼저) |
| `<a download>`, `navigator.share` | `features/download-image` | `FileSaver`: 저장, 여러 파일(ZIP), 공유. 데스크톱은 저장 대화상자 |
| OPFS | `features/photo-history`, `shared/lib/opfs.ts` | `PhotoLibrary`(기록과 대화 저장). 데스크톱은 앱 데이터 폴더 |
| `localStorage` | app-view, workspace-layout, starred, presets, guided-tour, canvas-tools, theme, lab, quick-panel, photo-history hint (13곳) | `Settings`(이 기기의 편의 설정). 첫 페인트 전 boot script가 읽는 값은 웹에서 그대로 둠 |
| `navigator.clipboard` | send-feedback, layer-inspector, presets/share | `Clipboard` |
| CDN `fetch` | samples, cutout | 호스트가 주는 리소스 주소(데스크톱은 번들 가능) |

배포판:

- **web**(지금): 위 구현 + Vercel 정적 export. 운영 모델은 그대로입니다.
- **PWA**: web 배포판에 manifest와 `file_handlers`(OS에서 이미지를 바로 엶), 오프라인 캐시를 더합니다. 서버가 필요 없습니다. 아이콘 같은 에셋은 CDN(assets 저장소) 규칙을 따릅니다.
- **desktop(Electron)**: 위 인터페이스의 Electron 구현(키체인, 저장 대화상자, 앱 데이터 폴더)과 로컬 브리지(Electron main이 브리지 역할)를 씁니다. 광고·SEO 페이지를 어떻게 할지, 배포·서명·자동 업데이트는 이 단계에서 사용자와 정합니다.

### P5. 저장소 구조

- 기본은 지금처럼 앱을 루트에 두고 `packages/`에 패키지를 더하는 것입니다. 새 패키지마다 `test/`(Vitest, src와 같은 경로), 다른 패키지 테스트가 쓰는 코드는 `testing/` 하위 경로로 둡니다(video와 같은 규칙).
- Electron 배포판을 만들 때 video처럼 `apps/web`, `apps/desktop` + Turborepo로 옮깁니다. 앱을 옮기면 Vercel 프로젝트의 Root Directory를 바꿔야 하므로 그때 사용자와 함께 합니다.

## 4. 순서

P0 → P1(render, 제안, 연결 화면 → WebMCP → 로컬 브리지) → P2 → P3 → P4(`FileSaver`, `PhotoLibrary`, `Settings`) → PWA → P5 → Electron.

## 5. 아직 정하지 않은 것

- 툴마다 MCP 도구 하나인가, `add_tool` 하나 + 툴 스키마 조회인가(P0, 요청 크기를 재 보고 엔지니어링 판단).
- AI 패널의 Pro 자리(오른쪽 창의 탭인가, 따로 열리는 창인가)와 Quick의 입력 자리. 화면을 만들 때 사용자에게 보여 주고 정합니다.
- 로컬 브리지의 형태(스크립트 위치, 배포, 전송. video A15와 같은 설계).
- 우리 모델 호출의 비용(BYOK인가, 우리 프록시와 무료 한도인가). P2를 시작할 때 정합니다.
- Electron 배포판의 광고, 배포 채널, 서명.
- 나중에 공용 패키지(`@toollyst/*`)로 합칠지.
