# AGENTS.md

photo.toollyst.com 에서 작업하는 모든 에이전트가 반드시 지켜야 하는 규칙입니다.

## 프로젝트 개요

- **사진 관련 도구(기능)를 모아서 제공하는 서비스입니다.** 도구는 매일, 매주, 또는 수시로 하나씩 추가됩니다.
- **로그인과 결제는 없습니다.** 수익원은 광고뿐입니다.
- **서버가 없습니다.** 사진 처리는 브라우저에서 합니다(Canvas, OffscreenCanvas, Web Worker, WASM 등). 사용자의 사진을 서버로 업로드하지 않습니다.
  - 예외는 AI 하나이고 opt-in입니다: desktop 앱에서 사람이 직접 짝지은 에이전트(Claude Code 등)가 사진을 보겠다고 할 때만 그 에이전트에게 그림이 갑니다. 짝지을 때 무엇이 어디로 가는지 먼저 보여 줍니다(Connections).
- **UI/UX는 최고 수준이어야 합니다.** 아래 UI/UX 원칙을 따릅니다.
- **기능은 포토샵·일러스트레이터·라이트룸만큼, 에디터는 우리 것**(사용자, 2026-10-11, 라이트룸은 2026-10-19): 세 프로그램의 기능을 충실히 지원하되 그 화면을 따라 만들지 않습니다. 같은 기능이어도 경험(UI·UX·DX)을 앞에 두고 더 쉽고 더 직관적으로, AI 시대의 방식(말로 시키고, 보고, 고르기)으로 만듭니다([docs/roadmap.md](docs/roadmap.md) §0).
- **파일의 사본은 사람이 고른 동작으로만**(사용자, 2026-10-08, 2026-10-19): 앱이 알아서 사람의 파일을 복사해 두지 않습니다. 작업은 원본의 참조 + 우리 설정이고, 사본은 사람이 고를 때만 생깁니다(Export, Export › Project). 앱이 만든 픽셀(굽기 결과)은 사본이 아닙니다.
- 저장소 구조(video와 같게, 패널마다 패키지)·AI(MCP)·플랫폼(데스크톱) 계획은 [docs/ai-and-platform.md](docs/ai-and-platform.md)에 있습니다. 2026-10-01부터 실행 중이고, 어디까지 했는지는 그 문서의 "진행 기록"에 적습니다. 에이전트가 사람만큼 하게 하는 계획(창, 레시피, 빈 캔버스, 일러스트레이터)은 [docs/agent-parity.md](docs/agent-parity.md)에 있습니다. desktop을 Claude로 다루는 포토샵 + 일러스트레이터 + 라이트룸으로 만드는 전략(토큰, UX, 단계)은 [docs/desktop-strategy.md](docs/desktop-strategy.md)에 있습니다. 기기에서 도는 전용 모델(얼굴·물체 이해, 지우기·키우기, 생성)과 그것을 사람의 화면·에이전트가 쓰는 계획은 [docs/local-models.md](docs/local-models.md)에 있습니다. 1차(디자인 캔버스에서 정한 화면: 홈, AI 연결, 비기너 편집, 샘플)와 2차의 범위, 웹·desktop을 따로 조립하는 구조, 단계는 [docs/release-plan.md](docs/release-plan.md)에 있습니다. 기능의 순서(포토샵·일러스트레이터 기능, 기기 모델, 툴 재배분, LLM 최적화, 배포)는 [docs/roadmap.md](docs/roadmap.md), 1·2·3차에 무엇을 넣고 언제 했는지는 [docs/releases.md](docs/releases.md)에 있습니다. 차수는 사용자가 정하고 로드맵과 다를 수 있습니다. 3차는 1·2차 동안 계획만입니다.

## 대전제: Vercel 무료(Hobby) 플랜 배포

모든 변경은 아래 세 가지를 만족해야 합니다.

1. **항상 최적화한다.**
   - 라우트는 정적 렌더링(`○ Static`)이 기본입니다. 변경 후 `pnpm build` 출력에서 라우트가 `ƒ (Dynamic)`로 바뀌었다면 그럴 만한 이유가 있어야 합니다.
   - 번들, 폰트, 네트워크 요청을 최소화합니다. 무거운 라이브러리는 동적 import하거나 더 가벼운 대안을 먼저 검토합니다.
2. **Edge Function(서버 함수 포함)은 최소한으로만 쓴다.**
   - `next.config.ts`는 `output: 'export'`(완전 정적 빌드)로 설정되어 있습니다. 그래서 Vercel에서 함수가 하나도 실행되지 않습니다.
   - 이 설정에서는 다음을 쓸 수 없습니다. 클라이언트에서 처리할 방법을 먼저 찾습니다.
     - `middleware.ts` / `proxy.ts`
     - Server Action
     - 동적 Route Handler
     - 요청 시점 렌더링: `cookies()`, `headers()`, `searchParams` 기반 서버 렌더링
   - 동적 세그먼트(`[slug]`)는 `generateStaticParams`로 빌드할 때 모두 생성해야 합니다.
   - 서버 기능이 정말 필요해지면 `output: 'export'`를 임의로 빼지 말고 먼저 사용자와 상의합니다.
3. **에셋을 절대로 Vercel에서 처리하지 않는다.**
   - `next.config.ts`의 `images.unoptimized: true`를 유지합니다. Vercel Image Optimization을 다시 켜지 않습니다.
   - 이미지나 파일 같은 무거운 에셋은 외부 스토리지/CDN에 둡니다.
   - **폰트는 반드시 CDN(Google Fonts)에서 불러옵니다.** `next/font`나 `next/font/local`, `public/`에 폰트 파일을 두는 방식은 쓰지 않습니다. 모두 폰트 파일이 Vercel에서 서빙됩니다. 예전에 이 방식으로 장애가 난 적이 있습니다.
     - `app/layout.tsx` `<head>`의 Google Fonts `<link>`(preconnect 포함)로 불러옵니다.
     - font-family는 `packages/ui/src/styles/globals.css`의 `@theme inline`에 정의합니다.
     - 폰트를 추가할 때는 같은 URL에 family를 추가하고, 필요한 weight만 요청합니다.
   - **무거운 코드(WASM, AI 모델, 디코더)는 번들에 넣지 않고 공개 CDN(jsDelivr, Hugging Face)에서 필요할 때 불러옵니다.** 버전이나 커밋을 URL에 고정하고, `import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url)`로 불러옵니다. 앱 쪽 URL은 `packages/editor/src/shared/config/cdn.ts`, 엔진 레이어의 URL은 그 레이어 폴더에 둡니다.
   - **우리 이미지(샘플 사진, 공유 이미지 등)는 공개 저장소 `toollyst/assets`에 올리고 jsDelivr(`cdnConfig.assets`, 태그 고정)로 불러옵니다.** 이 저장소는 프로젝트 옆 `../assets`에 체크아웃합니다. 파일을 바꾸거나 추가한 뒤 `pnpm assets:publish`를 실행하면 저장소 생성, 커밋과 push, 다음 태그(`v2`…), `cdnConfig.assets`의 태그 변경, jsDelivr 확인까지 한 번에 합니다(`--dry-run`으로 미리 보기). 바뀐 `cdn.ts`는 커밋한 뒤 배포합니다. 사진 출처는 그 저장소의 `CREDITS.md`에 적습니다. 개발 중에는(웹·desktop의 `pnpm dev`) `scripts/assets-server.mjs`가 그 체크아웃을 빈 포트로 서빙하고 `NEXT_PUBLIC_ASSETS_URL`로 넘기고 배포판이 그것을 호스트의 `assets`(`registerHost`)로 에디터에 주므로, 올리기 전의 파일(새 샘플 등)이 바로 보입니다. 빌드와 배포는 늘 CDN 태그입니다.

## 아키텍처: FSD (Feature-Sliced Design)

**저장소 구조를 video와 같게 옮기는 중입니다**([docs/ai-and-platform.md](docs/ai-and-platform.md) §3, §6). 지금은 Turborepo 워크스페이스입니다. 옮기는 단계가 끝날 때마다 이 문서를 고칩니다.

- **에디터**(워크스페이스의 셸, 사진 상태, 여러 패널이 함께 쓰는 기능)는 `packages/editor/src`(`@photo/editor`)에 있고, 안은 아래 FSD 레이어 그대로입니다. 패키지 안에서는 상대 경로로 import합니다. 라우터도 패널도 모릅니다: 링크와 이미지는 배포판이 `registerHost`로(`shared/host`), 패널은 `registerPanels`로 넘기고, 셸은 `StudioShell`입니다. **공개 API는 `packages/editor/src/index.ts` 하나입니다**(클라이언트 코드용). 패널 패키지와 사이트는 여기서만 가져오고, 필요한 것이 없으면 그 파일에 한 줄 더합니다. 서버 컴포넌트는 `@photo/editor/config`(제품 설정), `/host`, `/platform`을 씁니다. 디자인 토큰과 유틸리티는 `packages/editor/src/styles/editor.css`입니다.
- **사이트**(Start 글, 도구 페이지, 도구 목록, not-found, 메타데이터·JSON-LD, robots·sitemap·llms.txt·manifest)는 `packages/site/src`(`@photo/site`)이고, 안은 FSD입니다. `next`를 import하지 않습니다: 링크는 에디터의 호스트(`@photo/editor/host`의 `Link`), 메타데이터는 일반 객체(`PageMetadata`)이고, 앱의 라우트가 Next의 `Metadata`·`MetadataRoute`에 넣어 컴파일러가 맞는지 봅니다. 페이지마다 진입점이 있고(`/home`, `/tool`, `/tools-index`, `/not-found`), React가 없는 데이터는 `/seo`입니다.
- **플랫폼**(`packages/platform`, `@photo/platform`)은 기기가 해 주는 일의 인터페이스입니다: `Settings`(작은 설정값), `FileStore`(기기에 두는 파일: 사진 기록), `FileSaver`(다운로드·공유), `Clipboard`, `OpenedFiles`(시스템이 열어 달라고 넘긴 파일: desktop의 File › Open·Finder·Dock·실행 인자, 웹은 설치한 앱의 "Open with"(`launchQueue`, manifest `file_handlers`). 듣는 쪽이 생기기 전에 온 것은 첫 리스너에게 줌: `openedFilesQueue()`. 셸이 `openPhotoFiles`로 엶), `DocumentFiles`(프로젝트 파일 `.toollyst`: 사람이 고른 곳에 저장하고(`saveAs`) 그 자리에 다시 저장(`save`, ⌘S처럼), 시스템이 연 파일의 자리는 `placeOf`. 에디터에서는 `documents()`. 웹은 매번 다운로드, desktop은 저장 대화상자에서 고른 곳이나 연 프로젝트에만 쓰고 그 밖은 대화상자로 물음: `platform-desktop/main`의 `createDocumentWriter`). 그리고 외부 에이전트를 받는 배포판만 갖는 `AgentHost`(짝지은 에이전트, 모드, 세션; `Platform.agents`, 에디터에서는 `agentHost()`, 웹은 null). 구현은 `platform-web`(localStorage, OPFS, 링크 다운로드, 공유 시트, 클립보드), `platform-desktop`(desktop 앱의 preload 다리 `window.photoDesktop` 위: 설정은 창의 localStorage 그대로, 파일은 앱 데이터 폴더, 저장 대화상자; `./main`은 파일의 Node 쪽), `platform-memory`(테스트용)이고, 같은 계약 테스트(`@photo/platform/contract`)를 통과합니다.
  - **에디터는 브라우저 저장소·다운로드·공유·클립보드를 직접 부르지 않습니다.** `packages/editor/src/shared/platform`의 `settings()`, `files()`, `saver()`, `clipboard()`를 씁니다. `localStorage`, `sessionStorage`, `indexedDB`, `navigator.storage`, `navigator.clipboard`, `navigator.share`는 Biome이 에디터에서 막습니다(`noRestrictedGlobals`, `packages/config/biome/editor-platform.grit`). 구현 패키지(`@photo/platform-web` 등)도 에디터에서 import하지 않습니다.
  - `Settings`는 저장소가 막히면 던집니다. 부르는 쪽이 `try`로 받아 자기 fallback을 고릅니다(작업 저장은 끔).
  - 첫 페인트 전에 도는 boot script(문자열)는 웹 구현의 저장소(localStorage)를 같은 키로 직접 읽습니다. 이 문서에서 "localStorage에 저장"이라고 쓴 값은 모두 `settings()`로 읽고 씁니다.
  - 새 기기 기능이 필요하면 인터페이스(`platform`) → 계약 테스트 → 구현(`platform-web`, `platform-memory`) 순서로 더합니다.
- **패널 패키지**(`packages/editor-<화면>`: `editor-home`(홈), `editor-beginner`(비기너 편집기), `editor-samples`(샘플 화면), `editor-ai`(AI 화면과 창의 Director))는 화면 하나씩입니다. `@photo/editor`의 공개 API(와 `/host`, `/platform`), `@photo/ui`, `@photo/ui-fields`, 엔진 패키지만 import합니다. **패널끼리는 서로 import하지 않습니다**: 두 패널이 같이 쓰는 것은 에디터에 두고 공개 API로 내놓습니다. 라우터, 구현 패키지, 브라우저 저장소도 에디터와 같이 막혀 있습니다(Biome, `packages/editor-*/**`). 새 패널은 패키지 하나(패널 정의를 내놓는 `src/index.ts`)와 배포판의 등록 한 줄입니다.
- **웹 배포판**(`packages/distribution-web`, `@photo/distribution-web`)은 웹에서 내놓는 것을 조립합니다: 스튜디오(`Workspace`: 홈·비기너·샘플 패널과 Mac 앱 권유 히어로(`desktopAppPanel`)의 등록, `StudioShell`, 샘플은 assets CDN), 플랫폼(`createWebPlatform()`), 광고(AdFit, 자리를 정할 때까지 등록하지 않음), 분석(GA), Provider(테마는 시스템을 따름, 툴팁, 토스트). 라우터를 모릅니다: 앱이 시작할 때 Next의 `Link`, `Image`, `Script`를 `startWebDistribution`으로 넘기고, 배포판이 에디터의 호스트와 플랫폼(`registerPlatform`)을 등록합니다.
- **desktop 배포판**(`packages/distribution-desktop`)은 desktop 앱에서 내놓는 것을 조립합니다: 스튜디오(홈·비기너·샘플·AI 패널(`agentsPanel`), 샘플의 "Make one with my photo"는 `startWithAi`), `createDesktopPlatform(windowBridge)`, 에이전트 세션(`startAgents()`), 호스트의 말(`words`: "this app"). 광고·분석·사이트는 없습니다. 에디터의 화면 글에서 "this browser", "this tab"은 직접 쓰지 않고 `hostWords()`·`deviceTitle()`(`@photo/editor/host`)를 씁니다.
- **웹에서 Mac 앱으로**: 웹은 desktop 앱을 권합니다(사이트의 `/desktop` 페이지: 앱이 더하는 것, 브라우저와 비교, Claude 연결 단계, FAQ, `SoftwareApplication` JSON-LD; 홈 위의 "Make it with AI in the Mac app"(`distribution-web`의 `desktopAppPanel`, `home-hero` 자리); 홈 아래 Start 글의 "Want more? Get the Mac app"; 샘플의 "Make one with my photo"). 다운로드 주소는 `siteConfig.desktopDownload.mac`이고 첫 릴리스 전에는 null이라 "Coming soon for Mac"(링크 없음)이 나옵니다. 릴리스는 공개 저장소 `toollyst/photo-desktop`(소스 저장소는 비공개), `.dmg`는 고정 이름 `Toollyst-Photo.dmg`(universal). 코드에서 페이지를 옮길 때는 `useHostNavigate()`(웹은 Next 라우터, 열린 사진이 남음).
- **앱**(`apps/web`)은 조립만 합니다: 라우트(`app/`), 시작(`src/app/host.ts`: 루트 layout과 클라이언트 Provider가 함께 import해서 서버·클라이언트 모듈 그래프 둘 다에서 `startWebDistribution`을 부름), 폰트, 스타일 진입점(`src/app/styles/app.css`). 언어마다 루트 layout이 따로입니다(`app/(en)`, `app/ko`: `<html lang>`이 layout의 것이라서). 둘이 같이 쓰는 문서 틀은 `src/app/document.tsx`이고, 404는 문서 전체를 그리는 `app/global-not-found.tsx`입니다(`experimental.globalNotFound`). 아래 "언어" 참고.
- **desktop 앱**(`apps/desktop`, Electron)도 조립만 합니다: 창은 같은 모양의 Next 정적 빌드(`app/`, `src/app`)를 `app://photo/`로 서빙하고, `electron/`은 main(창, 메뉴, 파일·저장·클립보드 IPC, CSP(빌드와 고정한 CDN만, HEIC 디코더 때문에 `unsafe-eval`), `mailto:`·웹 링크는 밖에서 엶, `electron-updater`), `open-files.ts`(File › Open ⌘O, macOS `open-file`, 실행 인자; `electron-builder.yml`의 `fileAssociations`. `.toollyst` 프로젝트는 경로와 함께 넘겨 그 자리에 다시 저장할 수 있음), preload(다리, 채널은 `channels.ts`), `agents.ts`(짝짓기 `agents.json`, `director-mcp-http` 서버 `127.0.0.1:17468/mcp`, 세션을 창의 Director로 넘김)입니다. 창 코드는 Node·Electron을 import하지 않고, main은 에디터를 import하지 않습니다(Biome). `pnpm --filter @photo/desktop dev`(Next dev + Electron), `package`(서명 없는 macOS 빌드, `electron-builder.yml`).

```text
apps/web/
app/            Next.js 라우팅 전용 (layout.tsx, page.tsx 등). 로직/UI 금지 — src/ 에서 import 만
pages/          README.md 만 둔다. 절대 코드를 넣지 않는다 (Pages Router 방지용 placeholder)
src/
  app/          앱 전역 설정: providers/, styles/
  pages/        화면 단위 조합
  widgets/      독립적인 큰 UI 블록
  features/     사용자 행동 단위 기능
  entities/     비즈니스 엔티티
  shared/       재사용 코드: lib/, ui/ (ui/shadcn 포함)
```

- 레이어 의존 방향은 `app → pages → widgets → features → entities → shared`입니다. 위 레이어만 아래 레이어를 import할 수 있습니다. Biome이 에디터, 패널 패키지, 사이트의 레이어 폴더마다 검사합니다(`biome.json`의 `packages/*/src/<레이어>/**` 블록: 아래 레이어와 자기 슬라이스의 `ui`·`model`·`lib`만).
- 같은 레이어의 슬라이스끼리는 서로 import하지 않습니다.
- **한 슬라이스는 한 가지 일을 합니다.** 한 슬라이스만 쓰는 코드는 `shared`가 아니라 그 슬라이스에 둡니다(에디터의 `features/download-image/lib/zip.ts`). 패널의 화면과 여러 곳이 쓰는 상태가 섞여 있으면 나눕니다(샘플: 화면은 패널 패키지 `editor-samples`, 목록·열기는 에디터의 `features/samples`, 만든 기록은 `features/making`).
- 슬라이스는 `index.ts`(Public API)로만 외부에 노출합니다. 내부 파일을 직접 import하지 않습니다.
- 경로 alias는 `@/src/...`를 씁니다.
- **루트 `pages/`에는 절대로 코드를 넣지 않습니다.** FSD의 pages 레이어는 `packages/editor/src/pages/`입니다.

### FSD 밖의 모듈: `packages/`

```text
packages/engine   @photo/engine  캔버스 엔진: 속성 스키마, 레이어 종류, 렌더 워커, 툴(신청서) 계약
packages/engine-tools    @photo/engine-tools   툴 카탈로그: 폴더 하나가 툴 하나(defineTool 신청서)
packages/doc @photo/doc 사진의 문서(단계·그룹·선택)를 읽고 고치는 순수 함수. 사람의 UI와 AI가 같이 씀
packages/editor-*        @photo/editor-<창>     패널 하나씩(photos, layers, canvas, tools, properties, quick, samples). 에디터의 공개 API 위에 만듦
packages/director-mcp        @photo/director-mcp        MCP 기계: 프로토콜, 서버(Caller와 scope), 같은 페이지의 클라이언트, 도구 정의, Zod → JSON Schema. 엔진도 사진도 모름
packages/director-mcp-http   @photo/director-mcp-http   localhost의 MCP Streamable HTTP(세션, bearer 토큰, Origin·Host 검사)와 짝짓기(토큰은 해시만). Node 전용, director만 의존
packages/director-mcp-claude @photo/director-mcp-claude Claude Desktop 확장(.mcpb) 만들기와 그 안의 stdio↔HTTP 다리(의존성 없음, Node 18+, 세션이 끝나면(404) 다시 initialize, 앱이 꺼져 있으면 initialize를 직접 답하고 앱이 켜지면 tools/list_changed). Node 전용, 아무 패키지도 import하지 않음. desktop 빌드가 다리를 `dist/claude-extension.js`로 묶음
packages/director-tools @photo/director-tools Director가 내놓는 것: document(읽기와 모든 편집), render, check(숫자로 보기). 창이 채우는 Deps를 받음
packages/editor-ai @photo/editor-ai 창의 Director: provider를 스토어·제안 상태·렌더 워커에 묶음, 호출 기록, 테스트 빌드의 MCP 클라이언트
packages/ui-fields       @photo/ui-fields       프로젝트 없이 쓰는 컨트롤: IconButton, HelpTip, NumberInput. @photo/ui만 의존
packages/platform        @photo/platform        기기 인터페이스(Settings, FileStore, FileSaver, Clipboard)와 계약 테스트
packages/platform-web    @photo/platform-web    브라우저 구현
packages/platform-desktop @photo/platform-desktop desktop 앱 구현(preload 다리 위)과 `./main`(데이터 폴더의 파일, Node)
packages/platform-memory @photo/platform-memory 메모리 구현(테스트용)
packages/locale-ko       @photo/locale-ko       한국어 세트: 영어 글 → 한국어. 아무것도 import하지 않는 데이터, /ko 페이지에서만 로드
```

- pnpm 워크스페이스 패키지입니다(`pnpm-workspace.yaml`). 소스(TypeScript) 그대로 쓰고, Next가 `transpilePackages`로 빌드합니다.
- FSD 레이어가 아니라 외부 패키지처럼 취급합니다. `src/`의 어느 레이어든 `@photo/engine`, `@photo/engine-tools`를 import할 수 있습니다.
- `@photo/engine`은 앱(`@/...`)과 `@photo/engine-tools`를 import하지 않습니다. React는 타입으로만 씁니다. 외부에는 `index.ts`로만 노출합니다.
- `@photo/engine-tools`는 `@photo/engine`과 아이콘(`lucide-react`)만 import합니다. 픽셀 처리 코드나 UI 코드를 두지 않습니다.
- `@photo/doc`는 `@photo/engine`과 `@photo/engine-tools`만 import합니다. 스토어, React, 렌더 워커, MCP를 모릅니다.
- `@photo/director-mcp`는 아무 패키지도 import하지 않습니다(zod만). `@photo/director-tools`는 `director`, 엔진 패키지, `doc`만 import하고 스토어·React·렌더 워커를 모릅니다(창이 `Deps`로 채움).
- `@photo/ui-fields`는 `@photo/ui`만 import합니다. 사진, 호스트, 에디터 상태, 엔진을 모릅니다(엔진의 속성 스키마에 묶인 컨트롤은 에디터의 `features/step-form`).
- `@photo/platform`은 아무것도 import하지 않고, 구현(`platform-*`)은 `@photo/platform`만 import합니다.
- 이 경계는 Biome(`noRestrictedImports`)이 검사합니다.
- **패키지의 이름과 의존 방향은 [docs/repo-structure.md](docs/repo-structure.md)를 따릅니다**(사용자, 2026-10-19): 이름은 `<영역>-<도메인>-<구현·다리·부분>`(표에 없는 영역·도메인은 만들지 말고 물음), **의존은 패키지끼리도 도메인끼리도, dev 의존까지 한 방향**(쌍방이어야만 풀리면 멈추고 물음). 패키지의 시험은 자기가 기대는 것으로만 자기 기능을 보고, 여러 패키지를 잇는 시험은 `test-*` 패키지에 둡니다. 다른 패키지의 파일을 상대 경로나 `fs`로 읽지 않습니다.
- 워커 전용 코드(`layers/*/render.ts`, `render/worker.ts`와 그것이 부르는 `render/`의 모듈: 머리 주석이 "Worker only")는 메인 스레드 코드에서 import하지 않고, 엔진의 `index.ts`로 내보내지 않습니다.

### 워크스페이스 구조

| 무엇 | 어디에 |
| --- | --- |
| 라우트 | `app/(en)/(workspace)/`와 `app/ko/(workspace)/` — 공통 layout이 스튜디오(`StudioShell`)를 그리고, 각 `page.tsx`는 홈의 카드 아래에 나올 글(SEO용: 사이트의 Start, 도구 페이지, `/desktop`)만 렌더링. 한국어 쪽은 같은 페이지에 `'ko'`만 넘김 |
| 셸 조합 | `packages/editor/src/pages/studio`(`StudioShell`): 사진이 없으면 `home` 자리, 열리면 `editor` 자리와 `overlay` 자리. 어디서나 되는 것: 드롭·붙여넣기·시스템이 넘긴 파일, Undo/Redo, 앱 메뉴(Settings… ⌘,, New canvas, Export as SVG, lab의 Save as Sample, Help › Send Feedback), 설정 다이얼로그, 제안 동기화, 레시피 링크, 작업(works) 저장과 예전 사진 기록의 migration(한 번), 피드백 대화상자, 주소와 떠나기 확인(아래 줄). 셸은 화면을 import하지 않고 자리(`Place`)에 등록된 패널을 그림 |
| 주소와 뒤로 가기 | 경로 그대로(쿼리 아님, 사용자 2026-10-11): 홈은 그 페이지의 주소(`/`, `/ko`, 도구 페이지)이고 스튜디오 자신의 홈은 선반도(`/recent`, `/samples`: 탭을 고르면 push, `pages/studio/model/shelf.ts`의 `useHomeShelf`·`showShelf`; 선반은 홈이 사라져도 남아 사진에서 Back하면 연 선반이 그 스크롤 그대로 나오고(`Masonry`의 `startAt`), 샘플 목록도 기억해 빈 격자가 보이지 않음. 도구 페이지는 주소를 바꾸지 않고 선반만 기억), 손대지 않은 샘플은 `/samples/<id>`, 그 밖의 사진은 작업 `/works/<사진 id>`(`/ko/…`도). `pages/studio/model/navigation.ts`(`startStudioPaths`, `goHome`)가 스토어를 따라 브라우저 history에 직접 `pushState`(Next 라우터가 아님: 스튜디오가 다시 마운트되지 않고 desktop도 같음): 홈에서 연 사진은 push(그래서 Back은 홈, Forward는 메모리에 남은 그 사진), 편집한 샘플은 그 자리에서 작업 주소로 replace, 에이전트가 연 사진도 push. 상단 바의 Toollyst Photo는 `goHome`(홈에서 왔으면 `history.back()`). 주소로 들어오면(새로고침, 공유한 샘플 링크) 그것을 열고, 없는 id는 홈과 toast(404가 아님). 첫 페인트 전 boot script(`studioBootScript`, `@photo/editor/paths`, 두 앱의 `<head>`)가 `data-studio-opening`을 달아 홈을 숨김(깜빡임 없음). 호스트: `apps/web/vercel.json` rewrites(함수 없음), E2E `serve.mjs`, 개발 때만 Next `rewrites`, desktop `serveBuild`가 그 경로를 스튜디오 HTML로. 순수 부분은 `shared/lib/studio-path.ts`(Vitest) |
| 떠나기 확인 | `widgets/leave-guard`: 잃을 것이 있으면 묻습니다. 홈으로(상단 바·브라우저 Back) 갈 때는 사진이 이 창에 남으므로 홈에서 다시 못 찾는 것만: Recent가 꺼졌는데 연 뒤 편집함(`not-kept`: Stay, Leave anyway, Export…(`requestExport` → 화면의 Export가 열림), Turn on Recent), 저장 실패(`save-failed`). Back은 취소할 수 없어 사진 주소를 다시 push하고 묻고, 떠나면 `history.back()`. Leave anyway는 그 편집까지 놓아 줌(다시 편집하면 또 물음). 창을 닫거나 새로고침할 때(`beforeunload`, 웹만: desktop은 호스트의 `asksBeforeClosing: false`, Electron에서는 조용히 안 닫히므로)는 열린 모든 사진에 대해 위의 것 + 저장 중(`saving`), 편집했는데 기기가 원본을 다시 못 찾음(`pick-again`), 수락하지 않은 제안(`proposal`), 사람이 시작한 내보내기·굽기(`busy`, `holdingLeave`). 브라우저의 기본 대화상자라 이유는 말하지 못함. "연 뒤 편집함"은 `entities/photo`의 `editedSinceOpen` |
| 패널 레지스트리 | `packages/editor/src/shared/panels` — 패널은 `definePanel({ id, title, icon, places, overlay, boot })`로 한 번 정의하고(패널 패키지의 `src/widgets/<화면>/panel.ts`), 배포판의 `workspace.tsx`에 한 줄로 등록(`'use client'`: 클라이언트 그래프에서 등록한 뒤 셸을 그리는 `Workspace`를 내놓고, 앱의 layout·page가 그것을 씀). 스튜디오의 자리: `home`(홈 전체), `home-hero`(홈 위: desktop은 AI의 구와 Start with AI, 웹은 Mac 앱 권유), `editor`(편집기), `dock-end`(독 끝: AI의 구), `overlay`(편집기 위의 층: **채운 패널을 모두** 등록 순서로 그림, 샘플 카드·다시 보기 다음에 AI 층). 처음 채운 패널 하나만 그리는 자리와 모두 그리는 자리(`STACKED`)가 있음. |
| 설정 | `packages/editor/src/widgets/settings-dialog`(`SettingsDialog`, 셸이 그림)와 `shared/settings`(`openSettings(칸)`, `SettingsButton`, 칸의 부품 `SettingsGroup`·`SettingsRow`·`SettingsNote`) — 하나의 다이얼로그, 왼쪽에 칸(좁으면 위의 한 줄). 에디터의 칸: General(호스트의 언어가 둘 이상일 때: 웹), On this device(모델 받기·업데이트·지우기·취소, `shared/models`), Your work(Recent 보관 `setWorksKept`, 끌 때 물음; 내 레시피 링크 복사·지우기, 지운 것은 그 줄에서 Undo), Keys, About(버전은 호스트의 `version`: desktop은 package.json, 피드백). 패널은 정의에 `settings`(칸: `order`로 자리, AI는 `editor-ai`의 `aiSettings` = 예전 Connections)와 `keys`(Keys에 나올 키 묶음, 비기너는 `BEGINNER_KEYS`)를 더함. 들어가는 길: 홈 오른쪽 위와 편집기 상단 바의 톱니(피드백 옆), desktop 앱 메뉴 Settings… ⌘,(`AppCommand` `settings`), Agents › Connections…와 구의 연결 설정은 AI 칸(AI가 없으면 Start with AI). 지금 있는 설정만 둠(사용자, 2026-10-11) |
| 패널 사이 넘기기 | 패널끼리는 서로 import하지 않고 콜백 prop도 받지 않음. 배포판이 에디터의 등록 함수로 정함: `handleMakeOne`(샘플의 "Make one with my photo": desktop은 AI 시작, 웹은 `/desktop`), `handleLutFiles`, `registerSampleSource`(`@photo/editor`의 `entities/sample`: 홈의 목록과 주소·작업이 샘플을 다시 여는 곳이 같음). |
| 화면(1차) | 디자인 캔버스의 프로덕션 화면이 1차의 전부(docs/release-plan.md). 웹·desktop 모두 **라이트·다크, 시스템 설정을 따름**(next-themes `defaultTheme="system"`), **Quick/Pro는 내림**(2026-10-08), ⌘K·투어·헤더 없음. 홈 `packages/editor-home`(`HomeScreen`: `home-hero`, Open a photo ⌘O·New canvas ⌘N, Recent \| Samples 폭포수(`@tanstack/react-virtual`의 `lanes`, 사진 비율로 높이를 미리 앎), 스크롤하면 글이 사라지고 카드가 올라옴(CSS scroll-driven, `home-fade`·`home-dim`), `NewCanvasDialog`, Remove from Recent; 샘플은 에디터의 `SampleSource`이고 배포판이 `cdnSampleSource`를 등록, 홈은 `openSample`로 엶). 비기너 편집기 `packages/editor-beginner`(상단 바와 Export, 무대(`widgets/photo-stage`의 `useStageEdit`·`StageHandles` 위, 제안 미리보기와 다시 보기 그림을 사진 상자에 그림), 선택 옆 막대(`defineLayerBar` 등록부: 사진·글자·도형·브러시·판·툴; 사진 전체에 거는 툴의 막대는 `at: 'dock'`이라 룩·조정처럼 독 위 16 px에 뜸(`DockBar`), 사진을 가리지 않음), 레이어 스택(다시 보는 동안 누르면 그때 모습), 독(구분선으로 묶음: Select V·손 H | Add +, Text T, Looks L, Adjust, Crop C | Undo/Redo | `dock-end`(desktop의 구, 채운 패널이 있을 때만 구분선); Looks·Adjust·Crop은 그 아이콘 위로 뜨는 유리 팝오버(2차 V2-16–18): `features/looks-pop`·`adjust-pop`·`crop-pop`, Looks의 줄은 팝오버 폭 끝까지 스크롤하고 양 끝 항목만 안쪽에 두며, 룩은 모두 같은 폭(64 px, 같은 간격)이고 긴 이름은 두 줄(모두 두 줄 자리를 잡아 사진이 한 줄로 섬), Strength는 룩이 있을 때만 스프링으로 커지며 나옴(`Reveal`, 토큰 `ease-spring`), 값은 자 `shared/ui/ruler`, 하나씩만(`useBeginner`의 `pop`), 아이콘을 다시 누르거나 Escape·다른 도구로 닫고 밖을 눌러도 닫히지 않음, 떠 있는 동안 선택 옆 막대는 숨김. 사진의 도구는 사진 자신의 단계(`doc`의 `ownStep`, 룩 안의 것이 아님)이고 선택을 바꾸지 않음. Adjust의 Reset은 `removeTools`로 Undo 하나. Crop의 회전·뒤집기·수평은 `rotate-flip`을 맨 앞에), Add 시트, Export 팝오버(JPEG·PNG·WebP·PDF·PSD·Project, 크기, 실제 용량, 복사), All settings 서랍). 샘플 화면 `packages/editor-samples`(`samplePanel`: 카드와 AI 샘플의 다시 보기 층). AI 화면은 desktop만: `packages/editor-ai`의 `agentsPanel`(홈 히어로, 연결 흐름 03–06, 독 끝의 구와 팝오버, 편집기 위 AI 층 07–10, 닫힘 알림 16, 설정의 AI 칸 `aiSettings`(예전 Connections 17))과 그림 `packages/ui-scene`(`DotOrb`, `DotWater`, `SceneWords`, `AiMark`) |
| 태블릿·폰 | 캔버스의 T·M 페이지 그대로(2026-10-11). 같은 화면을 두 축으로 바꿈: **폭**은 `sm`(640 px) 아래가 폰(CSS `max-sm:`, 구조가 바뀌는 곳은 `@photo/editor`의 `useIsPhone()`), **손가락**은 `pointer-coarse:`(태블릿·폰: 손 도구와 보기 막대 없음(두 손가락으로 이동·확대, `use-stage-gestures`의 두 번 탭은 확대한 사진을 다시 맞춤), 독·상단 바·홈의 누르는 곳 44 px). 태블릿은 데스크탑 배치 그대로. 폰은 손에 닿는 것이 모두 사진 아래: 독은 화면 폭(타일이 폭을 나눔), 레이어는 독 위의 띠(`layer-stack`의 `LayerStrip`: 썸네일, 누르면 이름과 동작(복제·순서·숨김·잠금·지움, 그 행에)이 있는 시트), 선택 옆 막대는 띠 위 한 줄(`DockBar`가 모든 막대를 받고 넘치면 옆으로 스크롤, `SelectionBar`는 그리지 않음), 상단 바는 표시·Export·피드백·설정만(사진 이름은 무대 위). 팝오버였던 것(더하기, 내보내기, ⋯(정렬은 아이콘 한 줄), All settings, 글자 막대의 글꼴(두 칸 격자, 아래에 사진의 색), 홈의 New canvas(크기 두 칸, 배경 네 타일, Create 가득; 태블릿은 대화상자에 같은 타일·버튼))은 아래에서 올라오는 시트(`shared/ui/phone-sheet`의 `PhoneSheet`: shadcn Drawer, 아래로 밀면 닫힘). 독 팝오버는 화면 폭(조정의 원은 옆으로 스크롤, 자르기의 돌리기·뒤집기는 다음 줄), 꼭지는 그 아이콘 위(`PopArrow`가 잼). 세로로 든 손(폰, 태블릿 세로 `sm:pointer-coarse:portrait:`)에서는 무대가 사진 아래에 독 팝오버의 자리를 남겨 팝오버가 사진(자르기 손잡이)을 가리지 않고, 태블릿의 더하기 시트는 독 바로 위. 편집기 전체가 `touch-manipulation`(두 번 빠르게 눌러도 페이지가 확대되지 않음). 홈은 키 표시를 숨기고 설명이 다음 줄, 설정은 화면을 채우고 칸이 맨 위 한 줄(제목은 읽는 이만), 샘플 카드는 위의 짧은 카드(요청 글·각주 없음, 버튼은 위아래), 다시 보기는 진행이 위, Make one이 아래 가득. 폰 폭의 마우스 창은 보기 막대가 무대 오른쪽 위 |
| 사이트 글 | `packages/site/src/pages/home`(홈의 카드 아래 Start 글), 도구 페이지 `packages/site/src/pages/tool`(내용은 `content/<slug>.ts`, 드롭 영역이 그 도구를 열리는 사진에 레이어로 넣음), 도구 목록 `packages/site/src/pages/tools-index` |
| 작업(works)과 Recent | `packages/editor/src/entities/work`, `features/works` — **사진의 사본을 두지 않음**(사용자, 2026-10-08): 작업 = 원본의 참조(플랫폼 `PhotoSources`: 웹은 File System Access 핸들을 IndexedDB에, desktop은 경로) + 우리 설정(문서, 에셋, 썸네일). 핸들이 없으면(Safari·iOS·Firefox, 붙여넣기) 다시 열 때 "Pick the photo again"(크기·모양이 다르면 알림). 바뀐 뒤 600 ms에 저장, 설정 `toollyst:works`가 `'off'`면 안 함. 샘플은 편집한 뒤에만 Recent에 들어가고(손대지 않은 샘플은 그냥 샘플: origin `asOpened`), 그 작업의 원본은 샘플 자신이라(`WorkSource` `{ kind: 'sample', id }`) 다시 열 때 샘플 소스에서 엶("Pick the photo again" 없음). 주소로 연 작업을 브라우저가 다시 읽게 허락해야 하면 Pick again 대화상자가 Allow로 물음(`permission`). **사람의 파일에서 온 에셋도 사본을 두지 않음**(사용자, 2026-10-19): 에셋마다 어디서 왔는지를 적고(`setAssetOrigin`: 파일 전체(Add › 그림), PSD 레이어의 픽셀(`psd` 키), SVG 안 그림(`svg` 순번), 프로젝트 파일 안 에셋(`project` id); 종류는 `shared/lib/asset-part.ts`), 기기가 그 파일을 다시 찾을 수 있으면 작업에는 참조만(`WorkRecord.linked`, 작업 형식 v2, v1은 그대로 읽음; 무엇을 참조·보관할지는 `entities/work`의 `workAssets`). 다시 찾을 수 없는 것(붙여넣기, 앱이 구운 픽셀, 웹에서 핸들이 없는 파일)만 작업에 둠. 다시 열 때 그 파일에서 같은 읽기로 다시 만들고(`features/open-photo/lib/linked-parts.ts`), 없으면 작업을 열기 전에 "Where is {name}?"(찾기 / Open without it, 하나씩; 빼고 열면 그 레이어는 그리지 않고 참조는 남아 다음에 또 물음). 기기의 참조는 여러 작업이 같이 쓰므로(desktop은 경로) 아무 작업·열린 사진도 쓰지 않을 때만 놓음(`features/works/model/refs.ts`의 `forgetUnusedRefs`). 사본은 사람이 고른 Export › Project에만. 에이전트는 MCP `list_recent`·`open_recent` |
| 샘플과 만든 기록 | `packages/editor/src/features/making` — 만든 기록(`Making`, doc `making.ts`: 단계마다 이름·도구·AI의 말·그때의 문서)은 사진의 Undo 기록에서 읽음(`makingFromHistory`; 에이전트의 편집은 `noteLastEdit`로 누가·무엇을 말했는지 남기고, 요청은 `noteAsked`). 샘플은 만든 기록을 담은 프로젝트 파일(`sampleFile`; desktop lab의 File › Save as Sample…)이고 assets CDN의 `photo/samples/`에 `samples.json`(`readSampleEntry`)과 함께 둠. 홈의 샘플 31개(AI 23, 손 8; 사진 편집과 일러스트레이터 쪽(도형·Pathfinder·윤곽 글자·이미지 추적·배치·차트)이 번갈아)는 `pnpm samples:make`(`scripts/samples`: `specs.mjs`에 Unsplash 사진 id와 고정한 이미지 주소(`image`, 다운로드 페이지는 요청 제한) 또는 빈 캔버스(`canvas`), 순간마다의 `run` 스크립트, AI 샘플은 요청·말까지. AI 샘플의 순간은 한 동작이고, `check`가 실제로 찾은 것을 다음 순간이 고침: 계획을 꾸며 쓰지 않고 테스트 빌드에서 한 단계씩 해 보며 정함)가 테스트 빌드에서 우리 도구로 다시 만들어 `../assets`에 파일·썸네일·`samples.json`·`CREDITS.md`를 씀(모델·비용 없음), 올리는 것은 `pnpm assets:publish`. 열린 샘플은 아무것도 선택하지 않은 채 시작(카드가 먼저). 열면 `projectMaking(photoId)`, 다시 보기(`startReplay`·`playReplay`·`showMoment`, 무대의 `ReplayPicture`, 레이어 → `momentOf`), 내 사진에(`putSampleOn` → doc `sampleOnPhoto`: 새 사본, 자르기는 사진마다 다시) |
| 사진과 파이프라인 | `packages/editor/src/entities/photo` — 열린 사진, 결과, 렌더 워커 연동, Undo/Redo (zustand). 단계를 고치는 로직은 여기에 없음: 스토어 액션은 `@photo/doc`의 편집을 커밋만 함(아래 "편집은 순수 함수") |
| 캔버스 엔진과 툴 | `packages/engine`, `packages/engine-tools` (위 "FSD 밖의 모듈") |
| 공통 동작 | `packages/editor/src/features/` — `open-photo`(빈 캔버스 New canvas: 홈의 New canvas ⌘N·desktop File › New Canvas ⌘N, SNS·인쇄 300 dpi·화면 크기 또는 직접, 흰색·검정·색·투명, 그 크기의 PNG를 사진으로 엶. HEIC는 열 때 JPEG로 바꿈. Safari는 자체 디코딩, 나머지는 libheif를 CDN에서 불러옴. `.svg`는 그림이 아니라 레이어로 엶(`openSvg`: 그림 비율의 투명 캔버스, 긴 변 1000–4096 px; 열린 사진 위에는 `putSvgOnPhoto`, Undo 하나; 못 가져온 것은 toast). 드롭하거나 붙여넣은 `.cube` 파일은 편집 중인 사진에 LUT 단계로 들어감(`StudioShell`이 `handleLutFiles`로 정함). 붙여넣은 `.psd`·`.toollyst`도 열림), `edit-steps`(레이어 키와 메뉴 `runLayerAction`, 굽기 `bakeLayers`; 모든 사진에 복사는 에이전트의 `copy_to_all_photos`), `undo-redo`, `compare-view`(캔버스 표시), `step-form`(툴 폼, 수동 레이어는 Content·Placement·Area·Mask·Blend 섹션. 두 열: 이름 왼쪽·컨트롤 오른쪽(`FORM_GRID`, 컨트롤마다 그 열의 subgrid라 섹션을 넘어 이름이 줄을 맞춤), 슬라이더는 이름·값 아래 가득, 넓은 컨트롤(곡선·사진·색 목록 등 `UNDER`)은 이름 아래. 툴 카드(412)와 All settings(416)가 씀), `canvas-handles`(크롭 프레임, 오버레이 상자와 드래그 중 X·Y/W·H/각도 표시. 단계에 끌 수 있는 핸들이 있는지는 `stepHandles()`. `CanvasPicker`: 보이는 프레임에 그려진 텍스트·이미지·도형을 hover하면 윤곽과 이름, 클릭하면 그 단계를 선택. 프레임을 바꾸는 단계(crop, resize) 앞의 레이어는 고르지 않음. 수동 레이어를 선택하면 `ImageStage`의 `rulers`가 이미지 px 눈금자와 상자 범위를 보여 줌. 마스크는 `maskHandles()`: 사각형·타원은 점선 프레임(`RectHandles` `variant="mask"`), 선형 그라디언트는 두 점(`LineHandles`), 브러시는 칠하기(`BrushHandles`, Paint/Erase와 크기는 `useBrush`, 한 획이 Undo 하나). 상자와 마스크가 둘 다 있으면 캔버스 툴바의 "Edit the mask"로 바꾸고, 마스크 종류를 고르면 마스크 편집으로 넘어감), `add-layer`(`addLayer()`와 `layerMenu`, 비기너의 Add 시트가 씀; 그림 파일을 레이어로 `placePictureFile`), `download-image`(`exportedFile`·`fileFor`: 형식(JPEG·PNG·WebP)과 크기를 골라 만든 출력, 비기너의 Export가 씀. `downloadAllPhotos`: 모든 사진의 출력을 ZIP 하나로(아직 화면 없음). 분할 출력은 파일마다, PDF 출력은 PDF로. `downloadSvg`: Download as SVG), `duplicatePhoto`(`entities/photo`, 이름 뒤에 "copy"), `presets`(레시피·룩: `applyLook`·`removeLook`, 레시피 미리보기 `useRecipeThumb`), `samples`(샘플 목록 `loadSampleCatalog`·`openSampleProject`), `works`, `making`, `proposal`, `send-feedback` |

- 상태는 zustand 스토어로 관리하고, 각 슬라이스의 `model/`에 둡니다.
- **편집은 순수 함수입니다**(`packages/doc`). 사진에 한 일은 문서 `PhotoDocument { steps, groups, selection }`이고, 고치는 일은 모두 `(문서, 입력) → Edit { label, steps, groups?, selection, key?, live?, result }`입니다(`insertStep`, `addBoard`, `addLayer`, `applySteps`, `moveStep`, `duplicate` …, 할 일이 없으면 `null`). 인자를 바꾸지 않습니다. 스토어(`entities/photo`)는 `edit(photoId, (photo, others) => …)`로 받아 정리(`settle`: canvas → layer → export 순서, 판의 단계 먼저, 빈 그룹 제거, 선택 확인)하고 Undo에 기록하고 다시 계산합니다. `key`가 같은 편집은 Undo 하나로 합쳐지고, `live`는 슬라이더처럼 계속 바뀌는 값(미리보기 후 원본 크기 계산)입니다.
  - 새 편집은 `doc`에 함수와 Vitest 테스트(`packages/doc/test`)를 먼저 만들고, 스토어나 기능은 그것을 `edit`으로 커밋합니다. 스토어나 UI 코드에 단계 배열을 직접 고치는 로직을 쓰지 않습니다. 나중의 AI 도구(document provider)가 같은 함수를 부릅니다.
  - 창이 먼저 해야 하는 편집(paper.js로 윤곽 합치기, 글꼴의 글자, 워커가 그리는 굽기·영역)은 `doc`의 flow(`flows.ts`: `combineFlow`·`toPathFlow`·`bakeFlow`·`maskFlow`·`fillFlow`·`eraseFlow`·`copyFlow`)가 한 번 씁니다: 문서를 읽고 창의 포트(`PhotoPorts`: `frame`, `combine`, `outlineText`, `bake`, `maskAsset`)에 물은 뒤, 그때의 문서로 만들 순수 편집(`Prepared.make`)과 편집이 안 되면 놓을 에셋을 돌려주거나 문제(`FlowProblem`)를 말합니다. 에디터는 `entities/photo`의 `photoPorts(photoId)`(포트를 한 번 구현: CDN의 paper.js, 계산된 사진 위의 워커)와 `commitFlow`로, 에이전트 도구는 같은 포트(`WindowPorts.ports`)로 씁니다. 그런 편집을 새로 만들면 flow 하나를 더하고 둘이 그것을 부릅니다.
  - 문서를 읽는 함수(`stepRows`, `groupSpan`, `stepZone`, `selectedBoard`, `isStepOn` …)와 워커에 보낼 작업(`jobsOf`)도 `doc`에 있고, `entities/photo`가 다시 내보냅니다. 결과(프레임, 출력 파일)를 읽는 것(`nodeOf`, `inputAt`, `outputOf`)만 `entities/photo`에 남습니다.
- 정적 HTML과 첫 렌더가 달라지지 않도록, 브라우저에서만 알 수 있는 값(localStorage, OPFS, 테마)은 mount 후에 반영합니다.

### 설계 원칙: SOLID, 조합과 재사용 (2026-10-08 사용자)

기능은 계속 늘어나고(포토샵 + 일러스트레이터) 서로 맞물려야 하므로, **새 기능은 있는 조각을 조합해 만들고 같은 일을 두 번 쓰지 않습니다.** 코드를 쓰기 전에 그 일을 이미 하는 인터페이스·등록부를 찾고 그것을 넓힙니다.

- **단일 책임**: 모듈 하나는 한 가지 일. 순수 계산(엔진 `core/`, `retouch/`, `doc`)과 부작용(워커, 스토어, 플랫폼)을 섞지 않습니다. 파일이 여러 일을 하게 되면 나눕니다.
- **개방·폐쇄**: 종류가 늘어나는 것(레이어, 마스크, 툴, MCP 도구, 내보내기 형식, 플랫폼 기능)은 등록부나 종류마다의 정의로 늘리고, 여러 파일의 `switch`를 고치게 만들지 않습니다. 지금 있는 확장점: 레이어 spec·`renderers.ts`, 툴 카탈로그, `layerMenu`·`LOOKS`, provider와 `ToolContext.tools()`(새 도구는 `run`·`help`에 저절로), 레이어 spec의 능력(`vector`·`outline`·`picture`·`content`·`retouch`), `propInput`, `MIGRATIONS`, 패널 레지스트리.
- **리스코프 치환**: 같은 인터페이스의 구현은 바꿔 끼워도 같게 동작합니다(플랫폼 계약 테스트 `@photo/platform/contract`, 같은 `ShapeTracer`에 캔버스·`Path2D`·SVG가 같은 윤곽).
- **인터페이스 분리**: 부르는 쪽이 쓰는 것만 받습니다(director-tools의 `Deps`는 도구 묶음마다: `PhotoAccess`·`Editing`·`RecipeBook`·`WindowPorts` …, 플랫폼은 `Settings`·`FileStore`·`FileSaver`처럼 일마다).
- **의존 역전**: 위는 아래의 구현이 아니라 인터페이스에 기댑니다(에디터 → 플랫폼 인터페이스, director-tools → 창이 채우는 `Deps`, 엔진 → `RenderContext`).
- **조합**: 새 출력 형식은 있는 계획과 그리기 인터페이스를 다시 씁니다(SVG는 `vectorPlan` + 종류의 `vector`가 주는 `VectorDrawing` + `VectorWriter`; 다른 벡터 형식도 같은 계획에 자기 writer). 새 편집은 있는 순수 편집을 이어 만들고(`bakePlan` → 워커 `bake` → `bakeLayers`처럼), 같은 기하(상자·배치·윤곽·히트 테스트·아핀 변환·칠하기)는 `core/`의 한 곳(`placement.ts`, `geometry.ts`, `vector-path.ts`, `affine.ts`, `paint-geometry.ts`)을 씁니다.
- 두 곳이 같은 일을 하게 되면 그때 하나로 뽑습니다. 병렬 작업(워크트리)은 시작할 때 다른 쪽이 만들 것과 겹치지 않는지 보고, 합칠 때 같은 이름·같은 일이 두 번 생겼는지 확인합니다.

### 캔버스 엔진과 툴

캔버스(엔진)가 모든 능력을 가집니다. 툴은 캔버스에 "이 레이어들을 이렇게 설정해 줘"라고 요청하는 **신청서**이고, 사용자는 신청서의 칸만 채웁니다.

> 1차(2026-10-08)에서 Pro와 Quick의 화면을 내렸습니다. 아래 글에 나오는 화면의 진입점(Pro 캔버스와 그 툴바, ⌘K, Layers·Tools·Properties 창, Quick)은 지금 없습니다. 능력(엔진, `doc`의 편집, 에디터의 함수)과 에이전트 도구는 그대로이고, 비기너 편집기에 없는 것은 새 화면을 설계할 때 다시 둡니다(버튼을 기능마다 따로 붙이지 않음).

- **레이어** (`packages/engine/src/layers/<kind>/`): 엔진이 할 수 있는 일 하나입니다. `spec.ts`(속성 스키마, 메인과 워커 공용)와 `render.ts`(워커 전용, `ImageBitmap` → 캔버스나 비트맵)로 나눕니다. `role`은 `pixel`(불투명도와 블렌드 모드가 자동으로 붙음), `geometry`(크기가 바뀜), `output`(인코딩 설정) 중 하나입니다. **종류가 할 수 있는 일(능력)도 spec에 한 번 선언합니다**(`layers/define.ts`): `vector`(벡터 파일에 벡터로 들어감: 그리는 표시를 `VectorTracer`로 그리는 윤곽·채우기·외곽선·그림자로, `layers/vector.ts`; 글자처럼 불러올 것이 있으면 `can`·`load`), `outline`(상자에 대한 0–1 윤곽과 채우기 규칙: Convert to path·Combine shapes·`drawsVectors`), `picture`(상자에 그림을 그려 원근·워프로 휨: image, bitmap), `content`(판 없이 넣으면 자기 판에: 글자·이미지·도형·경로·채우기·그라디언트·브러시), `retouch`(리터치 레이어). 다른 코드는 종류 목록을 두지 않고 spec에 묻습니다(`getLayerSpec(kind)?.vector`, `layerIs`, `kindsWith`, 타입은 `KindWith<'retouch'>`). 그래서 새 종류는 자기 폴더(와 `layers/index.ts`·`renderers.ts`의 등록 한 줄)만 고칩니다.
- **속성 스키마** (`packages/engine/src/schema`): 모든 설정은 `prop.number/select/boolean/color/rect/text`(그 밖에 `transform`, `line`, `strokes`, `curve`, `lut`, `photos`)로 한 번만 정의합니다. `prop.curve`는 채널(RGB, 빨강, 초록, 파랑)마다 0–1 점 목록이고, 점 사이는 넘치지 않는 단조 3차 곡선(`curveFunction`, `core/curve.ts`)이라 워커와 Settings의 곡선 편집기가 같은 곡선을 그립니다. `prop.lut`는 `.cube` 파일(3D·1D)을 읽어 17³ 격자 바이트로 다시 샘플링한 base64(약 20 KB)라, 단계 값으로 저장·Undo·레시피 공유가 됩니다(`core/lut.ts`). 코드로 만든 LUT는 `lutFromFunction`으로 만듭니다(Cross Process 레시피). 값 검증과 툴 폼이 모두 이 정의를 씁니다.
- **렌더 워커** (`packages/engine/src/render`): 단계마다 결과를 `ImageBitmap`으로 캐시하고, 바뀐 단계부터 다시 계산합니다. 중간 단계는 인코딩하지 않고(무손실), 최종 출력만 인코딩합니다.
  - 픽셀은 캐시일 뿐입니다. 기기 메모리로 정한 예산을 넘으면 오래 안 쓴 것부터 비우고, 필요할 때 다시 계산합니다.
  - 긴 변이 2560px보다 큰 사진은 먼저 2048px 사본으로 바뀐 단계를 계산해 보여 주고(미리보기), 편집이 멈추면(슬라이더는 250ms) 원본 크기로 계산합니다. 다운로드는 항상 원본 크기이고, 기다리던 편집을 먼저 계산합니다(`computePhoto`).
- **모델 워커** (`packages/engine/src/model-worker`): 모델(ONNX Runtime Web, MediaPipe)은 창과 렌더 워커 밖의 자기 워커에서 돕니다. 모델은 도는 동안 자기 스레드를 붙잡으므로(CPU의 ONNX, MediaPipe는 늘), 그래야 화면도, 다른 사진의 계산·프레임도 기다리지 않습니다. 렌더 워커의 레이어는 `render/onnx.ts`의 `onnxSession`(ONNX Runtime과 같은 모양, `run`마다 포트로 건너감)과 `modelOf`를, 창은 `renderEngine.findFaces`를 씁니다. 모델 워커는 처음 쓸 때 창이 띄우고(`model-port`), 모델 파일은 창에 `model` 메시지로 받습니다. 죽으면 물은 것이 실패하고 다음에 다시 띄웁니다. 모델을 쓰는 새 레이어도 `onnxSession`만 부르면 이 길입니다. 테스트: 대역이 스레드를 붙잡아도(`hold`) 다른 사진과 화면이 도는지(`apps/web/test-e2e/engine/model-thread.spec.ts`, desktop `models.spec.ts`).
- **레이어의 크기 값**: 크기는 되도록 이미지에 대한 %로 정의합니다. 픽셀(px)로 받는 값(목표 크기, 반경 등)은 렌더러에서 `context.scale`을 곱합니다. 미리보기에서는 1보다 작고, 곱하지 않으면 미리보기와 결과가 달라집니다(`resize`, `collage`, `sharpen`, `grain` 참고).
- **툴** (`packages/engine-tools/src/<slug>/index.ts`): `defineTool({ layers, fields, summarize, ... })`로 만듭니다. 필드는 둘 중 하나입니다.
  - 바인딩 필드 `{ bind: '<layerId>.<prop>' }`: 컨트롤은 속성 스키마에서 오고, `label`, `options`, `min`, `max`로 툴에 맞게 좁힐 수 있습니다.
  - 계산 필드 `{ prop, apply }`: 프리셋처럼 여러 속성을 한 번에 설정합니다. 바인딩 필드 다음에 적용됩니다.
- **입력**(`knobs`): 툴은 결과를 얻으려고 사용자가 채우는 칸 몇 개를 `knobs: { <필드>: {} }`로 정합니다. 비기너 편집기의 툴 막대(`editor-beginner`의 `toolBar`, `KnobForm`)는 이 칸만 보여 주고, All settings는 모든 필드를 보여 줍니다. 폼이 짧은 툴은 빼 두면 모든 필드가 입력입니다. 출력(형식, 품질, 용량)은 단계의 출력 레이어가 정하고, Export의 크기(Original / Instagram / Small, `SAVE_FOR`)는 픽셀 크기만 바꿉니다.
- **사진 위의 입력**: 입력이 사진 위의 자리(크롭·블러 프레임, 글자·로고 상자, 툴 첫 레이어의 `handles`)이면 무대가 그 프레임이나 상자를 그리고 사진 위에서 끌어서 정합니다(`packages/editor/src/widgets/photo-stage`의 `StageHandles`). 크롭처럼 프레임을 바꾸는 단계는 그 단계의 입력 위에, 나머지는 완성된 사진 위에 그립니다. 레시피에서 자리를 바꾸게 하려면 그 단계의 `knobs`에 자리 필드(`placement`, `area` 등)를 넣습니다.
- `summarize`는 레이어의 한 줄 라벨입니다(레이어 스택의 이름 옆, 에이전트의 `get_photo`). 25자 정도만 들어가므로, 바뀐 슬라이더를 늘어놓을 때는 `packages/engine-tools/src/labels.ts`의 `listChanges`("… · 3 more")를 씁니다.
- 단계는 `{ toolId, values, overrides }`만 저장합니다. 레이어는 `materialize()`로 그때그때 만듭니다.
- 캔버스 핸들: 툴의 **첫 레이어**의 spec에 `handles`가 있고, 그 속성에 바인딩된 필드가 보이면 캔버스에 드래그 프레임이 나타납니다.
  - `rect` 핸들(crop, blur 영역)은 단계의 **입력** 위에 프레임을 그립니다. `transform` 핸들(오버레이)은 **결과** 위에 상자를 그리고 이동, 크기, 회전을 합니다(모서리는 비율 유지, Shift는 자유. 가운데와 가장자리에 스냅. 방향키 이동, Alt+방향키 크기, `[` `]` 회전). 상자는 뒤집기·기울이기를 그대로 지니고(기울인 상자는 기울어진 채로 그려지고 그 틀에서 크기가 바뀜), 그림(이미지·Pixels)은 모서리를 ⌘(Ctrl)-끌면 그 모서리만 옮겨 원근이 됩니다(`moveCorner`, 포토샵의 Distort). 원근이 된 그림은 네 모서리 점이 따로 보여 그대로 끌고, 구부러진 그림은 덮는 윤곽이 점선으로 보입니다(새 버튼은 없음).
- **오버레이 레이어**(`overlay: true`): 렌더러는 투명한 캔버스에 자기만 그리고, 엔진이 입력 위에 불투명도와 블렌드 모드로 얹습니다. 위치는 `prop.transform`(이미지에 대한 % 상자와 회전, 가장자리 밖으로 나갈 수 있음)으로 받고 `placementBox()`로 픽셀로 바꿉니다. `image`(다른 열린 사진을 놓음. `selfFirst: false`인 `photos` 속성, `shapeOf`로 상자가 그림 모양을 따름), `shape`, `fill`(한 가지 색), `text`가 있습니다.
  - `text`는 `position: 'free'`("Anywhere")일 때 `placement` 상자를 씁니다. 글자가 상자를 꽉 채우고(크기는 상자가 정함), 상자는 `handles.aspect(props)`로 글자 모양을 따릅니다. 메인 스레드는 워커와 같은 `text/layout.ts`로 글자를 재므로 상자와 그려진 글자가 맞습니다.
- **수동 레이어**: 사람이 비기너 편집기의 Add 시트(글자·도형·준비된 레이어·이미지·채우기·그라디언트·브러시)나 Text(T)로, 에이전트가 `add_layer`로 엔진 레이어 하나를 직접 추가한 단계입니다. 단계는 `{ toolId: 'layer:<kind>', values: <모든 속성> }`이고(`layerTool`), 이름·아이콘·요약·메뉴 구성은 `packages/engine-tools/src/layers.ts`에 있습니다. 따로 모드를 두지 않고, 수동 레이어를 선택하면 선택 옆 막대(`defineLayerBar`)가 그 종류의 막대를 보여 주고 All settings가 모든 속성을 섹션으로 나눠 보여 주며 무대에 상자가 나옵니다. 무대는 위에 있는 레이어까지 합친 그림을 보여 줍니다(포토샵처럼. 프레임을 바꾸는 단계 앞까지, `lastInFrame`). 메뉴에 레이어를 넣을 때는 `LOOKS`에 이름과 아이콘을, `layerMenu`에 항목을 추가합니다. 레이어 스택(`editor-beginner`의 `widgets/layer-stack`)은 포토샵처럼 최신 레이어가 위, 사진(Background, 코드 이름은 source)이 맨 아래이고 레이어만 있습니다. 블렌드·불투명도는 선택한 레이어의 All settings에서 바꿉니다.
- **캔버스와 내보내기**: 툴의 자리(`toolZone`, `packages/engine-tools/src/zones.ts`)는 `canvas`(크롭·크기·회전처럼 픽셀 레이어 없이 틀을 바꾸는 툴. 테두리만 있는 툴은 장식이라 레이어), `export`(출력 레이어만 있는 툴: 형식·품질·용량·PDF), 나머지 `layer`입니다. 스토어의 `change()`가 단계를 늘 canvas → layer → export 순서로 정렬하므로(`inZoneOrder`), 어디에 넣든 제자리로 갑니다. canvas·export 단계는 레이어가 아니라 Output의 설정이라 Layers 창에 나오지 않습니다. Output을 선택하면 Properties에 Canvas·Export 섹션으로 나오고(`settings-panel`의 `OutputSteps`), 거기서 골라 고치거나 숨기고 지웁니다. 그런 단계를 고르면 Layers 창의 Output 행이 선택된 것으로 보이고, Properties 머리의 "Back to Output"으로 돌아갑니다. 레시피의 그룹 행은 레이어가 있는 곳에 한 번만(`groupSpan`) 나옵니다. 미리보기 렌더(`renderSteps`)도 같은 순서를 씁니다. 화면 글에서는 단계(step) 대신 레이어(layer), 숨기기는 Hide/Show라고 씁니다.
- **디자인(일러스트레이터 쪽)**: 도형 레이어는 rect·ellipse·line·polygon·star·arrow·bubble, 채우기는 색, 그라디언트(각도), 방사형(가운데에서 상자의 변에 닿는 타원까지)(`fillStyle`), 외곽선은 solid·dashed·dotted. 그라디언트는 색을 여럿 지날 수 있습니다: `fill`이 시작(0), `fillEnd`가 끝(100)이고 그 사이 색은 `fillStops`(`prop.stops`: `{ at: 0–100, color }` 목록, 14개까지, 비면 두 색이라 예전 문서 그대로; 그릴 때 자리 순서로 정렬하고 같은 자리면 거기서 바로 바뀜). 그라디언트 레이어(`gradient`)도 같은 `stops`를 가집니다. Properties는 그라디언트 미리보기와 색마다 색·자리·삭제, 색 추가(가장 넓은 틈에 그 자리의 색으로)를 보여 줍니다(step-form의 `StopsControl`, 양 끝 색은 spec의 `ends`가 가리키는 옆 값). 그라디언트의 색 목록(`gradientStops`)·선·방사형의 타원·점선 간격은 `core/paint-geometry.ts`(`fillOf`, `dashPattern`)가 한 번 계산하고, 캔버스(`layers/paint.ts`의 `fillWith`·`withStops`), SVG(`svg/vectors.ts`)와 PDF(`pdf/vectors.ts`: 두 색 사이마다 한 조각을 이은 stitching function)가 그대로 그립니다. 투명한 색은 SVG·PDF에서 옆 색을 받아(`paintStops`) 검정으로 어두워지지 않습니다. 글자는 `align`·`lineHeight`·`letterSpacing`, 자유 배치에서 `fit: 'wrap'`이면 크기를 지키고 상자 폭에서 줄을 바꿈(아니면 상자를 채움). 글꼴은 기기 글꼴 6종과 Google Fonts(`g:<family>`, `layers/text/fonts.ts`의 `GOOGLE_FONTS`: 패밀리마다 있는 굵기를 적음. 없는 굵기를 요청하면 Google이 CORS 없이 400을 줘서 콘솔 에러가 나므로, 패밀리를 더하면 굵기를 확인함). 워커와 메인 스레드가 같은 `ensureFont`로 불러오고 테스트는 `googleFonts` 픽스처가 대신함. **글자를 모양으로**: Google 글꼴의 글자는 그 글꼴 파일(Fontsource의 WOFF, jsDelivr `@fontsource/<family>@5.3.0`, `fontsourceCss`)을 opentype.js(jsDelivr ESM, `OPENTYPE_URL`, 2.0.0 고정, WOFF2는 못 읽음)로 읽어 윤곽을 만듭니다(`layers/text/outline.ts`의 `textOutline`, `outline-fonts.ts`의 `outlineText`). 줄 나눔·정렬·줄 간격·자간·배치·회전은 워커와 같은 `planText`(`layers/text/plan.ts`)라 그려진 글자와 맞습니다. 기기 글꼴(파일을 읽을 수 없음)과 반복 글자는 안 되고(`isOutlinable`), 이유는 `OutlineProblem`. `doc`의 `convertTextToPath`가 글자 단계를 같은 채우기의 경로 하나(배경이 있으면 그 아래 사각형)로 바꾸고(Undo 하나), 에디터의 `convertTextToShapes`가 화면용(아직 버튼 없음), MCP는 `layer`의 `to_path`. Vitest는 코드로 만든 글꼴(`test/text/stand-in-font.ts`), E2E는 `outlineFonts` 픽스처가 CDN 대신 줍니다. Properties의 Font는 검색 목록(`prop.select`의 `search`·`preview: 'font'`, 옵션의 `group`; step-form의 `SearchSelect`, 글꼴마다 자기 글꼴로 보임). cmdk 목록의 검색은 `shared/lib/command-filter`의 `everyWord`(⌘K와 같이 씀). 정렬·분포는 `doc`의 `alignSteps`(첫 레이어에 `transform` 핸들이 있는 단계, 고정 위치 글자는 제외), 캔버스 툴바의 Align(하나면 캔버스에, 여럿 고르면 서로에게).
- **벡터 경로와 SVG**: `path` 레이어는 펜이 그리는 경로입니다(`prop.path`: 상자에 대한 0–1 점과 곡선 핸들, 열린·닫힌 부분, `core/vector-path.ts`). 상자(`placement`)로 옮기고 돌리며, 캔버스 도구의 펜(P)으로 그리고 툴바의 Edit points로 점을 고칩니다. 도형과 경로의 윤곽은 캔버스와 SVG가 같은 호출로 그립니다(`traceShape`·`tracePath`가 캔버스 context, `Path2D`, `svg/path-writer.ts`의 `SvgPathWriter`에 같이 씀). **Download as SVG**(Pro 캔버스 머리의 Output, ⌘K, desktop File › Export as SVG…, MCP `export`·`save_file`의 `format: "svg"`)는 내보내기 동작이지 단계가 아닙니다: 워커가 맨 위부터 보며(`vector/plan.ts`의 `vectorPlan`, 형식과 상관없음) 아래를 건드리지 않고 보통(Normal)으로 얹히는 레이어는 따로 둡니다. spec에 `vector`가 있는 레이어(도형·경로·채우기, 마스크 없음)와 윤곽을 낼 수 있는 글자(Google 글꼴, `vector.load`가 `outlineText`로; 못 내면 그림)는 벡터(`vector/drawing.ts`의 `drawPart`가 불러와 `VectorDrawing`으로, `svg/vectors.ts`가 SVG로), 그 밖(기기 글꼴 글자, 이미지, 브러시, 효과가 있는 판)은 그것만 그린 투명 PNG를 그린 곳만큼 잘라서, 처음 만난 아래를 바꾸는 레이어(보정, 블렌드 모드, 모델 마스크, 크롭)와 그 아래는 한 장의 그림(한 색이면 `<rect>`, 불투명하고 PNG에서 오지 않았으면 JPEG)으로 넣습니다(`render/export/svg.ts`: `render/export/vector-file.ts`의 `writeVectorFile` 루프에 SVG를 쓰는 `VectorWriter`. 다른 벡터 형식은 writer 하나를 더함: `base`·`picture`(그림), `vectors(DrawnPart)`(표시를 그 형식으로), `file`, 그 형식이 못 쓰는 부분을 그림으로 돌리는 `writes`). **벡터 PDF**는 같은 계획 위의 두 번째 writer입니다(`render/export/vector-pdf.ts`, 워커 요청 `vector-pdf`, `renderEngine.vectorPdf`, 에디터의 `exportedFile(…, 'pdf')`; 버튼·메뉴·⌘K는 없음): 사진 크기의 한 쪽(96 px/inch, `pdf` 출력의 "Same as photo"와 같은 `photoPageScale`), 윤곽은 같은 `VectorTracer` 호출을 PDF 경로 연산자로(`pdf/path-writer.ts`의 `PdfPathWriter`, 호와 타원은 `core/arcs.ts`의 3차 곡선; `PathRecorder`와 같이 씀), 칠하기는 `pdf/vectors.ts`의 `PdfVectors`(색, 선형·방사형 그라디언트는 shading(색이 셋 이상이면 stitching function), 투명한 색은 luminosity soft mask, 외곽선의 굵기·점선·이음·끝, 레이어·판의 불투명도는 투명 그룹, 벡터 마스크는 클리핑 패스, 레이어로 하는 클립은 alpha soft mask), 그림은 이미지 XObject(불투명한 사진은 JPEG 그대로, 나머지는 Flate + SMask; 바닥 그림의 판단은 SVG와 같은 `basePicture`, 잘라 내기는 `cutToDrawn`). PDF는 흐림이 없으므로 그림자가 있는 부분(글자의 그림자)은 그림. 바이트는 `render/export/pdf-file.ts`의 `PdfFile`·`PdfResources`(`pdf` 출력의 `writePdf`도 같이 씀). 도형이나 경로(spec에 `outline`이 있는 것)가 있을 때만 버튼과 ⌘K 항목이 보입니다(`doc`의 `drawsVectors`; 채우기만 있으면 사진 위 색이라 내놓지 않음). 새 레이어 종류를 벡터로 내보내려면 그 종류의 spec에 `vector`를 선언하고(`layers/<kind>/vector.ts`), 윤곽이 있으면 `outline`도 선언합니다. **경로 편집**: 점 연산은 엔진 `core/path-edit.ts`의 순수 함수(`addPoint`: 곡선을 나눠 모양 그대로, `deletePoint`: 이웃 곡선을 다시 맞춤, `cutPath`, `joinEnds`, `reversePath`, `setSubpathClosed`, `openEnds`, `extendSubpath`, `nearestOnPath`)이고, `doc`의 `editPathPoints`·`joinPaths`(다른 경로 레이어를 끌어와 하나로)·`extendPath`가 편집, 에디터의 `editPath`·`joinPathLayers`·`continuePath`가 커밋합니다. 캔버스: Edit points에서 선분을 누르면 그 자리에 점, 펜을 선택한 경로의 열린 끝에서 시작하면 그 경로를 이어 그리고 다른 끝에서 끝내면 닫음. MCP는 `edit_path`. **SVG 가져오기**: 엔진 `svg/import/`(`readSvg`: 의존성 없는 XML 읽기, 변환은 `core/affine.ts`로 점에 적용해 펼침)가 파일을 `SvgDrawing`(맨 위 그룹마다 경로·도형·단순한 글자·파일 안의 그림, 각자 그려지는 클리핑 패스의 윤곽 `clip`, 못 가져온 것은 `skipped`의 사람 말: 마스크, 필터, 패턴, 글자로 된 클리핑 패스, 클리핑 패스 안의 클리핑 패스(안쪽 것), 가운데를 벗어난 방사형 그라디언트(가운데에서), 16색이 넘는 그라디언트(일부 색) 등, 400개까지)로 읽고, `doc`의 `importSvgLayers`가 그룹마다 판 하나(경로는 `layer:path`, 사각형·타원·다각형·선은 `layer:shape`, 글자는 `layer:text`, 그림은 에셋의 Pixels, 방사형 그라디언트는 `fillStyle: 'radial'`, 그라디언트의 색은 자리 그대로 `fillStops`로: `stopsAsEnds`)로 넣습니다. 클리핑 패스는 벡터 마스크(`mask: 'path'`, 그림의 0–1 `maskPath`, 부드러움 0)가 됩니다: 맨 위 그룹의 것은 판에, 나머지는 각 레이어에(`objectBoundingBox`는 그 요소의 상자로). 이 화면 글(`skipped`)은 한국어 세트에 있어야 합니다(`locale-ko/src/editor-photo.ts`, `test-locale`가 `read.ts`의 `this.skip('…')`을 모두 봄).
- **모양을 경로로, 모양 합치기**: 모든 도형은 경로로 바뀝니다(`shapePath`, `layers/shape/to-path.ts`: `traceShape`의 호출을 기록하는 tracer라 캔버스·SVG와 같은 윤곽, 둥근 모서리와 타원은 3차 곡선). **Convert to path**(캔버스 툴바, ⌘K의 Layer, MCP `layer`의 `to_path`)는 `doc`의 `convertToPath`: 같은 상자·채우기·외곽선·불투명도·블렌드·마스크의 `layer:path` 단계, Undo 하나. **Combine shapes**(Layers에서 ⇧·⌘-클릭으로 도형·경로를 둘 이상 고르면 캔버스 툴바의 Combine 메뉴, ⌘K, MCP `combine_shapes`): Unite·Subtract front(맨 아래에서 앞의 것을 뺌)·Intersect(모두 겹친 곳)·Exclude. 선·숨긴 것·잠긴 것은 빠지고, 결과는 맨 아래 것의 자리와 모양새의 경로 하나(빈 판은 같이 지움), Undo 하나. 계산은 곡선 그대로 paper.js(`core/path-ops.ts`의 `combinePaths`)이고, 크므로(약 60 KB gzip) 처음 합칠 때 jsDelivr의 `+esm` 빌드를 불러옵니다(`cdnConfig.paper`, 버전 고정, 에디터의 `photoPorts`가 `loadPaper`로 한 번). 편집은 순수하게 둡니다: `shapeOutlines`(문서 → 레이어가 그려지는 프레임 px의 윤곽) → paper.js → `replaceWithPath`(문서 + 결과 경로 → Edit), 이 순서는 `combineFlow` 하나로 에디터(`features/combine-shapes`)와 MCP가 같이 씀. 상자의 모양이 프레임 비율에 달려 있으므로 프레임은 포트의 `frame`(`layerFrame()`). Vitest는 node_modules의 paper(devDependency)를, E2E는 `stubPaper`가 같은 파일을 CDN 대신 줍니다. 준비된 레이어 Ticket(과 Samples의 Event Ticket)이 이렇게 만든 경로입니다.
- **이미지 추적**(Image Trace, 일러스트레이터의 것): 그림을 채운 경로로 바꿉니다. 모델이 아니라 VTracer 1.0.0-alpha.4(WASM 668 KB, MIT)이고, 렌더 워커가 jsDelivr에서 처음 한 번 받아 sha256을 확인합니다(`packages/engine/src/trace/vtracer.ts`: npm의 글루는 Node용이라 같은 import를 바이트에서 만드는 글루로 옮김, MIT 고지 남김). 워커의 `trace` 요청(`render/trace.ts`, `renderEngine.trace`)이 보이는 그림이나 레이어 하나만(`TraceJob`: 영역의 Subject·Color처럼 `under`와 `jobs`)을 긴 변 1200 px(`TRACE_SIDE`) 사본으로 그려 VTracer에 넘기고 SVG 글을 돌려줍니다. 프리셋은 `logo`(색 군집, 기본 6색)·`sketch`(흑백, 적응 임계값)·`photo`(watershed, 기본 16색), 색은 2–32(`traceOptions`, `trace/settings.ts`). 모든 프리셋이 겹치지 않는 조각(`cutout`)이라 `doc`의 `traceFlow`(창의 포트 `trace`)가 `readSvg`(`maxItems`로 많이 읽음) → 색마다 경로를 이어 `evenodd`로(`joinColors`, 한 경로가 담는 만큼씩) → `importSvgLayers`로 맨 위 새 판 하나(이름 `Image trace`), Undo 하나. 점이 48 000개(`MAX_TRACE_POINTS`)를 넘으면 `too-detailed`. 화면이 부를 것은 에디터의 `tracePhoto(photoId, { preset, colors, from })`(`features/image-trace`, 아직 버튼 없음), 에이전트는 MCP `trace`. Vitest는 node_modules의 같은 WASM(devDependency)으로 글루를 돌리고, E2E는 `stubVtracer`가 CDN 대신 줍니다.
- **그림 조각(에셋)과 굽기**: 단계에 넣기에는 큰 픽셀(병합·래스터화한 결과, 나중의 리터치·붙여넣은 그림)은 에셋으로 두고 문서에는 id만 둡니다. 속성 종류 `prop.asset`(id, 사람이 입력하지 않음, MCP 스키마에서 빠짐)과 그것을 상자(`placement`)에 그리는 엔진 `bitmap` 레이어(화면 이름 Pixels, 수동 레이어 `layer:bitmap` = `BITMAP_TOOL`, 이미지처럼 옮기고 크기·회전)가 있습니다. 파일은 에디터의 `entities/photo/model/assets.ts`(`addAsset`, `assetBlob`)가 갖고 워커에 id로 넘기며(`renderEngine.asset`, 다시 시작한 워커에도 다시 보냄), 워커는 디코딩한 그림을 캐시처럼 두었다가 메모리가 모자라면 먼저 놓습니다. 에셋은 바뀌지 않으므로 Undo는 문서만 되돌리고, 마지막으로 쓰던 사진(단계와 Undo·Redo까지)이 닫힐 때 놓습니다(`removePhoto`). 굽기는 순수 함수 둘 사이에 워커가 있습니다: `doc`의 `bakePlan(문서, { kind: 'merge' | 'rasterize' | 'stamp' })`가 그릴 단계를 정하고, 워커의 `bake` 요청(`renderEngine.bake`, SVG의 그림처럼 `drawOnClear`로 투명한 판에 그리고 `cropToDrawn`으로 그린 곳만 PNG로 잘라 냄)이 그린 뒤, `bakeLayers(문서, bake, { assetId, placement, plan })`가 Pixels 레이어로 바꾸는 편집 하나(Undo 하나)를 만듭니다. 병합은 고른 레이어(하나면 아래 레이어와)를 맨 위 것 자리의 새 판 하나로, 래스터화는 그 자리에서(수동 레이어의 불투명도·블렌드·마스크는 Pixels로 옮김), Stamp는 보이는 모든 것을 맨 위 새 판으로. 조정 레이어 위로 병합하거나 조정 레이어를 래스터화하지는 않습니다(`null`). 그사이 레이어가 바뀌었으면 `bakeLayers`가 `null`. 에디터의 `bakePhoto`(사진을 계산하고 그려서 커밋)와 `bakeLayers`(edit-steps, 진행·실패를 toast로)가 화면이 부를 함수이고, **아직 어느 화면에도 버튼·키·⌘K가 없습니다**(Pro·Quick·AI 화면을 새로 설계하면서 둠). 에이전트는 `layer`의 `merge`·`rasterize`·`stamp`.
- **프로젝트 파일(`.toollyst`)**: 사진 하나와 모든 레이어를 고칠 수 있게 담는 파일. 압축하지 않은 ZIP(`shared/lib/zip.ts`의 `createZip`·`readZip`, 다른 앱이 deflate한 것도 읽음)에 `project.json`(형식 `toollyst-photo-project`, 파일 구조 버전 `PROJECT_VERSION`, 이름, 문서는 `savedDocument`로 자기 버전 `DOCUMENT_VERSION`과 함께), `source.<확장자>`, `assets/<id>.png`. 읽을 때 파일 구조는 `MANIFEST_MIGRATIONS`, 문서는 `doc`의 `MIGRATIONS`(`readDocument`)로 한 버전씩 올리고, 더 새 버전은 "Update the app"으로 거절합니다. 문서나 파일 구조를 바꾸면 버전을 올리고 이전 버전을 고치는 migration을 더합니다. 형식은 `entities/photo/lib/project-format.ts`(`packProject`·`unpackProject`, Vitest), 사진과 잇는 것은 `lib/project.ts`(`projectFile`, `openProject`, 저장한 자리 `projectPlace`), 저장은 `features/project-file`의 `saveProject(photoId, { as })`(그 자리에 다시, 또는 `documents().saveAs`). 끌어 놓거나 시스템이 넘긴 `.toollyst`는 `openPhotoFiles`가 엶. 다른 사진을 읽는 단계(콜라주 등)의 그 사진은 담지 않습니다. 저장 메뉴·⌘K는 아직 없고(새 화면에서), 에이전트는 `export`·`save_file`의 `format: "project"`와 desktop의 `open_file`.
- **PSD(포토샵 파일, F4a)**: 읽고 쓰는 것은 ag-psd(MIT)이고 jsDelivr의 `+esm`을 버전 고정으로 처음 쓸 때 불러옵니다(`cdnConfig.agPsd`, `shared/lib/ag-psd.ts`의 `loadAgPsd`, 메인 스레드). Vitest와 E2E만 node_modules의 같은 버전(devDependency)을 쓰고, E2E는 `stubAgPsd`가 CDN 대신 줍니다. **열기**: 파일 선택·드롭·붙여넣기·desktop File › Open·Finder로 연 `.psd`는 `openPhotoFiles`가 `openPsd`로 보내고, 파일 크기의 투명한 캔버스(`openClearPhoto`, SVG와 같이 씀) 위에 레이어로 들어갑니다. 순수한 쪽은 `doc`의 `psd-import.ts`: `psdPixels`(에셋으로 둘 픽셀: 레이어의 픽셀은 `pixelsBox`(상자의 가장 작은 변 1% 아래면 가운데에서 늘림), 레이어 마스크는 파일 전체에 펼친 알파) → 창이 PNG로 `addAsset` → `psdLayers`(맨 위 레이어마다 판 하나: 그룹은 그 안의 것을 판 위에(그룹 안 그룹은 판 위로 펼침, 불투명도·숨김은 물려줌), 픽셀 레이어는 Pixels(`bitmapStep`), 글자는 글꼴(`psdFont`: Google 글꼴이나 기기 글꼴 종류)과 모양이 같게 되면 `layer:text`(`pointTextValues`, SVG 가져오기와 같이 씀), 아니면 그 픽셀; 불투명도·Fill·블렌드(`blendFromPsd`, 없는 것은 Normal)·숨김, 레이어 마스크는 `mask: 'pixels'`, 벡터 마스크는 `mask: 'path'`(`maskValues`), 클리핑은 `mask: 'layer'`; 혼자 있는 레이어는 판에 첫 마스크, 단계에 둘째) → `importPsdLayers`(Undo 하나). 맨 위 레이어·그룹의 레이어 효과는 판의 레이어 스타일로(`psd-style.ts`의 `styleFromPsd`, 스타일이 있으면 채우기 불투명도는 내용에). 못 가져온 것(조정 레이어, 그룹 안 레이어의 스타일, 경사·새틴·그라데이션·패턴 오버레이, 없는 블렌드 모드, 그룹 안 그룹의 마스크·블렌드, 교차·제외하는 벡터 마스크 모양 등; 고급 개체와 못 맞춘 글자는 픽셀로)은 `skipped`의 사람 말로 toast에 나오고, 한국어는 `locale-ko/src/editor-photo.ts`(테스트가 `psd-import.ts`의 `skip('…')`·`reason: '…'`을 모두 봄). 레이어 없는(평평한) 파일은 그 그림을 사진으로 엽니다. **저장**: `doc`의 `psdExportPlan`이 그릴 것을 정하고(맨 아래 Background = 레이어 아래 그림, 판·혼자 있는 레이어는 `aloneJobs`로 마스크·클립째 혼자, 불투명도·블렌드·숨김과 레이어 스타일은 파일의 값으로 빼 둠(스타일은 스타일 없이 그린 픽셀 + `styleToPsd`의 레이어 효과), 아래 전체를 바꾸는 것(조정 레이어, 레시피)은 그때까지의 그림, 숨긴 조정은 뺌, 그리고 합친 그림), 워커의 `bake` 요청(`drawOnClear` + `cropToDrawn`)이 하나씩 그리고, `download-image`의 `psdFile`이 ag-psd로 씁니다. `exportedFile(photoId, saveFor, 'psd')`로 부르고, 버튼·메뉴는 아직 없습니다(에이전트는 MCP `export`·`save_file`의 `format: "psd"`, `open_file`·`open_image`의 `.psd`: director-tools에 한 줄씩, 합칠 때 더함).
- **뒤집기·기울이기·원근·워프·픽셀 유동화**(F3b): 상자(`Placement`)에는 `x·y·width·height·rotation` 말고도 쓰일 때만 들어가는 값이 있습니다: `flipX`·`flipY`(상자 가운데에서 거울), `skewX`·`skewY`(도, ±80, SVG처럼 skewX 다음 skewY), 그림(spec의 `picture`)만 `corners`(원근: 그림의 네 모서리가 상자의 0–1 어디에 가는지, 왼쪽 위부터 시계 방향)와 `warp`(`WarpMesh`: 2–8 × 2–8 점, 상자의 0–1, 점을 지나는 매끈한 면(Catmull-Rom), 2 × 2는 네 모서리 휨). 없으면 저장하지 않으므로(`clampPlacement`의 `placementExtras`) 예전 문서는 그대로입니다. 그림의 한 점은 워프 → 원근 → 거울·기울이기·회전(상자 가운데) 순서로 사진에 놓이고, 그 계산은 모두 `core/placement.ts` 하나입니다: 캔버스 `placeContext`(모든 상자 레이어가 그리기 전에 부름), SVG `placementSvg`(`svg/vectors.ts`의 transform), 화면 `placementCss`(윤곽만이라 거울은 빼고 회전·기울이기), `boxToImage`·`imageToBox`(경로 편집·모양 합치기), 고르기 `placementHits`, 범위 `placementBounds`(눈금자·상자 고르기·여러 개 상자), 워커 `pictureMap`. 원근이나 워프가 있는 그림은 상자의 `fit`과 상관없이 상자를 채우고, 상자는 늘 구부러진 그림을 감싸게 다시 맞춥니다(`refitPlacement`, 보이는 것은 그대로). 워커는 그림을 2배씩 줄인 단계(mip)로 두고 메시를 삼각형으로 나눠 픽셀마다 원래 자리를 읽습니다(`render/resample.ts`의 `drawMesh`: 줄어드는 정도에 맞는 두 단계를 섞어 읽고(trilinear), 그림 밖은 투명이라 가장자리가 1px 부드러움. `render/distort.ts`). 편집은 `doc`의 `flipSteps`(여러 개면 감싸는 상자 가운데에서 하나처럼: 자리도 거울, 회전·기울이기는 반대로), `skewSteps`, `distortStep`(사진의 0–1 네 점, 볼록하지 않으면 `null`), `warpStep`(`warpStyle`: arc·arch·bulge·flag·wave·rise·squeeze·fisheye, −100–100), `addLiquifyStrokes`이고, 이미지 레이어가 모양을 지키며 상자에 들어 있으면 먼저 보이는 그림의 상자로 바꾼 뒤 휩니다(`aspect`). **픽셀 유동화**는 엔진 `liquify` 레이어(`layer:liquify`, 화면 이름 Liquify, pixel·오버레이 아님: 아래 그림(판 위면 판의 내용)을 옮김)이고, 획은 `prop.strokes`의 `Stroke`에 `mode`(`push` 끌기·`bloat` 부풀리기·`pucker` 오므리기·`twirl` 돌리기·`restore` 되돌리기)와 `strength`를 더한 것입니다. 워커는 획으로 변위장(사진 크기와 상관없이 긴 변 1024칸, 그래서 미리보기와 원본이 같음)을 만들고(`render/liquify.ts`: 점마다 `D'(p) = D(p − δ) − δ`) 픽셀마다 그만큼 떨어진 곳을 읽습니다. **화면(버튼·메뉴·⌘K·도구 막대)은 아직 없습니다**: 새 Pro·Quick·AI 화면이 부를 것은 위의 편집과 `withCorners`·`moveCorner`·`withWarp`·`warpStyle`·`flipPlacement`, 메시를 끄는 캔버스 편집은 그 화면에서. 에이전트는 MCP `reshape`·`liquify`.
- **레이어(판, board)**: 포토샵의 레이어처럼, 글자·도형·이미지·채우기·효과를 올려놓는 판입니다. `StepGroup.board`인 그룹이고, 첫 단계가 `layer:board`(엔진 `board` 레이어, 아무것도 그리지 않음)라서 판의 불투명도·블렌드·마스크를 가집니다(`BOARD_TOOL`, 스토어가 늘 그룹 맨 앞에 둠: `boardsFirst`). 파이프라인은 판의 단계에 `board: <groupId>`를 붙이고, 워커는 판의 단계를 투명 버퍼에 그린 뒤 판 설정으로 아래 그림에 합칩니다(`computeBoard`). 그래서 판 위의 효과는 판 내용에만 걸리고, 판 위 항목의 블렌드 모드도 같은 판 안에서만 섞입니다(사진과 섞으려면 판의 블렌드를 바꿈). 각 단계의 결과는 "판에 여기까지 올린 것"입니다. Add layer 메뉴의 Empty layer가 빈 판을 만들고, 판(또는 판 위의 것)을 선택한 채 추가하면 그 판에 올라갑니다. 판이 선택되지 않았을 때 글자·이미지·도형·채우기는 자기 판을 새로 만들고, 툴(보정·효과)은 아래 전체를 바꾸는 단독 레이어(포토샵의 조정 레이어)가 됩니다(`features/add-layer`). 단독 툴 레이어를 선택한 채 툴을 더하면 둘이 한 레이어로 묶입니다: `StepGroup.adjusts`인 판이고, 워커는 이 판의 버퍼를 투명이 아니라 아래 그림으로 시작하므로(`StepJob.boardFrom: 'below'`) 판의 툴들이 아래 전체를 바꾸고, 판의 불투명도·블렌드·마스크가 그 결과에 걸립니다(스토어 `insertStep`). Layers 창에서 판 행을 누르면 판의 단계가 선택되고 Settings에 이름(Name)과 Mask·Blend·Style이 나옵니다.
- **레이어 스타일**(포토샵의 레이어 효과): 드롭 섀도·외부 광선·내부 그림자·내부 광선·획(바깥·안·가운데)·색상 오버레이는 판의 값입니다(`layers/style.ts`의 `STYLE_PROPS`, 모두 `style`로 시작해 다른 값과 겹치지 않고, 기본은 모두 꺼짐; 다른 레이어도 같은 묶음을 받을 수 있음). 크기·거리·두께는 그림의 짧은 변에 대한 %입니다. 워커는 `computeBoard`에서 판의 버퍼와 `blendOver` 사이에 그립니다(`render/style.ts`의 `styled`: 그린 곳의 상자에 스타일이 닿는 만큼만 읽음; 켜진 효과가 없으면(`layerStyle`이 `null`) 아무 일도 하지 않음). 포토샵처럼 아래에 드롭 섀도·외부 광선·바깥 획, 위에 색상 오버레이·내부 광선·내부 그림자·안쪽 획(내용 밖으로 나가지 않음)을 쌓고(바깥 획도 그림자·광선을 드리움), 판의 마스크가 내용을 먼저 자른 뒤 스타일이 그 모양을 따릅니다. 효과가 보일 곳은 캔버스 없는 순수 함수입니다(`style/alpha.ts`: 거리 변환으로 늘이기·줄이기, `core/box-blur.ts`의 흐림(캔버스 흐림 `blurCanvas`와 같이 씀), 옮기기; `style/effects.ts`, Vitest). 효과는 표준으로 그리고 색상 오버레이만 블렌드 모드가 있습니다. 스타일이 켜진 판은 SVG·벡터 PDF에 그림으로 들어갑니다(`vectorPlan`, `isStyled`). Properties에서는 Style 섹션(스키마에서 저절로, 효과의 설정은 켜졌을 때만), 레이어 행의 요약은 켜진 효과 이름만. 에이전트는 `set_values`에 레이어 id와 `help("styles")`(판의 페이지는 값 이름만, 마스크처럼 접음: `run/help.ts`의 `FOLDS`). 준비된 레이어는 판 자신의 값(`LayerPreset.values`: 불투명도·블렌드·마스크·스타일)을 가질 수 있습니다(`addBoard`의 `values`, 레시피의 `onLayer`; 예: Sticker title).
- **키보드와 선택**(포토샵과 같게): Delete(선택한 레이어 지움), ⌘J(복제), ⌘G(선택한 것을 자기 판에), ⇧⌘G(판·레시피 풀기), ⌘]/⌘[(위·아래로), ⌥]/⌥[(위·아래 레이어 선택), 방향키(선택한 상자를 1px, Shift 10px. 여러 개면 모두), `/`(잠금, `Step.locked`·`StepGroup.locked`, `isStepLocked`). 동작은 `features/edit-steps`의 `runLayerAction`·`LAYER_KEYS`·`useLayerShortcuts` 하나로, 비기너 편집기의 키와 레이어 스택의 오른쪽 클릭 메뉴가 같이 씁니다. 잠긴 단계·판·레시피는 무대에서 상자·고르기·방향키 이동이 없고, 에이전트의 `transform`·`align`·`reshape`도 옮기지 않습니다(doc `placedOf`). 무대에서 글자·도형·이미지를 누르면 선택되고 그대로 끌면 옮겨지며, 사진의 빈 곳을 누르면 사진이, 사진 밖을 누르면 아무것도 선택되지 않습니다(`useStageEdit`). 독의 키는 V, H, +, T, L, C, 보기의 키는 ⌘+/−, ⌘0, Space입니다(아래 "확대·이동"). 눈금자(⌘R)와 ⌘1은 Pro 캔버스와 함께 내렸습니다.
- **준비된 레이어**(`packages/engine-tools/src/layer-presets.ts`, `layerPresets`): 세일 배지, 캡션 바, 표지 제목, 하단 자막, 인용문, 가격표, 워터마크 등 미리 짜 둔 판입니다. 비기너의 Add 시트(Ready-made)나 MCP `add_ready_made`로 넣으면 판 하나로 들어가고(`addLayerPreset` → `addBoard`), 판 위의 것은 모두 따로 고칠 수 있습니다. 새로 만들 때는 수동 레이어 값(`layer:text`, `layer:shape`, `layer:fill` 등)만 쓰고, 자유 배치 글자는 상자 안에 맞춰 가운데 그려지므로 상자를 넉넉히 줍니다.
- **그리기**: 비기너 편집기의 Text(T: 글자 레이어를 넣고 막대에서 입력), 브러시 막대(엔진 `paint` 레이어에 획을 0–1 좌표로, 획마다 색·부드러움, Undo는 획 하나씩), Add 시트의 도형. `features/add-layer`의 `placeText`·`drawShape`·`paintStroke`가 선택한 판(또는 새 판)에 올립니다. 펜으로 경로 그리기(`drawPath`·`continuePath`)와 끌어서 도형 그리기는 Pro 캔버스와 함께 화면에서 내렸고 함수는 남아 있습니다(에이전트는 `add_layer`·`edit_path`).
- **확대·이동(zoom/pan)**: 그림과 화면이 만나는 곳은 `ImageStage`(`packages/editor/src/features/compare-view`)의 상자(`box`) 하나입니다. 사진의 그림, `overlay`의 모든 것(핸들, 고르기, 펜·그리기, 마스크, 분할 선)과 눈금자가 이 상자 안에서 0–1 좌표(또는 상자의 `getBoundingClientRect`)로 그리므로, 확대·이동은 상자만 바꾸고 각 오버레이는 아무것도 하지 않습니다. 새 오버레이도 `overlay`에 두고 자기 컨테이너 기준으로 셉니다. 비기너 편집기의 무대가 `zoom`(사진 id)을 넘깁니다. 보기는 `useStageView`(사진마다 `{ zoom, center }`, 이번 방문에만)에 있고 계산은 순수 함수(`lib/view.ts`: `boxOf`, `zoomAt`, `panBy`, `nextZoom`)입니다. 맞춘(fit) 사진도 조금 움직입니다: 맞춘 보기도 `center`를 지니고, 가운데에서 `SLACK`(96 px, 공간의 1/4까지)만큼 옮겨져 독·막대가 가린 곳을 꺼내 보고, 창이 바뀌어도 맞춘 채입니다(확대한 사진은 공간의 가운데가 사진 끝에 닿을 때까지). 무대의 안쪽 공간은 변마다 자기 padding을 뺍니다(비기너 무대는 독 때문에 아래가 넓음). 제스처는 `lib/use-stage-gestures.ts`: ⌘·Ctrl-스크롤과 트랙패드 핀치(Safari는 `gesture*`)는 포인터 쪽으로 확대, 그냥 스크롤은 이동, 두 손가락은 확대와 이동, 가운데 버튼은 끌기. 무대의 `hand` prop(`'pan'` 손, `'zoom'` 돋보기: 클릭은 한 단계 확대, ⌥-클릭은 축소, 옆으로 끌면 부드럽게)은 핸들 위를 덮는 층이라 누르기는 보기만 옮기고 아무것도 고르지 않습니다(누르는 동안 `data-pressed`로 쥔 손 커서). 그림은 보이는 부분만 그리고(`StageLayer`의 `clip`), 워커에 그 확대에 맞는 크기(512부터 두 배씩, 원본 크기까지)를 요청하므로 원본보다 크게 보면 원본 픽셀이 보입니다(3배부터 네모 픽셀). 무대의 `data-zoom`이 지금 배율입니다. **비기너 편집기의 보기 막대**(`editor-beginner`의 `features/view-zoom`: `ZoomBar`, `useZoomKeys`): 오른쪽 아래 유리 막대에 축소·배율(누르면 맞춤, 가장 긴 "3200%"의 자리를 늘 잡음)·확대. 손은 독의 Select 옆(`Hand tool`). 독과 나란히 놓을 자리가 없는 좁은 무대(컨테이너 56rem 미만)에서는 독 줄 바로 위. 키는 ⌘+·⌘−·⌘0(편집기가 받을 때만 브라우저 확대 대신), Space(누르는 동안 손; H는 독의 키), 글을 입력하는 동안은 없음. 손은 `useBeginner`의 `hand`·`spaceHand`이고, 독의 도구와 Escape가 손을 내려놓습니다. 무대는 `isolate`라 독·레이어 스택·보기 막대가 손 층 위에 있습니다. 쓰는 것: `zoomStage(photoId, 'in' | 'out' | 'fit' | 배율)`, `useStageView`(`views[photoId]`, `scales[photoId]`: 지금 보이는 배율), `ZOOM_LEVELS`, `ImageStage`의 `zoom`·`hand` prop. 돋보기, 100%(⌘1), 메뉴·⌘K는 아직 없습니다.
- **여러 개 함께**: ⇧·⌘-클릭이나 상자로 여러 개를 고르거나(`usePicked`), 판(레이어)을 고르면 캔버스에 그것들을 감싸는 상자 하나(`GroupHandles`)가 나옵니다. 고른 것 중 하나를 끌면 모두 옮겨지고(`CanvasPicker`의 `together`), 모서리는 상자 기준으로 모두의 위치와 크기를 바꾸고(비율 유지, Shift는 자유, Alt는 가운데 기준), 위 손잡이는 모두를 돌리고, 방향키는 모두를 옮깁니다. 편집은 `doc`의 `transformSteps(문서, ids, { from, to, rotation, size })` 하나이고 끌기 하나가 Undo 하나입니다(끌기 시작의 문서에서 계산해 쌓이지 않음). 고정 위치 글자는 Align처럼 움직이지 않습니다. 에이전트는 MCP `transform`(`to` 상자 또는 `by`·`scale`·`rotate`).
- **동반 레이어**(`companions`): 효과에 글자가 섞인 툴(Disposable Camera, Y2K Digicam, VHS, Polaroid, Photo Strip)은 글자를 툴의 레이어로 두지 않고 `companions: () => [{ toolId: 'layer:text', values, knobs }]`로 둡니다. 툴을 추가하면(Pro, 도구 페이지, 레시피, Quick) 툴 단계와 동반 레이어 단계가 툴 이름의 그룹(`StepGroup.toolId`, 처음부터 열림, "Tool · 2 steps") 하나로 들어가고, 한 번의 Undo로 같이 빠집니다(스토어 `toolSteps`, 렌더는 `withCompanions`). 그래서 사용자는 날짜를 캔버스에서 골라 옮기고 글꼴과 색을 바꿀 수 있습니다. 새 툴에 글자가 들어가면 이렇게 나눕니다.
- **고정 위치 글자의 상자**: `text` 레이어는 `handles.anchor`로 고정 위치(오른쪽 아래 등)에 그려진 상자(`anchoredBox`)를 알립니다. 캔버스는 그 자리에 상자를 그리고, 끌면 `position: 'free'`와 상자를 한 번의 편집(`editStepProps`)으로 바꿉니다. Settings에서 Anywhere를 골라도 상자가 글자가 있던 자리에서 시작합니다(`freeWhereItWas`).
- **마스크**: 자기 영역(`scope`)이 없는 모든 pixel 레이어에는 불투명도·블렌드처럼 `MASK_PROPS`가 붙습니다(`layerSchema`, `isMaskable`). 종류는 `none`, `rect`, `ellipse`, `linear`(`prop.line`: 첫 점에서 전부, 둘째 점부터 없음), `subject`, `background`(누끼 모델, `cachedSubjectMask`를 cutout과 같이 씀. 이 마스크를 쓰는 레이어는 `isHeavyLayer`라 Samples와 Quick이 저절로 계산하지 않음), `brush`(`prop.strokes`: 0–1 좌표의 점과 짧은 변에 대한 % 크기), `layer`(클리핑 마스크: `maskLayer`가 가리키는 단계나 판), `path`(벡터 마스크: `maskPath`, 사진 전체의 0–1 좌표, nonzero), `pixels`(픽셀 마스크: `maskImage` 에셋을 사진 전체에 펼침, 불투명한 곳에 보임)입니다. `maskFeather`(짧은 변에 대한 %)와 `maskInvert`가 있습니다. 워커는 `render/mask.ts`로 알파 마스크를 만들고 `blendOver`가 블렌드한 결과를 마스크 × 불투명도만큼 입력과 섞습니다. 툴은 마스크 필드를 바인딩할 때만 보여 주고, 수동 레이어는 모두 보여 줍니다(`maskLayer`는 늘 숨김). blur·pixelate는 예전처럼 `REGION_PROPS`를 씁니다.
- **클리핑 마스크**(포토샵의 클리핑 마스크, 일러스트레이터의 클립 그룹): 레이어가 다른 레이어가 그리는 곳에만 보입니다. 렌더된 알파를 씁니다(벡터 윤곽이 아니라): 글자·이미지·Pixels·판·효과 무엇이든 클립이 되고, 그 레이어의 불투명도·자기 마스크까지 들어가며, 숨긴 레이어도 클립합니다(클립 전용). `jobOf`가 가리키는 단계의 작업(`aloneJobs`, 판이면 판 전체, 숨겨도 켠 채)을 `StepJob.clips`에 실으므로, 그 레이어가 바뀌면 캐시 키도 바뀝니다. 서로 가리키는 클립은 `seen`으로 끊습니다. 워커는 그것을 투명한 그림에 따로 그려(`drawOnClear`, 미리보기 배율 그대로) 마스크로 씁니다. 편집은 `doc`의 `clipTo({ ids, by, hide })`(판은 group id로, 페더 0, `hide`는 `by`를 숨김)·`releaseClip(ids)`(클립된 것, 또는 그것으로 클립된 것 모두)이고, 읽기는 `clippedBy`·`clippedLayers`. 래스터화해도 클립은 남습니다(`mixValues`). SVG는 단단한 벡터 마스크를 `<clipPath>`로, 벡터 레이어(도형·경로·채우기, 그 판)로 하는 클립을 그 모양을 흰색으로 그린 `<mask>`(알파 그대로)로 쓰고, 나머지(페더, 반전, 글자로 클립, 판 위 항목의 클립)는 그 레이어만의 그림으로 넣습니다(`vector/plan.ts`의 `VectorClip`).
- **영역 선택**(사각형·타원·올가미·피사체·비슷한 색·레이어 모양): 사진의 문서가 지금 선택을 가집니다(`PhotoDocument.area`, 결과에는 들어가지 않고 Undo·Redo·제안과 함께 감. 모양만 바뀐 편집은 다시 계산하지 않음). 모델은 엔진의 `core/area.ts`: `{ parts: [{ op: add|subtract|intersect, shape }], feather, invert }`, 모양은 `rect`·`ellipse`(0–1 상자)·`lasso`(PathData, 닫힘, nonzero)·`subject`·`color`(점, `tolerance` 0–255, `contiguous`; 마술봉은 `render/select-color.ts`)·`layer`(그 레이어가 그리는 곳)·`area`(페더나 반전이 걸린 앞의 선택을 통째로). Subject·Color는 선택할 때 보이던 그림(`upTo`: 그때 맨 위 단계)이나 레이어 하나만(`from`)을 봅니다. 그래서 그 선택을 채운 뒤 다시 써도 같은 픽셀입니다. 편집은 `selectArea(doc, shape, 'replace'|op)`·`featherArea`·`invertArea`·`clearArea`이고, 쓰는 길은 모양이 정합니다: 윤곽뿐이면 paper.js로 경로 하나(`areaPath`, 합치기는 창의 포트 `combine`), 아니면 워커가 그린 픽셀(`areaJob` → 워커 `area` 요청 → 에셋). `areaMaskFor`가 마스크(사각형·타원 하나면 그 종류, 윤곽은 `path`, 나머지 `pixels`)를, `areaFillFor`가 채우기(윤곽이면 반전까지 접은 경로 → 새 판의 `layer:path`, 아니면 그 픽셀로 마스크한 `layer:fill`)를 고르고, `maskWithArea`·`fillArea`가 커밋합니다(마스크·채우기·지우기·복사는 `maskFlow`·`fillFlow`·`eraseFlow`·`copyFlow`로 에디터와 MCP가 같이 씀). 지우기(Pixels 레이어만: `erasePlan` → 워커 `bake`가 바깥만 남김 → `eraseInArea`, 다 지워지면 그 단계가 빠짐)와 복사(보이는 것 또는 레이어 하나: `copyPlan` → `bake`의 `area` → `copyArea`, 그 레이어 위 새 판)는 F1의 굽기 길입니다. 화면이 부를 함수는 에디터의 `features/area-selection`(`selectArea`·`featherSelection`·`invertSelection`·`deselect`·`selectionMask`(개미 행렬을 그릴 마스크)·`maskFromSelection`·`fillSelection`·`deleteInSelection`·`copySelection`·`clipLayers`·`releaseClips`)이고, 아직 버튼·메뉴·키는 없습니다.
- **리터치 레이어**(F3, 비파괴): `clone`(Clone stamp), `heal`(Healing brush, 원본 없는 획은 스팟 복구), `inpaint`(Content-aware fill: `fill`이 `model`이면 지우기 모델 Big LaMa(구멍 둘레 정사각형을 512로, WebGPU면 2초 안팎), `texture`면 아래의 PatchMatch, 기본값 `texture`), `dodge`(Dodge & burn, 스펀지 포함)는 `overlay` pixel 레이어이고, 자기 획(`prop.strokes`, 0–1 좌표, 크기는 짧은 변의 %)이나 영역(`inpaint`는 **자기 마스크가 채울 영역**: 사각형·타원·브러시·피사체, 나중의 선택 영역도 마스크로 들어오면 그대로)을 갖고, 워커가 아래 그림에서 바뀐 곳만 그립니다. 그래서 숨기기·불투명도·마스크·Undo가 그대로 되고 아래 사진은 바뀌지 않습니다. 복사하는 획은 `Stroke.from`(첫 점이 가져올 곳, 나머지는 같은 간격, 정수 px로 반올림해 다시 샘플링하지 않음). 획은 하나씩 차례로 그리고, 각 획은 앞 획까지 그린 그림을 읽습니다(`render/retouch.ts`의 `Retouch`: 획의 상자만 읽고 브러시 모양으로 칠함). 판 위에서는 `sample`이 `all`(현재 및 아래: 워커가 판 아래 그림을 `RenderContext.under`로 줌)이면 보이는 그림에서, `layer`면 판의 픽셀에서만 가져옵니다. 픽셀 계산은 캔버스 없는 순수 함수(`packages/engine/src/retouch/`, Vitest가 Node에서 검사): 힐링은 경사 영역(Poisson) 블렌딩을 "복사본 + 막(membrane)"으로 풀고 막은 Laplace 방정식을 거친 단계부터 고운 단계로(cascadic multigrid, `membrane.ts`), 스팟 복구는 둘레 질감(평균색을 뺀 것)과 안쪽의 거칠기가 가장 비슷한 곳을 16방향 × 4거리에서 고른 뒤 ±4 px로 다듬음(`spot.ts`), 내용 인식 채우기는 모델 없이 다중 해상도 PatchMatch(Wexler식 EM: 7×7 패치, 가장 거친 단계는 구멍 긴 변 16 px, 시드 고정이라 같은 결과, `patch-match.ts`), 닷지·번·스펀지는 범위(섀도·중간 톤·하이라이트) 가중치(`tone.ts`). 크기가 모두 이미지 비율이고 PatchMatch의 단계가 구멍 크기로 정해지므로 2048 px 미리보기와 원본 결과가 같은 모양입니다. 채울 영역이 그림의 절반을 넘으면 오류. 편집은 `doc`의 `addRetouch`(조정 레이어처럼: 판을 고르면 그 판에, 아니면 아래 전체 위에), `addStrokes`(획 추가, 호출 하나가 Undo 하나), `contentAwareFill`(상자·브러시·아무 마스크 → 마스크가 그 영역인 `inpaint`, 경계 부드러움 `FILL_FEATHER` 1%), 화면이 부를 것은 에디터의 `retouchStroke`·`removeArea`(아직 화면에 없음), 에이전트는 MCP `retouch`(`remove`는 모델, `fill`은 질감).

- **기기의 모델과 얼굴 다듬기**([docs/local-models.md](docs/local-models.md)): 기기에서 도는 모델은 엔진의 카탈로그 `packages/engine/src/models/catalog.ts`에 **항목**(`MODEL_ITEMS`: 얼굴·누끼…, 하는 일과 그것이 돌리는 포토샵·일러스트레이터 기능 `features`)마다 둡니다. 항목의 `models`는 지금 쓰는 것이 맨 앞이고 그것이 바꾼 것들이 뒤입니다(파일마다 고정 URL·sha256·크기, 라이선스는 `MODEL_LICENSES`만, `test/models`가 검사). 더 나은 모델을 찾으면 새 id로 맨 앞에 더하고 예전 것은 남깁니다: 기기에 예전 것이 있으면 사람이 업데이트할 때까지 그것을 씁니다(편집 중에 큰 파일을 몰래 받지 않음). 받기는 `modelFile`(기기에 있으면 읽고, 없으면 받아 해시를 확인하고 둠)이고, 에디터는 플랫폼의 `FileStore` 아래 `models/<항목>/<모델>/<해시>/…`에 둡니다(`shared/models`: 쓸 때 `modelFor(항목)`, 화면과 에이전트는 `modelStates`·`downloadModel`·`updateModel`(새 것을 받고 예전 것을 지움)·`removeModel`·`cancelModelDownload`·`useModelDownloads`; 사진 기록의 용량에서 모델은 뺌). 에이전트는 `models`·`manage_model`(write). 모델이 찾은 것은 결과로 문서에 저장해 다른 기기에서 모델 없이 같게 그립니다: `face` 레이어(`layers/face/`)는 MediaPipe Face Landmarker(CPU, `cdnConfig.mediapipe`, 모델 워커에서 모듈 로더로: `forVisionTasks(base, true)`)가 찾은 점 117개를 `prop.landmarks`로 갖고, 손잡이 9개(얼굴 폭·턱선·턱·이마·머리 크기·눈 크기·눈 사이·미소·입 너비)가 리퀴파이의 변위장으로 그림을 옮깁니다(`field.ts`, 순수 함수). 같은 레이어의 `skin`(0–100)·`texture`(0–100, 기본 100)가 피부를 보정합니다(휘기 전에): 점(눈썹·콧구멍까지 117개)으로 만든 피부 마스크(`skin-mask.ts`: 윤곽 − 눈·눈썹·입술·콧구멍, 가장자리는 안쪽으로만)에서 주파수 분리(`retouch/skin.ts`: 저주파를 `retouch/guided-filter.ts`로 고르게, 고주파는 `texture`만큼 남김, 반경은 얼굴 크기의 비율이라 미리보기와 원본이 같음). 편집은 `doc`의 `reshapeFace`·`faceFlow`(창의 포트 `faces()`: 레이어 아래 그림의 얼굴, 왼쪽부터 번호; 얼굴 레이어는 모든 레이어 아래), 화면이 부를 것은 에디터의 `reshapeFace`(아직 버튼 없음), 에이전트는 `get_scene`·`reshape_face`·`help("faces")`. **증명사진**: 서류의 규정은 데이터입니다(`engine-tools`의 `passport-photo/specs.ts`, `ID_PHOTO_SPECS`: 인화 크기와 단위, 300 dpi 픽셀, 머리(턱부터 머리카락을 뺀 정수리까지)의 최소·최대, 배경색, 편집한 배경을 거절하는지(`noEdits`), 온라인 용량 제한, 숫자를 확인한 정부 페이지 `source`; 정부 페이지에서 확인하지 못한 값은 null로 둠). `doc`의 `idPhotoFit`(얼굴의 점 → 크롭: 머리를 규정의 가운데 높이로(없으면 사진 높이의 60%), 눈 사이를 가운데에, 남는 높이의 1/3을 정수리 위에; 정수리는 이마 위(랜드마크 10)에서 얼굴 높이의 `CROWN_SHARE` 0.35만큼 위라고 어림; 사진이 모자라면 사진 안에 두고 `short`로 말함)·`makeIdPhoto`(passport-photo 단계의 `document`·`area`·`maxKB`(용량 제한: 픽셀은 그대로 품질만, `shrink` 끔)와 배경 단계 `layer:cutout`(Change Background Color는 자기 JPEG 설정이 passport-photo 뒤에 와서 용량 제한을 덮으므로 쓰지 않음; 예전 그 단계는 바꿔 넣음)을 있으면 고치고 없으면 더함, Undo 하나)·`idPhotoFlow`(포트 `faces('photo')`: 크롭 전 원래 사진의 얼굴. 다른 캔버스 단계가 켜져 있으면 `reframed`), 에이전트는 `id_photo`(머리 크기와 규정, 배경, 바로 적용됐으면 내보낸 파일의 KB). E2E(`stubFaceModel`)와 벤치는 `@photo/engine/testing`의 대역(`standInRuntime`, `keptFaceModel`)이 런타임을 대신하고 모델을 받은 것처럼 둡니다. 새 모델은 카탈로그 한 항목과, 찾은 것을 저장할 속성(필요하면 새 `prop.*`, `propInput`은 `null`)입니다.
- **색 맞추기**(모델 없음): 색 공간은 엔진 `core/color-space.ts` 한 곳(sRGB ↔ 선형 빛 표, XYZ, Bradford, Oklab). **화이트 밸런스**는 `balance` 레이어(툴 White Balance): 프레임(`area`, `rect` 핸들이라 무대에서 끎) 안의 가장 밝은 10%(R+G+B로 골라 노이즈가 색을 만들지 않음, 날아간 픽셀은 뺌)를 흰색으로 읽고 선형 빛에서 Bradford 적응으로 그 밝기의 중립색으로 옮김(`core/white-balance.ts`). 기본은 사진 전체라 흰 배경·셔츠·벽을 스스로 읽고, 가장 밝은 것에 색이 있으면 프레임을 옮김. **색감 맞추기**는 `match` 레이어(툴 Match Color): `photos`의 기준 사진 하나(`context.photo`, 기준이 바뀌면 다시 계산)의 Oklab 평균·퍼짐으로 이 사진을 옮김(Reinhard, `core/color-match.ts`), 밝기 `light`와 색 `color`는 따로, 퍼짐 비는 ½–2배, `keepWhites`면 흰색·검은색에 가까운 픽셀은 세지도 바꾸지도 않아 흰 배경이 기준의 색을 띠지 않음. 통계는 긴 변 256 px 사본이라 미리보기와 원본이 같음. 에이전트는 `check`의 `lightest`(가장 밝은 고른 부분의 상자와 색)를 `area`로 줌.

새 툴을 추가하는 순서:

1. 필요한 능력이 엔진에 있는지 봅니다. 없으면 레이어부터 추가합니다(`packages/engine/src/layers/<kind>/`, `layers/index.ts`, `layers/renderers.ts`). 일부 영역에만 적용되는 레이어는 `REGION_PROPS`와 `withinRegion`을 씁니다. 여러 툴이 다시 쓸 수 있게 일반적으로 만듭니다.
2. `packages/engine-tools/src/<slug>/index.ts`에 신청서를 만들고 `packages/engine-tools/src/index.ts` 목록에 추가합니다. 검색 페이지만 따로 필요한 변형(예: png-to-jpg)은 `listed: false`로 두면 도구 목록(사이트, 에이전트의 `help("tools")`)에는 나오지 않고 페이지만 생깁니다. 설정 UI는 스키마에서 자동으로 만들어지므로 UI 코드를 쓰지 않습니다.
3. `packages/site/src/pages/tool/content/<slug>.ts`에 도구 페이지 내용(`ToolPageContent`)을 쓰고 `content/index.ts`에 추가합니다. `/tools/<slug>` 페이지는 자동으로 생성되고, 내용이 없으면 빌드가 실패합니다(아래 SEO / AEO 참고).
4. 한국어를 넣습니다: 툴의 이름·설명·필드·요약의 글은 `packages/locale-ko/src/tools.ts`(새 레이어의 글은 `engine.ts`), 한국어 도구 페이지는 `content/ko/<slug>.ts`(위 "언어" 참고).
5. `apps/web/test-e2e/tools.spec.ts`에 동작 테스트를 추가합니다.

툴을 없앨 때는 폴더와 목록의 한 줄만 지웁니다. 엔진 레이어는 남겨 둡니다.

**여러 사진을 쓰는 툴과 여러 파일 출력**

- 다른 사진을 읽는 레이어는 `prop.photos`로 사진 id 목록을 받고, 렌더러에서 `context.photo(id)`로 그 사진의 최신 결과를 얻습니다. 워커가 그 사진의 결과를 캐시 키에 넣으므로, 그 사진이 바뀌면 이 사진도 다시 계산됩니다(`packages/editor/src/entities/photo`가 다시 실행을 예약합니다).
- 툴을 추가하면 비어 있는 `photos` 필드는 다른 열린 사진으로 채워집니다. 도구 페이지에서 여러 장을 한 번에 열면 **첫 사진** 하나에만 단계가 추가되고, 나머지는 연 순서대로 채워집니다(PDF 페이지, 콜라주 자리). 그 사진이 열립니다.
- `split` 레이어(`role: 'output'`)는 결과를 격자로 잘라 여러 파일로 인코딩합니다. 출력 화면은 자른 선과 파일 목록, ZIP 다운로드, 공유(지원하는 브라우저만)를 보여 줍니다.
- `pdf` 레이어(`role: 'output'`)는 이 사진을 1쪽으로, `photos`의 사진을 다음 쪽으로 해서 PDF 하나를 만듭니다(`render/export/pdf.ts`, 각 쪽은 JPEG 그대로). 이미지 출력은 미리보기로 남고, 다운로드와 "Download all"은 PDF를 저장합니다.
- `cutout` 레이어는 모델 항목 `cutout`의 모델로 피사체를 찾습니다: WebGPU가 있으면 BiRefNet lite 1024(MIT, 115 MB), 없으면 U²-Netp 320(Apache-2.0, 4.6 MB). 모델은 기기의 모델 저장소가 처음 한 번 받아 해시를 확인해 두고(`shared/models`, 위 플랫폼의 `FileStore`), 레이어는 `onnxSession(item)`(`render/onnx.ts`)으로 모델 워커에서 돌립니다(ONNX Runtime Web은 jsDelivr에서, 파일은 모델 워커가 창에서 받음). 같은 입력의 마스크는 다시 계산하지 않습니다. 모델이 필요한 새 레이어도 같은 길(카탈로그 항목 + `onnxSession`)이고, E2E는 `standInOnnx`의 `MODELS`에 그 모델 id의 대역과 `keepModelFiles`로 둡니다.
- **제품 사진(오픈마켓)**: `framing` 레이어(geometry라 캔버스 자리, heavy, 화면 이름 Center subject)는 그 사진의 피사체 마스크(`cachedSubjectMask`)에서 확실한 피사체의 상자(`core/subject.ts`의 `subjectBox`: 0.5 이상, 가장자리 0.1% 티는 뺌)를 찾고, 고른 비율(`aspect`, `keep`은 사진 비율)·여백(`margin`, 결과의 짧은 변에 대한 %, 기본 7.5% = 아마존의 "이미지의 85%")·자리(`align`: 가운데, 아래 여백 위)로 그 상자를 감싸는 가장 작은 캔버스를 만들고(`frameAround`, 사진의 px라 미리보기와 원본이 같음) 사진 밖은 `background`(기본 흰색, 투명 가능)로 채웁니다. 상자가 사진마다의 마스크에서 오므로 같은 레시피가 묶음의 사진마다 다르게, 맞게 맞춥니다. 바닥 그림자는 `cutout`의 값(`shadow`·`shadowSize`·`shadowSoftness`, 흐린 배경에서는 없음)입니다: 새 배경과 피사체 사이에 그려야 하고 그 둘을 다 가진 곳이 cutout이라, 마스크 한 번으로 그 사이에 넓고 옅은 타원과 좁고 진한 타원(`contactShadow`)을 흐려 그립니다(투명 배경이면 반투명 픽셀). 툴 `center-product-photo`(framing + resize: Size의 Amazon 2000×2000·Etsy 2667×2000·Naver Smartstore 1000×1000, 작은 사진은 키우지 않음; 숫자는 각 마켓의 도움말에서 확인, 쿠팡은 로그인 뒤라 확인하지 못해 뺌), Remove Background·Change Background Color의 Shadow, 레시피 Marketplace Ready(가운데 맞추기 + 흰 배경 + 그림자 50%).
- `upscale` 레이어(`geometry`, 툴 Upscale Image `upscale-image`, 캔버스 자리)는 모델 항목 `upscale`로 사진을 2배·4배 키웁니다: WebGPU면 Real-ESRGAN x2plus·x4plus(배율마다 그 배율로 배운 파일, float16 두 파일 67.5 MB), 없으면 realesr-general-x4v3(4.9 MB, ×2는 ×4를 반으로). 모델은 겹치는 타일(×2 256 px, ×4 128 px, 겹침 16 px)로 돌고, 타일은 겹침에서 앞 타일 위로 서서히 들어와 이음매가 없습니다(`core/tiles.ts`의 `runTiles`: 캔버스 없는 순수 함수, 결과는 `TileSink`에 써서 Vitest가 Node에서 봄; 노이즈 줄이기와 같이 씀). 투명도는 모델 밖에서 부드럽게 키우고, 진행은 4분의 1씩 `status`로 말합니다. 결과가 그 기기의 캔버스(`fitScale`)를 넘으면 모델을 돌리기 전에 거절합니다(단계는 입력을 그대로 넘김). 큰 사진의 미리보기(2048 px 사본)는 모델 없이 매끄럽게 늘린 같은 크기이고, 모델은 편집이 멈춘 뒤 원본 크기에서 한 번 돕니다. 마지막 결과는 입력 픽셀의 해시로 하나 남겨, 에이전트의 `render_photo`·`check`가 다시 그릴 때 모델을 다시 돌리지 않습니다. 한 모델에 파일이 여럿이면 `onnxSession(item, status, loading, file)`이 그 파일을 엽니다.
- `denoise` 레이어(툴 Reduce Noise, 레시피 Low-Light Rescue)는 모델 항목 `denoise`(SCUNet real GAN, 91 MB, WebGPU면 빠름)로 어두운 곳·높은 ISO의 노이즈와 JPEG 깍두기를 걷어 냅니다. 사진을 512 px 타일로 나눠 겹친 곳을 섞어 돌리고(업스케일과 같은 `core/tiles.ts`의 `runTiles`, `fixed`: 모델은 늘 512 × 512를 보고 작은 그림은 거울로 채움), `strength`가 입력과 섞습니다(0이면 모델을 돌리지 않음). 미리보기는 2048 사본에 모델을 돌립니다(줄인 사본도 같은 깨끗한 그림이 됨). ONNX Runtime Web은 1.30입니다(1.23의 WebGPU는 SCUNet을 못 돌림).
- 느린 레이어는 `context.status('…')`로 지금 하는 일을 알립니다. 계산하는 동안 캔버스에 "Recalculating" 대신 보입니다.

**프리셋**은 여러 단계를 한 번에 적용하는 묶음입니다. 한 번의 Undo로 되돌려지고, 적용된 단계는 각각 따로 고칠 수 있습니다.

- 기본 프리셋은 `packages/engine-tools/src/presets/index.ts`에 `definePreset({ steps: [{ toolId, values }] })`로 둡니다. `values`는 각 툴의 필드 키를 쓰고, 빠진 값은 툴 기본값을 씁니다.
- 사용자 레시피는 이 브라우저의 localStorage에만 남습니다(`packages/editor/src/features/presets`). 지금은 에이전트가 `save_recipe`로 저장하고, 사람의 저장 버튼은 새 화면에서 둡니다.
- 레시피 링크(`features/presets/lib/share.ts`): 저장한 레시피를 압축해 주소의 `#recipe=` 뒤에 담습니다(서버로 가지 않음). 에이전트의 `recipe_link`로 만들고(사람의 링크 버튼은 새 화면에서), 링크를 열면 그 브라우저의 레시피에 더해져 열린 사진(없으면 처음 여는 사진)에 들어갑니다. 열린 탭에 붙여넣어도(`hashchange`) 됩니다.
- `apps/web/test-e2e/presets.spec.ts`가 모든 기본 프리셋을 적용해 보므로, 툴의 필드 키를 바꾸면 프리셋도 함께 고칩니다.

- 무거운 연산은 렌더 워커에서 처리해 메인 스레드를 막지 않습니다.
- 무거운 라이브러리(WASM, AI 모델 등)는 그 레이어의 `render.ts` 안에서 dynamic import합니다.
- 도구 페이지는 정적(`○`)으로 빌드되어야 합니다.

## 언어 (영어, 한국어)

영어는 `/`, 한국어는 `/ko/...`입니다(2026-10-06 사용자 결정: 정적 `/ko` 경로, 화면과 사이트 전부). 서버가 없으므로 언어는 주소가 정하고, 두 언어 모두 빌드할 때 정적으로 만듭니다. 언어를 바꾸면 다른 문서라서 페이지를 새로 로드합니다. desktop 앱은 영어만입니다.

- **코드는 영어로 쓰고, 글이 곧 키입니다**(`packages/editor/src/shared/i18n`, 패널과 배포판은 `@photo/editor`에서, 서버 컴포넌트와 데이터는 `@photo/editor/i18n`에서 가져옴). 영어는 글을 그대로 돌려주므로 영어 화면은 번역 구조가 없을 때와 같습니다.
  - 렌더링 중에는 `const t = useT()`, `t('Download')`, `t('{count} photos', { count })`. 정적 HTML에도 그 언어로 들어갑니다.
  - 렌더링 밖(클릭 핸들러, 스토어 액션, toast)에서는 `translate('…')`. 렌더링 중에 부르면 정적 HTML은 영어라 hydration이 어긋납니다.
  - 상수에 둔 글은 `msg('Tools')`로 표시하고, 그리는 곳에서 `t(tab.label)`.
  - 문장 안에 요소가 들어가면 `rich(t('Press {key} to search'), { key: <Kbd>⌘K</Kbd> })`. 번역한 조각을 이어 붙이지 않습니다(어순이 다름). 복수형은 갈래마다 온전한 문장으로 씁니다.
  - 서버 컴포넌트(사이트)는 `locale`을 prop으로 받아 `translatorFor(locale)`.
  - 사이트 안 링크와 `navigate`는 `useLocalePath()`(서버는 `localePath(locale, path)`)를 거칩니다.
  - 같은 영어가 두 뜻이면 문맥을 줍니다: `t('Black', undefined, 'color')`는 한국어 세트의 `'Black {{color}}'`를 먼저 찾고 없으면 `'Black'`.
- **카탈로그(엔진, 툴)는 영어 데이터 그대로**이고, 그리는 쪽이 `t(tool.name)`, `t(field.label)`, `t(option.label)`처럼 말합니다. 사용자가 지은 이름(파일, 저장한 레시피, 고친 레이어 이름)은 세트에 없어서 그대로 나옵니다. 사진의 문서와 설정에는 영어(또는 사용자가 쓴 글)를 저장하고, 보여 줄 때 번역합니다. 툴의 `summarize(values, t)`는 낱말을 `t`로 말합니다(MCP는 `plainText`).
- **한국어 세트**(`packages/locale-ko/src/<패키지>.ts`): `{ '영어 글': '한국어' }`. 웹 배포판의 `@photo/distribution-web/ko`가 등록하고, `/ko` layout(서버 그래프)과 한국어 Provider(클라이언트 그래프)만 import하므로 영어 페이지의 번들에는 들어가지 않습니다.
  - `packages/test-locale`(여러 패키지를 읽는 시험이라 그 패키지들을 모두 의존으로 적음: docs/repo-structure.md §3)이 지킵니다: 코드의 `t('…')`·`translate('…')`·`msg('…')` 글자마다 한국어가 있는지, 템플릿 문자열로 만든 키가 없는지(`'Add {name}'`과 `{ name }`으로 씀), `{자리}`가 같은지, 한 글을 파일마다 다르게 옮기지 않았는지, 엔진의 모든 레이어·속성·옵션과 툴 카탈로그(이름, 설명, 필드, 핀, 요약, 레시피, 준비된 레이어)에 한국어가 있는지. **화면 글이나 툴을 추가하면 한국어도 같이 넣어야 `pnpm test`가 통과합니다.**
  - 한국어는 번역투가 아니라 제품의 말로 씁니다. 라벨·버튼은 명사형("레이어 추가"), 문장은 합니다체("~하세요"). 한글은 라틴 글자 두 개 폭이므로 한 줄 라벨은 영어보다 넓지 않게 짧게 씁니다. 상품 이름, 파일 형식, 단위는 영어 그대로입니다.
- **도구 페이지는 한국어 검색에 맞춰 따로 씁니다**: `packages/site/src/pages/tool/content/ko/<slug>.ts`(영어 파일과 같은 이름을 export, `content/ko/index.ts`에 추가). `title`은 뒤에 " 방법"을 붙여 읽히는 명사구("이미지 크기 조절"), `description`은 70~90자, 사실(숫자, 형식, 동작)은 영어 페이지와 같게, 본문에 나오는 도구·설정 이름은 화면의 한국어와 같게 씁니다. 없으면 빌드가 실패합니다. 사이트의 나머지 글은 `t('…')`이고 한국어는 `locale-ko/src/site.ts`.
- **검색**: 페이지마다 `canonical`은 자기 언어 주소, `hreflang`은 `en`·`ko`·`x-default`(영어)이고(`pageMetadata`의 `locale`), `sitemap.xml`은 두 언어를 모두 싣고, `/ko/llms.txt`가 있습니다. 페이지 끝의 언어 링크(`LocaleLinks`)와 ⌘K의 Language가 같은 페이지의 다른 언어로 갑니다.
- **아직 영어로 남는 것**: Undo 툴팁의 편집 이름(`doc`의 `label`), 렌더 워커가 숫자를 넣어 만드는 안내문(용량 맞춤, 너무 큰 이미지, LUT 파일 오류), 사진에 들어가는 기본값("Your text"), desktop 앱과 Connections.
- 새 언어는 `LOCALES`에 코드, `packages/locale-<코드>`, 배포판의 등록 모듈, `app/<코드>` 라우트, 도구 페이지 글입니다.

## AI 에이전트 (Director)

외부의 Claude가 MCP로 사진을 고치게 하는 구조입니다([docs/ai-and-platform.md](docs/ai-and-platform.md) §5). **photo의 것입니다**: video 저장소를 기다리거나 맞추지 않습니다(2026-10-02).

- **지금 있는 것(A1, A2)**: Director와 도구, 제안(Propose) 흐름, 테스트 빌드의 클라이언트, desktop 앱의 외부 연결. **일반 웹 빌드는 Director를 싣지 않습니다**(`NEXT_PUBLIC_E2E`가 `true`일 때만 `distribution-web`이 `@photo/editor-ai`를 동적 import, `next.config.ts`의 `env`가 이 값을 늘 상수로 넣어 다른 빌드에서는 청크도 생기지 않음). 외부 에이전트 연결(localhost MCP)은 desktop 배포판에서만 합니다. AI를 쓰지 않으면 "사진은 기기를 떠나지 않는다"는 그대로입니다.
- **외부 연결(A2)**: desktop 홈의 Start with AI(흐름 03–06: Claude Desktop·Claude Code 고르기, Claude Desktop 찾기(`AgentHost.findClaudeDesktop`·`openClaudeDesktop`), 모드 Look only / Suggest changes / Make changes, 기다림)나 설정의 AI 칸(예전 17 Connections: 독 끝 구의 팝오버, 앱 메뉴 Agents › Connections…)에서 짝을 지으면, 무엇이 어디로 가는지 먼저 보여 준 뒤 Claude Code 명령(`claude mcp add --transport http …`)과 Claude Desktop의 **Install in Claude Desktop** 버튼이 토큰과 함께 한 번만 나옵니다. 그 버튼은 main이 토큰이 짝의 것인지 확인한 뒤 확장 파일(.mcpb, MCPB manifest 0.3: manifest와 다리 `server/index.js`, 주소·토큰은 `mcp_config.env`)을 데이터 폴더(`extensions/<에이전트>`, 0600)에 만들고 시스템으로 열어 Claude Desktop이 설치를 묻게 합니다(`AgentHost.installClaudeExtension`, Remove하면 파일도 지움, 테스트는 `PHOTO_DESKTOP_OPEN_LOG`로 열기 대신 경로를 적음). Claude가 자기 Node로 다리를 돌리므로 Node.js 설치가 필요 없습니다. 모드는 언제든 바꾸고 다음 호출부터 적용되며(Caller의 `scopes`가 지금 모드를 읽음), Remove하면 세션이 끝나고 토큰이 401이 됩니다. 앱 main이 짝짓기를 갖고 매 요청 토큰을 확인하고, 세션 메시지는 IPC로 창(`editor-ai`의 `serveAgents`)에 가서 창의 Director가 답합니다. 에이전트가 붙으면 toast가 뜨고, 붙어 있는 동안 독 끝의 구가 그 상태를 보여 줍니다.
- **도구**(`packages/director-tools`, 원칙: **사람이 앱에서 하는 일은 에이전트도 한다**, 계획과 진행은 [docs/agent-parity.md](docs/agent-parity.md)): 
  - **목록(`tools/list`)에는 몇 개만, 부르기는 모두**(2026-10-08, [docs/desktop-strategy.md](docs/desktop-strategy.md) §1의 2: "목록이 짧은 것이 목적이 아니라 완전한 제어, 짧은 것은 그 결과"): 목록은 `LISTED_TOOLS`(`director-tools/src/instructions.ts`) `list_photos`·`get_photo`·`render_photo`·`export`·`check`·`capture_window`(desktop)·`run`·`help`이고(웹 7.2 KB, desktop 7.7 KB; 전에는 36개 36.5 KB가 매 턴 실림), 서버의 `listed`(`packages/director-mcp`)가 정합니다. 나머지 도구도 이름으로 그대로 부를 수 있고(`tools/call`, 테스트와 바깥 스크립트), 모델은 `run`의 `photo.<camelCase>` 메서드로 부르고 `help`로 찾습니다. 그림·파일을 돌려주는 도구(`render_photo`·`export`·`capture_window`)만 목록에 있어야 합니다(스크립트에는 종류만 감). **새 도구는 아무 provider에 더하기만 하면** `run`의 메서드와 `help`에 저절로 들어가고(둘 다 `ToolContext.tools()`로 서버의 등록부를 읽음) 목록에는 나오지 않습니다. 목록에 넣는 것은 모델이 그것 없이 시작할 수 없거나 그림·파일을 줄 때만입니다.
  - document: 읽기 `list_photos`·`get_photo`(`detail`: 기본은 단계마다 한 줄, `"layers"`는 기본값과 다른 값까지, 단계·그룹 id는 그것 하나를 모든 값으로)·`list_tools`·`get_tool`·`list_recipes`, 편집 `add_tool`(`layerId`를 주면 그 판의 것만 바꿈)·`add_layer`·`add_ready_made`·`apply_recipe`·`set_values`(`props`: 단계의 엔진 레이어 속성을 `"<layer>.<prop>"`으로, 필드가 닿지 않는 것까지; `doc`의 `editStepProps`)·`set_hidden`·`remove`·`move`·`group_into_layer`·`layer`(잠금·복제·풀기·이름·Strength·경로로 `to_path`: 도형, 또는 Google 글꼴 글자를 글자 모양 그대로(창의 포트 `outlineText`가 글꼴을 불러옴), 굽기 `merge`(`with`의 레이어와, 없으면 아래 레이어와)·`rasterize`·`stamp`: 창의 포트 `bake`가 그리고 편집은 제안으로)·`combine_shapes`·`edit_path`(점 더하기·지우기·자르기·잇기·뒤집기·닫기·열기)·`trace`(이미지 추적: `logo`·`sketch`·`photo`, `colors`, 레이어 하나만 `from`; 새 판의 경로마다 색을 돌려줌)·`align`·`transform`(여러 개를 함께 옮기기·크기·회전)·`arrange`(여러 개를 격자·줄(`row`·`column`)·원(`circle`, `turn`이면 바깥을 봄)으로 늘어놓거나 함께 가운데로, `within` 상자 안에서, `gap`; 각자 모양은 그대로이고 모자랄 때만 줄임. `doc`의 `arrangeSteps`가 자리를 정하고 `transformSteps`로 옮김, Undo 하나)·`reshape`(뒤집기·기울이기, 그림 하나의 원근 `corners`·워프 `warp`, 한 호출이 Undo 하나)·`liquify`(픽셀 유동화 레이어에 획을 0–1 좌표로, 없으면 맨 위에 새로)·`clip`(클리핑 마스크, `by` null이면 풀기)·`select_area`(영역 선택: rect·ellipse·lasso·subject·color·layer·all, replace·add·subtract·intersect)·`selection`(feather·invert·deselect, 쓰기 mask·fill·delete·copy: 마스크는 창의 포트 `maskAsset`이 그림)·`retouch`(clone·heal·spot·remove(`box` 또는 획 → 지우기 모델로 채움)·fill(같은데 둘레 질감으로)·dodge·burn·desaturate·saturate, 획은 0–1 좌표와 `from`, `stepId`로 같은 레이어에 획 추가)·`copy_to_all_photos`, 얼굴 `get_scene`(read: 기기의 모델이 찾은 얼굴의 번호와 상자)·`reshape_face`(`set`·`by`, 피부 보정 `skin`·`texture`도, 결과의 `moves`는 윤곽·눈·입이 움직인 정도, 말 → 손잡이는 `help("faces")`)·`id_photo`(얼굴 번호와 서류 `spec`, `maxKB`, `background`(null이면 규정이 편집한 배경을 거절하지 않을 때만 바꿈); 결과는 규정 단위의 머리 크기와 범위, 가운데인지, 사진이 모자란 쪽, 배경, Change directly면 파일 KB와 제한 안인지), 기기의 모델 `models`(항목, 모델, 라이선스, 크기, 상태)·`manage_model`(download·update·remove, write), `undo`(write), 레시피 `save_recipe`(바로 저장하고 toast)·`recipe`(이름·지우기, write)·`recipe_link`, 사진 `new_canvas`·`open_image`(base64, 16 MB. SVG는 마크업도 받고 레이어로: 새 사진(`openSvg` Deps) 또는 `photoId`의 사진 위에 편집(제안))·`duplicate_photo`·`rename_photo`(새로 만드는 것이라 제안이 아니라 바로 하고 toast).
  - render: `render_photo`(기본 긴 변 512 px, `region`: 0–1 사각형이나 단계·그룹 id로 일부만 더 자세히), `export`(Download가 만드는 그 파일을 MCP embedded resource로: 이미지·PDF·분할 ZIP, `format: "svg"`면 Download as SVG의 SVG, `"project"`면 프로젝트 파일, 20 MB까지; `download-image`의 `exportedFile`).
  - files(desktop만, `AgentHost`가 있을 때): `open_file`·`save_file`. **에이전트는 경로를 직접 다루지 않고 앱이 대신합니다**: Connections에서 에이전트마다 허락한 폴더 안은 바로, 그 밖은 시스템 열기/저장 대화상자로 사람이 고름(`apps/desktop/electron/agent-files.ts`: `~`·`..`·심볼릭 링크를 풀고 나서 검사).
  - workspace(화면, 사진을 바꾸지 않아 제안이 아님): `get_workspace`(홈인지 어느 사진인지, 열린 사진, 샘플을 다시 보는 사진)·`show`(사진·홈)·`select`(그 레이어의 설정이 보임)·`close_photo`(write, 작업은 홈의 Recent에 남음)·`capture_window`(desktop만: 플랫폼의 `WindowCapture`).
  - run(스크립트 한 번, [docs/desktop-strategy.md](docs/desktop-strategy.md) C0): 에이전트가 짧은 JavaScript(async 함수 본문)를 보내면 `photo.<도구 camelCase>(같은 인자)`로 다른 도구를 모두 부르고, 돌아가는 것은 스크립트의 반환값(JSON)·`console` 줄·바뀐 것 요약뿐입니다(몇 KB로 자름). `code: null`이면 `help()`와 같은 메서드 목록을 줍니다. 메서드는 부를 때마다 서버의 등록부(`ToolContext.tools()`)에서 만들어집니다. 스크립트 안의 호출은 `ToolContext.call`(`packages/director-mcp`)로 그 Caller의 보통 호출이 되므로 scope·검사·기록·제안·toast가 같습니다(호출의 `_meta`에 `RUN_META`). 실행은 창이 정합니다(`RunDeps.sandbox`): `editor-ai`의 `lib/sandbox.ts`가 실행마다 워커를 새로 만들고, 시작 전에 네트워크·저장소·다른 워커·문자열로 코드 만들기를 지우고 `import`가 든 코드는 거절하며, 시간이 지나면 terminate합니다(기본 20초, 최대 120초). Auto에서 한 실행이 바로 고친 것은 사진마다 Undo 한 번입니다(같은 undo `key`, 스크립트 안의 `undo` 뒤로는 새 묶음). desktop CSP는 이미 `worker-src blob:`과 `unsafe-eval`이라 바꾸지 않았습니다. 새 도구는 저절로 메서드가 됩니다.
  - help(`help`, read, `run/help.ts`·`run/sdk.ts`): 필요할 때만 읽는 짧고 정확한 글. `help()`는 메서드마다 한 줄(인자 이름, write만 되는 것 표시), `help("addLayer")`는 그 도구의 인자를 타입·범위·설명으로(스키마에서 찍음), `help("tools" | "elements" | "layers" | "ready-made" | "recipes")`는 카탈로그(레시피는 사람이 저장한 것까지), 카테고리 이름은 그 카테고리의 툴과 설명, `help("blur-image")`·`help("layer:text")`는 그 툴·요소의 값(기본값, 자주 바꾸는 것, `props`로 닿는 엔진 레이어, 다른 사진을 쓰는지, 모델을 받는지), 레시피·준비된 레이어 id는 그 단계들, 그 밖의 말은 검색. 툴·레이어·레시피를 더하면 따로 할 일이 없습니다.
  - check(`check`, read): 그림 대신 숫자로 봄. 상자를 넘친 글자(`overflow`, `broken-word`)·캔버스에 잘림(`clipped`)·밖(`outside`), 글자 위에 겹침(`overlap`), 글자 대비(WCAG 비율, `contrast`), 가장자리에 붙음(`edge`)을 단계 id로, 그리고 주요 색과 톤. `print`(A4·A3·letter·4x6·`20x30cm`·`8x10in`)를 주면 그 종이를 채워 인쇄할 때의 dpi와 good(300 이상)·acceptable(150 이상)·low, 300에 닿는 가장 작은 업스케일(`upscale: { factor, dpi }`; `check/print.ts`의 순수 함수 `printCheck`, 종이는 사진 방향으로 돌림). 목록에 실리는 도구라 설명을 줄여 7 500자 상한을 지킴, 가장 밝은 고른 부분(`lightest`: 화이트 밸런스의 `area`로 줄 상자와 그 색). 배치는 `doc`의 `placedItems`·`layoutFindings`(순수 함수; 상자는 캔버스가 그리는 그대로 `drawnPlacement`: 통째로 그린 그림·글자의 모양에 맞춘 상자, 기울이기·원근·워프까지 `turnedBounds`), 픽셀은 창이 작게 렌더한 것(`editor-ai`의 `pixelsForAgent`, 글자 대비는 글자를 숨긴 그림에서)으로 `director-tools/src/check/pixels.ts`가 잼.
  - **토큰을 아낍니다**: 편집 결과는 사진 전체가 아니라 바뀐 것만(`doc`의 `diffDocuments` → `added`·`edited`(바뀐 값 `set`)·`removed`·`moved`), 읽기는 짧게 시작합니다. `packages/director-tools/test/tokens.test.ts`가 대표 작업(빈 캔버스 포스터, 보정한 사진, 10레이어 디자인)에서 에이전트가 읽는 글자 수의 상한을 지키므로, 결과나 설명을 늘리면 이 테스트를 봅니다.
  - 편집 도구는 `doc`의 편집을 만들어 창에 넘기기만 합니다(커밋도 제안도 창이 함). 넘기는 길은 하나입니다(`document/hand-over.ts`의 `editHelpers`: 바뀐 것만 돌려줌, 영역 선택은 `area`). 도구는 관심사마다 파일 하나(`add`·`change`·`layer`·`place`·`vectors`·`distort`·`retouch`·`areas`·`recipes`·`photos`·`read`)이고, 창이 주는 것(`DocumentDeps`)은 `PhotoAccess`·`Editing`·`UndoHistory`·`RecipeBook`·`PhotoOpening`·`WindowPorts`로 나뉘어 묶음마다 쓰는 것만 받습니다. 목록과 `help`의 카탈로그는 `catalogue.ts` 한 곳에서, 붓질 입력은 `schema.ts`의 `strokeInput`(retouch·liquify는 더할 것만 더함)에서 나옵니다. 테스트의 에이전트 연결은 `test/connect.ts`의 `connectAgent` 하나입니다. 새 동작을 UI에 더하면 MCP 도구도 같이 더합니다(`director-tools`의 Deps를 창이 `editor-ai`에서 채움).
  - **툴마다 MCP 도구를 만들지 않습니다.** 모든 툴의 폼을 다 내면 205 KB라서, `add_tool { toolId, values }` 하나와 필요할 때 스키마를 주는 `get_tool`을 씁니다. 툴의 폼 스키마는 엔진의 속성 스키마에서 저절로 나옵니다(`schema.ts`의 `propInput`: 모든 필드에 설명 = label + hint, 선택 대신 nullable. 붓질 `strokes`는 0–1 점과 크기, LUT는 `.cube` 글을 받아 17점 표로; 에셋(`asset`)만 굽기(`layer`의 merge·rasterize·stamp)로 생김). **새 툴이나 속성 종류를 추가하면 따로 할 일이 없고**, `packages/director-tools/test/schema.test.ts`가 카탈로그의 모든 툴 스키마를 검사합니다. 새 속성 종류(`prop.*`)를 만들면 `propInput`에 한 줄 더합니다.
  - 도구 설명은 모델이 읽습니다: 무엇을 하는지, 언제 쓰는지, 무엇을 돌려주는지를 쓰고, 결과에는 늘 사진·단계 id를 담습니다. 특정 모델이나 공급자를 가정하지 않습니다.
  - 작업 요령(무엇을 먼저 읽는지, 자주 쓰는 메서드와 그 인자를 한 줄로(`newCanvas`·`addLayer`의 글자·도형·채우기 값·`addTool`·`setValues`·`applyRecipe`·`addReadyMade`·`combineShapes`: `help`를 먼저 부르지 않고 스크립트를 쓰게), 배치는 계산하지 말고 `arrange`·`align`, 레시피·준비된 레이어를 먼저, 모드마다 편집이 어떻게 되는지, 그림은 작게 한 번)은 `initialize`의 `instructions` 하나(`director-tools`의 `DIRECTOR_INSTRUCTIONS`, 1.5 KB 미만)에 둡니다. 목록의 도구를 모두 말하고, 거기 적은 도구 이름과 `photo.` 메서드는 테스트가 실제 도구인지 봅니다.
- **Caller와 scope**(`packages/director-mcp`): 연결은 한 번 자격을 증명하고 Caller가 됩니다. scope는 `read`·`render`·`propose`·`write`이고 모드가 정합니다(Ask: 읽기와 보기, Propose: + 제안, Auto: + 바로 적용). Director는 누가 부르는지 모릅니다(`kind`만 다름: `external` | `assistant`). 모든 호출은 기록됩니다(`editor-ai`의 `useCallLog`: 누가, 어떤 도구, 결과. 사진이나 값은 담지 않음).
- **제안**(`packages/editor/src/features/proposal`): `write` scope가 없는 Caller의 편집은 사진을 바꾸지 않고 초안(사진의 문서에 편집을 적용한 것)으로 쌓입니다. 같은 Caller의 다음 호출은 초안을 읽습니다. 미리보기는 초안을 워커에서 따로 렌더하고(`renderDocument`, 무대의 `ProposalPreview`), 받기·버리기는 desktop의 AI 층(`editor-ai`)이 보여 줍니다. **Accept는 초안을 편집 하나로 커밋합니다(Undo 한 번).** 사람이 그 사진을 직접 고치면 그 전 상태에 대한 제안은 버려집니다(`startProposalSync`). 제안·Accept·Undo는 에디터의 것이라 외부 에이전트와 나중의 AI 패널이 같이 씁니다.
- **테스트**: E2E는 `callTool(page, name, args, mode)`(`apps/web/test-e2e/fixtures.ts`)로 에이전트가 되어 같은 도구를 부릅니다(`window.__photoE2E`, 모델도 전송도 없음). 도구를 추가하거나 제안 흐름을 바꾸면 `apps/web/test-e2e/agent.spec.ts`와 `packages/director-tools/test`를 고칩니다. `packages/director-tools/test/inventory.test.ts`는 에이전트가 할 수 있는 일 전부를 지킵니다: 2026-10-08까지의 도구와 그 선택지(`CAPABILITIES`, 잃으면 실패; 새 도구는 여기에 한 줄 더함)와, 모든 도구·카탈로그 툴·엔진 레이어와 속성·요소·레시피·준비된 레이어가 `run`과 `help`로 닿는지(스크립트로 실제로 모두 넣어 봄). desktop은 `apps/desktop/test-e2e`가 Electron을 띄우고 Connections에서 짝지은 뒤 HTTP로 Claude Code처럼 붙습니다(`@photo/director-mcp-http/testing`의 `connectHttp`). 테스트마다 데이터 폴더와 포트가 따로입니다(`PHOTO_DESKTOP_USER_DATA`, `PHOTO_DESKTOP_MCP_PORT`).

## 광고

광고가 유일한 수익원입니다. 그렇다고 도구 사용성과 성능을 해치면 안 됩니다.

- 광고 스크립트는 `next/script`로 늦게 로드합니다(`lazyOnload` 등). LCP와 첫 상호작용을 막지 않게 합니다.
- 광고 영역은 크기를 미리 잡아 둡니다. 레이아웃 이동(CLS)이 생기면 안 됩니다.
- 광고가 핵심 동작을 가리거나 방해하면 안 됩니다. 업로드, 결과 미리보기, 다운로드 버튼이 여기에 해당합니다.
- 광고는 웹 배포판의 것입니다(`packages/distribution-web`, desktop에는 없음). 광고 슬롯은 `packages/distribution-web/src/ads`의 `AdSlot` 하나로 통일합니다(에디터는 광고를 import하지 않음). **1차는 보류**(사용자, 2026-10-08): 스튜디오에 광고를 두지 않습니다. 자리를 정하면 셸에 `ad` 자리(`Place`)를 그리고 웹 배포판이 `AdSlot`을 그 자리에 한 줄로 등록합니다. 화면에는 늘 한 개만 두고, 사진·편집 막대·Export를 가리지 않습니다.
- 광고 네트워크는 카카오 AdFit(320×100 유닛 하나)입니다. 설정은 `packages/distribution-web/src/ads/config.ts`에 있습니다. 개발 모드와 프로덕션 모두 실제 광고를 보여 주고, `NEXT_PUBLIC_ADS_ENABLED=false`면 슬롯을 렌더링하지 않습니다. E2E 빌드는 이 값으로 광고를 끕니다(`pnpm test:e2e`).

## 분석

- Google Analytics 4 하나만 씁니다. 웹 배포판의 것입니다. 측정 ID는 `packages/distribution-web/src/analytics/config.ts`에 있고, 스크립트는 `GoogleAnalytics`가 앱이 넘긴 스크립트 로더(Next의 `next/script`, `afterInteractive`)로 불러옵니다.
- 프로덕션 빌드에서만 보냅니다. 개발 모드와 E2E 빌드(`NEXT_PUBLIC_ANALYTICS_ENABLED=false`)는 보내지 않습니다.
- 사진이나 파일 이름 같은 사용자 데이터는 이벤트에 넣지 않습니다.

## SEO / AEO

광고를 따로 집행하지 않으므로 유입은 검색(Google, Bing, Naver)과 AI 답변 엔진(ChatGPT, Perplexity, Google AI Overviews)에서 옵니다. **도구 하나가 곧 검색 랜딩 페이지 하나입니다.**

- 모든 도구는 `/tools/<slug>` 페이지를 가집니다. `app/(workspace)/tools/[slug]`가 `@photo/engine-tools` 목록으로 모든 페이지를 정적으로 만들고, `sitemap.xml`, `llms.txt`, `/tools` 목록, Start 탭의 도구 목록에도 자동으로 들어갑니다.
- 도구 페이지에서 사진을 열면(드롭, 붙여넣기, 홈의 Open a photo) 그 도구가 레이어로 바로 추가되고(`setPendingTool`, 사이트의 `ToolDropzone`), 비기너 편집기의 막대가 그 툴의 입력을 보여 줍니다. 검색으로 들어온 사람이 바로 결과를 얻게 하기 위해서입니다. 사진을 합치는 도구는 그 사진에만 남습니다(`combinesPhotos`).
- 도구를 페이지로 연결할 때는 `ToolDirectory`(`packages/site/src/widgets/tool-directory`)의 `<a href>` 링크를 씁니다. 버튼만 있으면 검색엔진이 페이지를 찾지 못하고 sitelinks도 생기지 않습니다.
- 메타데이터와 구조화 데이터는 `packages/site/src/shared/lib/seo.ts`로만 만듭니다. 직접 `<meta>`나 JSON-LD를 쓰지 않습니다.
  - 일반 페이지: `pageMetadata({ title, description, path })` (canonical, Open Graph, Twitter 포함)
  - 도구 페이지: `packages/site/src/pages/tool/content/<slug>.ts`의 `ToolPageContent` 하나로 화면(h1, 소개, 단계, 기능, FAQ, 관련 도구), 메타데이터, 구조화 데이터를 모두 만듭니다. 그래서 화면과 구조화 데이터가 어긋나지 않습니다.
- 도구 페이지 본문 작성 규칙:
  - `h1`과 `title`은 사람들이 검색하는 작업 이름으로 씁니다(예: "Resize an image", 도구 이름 "Resize"가 아니라).
  - `intro`(h1 바로 아래)에서 질문에 바로 답합니다. 답변 엔진은 이 문장을 인용합니다.
  - `description`은 140~160자로 씁니다. 페이지마다 달라야 합니다.
  - FAQ는 실제로 검색되는 질문 3~6개로 구성합니다. 답은 첫 문장만 읽어도 이해되게 씁니다.
  - `related`에 관련 도구 3개를 넣습니다. 도구 페이지끼리 서로 링크됩니다.
  - 도구가 실제로 하는 일만 씁니다. 없는 기능(예: HEIC 열기)을 약속하지 않습니다.
  - 출력이 JPEG로 다시 저장되는 경우(형식을 지정하지 않은 뒤집기, 90° 회전 등)에는 "lossless", "No quality loss"라고 쓰지 않습니다. "resampling 없음", "눈에 띄는 손실 없음"처럼 씁니다. 숫자나 동작은 엔진 spec과 도구 정의에서 확인하고 씁니다.
  - FAQ 질문은 다른 도구 페이지와 겹치지 않게 합니다(예외는 `Are my photos uploaded?` 하나). 변형 페이지(`png-to-jpg` 등)와 상위 도구(`convert-image`)가 같은 질문으로 경쟁하지 않게, 구체적인 질문은 변형 페이지에만 둡니다.
  - 개인정보 답변은 도구의 동작으로 씁니다. 예: "No. The photo is flipped in your browser, and it never leaves your device."
- 본문은 정적 HTML에 들어가야 합니다. 도구 페이지 내용을 mount 후에만 렌더링하지 않습니다.
- `robots.txt`, `sitemap.xml`, `llms.txt`는 `packages/site/src/shared/lib`에서 만들고, `app/`에는 `force-static` 진입점만 둡니다.
- 공유 이미지(OG)는 외부 CDN에 올리고 `siteConfig.ogImage`에 URL을 넣습니다. Vercel에서 이미지를 생성하거나 서빙하지 않습니다(`opengraph-image.tsx` 금지).

## UI/UX 원칙

- **디자인 캔버스**의 규칙(사용자, 2026-10-09–10-11): **화면의 기준은 한 캔버스**([Toollyst Photo · 프로덕션](https://claude.ai/artifact/YGX9VctCHKqzJ9mxWQpT95))이고 **기기마다 페이지**(데스크탑 · D, 태블릿 · T, 모바일 · M)입니다. 번호는 `NNN-D`·`NNN-T`·`NNN-M`이고 백의 자리가 흐름, 순서는 코드의 흐름 그대로입니다(100 홈, 200 AI 연결, 300 AI 작업, 400 편집(①독 ②고른 것 ③툴·브러시·판·⋯·All settings), 500 샘플, 600 설정·피드백, 700 떠나기, 800 열기·다시 찾기). 같은 화면은 기기가 달라도 같은 NNN이고, 한 플랫폼에만 있는 화면은 이름 뒤에 "· Mac 앱"·"· 웹"을 붙입니다(200·300과 601 AI는 Mac 앱이라 T·M이 없음). 차수마다 줄을 두지 않습니다: 보드는 늘 지금 앱의 모습이고, 무엇을 언제 넣었는지는 [docs/releases.md](docs/releases.md)에 적습니다. 데스크탑은 앱에 있는 화면 그대로, 태블릿·모바일은 같은 화면을 손가락에 맞춘 구현의 기준입니다(바꾸는 것은 그 페이지의 메모: 손 도구·보기 막대 없음, 44 px, 모바일은 아래 시트·세로 버튼 등). **가안 캔버스는 없습니다**(2026-10-11 지움): 새 화면은 앱에 넣으면서 이 캔버스에 같은 번호 공간으로 더하고, 앱에 있는 화면을 바꾸면 그 보드를 그대로 고칩니다. 사용자가 짚지 않은 보드는 고치지 않습니다. 보드의 부품(`TopBar`·`Dock`·`MTopBar`·`MDock`·`MPop`·`HomePage` 등)을 고치면 그것을 쓰는 모든 기기의 보드가 같이 바뀝니다.
- 모바일 퍼스트로 만들고 모든 화면을 반응형으로 합니다. 라이트·다크 모두 지원하고 시스템 설정을 따릅니다(사용자, 2026-10-08). 다크의 색은 `packages/editor/src/styles/editor.css`의 `.dark`가 shadcn 토큰을 디자인의 색으로 바꿔서 정하고, 라이트는 shadcn 토큰과 우리 토큰의 라이트 값입니다. 새 화면은 두 테마에서 모두 봅니다.
- 사진 입력은 드래그 앤 드롭, 붙여넣기(Ctrl/Cmd+V), 파일 선택을 모두 지원합니다.
- 모든 동작에 즉각적인 피드백을 줍니다. 처리 중에는 진행 상태나 스켈레톤을, 완료와 오류는 toast로 알립니다.
- 애니메이션은 부드럽고 절제되게 씁니다. `prefers-reduced-motion`을 존중합니다.
- **깜빡임이 없어야 합니다.** 그림이 바뀔 때 빈 화면이 한 프레임이라도 보이면 버그입니다.
  - 선택이 바뀔 때 캔버스를 `key`로 다시 마운트하지 않습니다. 선택마다 초기화할 상태는 렌더 중에 비교해 되돌립니다(`photo-canvas`의 `shownFor`).
  - 무대의 그림은 이중 버퍼입니다(`StageLayer`). 다른 파일이나 노드로 바뀌면 새 그림이 그려질 때까지 이전 그림을 밑에 둡니다. 크기 계산은 `useLayoutEffect`로 첫 페인트 전에 합니다.
  - 편집기의 무대는 저장 파일이 아니라 워커의 최신 프레임을 보여 줍니다. 드래그나 슬라이더를 따라가고, 인코딩을 기다리지 않습니다.
  - 계산 중 표시(Recalculating, Updating)는 400ms 넘게 걸릴 때만 보입니다(`useDelayed`). 테스트는 글자 대신 무대의 `aria-busy`를 기다립니다.
- 색상, 간격, radius는 디자인 토큰만 씁니다. 하드코딩하지 않습니다. shadcn 토큰은 `globals.css`, 프로젝트 토큰(`brand`, `success`, `warning`, `checker`, `histogram-*`)과 유틸리티는 `packages/editor/src/styles/editor`에 있습니다.
- 스크롤바는 Tailwind 유틸리티(`scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent`)로 처리합니다.
- 설명 문구는 화면에 늘어놓지 않고 `HelpTip`(`?` 아이콘, `@photo/ui-fields`)으로 숨깁니다. 정말 중요한 것만 보여줍니다.
- **내용이 영역을 넘치지 않게 합니다.** 파일 이름처럼 길이를 예측할 수 없는 값은 항상 긴 값으로 확인합니다.
  - grid 목록은 `grid-cols-1`(`minmax(0, 1fr)`)을 쓰고, 텍스트의 flex/grid 부모에는 `min-w-0`을 줍니다.
  - **문구를 자르지 않습니다.** `truncate`, 말줄임, `line-clamp`를 쓰지 않습니다.
  - **한 줄짜리 라벨은 창이 좁아져도 두 줄로 꺾이지 않습니다.** 버튼, 탭, 행 이름(도구, 스텝, 프리셋), 창 헤더, 폼 라벨, 짧은 요약이 여기에 해당합니다. `whitespace-nowrap`을 주고, 가장 좁은 레이아웃(사이드 열 최소 280px, 뷰포트 1024px)에서도 들어갈 자리를 만듭니다.
    - 자리가 모자라면 글자를 꺾지 말고 배치를 바꿉니다. 덜 중요한 요소를 컨테이너 쿼리로 숨기거나(좁은 레이어 스택은 썸네일만), 행 버튼을 아이콘만 남겨 줄이거나(레이어/레시피 행의 Hide·Remove), 열 수를 자리에 맞춥니다(`repeat(auto-fill, minmax(...))`). 열 수를 뷰포트(`sm:grid-cols-*`)로 정하지 않습니다. 캔버스는 뷰포트보다 좁을 수 있습니다.
  - 문장(설명, 안내, 본문, FAQ)과 사용자가 정한 이름(파일 이름, 프리셋 이름)은 `[overflow-wrap:anywhere]`로 줄을 바꿉니다. 문장은 `<p>`에 넣어 라벨과 구분합니다.
  - 알림(toast)이나 확인창처럼 줄일 수 없는 곳에는 `shortenMiddle()`로 가운데를 생략한 이름을 씁니다.
- **hover, 선택, 항목 추가로 이미 있는 항목의 크기나 위치가 바뀌면 안 됩니다.**
  - hover나 선택 때만 보이는 버튼은 `hidden` 대신 `invisible`로 자리를 늘 차지하게 하거나, 미리 비워 둔 자리(`pr-9` 등)에 `absolute`로 올립니다.
  - 상태에 따라 바뀌는 글자(Saved/Saving 등)는 가장 긴 값만큼 자리를 잡습니다. 진행 표시는 글자를 덧붙이지 말고 썸네일 위 스피너처럼 흐름 밖에 둡니다.
  - 선택 표시는 배경색과 글자색으로만 합니다. 굵기나 테두리 두께를 바꾸지 않습니다.
- 비슷한 아이콘 버튼은 `ButtonGroup`으로 묶고, 아이콘만으로 충분한 버튼은 글자 없이 `IconButton`(툴팁 포함, `@photo/ui-fields`)을 씁니다.
- 접근성을 지킵니다. 키보드로 조작할 수 있어야 하고, 포커스가 보여야 하고, 대체 텍스트와 레이블이 있어야 합니다.

## shadcn/ui

- 컴포넌트는 `packages/ui/src/components/`에 있습니다(`@photo/ui/components/<name>`, 유틸은 `@photo/ui/lib/utils`, 훅은 `@photo/ui/hooks/*`). shadcn 모노레포 규약대로 하위 경로로 노출합니다(`index.ts` 하나로 노출하는 다른 패키지와 다른 예외).
- 추가나 업데이트는 **shadcn CLI**로만 합니다. `apps/web`에서 `pnpm dlx shadcn@latest add <name> -c .`을 실행하면 CLI가 `packages/ui`에 설치합니다(`apps/web/components.json`과 `packages/ui/components.json`). 생성된 파일을 손으로 고쳐 버전을 맞추지 않습니다.
- 이 경로는 Biome 린트와 import 정렬에서 제외되어 있고, 포맷만 적용됩니다.
- **shadcn 파일(`packages/ui/src/components/*`, `packages/ui/src/styles/globals.css`)은 직접 수정하지 않습니다.** className, `render` prop, 래퍼 컴포넌트(`packages/ui-fields`, `packages/editor/src/shared/ui/*`)로 주입해서 씁니다.
- `components.json`이 `"rsc": false`라 일부 컴포넌트에 `'use client'`가 없습니다. 서버 컴포넌트에서 직접 쓰지 말고 클라이언트 컴포넌트 안에서 씁니다.

## 기술 스택과 명령어

- 스택: Next.js 16 (App Router, React Compiler), React 19, Tailwind CSS 4, TypeScript 7, pnpm 11
- 린트와 포맷은 **Biome**만 씁니다. ESLint와 Prettier는 쓰지 않습니다.

```bash
pnpm dev        # apps/web 개발 서버 (turbo)
pnpm build      # turbo build (apps/web 정적 export → apps/web/out, 타입 체크 포함)
pnpm typecheck  # turbo typecheck
pnpm test       # turbo test (Vitest: 패키지마다 test/)
pnpm lint       # biome check
pnpm format     # biome check --write
pnpm test:e2e   # turbo: 광고·분석을 끈 빌드 후 Playwright E2E (apps/web/test-e2e, apps/desktop/test-e2e는 Electron)
pnpm verify     # lint → typecheck → test → build
pnpm --filter @photo/desktop bench  # 토큰 벤치마크: Claude Code(claude -p)가 desktop 앱에 붙어 대표 작업을 함. 사용량이 듦, 일반 테스트 아님 (docs/bench/README.md)
```

**바꾼 범위만, 끝에 전체**(사용자, 2026-10-19): 변경마다 영향받는 패키지의 시험(`turbo run test --affected`)과 그 화면·엔진의 E2E만 돌리고, 사이클·단계가 끝날 때 `pnpm verify`와 `pnpm test:e2e`(웹·desktop 하나씩)를 한 번 돌립니다([docs/repo-structure.md](docs/repo-structure.md) §4).

## 테스트

**기능 자체에 오류가 없어야 합니다.** 화면 동작을 바꾸면 E2E 테스트를 함께 추가하거나 고칩니다.

- E2E 테스트는 `apps/web/test-e2e/`에 있고, 정적 빌드(`out/`)를 띄워 Playwright로 데스크톱(1280 × 800), 모바일(`*.mobile.spec.ts`, Pixel 7), 태블릿(`*.tablet.spec.ts`, 820 × 1180 터치) 세 환경에서 실행합니다. 폰·태블릿의 편집기는 `editor.mobile.spec.ts`·`editor.tablet.spec.ts`.
- **엔진의 동작은 화면 없이 지킵니다**: `apps/web/test-e2e/engine/`은 에이전트가 되어(`callTool`, 도움 함수는 `engine/agent.ts`) 도구·레이어·레시피·파일·벡터·영역·리터치·굽기·PSD를 부르고 결과를 숫자와 픽셀로 봅니다. 화면 요소를 건드리지 않으므로 화면을 바꿔도 그대로입니다. 새 능력은 여기에 스펙을 더하고, 화면 스펙(홈, 편집기, 샘플)은 그 화면이 하는 일만 봅니다. Playwright 프로젝트 `engine`이라 따로 돌립니다: `pnpm test:e2e:engine`, 화면만은 `pnpm test:e2e:screens`.
- `apps/web/test-e2e/fixtures.ts`의 `test`를 씁니다. **콘솔 에러가 하나라도 나면 테스트가 실패**합니다. 브라우저의 "Leave site?"(beforeunload)는 사람처럼 받아들이고 `leavePrompts`에 남깁니다(Playwright에 맡기면 거절되고, 그 페이지는 파일 선택기를 받지 못함).
- 테스트용 이미지는 코드로 만듭니다(`photo()`, `heicPhoto()`, `jpegWithExif()`). 바이너리 파일을 커밋하지 않습니다.
- 테스트는 실제 CDN에 요청하지 않습니다. CDN에서 불러오는 코드는 `stubHeicDecoder`, `stubCutoutModel`처럼 대역으로 가로채 테스트합니다. 새로 CDN 코드를 쓰면 대역도 함께 만듭니다.
  - 홈과 샘플은 assets CDN의 `photo/samples/samples.json`을 읽으므로, 모든 테스트가 이 목록을 대역으로 받습니다(없으면 404가 콘솔 에러). desktop E2E는 VS Code에서 돌릴 때 `ELECTRON_RUN_AS_NODE`를 지우고 샌드박스 밖에서 돌립니다.
- 사진 열기는 파일 선택, 드래그 앤 드롭, 붙여넣기를 모두 확인합니다(`openWithPicker`, `dragFiles`, `pasteFiles`). 드래그는 드롭, 이탈, 취소까지 확인합니다.
- 길이를 예측할 수 없는 값은 `LONG_NAME`처럼 아주 긴 값으로 확인하고, `expectNoHorizontalOverflow`로 넘침이 없는지 검사합니다.
- 새로고침 후 첫 화면이 최종 화면과 같아야 합니다. 깜빡임이나 레이아웃 튐도 버그로 봅니다.
- 가장 좁은 레이아웃에서 라벨이 두 줄로 꺾이면 실패합니다(`apps/web/test-e2e/single-line.spec.ts`). 문구가 잘리면 실패합니다(`expectNoCutText`). hover, 선택, 추가로 항목이 덜컹거려도 실패합니다(`apps/web/test-e2e/layout-shift.spec.ts`의 `measureLayout`/`layoutChanges`). 새 행이나 컨트롤을 만들면 이 테스트가 지나가는지 확인합니다.
- 버그를 고칠 때는 먼저 그 버그를 재현하는 테스트를 만들고, 고치기 전 코드에서 실패하는지 확인합니다.
- 불안정한 테스트를 막기 위해 새 테스트는 `pnpm exec playwright test --repeat-each=3`으로 반복 실행해 봅니다.

## 커밋

- Conventional Commits 형식을 따릅니다(`feat`, `fix`, `refactor`, `chore`, `style`, `perf`, ...). 메시지는 영어로 씁니다.
- 논리 단위로 쪼개 커밋합니다. 의존성 업그레이드, 설정 변경, 포맷팅, 기능 변경을 한 커밋에 섞지 않습니다.

## 작업 원칙 (Behavioral guidelines)

Behavioral guidelines to reduce common LLM coding mistakes. Merge with project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial tasks, use judgment.

### 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes, simplify.

### 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer rewrites due to overcomplication, and clarifying questions come before implementation rather than after mistakes.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
