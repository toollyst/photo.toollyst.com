# AI · MCP · 플랫폼 계획

video.toollyst.com(`../video.toollyst.com`)에서 만든 AI 어시스턴트(MCP Director), 플랫폼 인터페이스, 배포판 구성을 photo에 가져오는 계획입니다. 2026-10-01 사용자와 정했습니다. **아직 실행하지 않습니다**(사용자 결정). 시작할 때 이 문서를 먼저 읽고, 실행하면서 AGENTS.md에 규칙을 옮깁니다.

참고할 video 문서: `docs/architecture.md` §2 "플랫폼과 배포판", §6 "AI 어시스턴트"(설계와 구현 기록 A1–A13), §12 "목표 구조", `docs/next-steps.md` A15–A19(외부 에이전트).

## 1. 정한 것 (2026-10-01 사용자 결정)

| 항목 | 결정 |
| --- | --- |
| 개인정보 | **AI만 opt-in이고 동의를 받습니다.** AI를 쓰지 않으면 "사진은 기기를 떠나지 않는다"는 약속은 그대로입니다. 외부 에이전트가 처음 붙을 때와 AI 패널을 처음 열 때, 그리고 새 종류의 데이터(예: 렌더한 사진)를 처음 보낼 때 무엇이 어디로 가는지 안내하고 동의를 받습니다(video의 동의 버전과 같은 방식). 실행할 때 AGENTS.md "프로젝트 개요"의 "사용자의 사진을 서버로 업로드하지 않습니다"에 이 예외를 한 줄 더합니다. 툴 페이지 FAQ("Are my photos uploaded?")는 툴의 동작이라 바꾸지 않습니다. |
| 공용 코드 | **video가 원본이고 photo는 복사합니다**(2026-10-01). 도메인을 모르고 기능만 구현하는 라이브러리(`director`, `director-http`, `assistant`, `assistant-anthropic`)는 video 레포에서 만들고 고칩니다. photo는 video 레포(`../video.toollyst.com`)에서 바뀐 것을 알아채 그대로 복사하고, 복사한 코드를 photo에서 고치지 않습니다. 버그는 video에서 고친 뒤 다시 복사합니다. 그래서 이 패키지들은 video에서도 제품 이름을 모르게 둡니다(`video/` 메타 키, `video://` URI는 설정값, video next-steps A18). 동기화는 photo의 스크립트 하나(`pnpm shared:sync`: 목록의 패키지를 복사하고 패키지 이름만 바꿈, `--check`는 어긋났는지만 알림)로 하고, 처음 복사할 때 만듭니다. |
| 순서 | **외부의 Claude가 MCP로 photo를 부르는 것이 먼저입니다**(2026-10-01). 먼저 맞출 클라이언트는 Claude Desktop과 Claude Code이고, 모델 비용은 그 사람의 Claude가 냅니다. 다른 MCP 클라이언트(GPT 등)는 같은 구조로 붙지만 나중에 확인합니다. **창 안의 AI 패널은 나중에** 더하고, 지금은 그것을 감안한 구조만 둡니다(§3): AI 패널은 같은 Director에 붙는 MCP 클라이언트 하나라서 도구, scope, 동의, 제안·Undo를 외부 에이전트와 똑같이 씁니다. |
| 외부 연결 | **외부 MCP는 desktop 배포판에만 조합합니다**(2026-10-01). 웹 배포판(브라우저만)은 외부 MCP를 조합하지 않습니다: 로컬 브리지 스크립트도, WebMCP도 없습니다. 외부 에이전트를 붙이려면 desktop 앱(`apps/desktop`, Electron)을 씁니다. 창 안의 어시스턴트는 페이지 안에서 Director를 쓰므로 웹에도 있습니다. 배포판은 PWA와 Electron 데스크톱도 만듭니다. 순서는 아래 §5. |
| 연결과 승인 | **앱에서 연결 주소를 복사하고, 첫 호출 때 승인합니다**(2026-10-01). desktop 앱의 Connections에서 "Add agent"를 누르면 토큰이 담긴 설정 한 줄이 복사되고, 에이전트에 붙여 넣습니다. 처음 부를 때 앱에서 범위(읽기 / 제안 / 바로 적용)를 고르고, 언제든 끊습니다(video A17). |
| desktop 배포 | **GitHub Releases + 서명, macOS 먼저**(2026-10-01). `electron-updater`가 GitHub Releases에서 업데이트를 받고(서버 비용 없음), macOS는 Apple Developer ID로 서명·공증합니다. Windows는 나중입니다(video A16). |
| AI 패널 자리 | **Pro는 오른쪽 끝의 독립 패널**(2026-10-01, video와 같음): Properties 오른쪽에 크기 조절 패널, ⌘/Ctrl+I로 보이고 숨김(이 브라우저가 기억). 폰은 `mobile-nav`의 탭. |
| AI 패널의 모델 | **나중에 BYOK 또는 우리가 제공하는 AI**(2026-10-01). 어느 쪽이든 `AiPort`의 구현 하나(`assistant-anthropic`: 사용자 키, `assistant-toollyst`: 우리 AI)이고 배포판이 조합하므로, AI 패널과 Director는 어느 쪽인지 모릅니다. 둘 다 둘 수도 있습니다. 우리 AI는 모델을 부르는 서버(프록시)가 있어야 해서 대전제 2를 바꾸는 일이라, 그 단계에서 사용자와 정합니다. |
| 시작 시점 | **정리만 하고 실행은 나중입니다.** 지금 진행 중인 Develop 작업(HANDOFF.md)을 커밋한 뒤, 사용자가 시작하라고 할 때 시작합니다. |

## 2. photo가 video와 다른 점

- **툴 카탈로그가 곧 MCP 도구입니다.** video는 디렉터 API 33개를 손으로 썼습니다. photo는 모든 툴(`defineTool`)과 수동 레이어(`layer:<kind>`), 프리셋이 이미 `prop.*` 스키마로 정의되어 있으므로, 스키마를 JSON Schema로 바꾸면 도구가 저절로 생깁니다. 툴을 하나 추가하면 AI 도구도 하나 늘어납니다. AI 때문에 툴마다 따로 코드를 쓰지 않습니다.
- **Command 층이 없습니다.** 편집은 zustand 스토어 액션(`insertStep`, `updateStepValues`, `applySteps` …)이고, 로직이 `change()` 안에 있습니다. 초안(draft)에 시험 적용하려면 이 로직을 순수 함수로 빼야 합니다(§3 P0).
- **Propose 모드에 필요한 부품이 거의 있습니다.** 고스트 프리뷰는 `renderSteps`(Samples, Quick 레시피 카드)로, Accept는 `applySteps`(Undo 한 번)로 합니다.
- **창이 하나입니다.** SharedWorker, 멀티 윈도우, 프로젝트 디렉터리가 없으므로 video의 `windows`·`files` provider와 `WindowManager`, `documents`는 가져오지 않습니다.
- **모바일 우선입니다.** video의 AI 패널은 데스크톱 전용이지만, photo는 Pro의 오른쪽 패널과 함께 모바일 하단 탭에서도 동작해야 합니다.
- **테스트는 지금 E2E(Playwright)뿐입니다.** 새 패키지는 video처럼 Vitest 단위 테스트를 함께 둡니다(에이전트 루프는 대본 모델로 Node에서 시험).

## 3. 구조: 외부 MCP 먼저, AI 패널은 나중에 끼움

```text
외부 Claude (Desktop, Code)              [나중] AI 패널 (창 안)
   │ MCP Streamable HTTP                     │ 같은 페이지 (MCP 메시지 그대로)
   │ localhost + 페어링 토큰                  │
   ▼                                         │
apps/desktop main ── director-http           │
   │ IPC (preload의 좁은 agentHost)           │
   ▼                                         ▼
창의 Director (DirectorServer, @photo/director) ── 창마다 하나
 ├ connect(credential) → Caller { kind: external | assistant, scopes(Ask/Propose/Auto) }
 └ providers (@photo/director-providers)
     document  읽기, 편집 → @photo/engine-director (순수 함수)
     render    render_photo → 렌더 워커 (Deps)
     assets    [나중] 첨부 → 새 사진, .cube → LUT
        │ 편집은 늘 제안으로
        ▼
entities/photo의 proposal → 고스트(renderSteps) → Accept = applySteps (Undo 한 번)

[나중] AI 패널 = @photo/assistant (에이전트 루프, 대화)
                   └ AiPort ── assistant-anthropic (BYOK) | assistant-toollyst (우리 AI)
```

| 패키지·슬라이스 | 원본 | 하는 일 | 의존 | 언제 |
| --- | --- | --- | --- | --- |
| `@photo/engine-director` | photo | 읽기와 편집의 순수 함수: `(photos, input) → Edit { label, 바뀐 사진들, changed, result }`. 스토어(사람의 UI)와 provider(AI)가 같은 함수를 부름 | engine, tools | P0 |
| `@photo/director` | video 복사 | MCP 기계: 프로토콜, 서버, Caller와 scope, 도구 정의, 기록 | zod | P0 |
| `@photo/director-providers` | photo | document·render(나중에 assets) provider. 스토어와 워커는 창이 채우는 `Deps`로 받음 | director, engine-director, engine, tools | P0–P1 |
| `@photo/director-http` | video 복사 | localhost MCP HTTP 서버, 페어링 토큰 → Caller. 받은 메시지를 주입받은 연결로 넘김 | director | P1 |
| `apps/desktop` | photo(video의 조합을 따름) | Electron main: `director-http`, IPC 중계, 토큰 보관, 자동 업데이트. preload는 `agentHost`만 내놓음 | director-http | P1 |
| `src/features/director` | photo | 창의 `DirectorServer` 하나를 만들고(providers + Deps), `connect`를 내놓음. 누가 붙는지 모름 | — | P0 |
| `src/entities/photo`의 proposal | photo | 제안 상태(누구의, label, 편집 목록, 맞지 않으면 이유), Accept·Discard | — | P1 |
| 제안 바, Connections 화면 | photo | 제안 바는 모든 배포판. Connections(Add agent, 승인, 끊기)는 `agentHost`가 있을 때만 | — | P1 |
| `@photo/assistant` | video 복사 | 에이전트 루프, 대화, `AiPort` | director | 나중 |
| `@photo/assistant-anthropic` | video 복사 | `AiPort`의 BYOK 구현 | assistant | 나중 |
| `@photo/assistant-toollyst` | video(새로) | `AiPort`의 우리 AI 구현(우리 프록시 호출) | assistant | 나중, 서버를 정한 뒤 |

**조합(배포판)**: 앱의 조립 지점(`src/app/`)이 플랫폼 서비스를 등록합니다. 웹 배포판은 `agentHost`가 없어서 외부 MCP도 Connections 화면도 없습니다. desktop 배포판은 preload의 `agentHost`를 등록해 외부 연결을 받습니다. 나중의 AI 패널은 배포판이 고른 `AiPort`를 등록하고, 등록된 것이 없으면 패널이 나오지 않습니다.

**AI 패널을 위해 지금 지키는 것** (나중에 구조를 바꾸지 않게)

1. Director는 누가 부르는지 모릅니다. 외부 에이전트와 AI 패널 모두 `connect(credential) → Caller`로 붙고, 다른 것은 Caller의 `kind`뿐입니다.
2. 제안·Accept·Undo는 `entities/photo`와 제안 바에 있고, Connections 화면에 있지 않습니다. AI 패널의 제안 카드가 같은 상태를 씁니다.
3. 동의는 "어느 Caller가 무엇을 내보내는가" 단위로 기록합니다(외부 에이전트, 나중의 공급자). 동의 화면 하나를 같이 씁니다.
4. 도구 설명은 특정 모델이나 공급자를 가정하지 않습니다. strict로 보낼 수 있는 모양(선택 필드 대신 nullable, 맵 없음)으로 짜서, 나중에 `AiPort` 구현이 줄여 보낼 수 있게 합니다.
5. 로컬 사용자(Principal)와 호출 기록은 P0부터 둡니다. 대화 저장, `AiPort`, `SecretStore`는 지금 만들지 않습니다(스텁을 두지 않음, 쓰는 단계에서 만듦).
6. 테스트 빌드에는 페이지 안의 MCP 클라이언트(`__photoE2E.callTool`)를 둡니다. 나중의 대본 `AiPort`도 같은 자리에 붙습니다.

## 4. 단계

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

### P1. 외부 에이전트가 photo를 부른다 (MCP, desktop만)

외부의 Claude(Desktop, Code)가 desktop 앱 창의 Director에 붙어 편집합니다. 모델 비용은 그 사람의 Claude가 냅니다(§1).

1. **render provider**: `render_photo(photoId, longestSide?)`가 워커의 최신 결과를 WebP로 돌려줍니다(긴 변 기본 1024px, 최대값은 provider 옵션). 모델이 결과를 보고 스스로 고칩니다. `heavy` 레이어(누끼 모델)는 실행 전에 알립니다.
2. **제안과 Undo**: 외부 에이전트의 편집도 제안으로 받습니다. 한 번의 요청(또는 사용자가 정한 묶음)의 편집을 사진의 사본에 쌓고, 캔버스는 `renderSteps`로 고스트를 그리고, 화면의 Accept로 `applySteps`(Undo 한 번)에 커밋합니다. 사용자가 허락하면 바로 커밋(Auto)하고 Undo로 되돌립니다.
3. **연결 화면**: 어떤 에이전트가 붙어 있는지, 허락한 scope(읽기·렌더 / 제안 / 바로 적용), 끊기. 처음 붙을 때와 사진을 처음 내보낼 때(`render_photo`) 동의를 받습니다(§1 개인정보). Caller는 `kind: 'external'`이고 모든 호출을 기록합니다.
4. **`@photo/director-http`**: Director를 외부 MCP 클라이언트에 내놓는 전송. localhost의 MCP Streamable HTTP 서버를 열고, 받은 메시지를 주입받은 Director 연결로 넘기고, 페어링 토큰(Principal에 묶임, scope, 취소)으로 Caller를 만듭니다. Node에서 돌고 Electron도 IPC도 모릅니다. video가 먼저 만들고 photo는 복사합니다(공용 코드, 이름 규칙 `a-b` = a의 구현이라 `backend-`가 아니라 `director-`).
5. **`apps/desktop`(Electron)에서 조합**(video가 먼저 만들고 같은 방식으로 따라 함): main이 `director-http`를 띄우고, 창(renderer)의 Director와 IPC로 잇습니다. Director는 창에 남습니다(사진, 엔진 워커, `render_photo`가 거기 있음). 사용자는 앱만 켜면 되고, Claude Desktop·Claude Code·MCP를 받는 GPT 클라이언트에 localhost 주소를 한 번 등록합니다. **화면은 빌드를 앱에 싣고 자동 업데이트로 새 버전을 받습니다**(2026-10-01 사용자 결정, VS Code·Obsidian 방식: 서버가 없고 기기의 파일을 다루는 편집기라서). 정적 빌드(`out/`)를 싣고(Next 정적 export의 절대 경로는 사용자 프로토콜로 서빙), desktop 조합에서는 광고·분석·SEO 페이지를 뺍니다. 자동 업데이트(예: `electron-updater`와 GitHub Releases)와 서명은 video가 정한 것을 따릅니다. 플랫폼 인터페이스의 Electron 구현은 P4에서 붙입니다. 앱은 루트에 둔 채 워크스페이스에 `apps/*`를 더합니다.
6. **할 수 없는 것**: claude.ai 웹이나 ChatGPT 웹의 원격 커넥터는 공개 HTTPS MCP 서버가 필요해서, 서버가 없는 지금 구조로는 붙지 않습니다. 필요해지면 서버를 두는 일이라 사용자와 먼저 상의합니다(AGENTS.md 대전제 2).
7. 연결 화면과 외부 Caller의 동의는 desktop 배포판이 조합할 때만 나타납니다. 광고 슬롯 규칙과 레이아웃 테스트(`single-line`, `layout-shift`, 넘침)를 새 화면(연결 화면, 제안 바)에도 적용합니다. 테스트: `director-http`는 Node의 단위 테스트(실제 HTTP, 가짜 Director 연결), 화면은 테스트 빌드의 MCP 클라이언트로 도구를 부르는 E2E(video의 `__videoE2E.callTool`과 같은 방식), desktop 조합은 Playwright의 Electron 지원으로 확인합니다.

### P2. AI 패널 (나중)

같은 Director에 붙는 MCP 클라이언트 하나를 더하는 일입니다. 도구, 제안, 동의는 P1의 것을 그대로 씁니다.

1. `@photo/assistant`, `@photo/assistant-anthropic` 복사(SDK 동적 import, tool search, strict 예산). 모델 공급자는 `AiPort` 뒤에 있으므로 GPT 등 다른 공급자는 `assistant-<공급자>` 패키지를 더합니다.
2. **모델**(§1): BYOK면 `assistant-anthropic`과 `SecretStore`(이 기기에만, 웹은 localStorage `toollyst:` 접두사, desktop은 키체인), 처음 쓸 때 동의와 키 입력. 우리 AI면 `assistant-toollyst`와 우리 프록시. 어느 쪽이든 배포판이 `AiPort`를 등록할 뿐 패널은 같습니다.
3. **assets provider**: 첨부한 이미지를 새 사진으로 열기, `.cube` 첨부를 LUT로 넣기(`handleLutFiles`와 같은 경로).
4. **AI 패널**: Pro는 오른쪽 끝의 독립 패널(§1, ⌘/Ctrl+I. 기존 단축키와 겹치지 않는지 `shortcuts-help`와 함께 확인하고 목록에 더함), 폰은 `mobile-nav`의 탭. 가장 좁은 레이아웃(뷰포트 1024px)에서 패널을 열면 캔버스가 좁아지므로 `single-line`·넘침 테스트로 확인합니다. 모드는 Ask / Propose / Auto. 대화는 OPFS(`photo-history`와 같은 저장소)에 둡니다. 패널, SDK, zod는 열 때만 동적 import합니다.

### P3. Quick의 자연어 레시피

- Quick에 한 줄 입력("필름 느낌에 날짜 넣어줘"). 모델이 `quick: true` 레시피 그룹을 만들고 핀(knobs) 1–3개를 고릅니다. 모든 열린 사진에 들어가는 Quick 규칙은 그대로입니다.
- 만든 레시피는 "Save as recipe"로 저장하고 링크(`#recipe=`)로 공유할 수 있습니다.
- P2의 모델 호출을 씁니다.

### P4. 플랫폼 인터페이스와 배포판

video처럼 인터페이스는 `@photo/platform`, 웹 구현은 `@photo/platform-web`, 메모리 구현은 `@photo/platform-memory`(테스트용, 같은 계약 테스트를 통과)에 두고, 구현은 앱의 조립 지점(`src/app/`) 한 곳에서만 고릅니다. Biome `noRestrictedImports`로 다른 곳에서 구현을 import하지 못하게 합니다.

지금 브라우저를 직접 부르는 곳과 옮길 인터페이스:

| 직접 호출 | 지금 있는 곳 | 인터페이스 |
| --- | --- | --- |
| API 키(새로) | — | `SecretStore` (P2에서 BYOK를 할 때) |
| `<a download>`, `navigator.share` | `features/download-image` | `FileSaver`: 저장, 여러 파일(ZIP), 공유. 데스크톱은 저장 대화상자 |
| OPFS | `features/photo-history`, `shared/lib/opfs.ts` | `PhotoLibrary`(기록과 대화 저장). 데스크톱은 앱 데이터 폴더 |
| `localStorage` | app-view, workspace-layout, starred, presets, guided-tour, canvas-tools, theme, lab, quick-panel, photo-history hint (13곳) | `Settings`(이 기기의 편의 설정). 첫 페인트 전 boot script가 읽는 값은 웹에서 그대로 둠 |
| `navigator.clipboard` | send-feedback, layer-inspector, presets/share | `Clipboard` |
| CDN `fetch` | samples, cutout | 호스트가 주는 리소스 주소(데스크톱은 번들 가능) |

배포판:

- **web**(지금): 위 구현 + Vercel 정적 export. 운영 모델은 그대로입니다.
- **PWA**: web 배포판에 manifest와 `file_handlers`(OS에서 이미지를 바로 엶), 오프라인 캐시를 더합니다. 서버가 필요 없습니다. 아이콘 같은 에셋은 CDN(assets 저장소) 규칙을 따릅니다.
- **desktop(Electron)**: 위 인터페이스의 Electron 구현(키체인, 저장 대화상자, 앱 데이터 폴더)을 씁니다. 외부 MCP(`director-http`)는 P1에서 이미 조합되어 있습니다. 광고·SEO 페이지를 어떻게 할지, 배포·서명·자동 업데이트는 이 단계에서 사용자와 정합니다.

### P5. 저장소 구조

- 기본은 지금처럼 앱을 루트에 두고 `packages/`에 패키지를 더하는 것입니다. 새 패키지마다 `test/`(Vitest, src와 같은 경로), 다른 패키지 테스트가 쓰는 코드는 `testing/` 하위 경로로 둡니다(video와 같은 규칙).
- `apps/desktop`은 P1에서 생깁니다. 웹 앱까지 `apps/web`으로 옮기고 Turborepo를 쓰는 일은 video처럼 나중에 합니다. 앱을 옮기면 Vercel 프로젝트의 Root Directory를 바꿔야 하므로 그때 사용자와 함께 합니다.

## 5. 순서

P0 → P1(render, 제안, 연결 화면 → video의 `director-http`·`apps/desktop`을 복사해 조합) → P2 → P3 → P4(`FileSaver`, `PhotoLibrary`, `Settings`와 Electron 구현) → PWA → P5.

## 6. 아직 정하지 않은 것

- 툴마다 MCP 도구 하나인가, `add_tool` 하나 + 툴 스키마 조회인가(P0, 요청 크기를 재 보고 엔지니어링 판단).
- Quick의 자연어 입력 자리(P3). 화면을 만들 때 사용자에게 보여 주고 정합니다.
- AI 패널의 모델: BYOK, 우리 AI, 또는 둘 다. 우리 AI면 프록시 서버와 무료 한도(대전제 2를 바꾸는 일).
- Windows 배포와 서명을 언제 할지.
