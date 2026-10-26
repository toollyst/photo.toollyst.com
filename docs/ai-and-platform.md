# 저장소 구조 · AI(MCP) · 플랫폼 계획

photo.toollyst.com을 video.toollyst.com(`../video.toollyst.com`)과 같은 구조로 옮기고, 그 위에 외부 에이전트(MCP)를 얹은 계획입니다. 2026-10-01 사용자와 정했고, 구조(S0–S4)와 AI 기반·외부 연결(A1, A2)은 끝났습니다("진행 기록"). 패키지의 이름과 의존 방향은 [repo-structure.md](repo-structure.md), 화면은 [release-plan.md](release-plan.md)와 AGENTS.md가 기준입니다.

참고할 video 문서: `docs/architecture.md` §2 "플랫폼과 배포판", §6 "AI 어시스턴트", §12 "목표 구조"(이름 규칙, 창이 단위, 에디터 안의 슬라이스 점검), `docs/next-steps.md` "구조 정리"(S0–S9)와 A15–A19(외부 에이전트).

## 1. 정한 것 (2026-10-01 사용자 결정)

| 항목 | 결정 |
| --- | --- |
| 구조 | **video와 같은 구조로 전부 옮깁니다.** `apps/*`는 조립만 하고, 나가는 것은 모두 `packages/*`에 둡니다. 화면은 **화면(패널)마다 패키지 하나**이고(지금 홈·비기너·샘플·AI), 여러 패널이 함께 쓰는 것만 `editor`에 남깁니다(§3). FSD는 패키지 안의 레이어로 씁니다. |
| 순서 | **구조 먼저, 그다음 AI.** 구조(S0–S4)는 끝났고, AI는 photo가 자기 속도로 만듭니다(2026-10-02: video를 기다리지 않음, 아래 "공용 코드"). |
| Vercel | Root Directory는 저장소 루트 그대로이고, 루트의 `vercel.json`이 빌드(`turbo run build --filter=@photo/web`)와 내놓을 폴더(`apps/web/out`)를 정합니다. 대시보드에서 바꿀 것이 없습니다. |
| E2E | **앱에 둡니다**(웹 `apps/web/test-e2e`, desktop `apps/desktop/test-e2e`). 패키지는 Vitest 단위 테스트를 가집니다. |
| 공용 코드 | **video와 분리합니다**(2026-10-02 사용자 결정. 그 전 결정 "video가 원본, photo는 복사"는 photo가 video의 A18·A15·A16을 기다리게 해서 버림). `director`, `director-mcp-http`, `assistant`, `assistant-*`는 **photo의 패키지**입니다: 필요하면 video의 코드를 한 번 가져와 출발점으로 쓰되, 그 뒤로는 photo에서 고치고 맞춥니다. `pnpm shared:sync`는 만들지 않고, video의 변경을 따라가지 않습니다. 구조와 이름(패키지 계열, `editor-ai`, `AgentHost`)은 지금처럼 비슷하게 두지만 맞출 의무는 없습니다. |
| AI 순서 | **외부의 Claude가 MCP로 photo를 부르는 것이 먼저입니다.** 먼저 맞출 클라이언트는 Claude Desktop과 Claude Code이고, 모델 비용은 그 사람의 Claude가 냅니다. 다른 MCP 클라이언트는 같은 구조로 나중에 확인합니다. **창 안의 AI는 나중에** 더하고, 지금은 그것을 감안한 구조만 둡니다(§5). |
| 외부 연결 | **외부 MCP는 desktop 배포판에만 조합합니다.** 웹 배포판(브라우저만)에는 로컬 브리지 스크립트도 WebMCP도 없습니다. 외부 에이전트를 붙이려면 desktop 앱(`apps/desktop`, Electron)을 씁니다. |
| 연결과 승인 | desktop 앱에서 짝을 지을 때 무엇이 어디로 가는지 먼저 보여 주고, 모드(Look only / Suggest changes / Make changes)를 고릅니다. Claude Desktop은 확장(.mcpb) 설치, Claude Code는 명령 한 줄. 모드는 언제든 바꾸고, Remove로 끊습니다. |
| desktop | **빌드를 앱에 싣고 자동 업데이트로 새 버전을 받습니다**(VS Code·Obsidian 방식: 서버가 없고 기기의 파일을 다루는 편집기라서). 광고·분석·SEO 페이지는 desktop에 조합하지 않습니다. **GitHub Releases + `electron-updater`, macOS 먼저**(Apple Developer ID로 서명·공증), Windows는 나중입니다(video A16). |
| 창 안의 AI | 지금 AI는 짝지은 외부 에이전트이고, desktop의 AI 화면(홈의 Start with AI, 독 끝의 구, 편집기 위 AI 층)이 그것을 보여 줍니다. 창 안에서 모델을 부르는 AI는 **나중에 BYOK 또는 우리가 제공하는 AI**: 어느 쪽이든 `AiPort` 구현 하나(`assistant-anthropic`, `assistant-toollyst`)이고 배포판이 조합합니다. 우리 AI는 프록시 서버가 필요해 대전제 2를 바꾸는 일이라 그때 정합니다. |
| 개인정보 | **AI만 opt-in이고 동의를 받습니다.** AI를 쓰지 않으면 "사진은 기기를 떠나지 않는다"는 약속은 그대로입니다. 외부 에이전트가 처음 붙을 때, 새 종류의 데이터(예: 렌더한 사진)를 처음 보낼 때 무엇이 어디로 가는지 안내하고 동의를 받습니다. 실행할 때 AGENTS.md "프로젝트 개요"에 이 예외를 한 줄 더합니다. 툴 페이지 FAQ("Are my photos uploaded?")는 툴의 동작이라 바꾸지 않습니다. |

## 2. photo가 video와 다른 점

- **툴 카탈로그가 곧 MCP 도구입니다.** 모든 툴(`defineTool`), 수동 레이어(`layer:<kind>`), 프리셋이 `prop.*` 스키마로 정의되어 있어서, 스키마를 JSON Schema로 바꾸면 도구가 저절로 생깁니다(video A19가 같은 일을 `engine-tools`에 함).
- **편집은 순수 함수입니다**(`doc`). 구조 정리(S4)에서 스토어의 로직을 옮겼고, 사람의 화면과 에이전트가 같은 함수를 부릅니다.
- **Propose 모드는 문서의 초안입니다.** 미리보기는 `renderDocument`, Accept는 편집 하나(Undo 한 번).
- **창이 하나입니다.** 멀티 윈도우, SharedWorker, 프로젝트 디렉터리가 없어서 video의 `documents*`, `backend*`, `WindowManager`, `windows`·`files` provider는 가져오지 않습니다. 화면의 단위는 셸의 자리(`Place`)에 등록하는 패널입니다.
- **모바일도 같은 화면입니다.** 태블릿·폰은 같은 화면을 폭과 손가락에 맞춥니다(AGENTS.md "태블릿·폰").
- **테스트는 E2E와 패키지마다의 Vitest입니다.**

## 3. 구조

패키지와 그 이름 규칙, 의존 방향은 [repo-structure.md](repo-structure.md)에 있고 `scripts/check-packages.mjs`가 지킵니다. 이 계획에서 정해 지금도 지키는 규칙:

- **패키지 안은 FSD입니다**(video의 `editor`, `site`와 같음). 레이어 방향과 같은 레이어 금지는 Biome이 패키지마다 검사합니다. 패키지는 `index.ts`로만 노출하고, 패키지 사이 경계도 Biome `noRestrictedImports`로 검사합니다.
- **패널끼리는 서로 모릅니다.** 패널은 `definePanel`로 정의하고 배포판이 `registerPanels`로 등록하며, 셸(`StudioShell`)은 자리(`Place`)에 등록된 패널을 그립니다. 새 패널은 패키지 하나와 등록 한 줄입니다.
- **확장 자리**: 광고 슬롯(웹만, 1차는 보류), desktop의 AI 화면은 셸의 자리에 배포판이나 `editor-ai`가 꽂습니다. 그래서 `editor`는 광고도 `assistant`도 import하지 않습니다.
- **에디터는 라우터와 플랫폼을 모릅니다.** `editor*`는 `next/*`, 구현 패키지(`platform-web`, `platform-desktop`), 브라우저 전역(`localStorage`, OPFS, `<a download>`, `navigator.clipboard` …)을 쓰지 않고, 호스트(`registerHost`: Link, 이동, 이미지)와 플랫폼(`registerPlatform`)에서 받습니다.
- **조립 지점은 배포판 하나**입니다. 구현을 바꾸는 일이 쓰는 쪽 코드를 고치는 일이 되면 경계가 잘못된 것입니다.
- 테스트는 `src/` 밖에 둡니다: `test/`(src와 같은 경로, Vitest), 다른 패키지의 테스트가 쓰는 코드는 `testing/`(하위 경로로 노출). E2E는 `apps/web/test-e2e`와 `apps/desktop/test-e2e`.
- 정적 렌더링(`○ Static`), Vercel 대전제, 폰트·에셋 CDN 규칙은 그대로입니다.

## 4. 패널 패키지 분리

S4에서 그때의 창마다 패키지를 만들었고, 1차(2026-10-08)에 그 창들을 내렸습니다. 지금의 패널 패키지는 AGENTS.md "아키텍처"에 있습니다.

## 5. AI 구조: 외부 MCP 먼저, 창 안의 AI는 나중에 끼움

```text
외부 Claude (Desktop, Code)              [나중] 창 안의 AI
   │ MCP Streamable HTTP                     │ 같은 페이지 (MCP 메시지 그대로)
   │ localhost + 페어링 토큰                  │
   ▼                                         │
apps/desktop main ── director-mcp-http           │
   │ IPC (preload의 좁은 agentHost)           │
   ▼                                         ▼
editor-ai: 창의 Director (DirectorServer, director) ── 창마다 하나
 ├ connect(credential) → Caller { kind: external | assistant, scopes(Ask/Propose/Auto) }
 └ providers (director-tools)
     document  읽기, 편집 → doc (순수 함수)
     render    render_photo → 렌더 워커 (Deps)
     check     숫자로 보기 · run, help (스크립트, 필요할 때 읽는 글)
        │ 편집은 늘 제안으로
        ▼
editor의 proposal → 미리보기(renderDocument) → Accept = 편집 하나 (Undo 한 번)

[나중] 창 안의 AI = assistant (에이전트 루프, 대화)
                   └ AiPort ── assistant-anthropic (BYOK) | assistant-toollyst (우리 AI)
```

- **조합**: 웹 배포판은 `AgentHost`를 등록하지 않아서 외부 MCP도 AI 화면도 없습니다. desktop 배포판은 preload의 `agentHost`를 `AgentHost`로 등록합니다. 나중의 창 안의 AI는 배포판이 고른 `AiPort`를 등록하고, 없으면 나오지 않습니다.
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
  | `strokes` | 0–1 점과 크기의 목록 |
  | `lut` | `.cube` 글을 받아 17점 표로 |
  | `asset` | 뺌(굽기로만 생김) |

- **document provider**: 읽기(열린 사진, 레이어·판·그룹·숨김·잠금, 툴 카탈로그와 knobs, 레시피, 지금 선택)와 쓰기(`add_tool`, `set_values`, `add_layer`, `add_ready_made`, `apply_recipe`, 숨기기·지우기·옮기기, `group_into_layer` 그리고 AGENTS.md "AI 에이전트"의 나머지). 결과에 늘 사진·단계 id를 담습니다.
- **render provider**: `render_photo(photoId, longestSide?)`가 워커의 최신 결과를 그림으로 돌려줍니다(긴 변 기본 512 px, `region`으로 일부만). `heavy` 레이어(누끼 모델)는 실행 전에 알립니다.

**창 안의 AI를 위해 지금 지키는 것**

1. Director는 누가 부르는지 모릅니다. 외부 에이전트와 창 안의 AI 모두 `connect(credential) → Caller`로 붙고, 다른 것은 `kind`뿐입니다.
2. 제안·Accept·Undo는 `editor`의 상태(`features/proposal`)에 있고, desktop의 AI 층이 그것을 보여 줍니다. 창 안의 AI도 같은 상태를 씁니다.
3. 동의는 "어느 Caller가 무엇을 내보내는가" 단위로 기록하고, 동의 화면 하나를 같이 씁니다.
4. 도구 설명은 특정 모델이나 공급자를 가정하지 않습니다.
5. 로컬 사용자(Principal)와 호출 기록은 A1부터 둡니다. 대화 저장, `AiPort`, `SecretStore`는 지금 만들지 않습니다(스텁 없음).
6. 테스트 빌드에 페이지 안의 MCP 클라이언트(`__photoE2E.callTool`)를 둡니다. 나중의 대본 `AiPort`도 같은 자리에 붙습니다.
7. **고정 포트(17468)와 토큰**(RT-40): 앱이 꺼져 있으면 다른 프로그램이 그 포트를 잡을 수 있습니다. 우리가 만든 클라이언트(Claude Desktop 확장의 다리)는 토큰을 보내기 전에 앱에게 증명을 받습니다: 짝의 키 id(토큰 해시의 해시)와 nonce를 `<url>/prove`로 보내고, 앱은 토큰 해시를 키로 한 HMAC을 답합니다(`director-mcp-http`·`director-mcp-claude`의 `proof.ts`, 둘을 `test-director`가 맞춤). 답하지 못하는 것은 앱이 꺼진 것으로 보고 토큰을 보내지 않습니다. 세션 중에 앱이 꺼지고 그 사이에 다른 것이 포트를 잡는 아주 짧은 틈은 남습니다(세션을 다시 열 때마다 증명을 받음). **Claude Code는 HTTP로 직접 붙어 우리가 클라이언트를 바꿀 수 없으므로**, 앱이 꺼진 동안 포트를 잡은 프로그램은 Claude Code가 보내는 토큰을 받을 수 있습니다(남은 위험). 그래서 앱은 포트가 이미 쓰이면(`EADDRINUSE`) 로그와 창의 toast로 알리고, 그때는 그 짝을 지우고(Remove) 다시 짓는 것이 안전합니다. 같은 기기의 다른 프로그램이 할 수 있는 일이라 원격 공격은 아닙니다.
8. 할 수 없는 것: claude.ai 웹·ChatGPT 웹의 원격 커넥터는 공개 HTTPS MCP 서버가 필요해서 붙지 않습니다. 필요해지면 대전제 2를 바꾸는 일이라 먼저 상의합니다.

## 6. 단계

한 줄 = 커밋 하나. 단계마다 `pnpm verify`(lint → typecheck → test → build, 라우트가 `○ Static` 그대로인지)를 통과하고, 화면을 건드린 단계는 E2E(`--repeat-each=3`)도 통과합니다. 구조를 옮기는 단계(S1–S4)는 **동작을 바꾸지 않습니다**: 기존 E2E가 그대로 통과해야 합니다.

| 단계 | 하는 일 | 기다리는 것 |
| --- | --- | --- |
| **S0 준비** | 진행 중인 Develop 작업 커밋, HANDOFF.md 정리 | — |
| **S1 도구** | Turborepo(`build`, `typecheck`, `test`, `test:e2e`), Vitest, `pnpm verify`, `test/` 규칙, `tools` → `engine-tools`, `packages/config`, Biome의 패키지 경계 | — |
| **S2 앱은 조립만** | `apps/web`(라우트, 폰트, 라우터 어댑터)으로 옮기고 `ui`, `site`, `editor`(지금의 `src` 통째로, 안은 FSD), `distribution-web`(광고, 분석, 조립)으로 나눔. E2E는 `apps/web/test-e2e`. **배포 전에 사용자가 Vercel Root Directory를 바꿈** | — |
| **S3 플랫폼** | `platform`·`platform-web`·`platform-memory`(계약 테스트). 직접 호출을 인터페이스로 바꿈: `localStorage` 13곳 → `Settings`(boot script가 첫 페인트 전에 읽는 값은 웹 구현이 그대로), OPFS → `PhotoLibrary`, 다운로드·공유 → `FileSaver`, 클립보드 → `Clipboard`, CDN 주소 → `Resources`. 그다음 Biome이 `editor*`에서 브라우저 전역을 막음 | — |
| **S4 패널마다 패키지** | 패널 레지스트리, `doc`, 슬라이스 나누기, `ui-fields`, 그때의 창마다 패키지(1차에 내림) | — |
| **A1 AI 기반** | `propsJsonSchema`, `director`(photo의 패키지), `director-tools`(document, render), `editor-ai`(창의 Director, 로컬 Principal, 호출 기록), 제안 상태(`editor`), 테스트 빌드의 MCP 클라이언트. 웹에서는 페이지 안에서만 돌고 밖에 내놓지 않음 | — |
| **A2 외부 MCP + desktop** | `director-mcp-http`, `platform-desktop`, `distribution-desktop`(AgentHost), `apps/desktop`(빌드를 싣고 사용자 프로토콜로 서빙, preload의 `agentHost`, `electron-updater`, macOS 서명·공증), 짝짓기와 동의, Playwright의 Electron E2E. Claude Desktop과 Claude Code로 직접 확인 | A1 |
| **W PWA** | 지금 있는 manifest에 `file_handlers`(OS에서 이미지를 바로 엶, **됨** 2026-10-02), 오프라인 캐시(서비스 워커: 사용자 결정 기다림) | — |
| **나중** | 창 안의 AI(`assistant`, `AiPort` 구현, BYOK면 `SecretStore`), Windows 배포 | 사용자 결정 |

순서: A1 → A2. video의 일정과 묶여 있지 않습니다(2026-10-02). video의 `docs/next-steps.md` A15–A19에는 아직 "photo가 A18을 기다린다"고 적혀 있으니, 그쪽을 볼 때 이 문서가 맞는 것으로 봅니다.

## 진행 기록 (2026-10-01–10-08)

끝나서 커밋한 것(단계마다 lint·typecheck·build, 정적 출력이 기준과 같음, E2E 통과):

- S1 `b8bbda0` 패키지 소스를 `src/`로, `tools` → `engine-tools` · `6932add` 패키지마다 typecheck·Vitest(`packages/config`)
- S2 `db089db` 앱 → `apps/web`, Turborepo · `3c61535` `@photo/ui`(shadcn) · `388aabe` `@photo/editor` · `8a6a3dc` `@photo/site` · `2c0d16e` `@photo/distribution-web`(광고·분석·Provider, `startWebDistribution`). Vercel은 저장소 루트에서 빌드하고 루트의 `vercel.json`이 `apps/web/out`을 내놓음.
- S3 플랫폼: `packages/platform`(`Settings`, `FileStore`, `FileSaver`, `Clipboard`, 계약 테스트), `platform-memory`, `platform-web`. 에디터는 `src/shared/platform`만 쓰고 Biome이 브라우저 전역과 구현 패키지를 막음. 계획과 다른 이름: `PhotoLibrary` 대신 `FileStore`. `Resources`(CDN 주소)는 만들지 않음: CDN 주소는 상수(`packages/editor/src/shared/config/cdn.ts`, 엔진 레이어 폴더).
- S4 패널 레지스트리(`shared/panels`), `doc`(스토어는 `edit()`으로 커밋만), 슬라이스 나누기, `ui-fields`, 에디터의 공개 API `src/index.ts` 하나, 패널마다 패키지, FSD 레이어 방향을 Biome으로 검사. 그때의 창 패키지는 1차(2026-10-08)에 내렸고, 지금은 홈·비기너·샘플·AI 패널입니다.
- A1 `packages/director-mcp`(MCP 기계, scope `read`·`render`·`propose`·`write`), `packages/director-tools`(속성 스키마 → JSON Schema, document·render provider, 창이 채우는 `Deps`), 제안 상태(`features/proposal`: 사진마다 초안, Accept = 편집 하나·Undo 한 번, 사람이 고치면 버림), `packages/editor-ai`(창의 Director, 호출 기록, 테스트 빌드의 `window.__photoE2E.callTool`). 일반 웹 빌드는 Director를 싣지 않음(`NEXT_PUBLIC_E2E`일 때만).
- A2 `packages/director-mcp-http`(localhost Streamable HTTP, 짝지은 에이전트의 bearer 토큰을 매번 확인, Origin·Host 검사, 토큰은 해시만), `AgentHost`(+ 계약), `packages/platform-desktop`, `packages/distribution-desktop`, `apps/desktop`(Electron, `app://photo/`, `electron-updater`(공개 저장소 `toollyst/photo-desktop`), macOS universal dmg, 포트 17468), 시스템이 넘긴 파일 열기(`OpenedFiles`), CSP, 에디터의 화면 글은 호스트의 `words`. Electron E2E(짝짓기 → HTTP → 제안 → Accept, 모드 바꾸기·지우기(401), 웹 페이지 Origin 403).
- **계획과 다른 것**: 모드는 처음 부를 때가 아니라 **짝지을 때** 고릅니다(처음 부를 때 물으면 에이전트의 연결 시간 제한 안에 사람이 답해야 함). 짝짓기에서 무엇이 어디로 가는지 먼저 보여 주는 것이 동의입니다.
- Claude Desktop 확장(2026-10-08, `npx mcp-remote` 대신 .mcpb): `packages/director-mcp-claude`(MCPB 0.3, 의존성 없는 stdio↔HTTP 다리), Install in Claude Desktop(`AgentHost.installClaudeExtension`), `DIRECTOR_INSTRUCTIONS`, desktop E2E `claude-extension.spec.ts`. 실제 Claude Code로 붙여 제안까지 확인함.
- 긴 호출의 진행(2026-10-22): 도구의 `context.progress`(생성은 생성기의 단계, `manage_model` download는 받은 %)가 그 호출의 진행으로 에이전트에 갑니다. 창의 Director는 세션마다 `notify`(`AgentSessions.open`의 세 번째 인자)로 보내고, desktop은 IPC `agents:notify`로 main에, main은 `sessionNotices`로 그 세션에서 도는 요청에 나눠 줍니다. `director-mcp-http`는 `progressToken`을 주고 `text/event-stream`을 받는 요청에, 첫 진행이 오면 SSE로 바꿔 진행과 마지막 답을 보냅니다(진행이 없으면 지금처럼 JSON). Claude Desktop 다리는 스트림 답을 오는 대로 넘깁니다. `run` 안의 호출의 진행은 그 실행의 진행이고, 줄지 않게(MCP 규칙) 앞보다 작으면 하나 더한 값입니다.
- **남은 것**: macOS 서명·공증(Apple Developer ID 필요, 없으면 자동 업데이트도 안 됨), 첫 릴리스, Claude.app에 확장 설치해 확인, Windows.

## 7. 아직 정하지 않은 것

- ~~툴마다 MCP 도구 하나인가, `add_tool` 하나 + 툴 스키마 조회인가~~ → **`add_tool` 하나 + `get_tool`로 조회**(2026-10-02). 모든 툴과 수동 레이어의 폼을 JSON Schema로 내면 합계 205 KB(107개)라 `tools/list`에 다 싣지 않습니다(지금 목록은 `LISTED_TOOLS` 몇 개, 나머지는 `run`·`help`: [desktop-strategy.md](desktop-strategy.md) §1), `values`는 필드별 맵이라 그 세 도구(`add_tool`, `add_layer`, `set_values`)만 strict가 아닙니다(값은 툴의 Zod로 검사하고 맞지 않는 필드를 말해 줌).
- 창 안의 AI의 모델: BYOK, 우리 AI, 또는 둘 다. 우리 AI면 프록시 서버와 무료 한도(대전제 2를 바꾸는 일).
- Windows 배포와 서명을 언제 할지.
