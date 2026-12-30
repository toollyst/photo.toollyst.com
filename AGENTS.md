# AGENTS.md

photo.toollyst.com 에서 작업하는 모든 에이전트가 반드시 지켜야 하는 규칙입니다.

## 프로젝트 개요

- **사진 편집 기능을 제공하는 서비스입니다.** 기능은 수시로 하나씩 추가됩니다. **툴 개념은 없습니다**(사용자, 2026-10-19): 엔진은 할 수 있는 일(레이어 종류와 `doc`의 편집)만 갖고, 툴 카탈로그·룩·레시피·준비된 레이어·도구 페이지·샘플은 지웠습니다(나중에 새로 만듦).
- **로그인과 결제는 없습니다.** 수익원은 광고뿐입니다.
- **서버가 없습니다.** 사진 처리는 브라우저에서 합니다(Canvas, OffscreenCanvas, Web Worker, WASM 등). 사용자의 사진을 서버로 업로드하지 않습니다.
  - 예외는 AI 하나이고 opt-in입니다: desktop 앱에서 사람이 직접 짝지은 에이전트(Claude Code 등)가 사진을 보겠다고 할 때만 그 에이전트에게 그림이 갑니다. 짝지을 때 무엇이 어디로 가는지 먼저 보여 줍니다(Start with AI, 설정의 AI 칸).
- **UI/UX는 최고 수준이어야 합니다.** 아래 UI/UX 원칙을 따릅니다.
- **기능은 포토샵·일러스트레이터·라이트룸만큼, 에디터는 우리 것**(사용자, 2026-10-11, 라이트룸은 2026-10-19): 세 프로그램의 기능을 충실히 지원하되 그 화면을 따라 만들지 않습니다. 같은 기능이어도 경험(UI·UX·DX)을 앞에 두고 더 쉽고 더 직관적으로, AI 시대의 방식(말로 시키고, 보고, 고르기)으로 만듭니다([docs/roadmap.md](docs/roadmap.md) §0).
- **한계는 포토샵이 바닥, 기반의 천장은 먼저 묻습니다**(사용자, 2026-10-23): 어떤 한계(문서 크기, 비트 수, 색역, 브러시·레이어·기록 수 …)도 포토샵·일러스트레이터·라이트룸 중 가장 큰 것보다 작게 두지 않습니다. 브라우저·기기의 한도(캔버스 16384 px 등)를 우리 한계로 받지 않고 타일·디스크로 넘습니다. 기반 기술(엔진, 라이브러리, 파일 형식, 런타임)의 품질·성능 천장과 성능 예산은 마음대로 정하지 않고 AskUserQuestion으로 사용자에게 먼저 묻습니다. 8비트 sRGB 캔버스 엔진이 묻지 않고 정해서 생긴 문제였습니다.
- **모든 것은 손으로, AI·ML은 그것을 더 잘 쓰게**(사용자, 2026-10-19, 제품의 컨셉): 포토샵·일러스트레이터·라이트룸의 일은 모두 사람이 손으로 할 수 있어야 합니다(UI·UX를 더 낫게). AI·ML은 그 위에서 **우리 기능을 설정해 주는 것**입니다: 자연어 요청이나 미세한 느낌("조금 더 따뜻하게, 피부는 그대로")을 사람이 손으로 만질 수 있는 같은 레이어·값으로 바꾸고, 기기의 모델(얼굴·피사체·하늘…)은 그 판단을 돕습니다. AI가 한 것은 모두 사람이 열어 손으로 고칠 수 있고, AI만 할 수 있는 일은 두지 않습니다. 에이전트만 부르는 능력은 아직 손의 화면이 없는 빈칸입니다. **기능은 대상(사진·글자·모양·레이어·영역·여러 사진)에 붙고, 편집기는 문서가 담은 것과 고른 것의 기능을 조합해 화면을 만듭니다**(포토샵·일러스트레이터·라이트룸을 따로 만들지 않음): [docs/features-by-object.md](docs/features-by-object.md).
- **파일의 사본은 사람이 고른 동작으로만**(사용자, 2026-10-08, 2026-10-19): 앱이 알아서 사람의 파일을 복사해 두지 않습니다. 작업은 원본의 참조 + 우리 설정이고, 사본은 사람이 고를 때만 생깁니다(Export, Export › Project). 앱이 만든 픽셀(굽기 결과, 여러 장을 합치거나 배치해 만든 새 사진)과 건 LUT의 색 표(사용자, 2026-12-25: 사진이 아니라 앱의 자기 파일에 함께 둠)는 사본이 아닙니다. **다시 열면 하던 그대로 바로 이어집니다**(사용자, 2026-12-25: 포토샵의 PSD처럼): 다시 셈하는 데 오래 걸리는 것(모델의 답)은 설정과 함께 작업과 프로젝트 파일에 무손실로 두고, 열 때 모델을 다시 돌리지 않습니다. 모델의 답(노이즈 제거, 크기 키우기, 지우기, 색 입히기, 피사체·하늘·깊이·물체·사람)은 열린 사진이 목록을 지니고(`doc`의 `answers.ts`·`answer-seen.ts`, 에디터의 `entities/photo/model/answers.ts`) 작업과 프로젝트의 `answers/`가 거기서 적습니다. 모델을 쓰는 새 레이어는 엔진의 `render/answering.ts`의 `answered`에 물음과 두는 법을 주고, 판 아래를 읽는 레이어는 spec에 `seesThrough`를 적습니다. 골라 둔 영역과 저장한 선택은 나온 그림을 문서의 `drawn`에 함께 지녀(`doc`의 `area-kept.ts`, S-39) 다시 열거나 자르고 돌려도 다시 찾지 않습니다. 한 일도 남습니다(S-38): 편집을 `edit`로 커밋하면 저절로이고, 옛 칸만 쓰는 픽셀·답은 엔진이 물을 때만 읽으므로(`keepElsewhere`) 창에서 `assetBlob`이 없을 수 있습니다.
- 저장소 구조(video와 같게, 패널마다 패키지)·AI(MCP)·플랫폼(데스크톱) 계획은 [docs/ai-and-platform.md](docs/ai-and-platform.md)에 있고, 한 일은 그 문서의 "진행 기록"에 있습니다. 에이전트가 사람만큼 하게 하는 계획(화면, 빈 캔버스, 일러스트레이터)은 [docs/agent-parity.md](docs/agent-parity.md)에 있습니다. desktop을 Claude로 다루는 포토샵 + 일러스트레이터 + 라이트룸으로 만드는 전략(토큰, UX, 단계)은 [docs/desktop-strategy.md](docs/desktop-strategy.md)에 있습니다. 기기에서 도는 전용 모델(얼굴·물체 이해, 지우기·키우기)과 그것을 사람의 화면·에이전트가 쓰는 계획은 [docs/local-models.md](docs/local-models.md)에 있습니다. 1차(디자인 캔버스에서 정한 화면: 홈, AI 연결, 비기너 편집)와 2차의 범위, 웹·desktop을 따로 조립하는 구조, 단계는 [docs/release-plan.md](docs/release-plan.md)에 있습니다. 기능의 순서(포토샵·일러스트레이터 기능, 기기 모델, LLM 최적화, 배포)는 [docs/roadmap.md](docs/roadmap.md), 1·2·3차에 무엇을 넣고 언제 했는지는 [docs/releases.md](docs/releases.md)에 있습니다. 차수는 사용자가 정하고 로드맵과 다를 수 있습니다. 3차는 1·2차 동안 계획만입니다.
- **지금 하는 일은 [docs/build/README.md](docs/build/README.md)의 진행표입니다**(사용자, 2026-12-23, 반드시 지킴): 항목마다(메인 세션이 혼자, 서브에이전트 없이 한 항목씩: 사용자, 2026-12-26) 기획서 쓰기 → 코드와 웹 조사 → 기획서 확정(모자라면 다시 조사) → 개발 → 기획서대로 됐는지 검증(모자라면 다시 개발·검증)으로 끝까지 만들고, 단위마다 올리고, 멈추지 않고 다음 항목으로 갑니다. 건너뛴 단계는 `pnpm check:loop`와 GitHub Actions가 실패로 만듭니다. 생성 AI는 가장 마지막입니다.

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
   - **무거운 코드(WASM, AI 모델, 디코더)는 번들에 넣지 않고 공개 CDN(jsDelivr, Hugging Face)에서 필요할 때 불러옵니다.** 버전이나 커밋을 URL에 고정하고, 엔진의 `importCode(url)`로 불러옵니다(크롬은 한 번 실패한 주소를 기억해 다시 받지 않으므로, 실패한 뒤에는 다른 주소로 다시 물음). 앱 쪽 URL은 `packages/editor/src/shared/config/cdn.ts`, 엔진 레이어의 URL은 그 레이어 폴더에 둡니다. `fetch`로 받는 CDN 파일(모델, 사전, 하이픈, 렌즈, pdf.js 워커)은 읽는 곳이 SHA-256을 확인합니다. 예외는 글자를 윤곽으로 만들 때의 Fontsource 글꼴 하나입니다: 어떤 Google 글꼴이든 고를 수 있어 파일(가족 × 굵기 × 기울임 × 글자 범위)을 미리 적을 수 없고, 코드가 아니라 opentype.js가 읽는 데이터라서, 버전을 고정한 그 패키지 폴더의 파일만 받습니다(`parseFaceRules`, RT-54).
   - **우리 이미지(공유 이미지 등)는 공개 저장소 `toollyst/assets`에 올리고 jsDelivr(`cdnConfig.assets`, 태그 고정)로 불러옵니다.** 이 저장소는 프로젝트 옆 `../assets`에 체크아웃합니다. 파일을 바꾸거나 추가한 뒤 `pnpm assets:publish`를 실행하면 저장소 생성, 커밋과 push, 다음 태그(`v2`…), `cdnConfig.assets`의 태그 변경, jsDelivr 확인까지 한 번에 합니다(`--dry-run`으로 미리 보기). 바뀐 `cdn.ts`는 커밋한 뒤 배포합니다. 사진 출처는 그 저장소의 `CREDITS.md`에 적습니다. 개발 중에는(웹·desktop의 `pnpm dev`) `scripts/assets-server.mjs`가 그 체크아웃을 빈 포트로 서빙하고 `NEXT_PUBLIC_ASSETS_URL`로 넘기고 배포판이 그것을 호스트의 `assets`(`registerHost`)로 에디터에 주므로, 올리기 전의 파일이 바로 보입니다. 빌드와 배포는 늘 CDN 태그입니다.

## 아키텍처: FSD (Feature-Sliced Design)

**저장소 구조는 video와 같게 옮겼습니다**([docs/ai-and-platform.md](docs/ai-and-platform.md) §3, §6). Turborepo 워크스페이스이고, 패키지의 이름과 의존 방향은 [docs/repo-structure.md](docs/repo-structure.md)입니다.

- **에디터**(워크스페이스의 셸, 사진 상태, 여러 패널이 함께 쓰는 기능)는 `packages/editor/src`(`@photo/editor`)에 있고, 안은 아래 FSD 레이어 그대로입니다. 패키지 안에서는 상대 경로로 import합니다. 라우터도 패널도 모릅니다: 링크와 이미지는 배포판이 `registerHost`로(`shared/host`), 패널은 `registerPanels`로 넘기고, 셸은 `StudioShell`입니다. **공개 API는 `packages/editor/src/index.ts` 하나입니다**(클라이언트 코드용). 패널 패키지와 사이트는 여기서만 가져오고, 필요한 것이 없으면 그 파일에 한 줄 더합니다. 서버 컴포넌트는 `@photo/editor/config`(제품 설정), `/host`, `/platform`을 씁니다. 디자인 토큰과 유틸리티는 `packages/editor/src/styles/editor.css`입니다.
- **사이트**(웹의 전부: 홈 = Mac·Windows 앱의 랜딩 페이지(목적은 다운로드, 디자인 캔버스 930의 팝 스타일(사용자, 2026-10-26): 첫 화면은 "Just say it."과 레이어마다 스스로 쌓이는 샘플 커버(누르면 그 레이어), 기능 낱말 테이프, 샘플 세 섹션(사진: 전후 비교, 디자인: 단계 막대, 여러 사진: 맞춘 시트, 폰은 카드 묶음; 제목은 스티커까지 한 문장 키(`withPart(t('Just {say}'), 'say', …)`)), FAQ, 끝은 모든 샘플의 벽과 다운로드; 태블릿·폰은 좁힌 것이 아니라 섹션을 다시 배치; 화면 글은 Claude가 아니라 AI, Mac이 아니라 Mac·Windows(사용자, 2026-10-20); 모든 페이지가 같은 막대 `SiteHeader`(이름·Samples·What it does·Questions·다운로드(768 px 아래는 Samples만)), `SoftwareApplication`·FAQ JSON-LD), 샘플 목록 `/samples`(캔버스 940), 샘플 하나 `/samples/<id>`(캔버스 950: 단계마다 카드), not-found, 메타데이터·JSON-LD, robots·sitemap·llms.txt·manifest)는 `packages/site/src`(`@photo/site`)이고, 안은 FSD입니다. `next`를 import하지 않습니다: 링크는 에디터의 호스트(`@photo/editor/host`의 `Link`), 메타데이터는 일반 객체(`PageMetadata`)이고, 앱의 라우트가 Next의 `Metadata`·`MetadataRoute`에 넣어 컴파일러가 맞는지 봅니다. 페이지마다 진입점이 있고(`/home`, `/samples`, `/sample`, `/not-found`), React가 없는 데이터는 `/seo`입니다. 우리 이미지의 주소는 호스트의 `assetUrl(path)`(개발 중에는 assets 체크아웃, 아니면 `cdnConfig.assets`의 태그)입니다.
- **플랫폼**(`packages/platform`, `@photo/platform`)은 기기가 해 주는 일의 인터페이스입니다: `Settings`(작은 설정값), `FileStore`(기기에 두는 파일: 사진 기록; `size`는 읽지 않고 크기만, desktop은 8 MB가 넘으면 조각으로 읽고 씀), `FileSaver`(다운로드·공유), `Clipboard`, `OpenedFiles`(시스템이 열어 달라고 넘긴 파일: desktop의 File › Open·Finder·Dock·실행 인자, 웹의 구현은 설치한 앱의 "Open with"(`launchQueue`)를 듣지만, 웹은 사이트만 내놓으므로 manifest에 `file_handlers`가 없음. 듣는 쪽이 생기기 전에 온 것은 첫 리스너에게 줌: `openedFilesQueue()`. 셸이 `openPhotoFiles`로 엶), `DocumentFiles`(프로젝트 파일 `.toollyst`: 사람이 고른 곳에 저장하고(`saveAs`) 그 자리에 다시 저장(`save`, ⌘S처럼), 시스템이 연 파일의 자리는 `placeOf`. 에디터에서는 `documents()`. 파일을 바꿔 저장할 때 그 파일에서 온 작업들이 따라가는 길은 `isAt`·`PhotoSources.stamp`([docs/features/files.md](docs/features/files.md)), 옮긴 폴더는 `PhotoSources.moved`. 웹은 매번 다운로드, desktop은 저장 대화상자에서 고른 곳이나 연 프로젝트에만 쓰고 그 밖은 대화상자로 물음: `platform-desktop/main`의 `createDocumentWriter`). `Printer`(시스템의 인쇄 창: 창이 인쇄될 때 보이는 것을 종이 크기 그대로; 에디터에서는 `printer()`), `SaveFolders`(여러 파일을 사람이 고른 폴더에만: desktop과 폴더를 고를 수 있는 브라우저, 에디터에서는 `saveFolders()`; 못 쓰면 까닭을 `NotSaved`로), `LocalFonts`(기기에 설치된 글꼴: 목록과 PostScript 이름으로 파일 읽기; `Platform.fonts`, 에디터에서는 `localFonts()`, 웹·desktop 모두 창의 Local Font Access), `Machine`(기기의 RAM `memory()`, 남은 디스크 `freeDisk()`, 엔진의 스크래치 폴더 `scratch()`; 에디터에서는 `machine()`, 디스크의 여유는 `roomOnDisk`), 그리고 외부 에이전트를 받는 배포판만 갖는 `AgentHost`(짝지은 에이전트, 모드, 세션; `Platform.agents`, 에디터에서는 `agentHost()`, 웹은 null). 구현은 `platform-web`(localStorage, OPFS, 링크 다운로드, 공유 시트, 클립보드), `platform-desktop`(desktop 앱의 preload 다리 `window.photoDesktop` 위: 설정은 창의 localStorage 그대로, 파일은 앱 데이터 폴더, 저장 대화상자; `./main`은 파일의 Node 쪽), `platform-memory`(테스트용)이고, 같은 계약 테스트(`@photo/platform/contract`)를 통과합니다.
  - **에디터는 브라우저 저장소·다운로드·공유·클립보드를 직접 부르지 않습니다.** `packages/editor/src/shared/platform`의 `settings()`, `files()`, `saver()`, `clipboard()`를 씁니다. `localStorage`, `sessionStorage`, `indexedDB`, `navigator.storage`, `navigator.clipboard`, `navigator.share`는 Biome이 에디터에서 막습니다(`noRestrictedGlobals`, `packages/config/biome/editor-platform.grit`). 구현 패키지(`@photo/platform-web` 등)도 에디터에서 import하지 않습니다.
  - `Settings`는 저장소가 막히면 던집니다. 부르는 쪽이 `try`로 받아 자기 fallback을 고릅니다(작업 저장은 끔).
  - 첫 페인트 전에 도는 boot script(문자열)는 웹 구현의 저장소(localStorage)를 같은 키로 직접 읽습니다. 이 문서에서 "localStorage에 저장"이라고 쓴 값은 모두 `settings()`로 읽고 씁니다.
  - 새 기기 기능이 필요하면 인터페이스(`platform`) → 계약 테스트 → 구현(`platform-web`, `platform-memory`) 순서로 더합니다.
- **패널 패키지**(`packages/editor-<화면>`: `editor-home`(홈), `editor-beginner`(비기너 편집기), `editor-ai`(AI 화면과 창의 Director))는 화면 하나씩입니다. `@photo/editor`의 공개 API(와 `/host`, `/platform`), `@photo/ui`, `@photo/ui-fields`, 엔진 패키지만 import합니다. **패널끼리는 서로 import하지 않습니다**: 두 패널이 같이 쓰는 것은 에디터에 두고 공개 API로 내놓습니다. 라우터, 구현 패키지, 브라우저 저장소도 에디터와 같이 막혀 있습니다(Biome, `packages/editor-*/**`). 새 패널은 패키지 하나(패널 정의를 내놓는 `src/index.ts`)와 배포판의 등록 한 줄입니다.
- **웹 배포판**(`packages/distribution-web`, `@photo/distribution-web`)은 웹에서 내놓는 것을 조립합니다: **웹은 사이트만 내놓습니다**(사용자, 2026-10-19: 웹 에디터는 지우고 나중에 되는 것만 추려 다시. 지금은 Mac 앱 설명과 샘플). `Workspace`는 배포 빌드에서 라우트의 페이지 그대로이고, **테스트 빌드(`NEXT_PUBLIC_E2E`)만 스튜디오**(`next.config.ts`의 `resolveAlias`가 `@photo/distribution-web/workspace`를 `studio-workspace`로 바꿔 `studio.tsx`를 바로 import: lazy면 미리 그린 홈이 숨은 경계에 있다가 첫 페인트 뒤에 나타나 깜빡이고 그 사이의 클릭을 잃음. 홈·비기너 패널과 Mac 앱 권유 히어로(`desktopAppPanel`)의 등록, 툴팁·토스트, `StudioShell`, 테스트 MCP 클라이언트)로 감싸서 엔진·화면 E2E가 웹에서 그대로 돕니다(다른 빌드에는 그 코드가 들어가지 않음). 그 밖에 플랫폼(`createWebPlatform()`), 광고(AdFit, 자리를 정할 때까지 등록하지 않음), 분석(GA), Provider(언어, 테마는 늘 라이트: 테스트 빌드만 시스템을 따름). 배포 빌드의 페이지는 `@photo/editor` 전체(barrel)를 import하지 않습니다(`/i18n`·`/host`·`/platform`만: 에디터가 번들에 들어감). 라우터를 모릅니다: 앱이 시작할 때 Next의 `Link`, `Image`, `Script`를 `startWebDistribution`으로 넘기고, 배포판이 에디터의 호스트와 플랫폼(`registerPlatform`)을 등록합니다.
- **desktop 배포판**(`packages/distribution-desktop`)은 desktop 앱에서 내놓는 것을 조립합니다: 스튜디오(홈·비기너·AI 패널(`agentsPanel`)), `createDesktopPlatform(windowBridge)`, 에이전트 세션(`startAgents()`), 호스트의 말(`words`: "this app"). 광고·분석·사이트는 없습니다. 에디터의 화면 글에서 "this browser", "this tab"은 직접 쓰지 않고 `hostWords()`·`deviceTitle()`(`@photo/editor/host`)를 씁니다.
- **웹에서 Mac 앱으로**: 웹의 홈(`/`, `/ko`)이 desktop 앱의 페이지입니다(예전 `/desktop`은 `vercel.json`의 redirect로 홈). 테스트 빌드의 스튜디오 홈 위 "Make it with AI in the Mac app"(`desktopAppPanel`)은 홈의 `#app`으로 갑니다. 다운로드 주소는 `siteConfig.desktopDownload.mac`이고 첫 릴리스 전에는 null이라 "Coming soon for Mac"(링크 없음)이 나옵니다. 릴리스는 공개 저장소 `toollyst/photo-desktop`(소스 저장소도 공개), `.dmg`는 고정 이름 `Toollyst-Photo.dmg`(universal). 코드에서 페이지를 옮길 때는 `useHostNavigate()`(웹은 Next 라우터, 열린 사진이 남음).
- **앱**(`apps/web`)은 조립만 합니다: 라우트(`app/`), 시작(`src/app/host.ts`: 루트 layout과 클라이언트 Provider가 함께 import해서 서버·클라이언트 모듈 그래프 둘 다에서 `startWebDistribution`을 부름), 폰트, 스타일 진입점(`src/app/styles/app.css`). 언어마다 루트 layout이 따로입니다(`app/(en)`, `app/ko`: `<html lang>`이 layout의 것이라서). 둘이 같이 쓰는 문서 틀은 `src/app/document.tsx`이고, 404는 문서 전체를 그리는 `app/global-not-found.tsx`입니다(`experimental.globalNotFound`). 아래 "언어" 참고.
- **desktop 앱**(`apps/desktop`, Electron)도 조립만 합니다: 창은 같은 모양의 Next 정적 빌드(`app/`, `src/app`)를 `app://photo/`로 서빙하고, `electron/`은 main(창, 메뉴, 파일·저장·클립보드 IPC, CSP(빌드와 고정한 CDN만, HEIC 디코더 때문에 `unsafe-eval`; `electron/csp.ts`: 코드는 `SCRIPT_PACKAGES`의 패키지·버전 경로에서만, `connect-src`는 그 패키지와 `CONNECT_PATHS`(데이터 경로)만이고 CDN 전체가 아님; 새 CDN 스크립트·버전·데이터 경로는 거기에 한 줄이고, `test-e2e/csp.spec.ts`가 에디터·엔진 소스의 CDN 주소를 모두 읽어 빠진 것을 말함(RT-100), 데이터는 읽는 곳이 sha256 확인), IPC는 모두 `electron/ipc.ts`의 `handle`·`listen`으로만(창의 맨 위 프레임이 `app://photo/`나 dev 서버일 때만 답함, `test-e2e/ipc.spec.ts`; RT-80), 권한은 창이 쓰는 것(`local-fonts`·`fullscreen`·클립보드 쓰기, `ALLOWED`)만 주고 나머지(카메라·마이크·위치·알림 …)는 묻지 않고 거절, 설치한 앱은 Electron fuse(`electron-builder.yml`의 `electronFuses`: RunAsNode·NODE_OPTIONS·--inspect 끔, 코드는 확인한 app.asar에서만)이고 DevTools 메뉴가 없고 시험용 환경 변수(`PHOTO_DESKTOP_DEV_URL`·`USER_DATA`·`MCP_PORT`·`HIDDEN`·`NO_UPDATES`·`OPEN_LOG`·`CLAUDE_APP`, 모두 `electron/test-env.ts`의 `testEnv`로, `test-e2e/installed-app.spec.ts`가 지킴)를 읽지 않음, `mailto:`·웹 링크는 밖에서 엶, `electron-updater`는 서명한 빌드에서만(`scripts/signed.mjs`가 `electron-builder.yml`의 서명 설정을 읽어 `build-electron.mjs`가 main에 구움; RT-101), 설치본에는 source map이 없음(RT-53)), `open-files.ts`(File › Open ⌘O, macOS `open-file`, 실행 인자; `electron-builder.yml`의 `fileAssociations`. `.toollyst` 프로젝트는 경로와 함께 넘겨 그 자리에 다시 저장할 수 있음), 창이 저장하는 파일(Export·에이전트의 `save_file`·프로젝트)은 main이 열고 창이 8 MB씩 보냄(`part-writes.ts`, `startReplacing`: 다 쓴 뒤에만 사람의 파일과 바꿈, 창이 닫히면 멈춤; 2 GB 넘는 PSB, RT-188), preload(다리, 채널은 `channels.ts`), `agents.ts`(짝짓기 `agents.json`, `director-mcp-http` 서버 `127.0.0.1:17468/mcp`, 세션을 창의 Director로 넘김)입니다. 창 코드는 Node·Electron을 import하지 않고, main은 에디터를 import하지 않습니다(Biome). `pnpm --filter @photo/desktop dev`(Next dev + Electron), `package`(서명 없는 macOS 빌드), `package:win`(서명 없는 Windows NSIS 설치본, x64·arm64; 이 Mac에서는 만들어 보지 못함), 둘 다 `electron-builder.yml`.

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
- **한 슬라이스는 한 가지 일을 합니다.** 한 슬라이스만 쓰는 코드는 `shared`가 아니라 그 슬라이스에 둡니다(에디터의 `features/download-image/lib/zip.ts`). 패널의 화면과 여러 곳이 쓰는 상태가 섞여 있으면 나눕니다(화면은 패널 패키지, 여러 곳이 쓰는 상태는 에디터의 슬라이스).
- 슬라이스는 `index.ts`(Public API)로만 외부에 노출합니다. 내부 파일을 직접 import하지 않습니다.
- 경로 alias는 `@/src/...`를 씁니다.
- **루트 `pages/`에는 절대로 코드를 넣지 않습니다.** FSD의 pages 레이어는 `packages/editor/src/pages/`입니다.

### FSD 밖의 모듈: `packages/`

```text
packages/engine   @photo/engine  캔버스 엔진: 속성 스키마, 레이어 종류, 렌더 워커, 단계의 폼(레이어마다 `layerTool`)
packages/engine-tools    @photo/engine-tools   레이어를 단계로: 이름·아이콘·요약(`layers.ts`), Add 메뉴(`layerMenu`), 글자 모양(`textPresets`), 자리(`toolZone`)
packages/doc @photo/doc 사진의 문서(단계·그룹·선택)를 읽고 고치는 순수 함수. 사람의 UI와 AI가 같이 씀
packages/editor-*        @photo/editor-<화면>   화면 하나씩(home, beginner, ai). 에디터의 공개 API 위에 만듦
packages/director-mcp        @photo/director-mcp        MCP 기계: 프로토콜, 서버(Caller와 scope), 같은 페이지의 클라이언트, 도구 정의, Zod → JSON Schema. 엔진도 사진도 모름
packages/director-mcp-http   @photo/director-mcp-http   localhost의 MCP Streamable HTTP(세션, bearer 토큰, Origin·Host 검사, 진행을 바란 호출은 진행과 답을 SSE로, 스트림을 받는 느린 호출은 진행을 바라지 않아도 15초 뒤 SSE로 바꿔 ": working"을 보내 클라이언트의 헤더·본문 시간 제한(Node fetch 300초)에 끊기지 않음; 에이전트가 끊어도(요청·스트림이 닫히거나 DELETE) 호출은 끝까지 하고(MCP: 끊김은 취소가 아님, 취소는 `notifications/cancelled`; 사용자 2026-10-23) 그 턴의 알림이 "went away, but made …"라 말함: `DirectorConnection.hangUp`·`close('finish')`, `onHungUp`; 짝을 지운 것(Remove)과 앱 종료만 취소)와 짝짓기(토큰은 해시만). Node 전용, director만 의존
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
- `@photo/engine`은 앱(`@/...`)과 `@photo/engine-tools`를 import하지 않습니다. React는 타입으로만 씁니다. 외부에는 `index.ts`로만 노출합니다(예외: 시험용 `./testing`, 아무것도 import하지 않는 글 채우기 `./translate`: 사이트 페이지가 에디터의 i18n으로 쓰므로 엔진 전체가 실리지 않게, RT-51).
- `@photo/engine-tools`는 `@photo/engine`과 아이콘(`lucide-react`)만 import합니다. 픽셀 처리 코드나 UI 코드를 두지 않습니다.
- `@photo/doc`는 `@photo/engine`과 `@photo/engine-tools`만 import합니다. 스토어, React, 렌더 워커, MCP를 모릅니다. 외부에는 `index.ts`로만 노출합니다(예외: 아무것도 import하지 않는 파일 이름 자르기 `./file-name`: 사이트 페이지가 등록하는 에디터의 플랫폼이 쓰므로 엔진 전체가 실리지 않게, RT-182).
- `@photo/director-mcp`는 아무 패키지도 import하지 않습니다(zod만). `@photo/director-tools`는 `director`, 엔진 패키지, `doc`만 import하고 스토어·React·렌더 워커를 모릅니다(창이 `Deps`로 채움).
- `@photo/ui-fields`는 `@photo/ui`만 import합니다. 사진, 호스트, 에디터 상태, 엔진을 모릅니다(엔진의 속성 스키마에 묶인 컨트롤은 에디터의 `features/step-form`).
- `@photo/platform`은 아무것도 import하지 않고, 구현(`platform-*`)은 `@photo/platform`만 import합니다.
- 이 경계는 Biome(`noRestrictedImports`)이 검사합니다.
- **패키지의 이름과 의존 방향은 [docs/repo-structure.md](docs/repo-structure.md)를 따릅니다**(사용자, 2026-10-19): 이름은 `<영역>-<도메인>-<구현·다리·부분>`(표에 없는 영역·도메인은 만들지 말고 물음), **의존은 패키지끼리도 도메인끼리도, dev 의존까지 한 방향**(쌍방이어야만 풀리면 멈추고 물음). 패키지의 시험은 자기가 기대는 것으로만 자기 기능을 보고, 여러 패키지를 잇는 시험은 `test-*` 패키지에 둡니다. 다른 패키지의 파일을 상대 경로나 `fs`로 읽지 않습니다.
- 워커 전용 코드(`layers/*/render.ts`, `render/worker.ts`와 그것이 부르는 `render/`의 모듈: 머리 주석이 "Worker only")는 메인 스레드 코드에서 import하지 않고, 엔진의 `index.ts`로 내보내지 않습니다.

### 워크스페이스 구조

| 무엇 | 어디에 |
| --- | --- |
| 라우트 | `app/(en)/(workspace)/`와 `app/ko/(workspace)/` — 각 `page.tsx`는 사이트의 페이지(홈 = Mac 앱 페이지)를 렌더링하고(샘플 페이지 `samples/[id]`는 스튜디오 밖, `generateStaticParams`), 공통 layout(`Workspace`)이 테스트 빌드에서만 그것을 스튜디오(`StudioShell`)의 홈 카드 아래에 둠. 한국어 쪽은 같은 페이지에 `'ko'`만 넘김. 아래 스튜디오 설명은 desktop 앱과 웹의 테스트 빌드의 것 |
| 셸 조합 | `packages/editor/src/pages/studio`(`StudioShell`): 사진이 없으면 `home` 자리, 열리면 `editor` 자리와 `overlay` 자리. 어디서나 되는 것: 드롭·붙여넣기·시스템이 넘긴 파일, Undo/Redo, 앱 메뉴(Settings… ⌘,, New canvas, Export as SVG, Help › Send Feedback), 설정 다이얼로그, 제안 동기화, 작업(works) 저장, 피드백 대화상자, 주소와 떠나기 확인(아래 줄). 셸은 화면을 import하지 않고 자리(`Place`)에 등록된 패널을 그림 |
| 주소와 뒤로 가기 | 경로 그대로(쿼리 아님, 사용자 2026-10-11): 홈은 그 페이지의 주소(`/`, `/ko`; 사진에서 Back하면 홈이 그 스크롤 그대로 나옴: `Library`의 `startAt`), 사진은 작업 `/works/<사진 id>`(`/ko/…`도). `pages/studio/model/navigation.ts`(`startStudioPaths`, `goHome`)가 스토어를 따라 브라우저 history에 직접 `pushState`(Next 라우터가 아님: 스튜디오가 다시 마운트되지 않고 desktop도 같음): 홈에서 연 사진은 push(그래서 Back은 홈, Forward는 메모리에 남은 그 사진), 에이전트가 연 사진도 push, 열린 사진 줄에서 넘긴 것(`switchPhoto`)만 replace(30장을 넘겨도 Back 한 번이 홈). 상단 바의 Toollyst Photo는 `goHome`(홈에서 왔으면 `history.back()`). 주소로 들어오면(새로고침) 그것을 열고, 없는 id는 홈과 toast(404가 아님). 첫 페인트 전 boot script(`studioBootScript`, `@photo/editor/paths`, 두 앱의 `<head>`)가 `data-studio-opening`을 달아 홈을 숨김(깜빡임 없음). 호스트: 웹은 사이트만 내놓아 이 경로가 없음(`vercel.json`은 예전 `/desktop`의 redirect뿐), E2E `serve.mjs`, 개발 때만 Next `rewrites`, desktop `serveBuild`가 그 경로를 스튜디오 HTML로. 순수 부분은 `shared/lib/studio-path.ts`(Vitest) |
| 떠나기 확인 | `widgets/leave-guard`: 잃을 것이 있으면 묻습니다. 홈으로(상단 바·브라우저 Back) 갈 때는 사진이 이 창에 남으므로 홈에서 다시 못 찾는 것만: Recent가 꺼졌는데 연 뒤 편집함(`not-kept`: Stay, Leave anyway, Export…(`requestExport` → 화면의 Export가 열림), Turn on Recent), 저장 실패(`save-failed`). Back은 취소할 수 없어 사진 주소를 다시 push하고 묻고, 떠나면 `history.back()`. Leave anyway는 그 편집까지 놓아 줌(다시 편집하면 또 물음). 창을 닫거나 새로고침할 때는 열린 모든 사진에 대해 위의 것 + 저장 중(`saving`), 편집했는데 기기가 원본을 다시 못 찾음(`pick-again`), 수락하지 않은 제안(`proposal`), 사람이 시작한 내보내기·굽기(`busy`, `holdingLeave`). 웹은 `beforeunload`(브라우저의 기본 대화상자라 이유는 말하지 못함). desktop은 호스트의 `asksBeforeClosing: false`(Electron에서 묻는 beforeunload는 조용히 안 닫히므로) 대신 main이 창 닫기와 끝내기(⌘Q, `before-quit`)를 막고 창에 묻습니다(`electron/closing.ts`, 플랫폼 `WindowClosing`, RT-170): 창은 기다리던 저장을 마치고(`worksWritten`) 잃을 것이 있으면 같은 대화상자가 이유를 말함(Stay, Close anyway·Quit anyway, Export…, Turn on Recent; 가장 큰 것 하나를 말하고 그 밖에 잃을 것이 있는 사진의 수를 더함, `closeRiskPhotos`; 닫는 중의 Turn on Recent는 `worksWritten`을 기다린 뒤에야 닫음). 10초 안에 듣지 못한 창(멈춘 페이지)은 그냥 닫힘. "연 뒤 편집함"은 `entities/photo`의 `editedSinceOpen` |
| 패널 레지스트리 | `packages/editor/src/shared/panels` — 패널은 `definePanel({ id, title, icon, places, overlay, boot })`로 한 번 정의하고(패널 패키지의 `src/widgets/<화면>/panel.ts`), 배포판의 `workspace.tsx`에 한 줄로 등록(`'use client'`: 클라이언트 그래프에서 등록한 뒤 셸을 그리는 `Workspace`를 내놓고, 앱의 layout·page가 그것을 씀). 스튜디오의 자리: `home`(홈 전체), `home-hero`(홈 위: desktop은 AI의 구와 Start with AI, 웹은 Mac 앱 권유), `editor`(편집기), `dock-end`(독 끝: AI의 구), `overlay`(편집기 위의 층: **채운 패널을 모두** 등록 순서로 그림: AI 층. 편집기가 페이지에 적는 방(`--editor-column`·`--editor-below`·`--editor-floor`)을 피해 무대에만). 처음 채운 패널 하나만 그리는 자리와 모두 그리는 자리(`STACKED`)가 있음. |
| 설정 | `packages/editor/src/widgets/settings-dialog`(`SettingsDialog`, 셸이 그림)와 `shared/settings`(`openSettings(칸)`, `SettingsButton`, 칸의 부품 `SettingsGroup`·`SettingsRow`·`SettingsNote`) — 하나의 다이얼로그, 왼쪽에 칸(좁으면 위의 한 줄). 에디터의 칸: General(호스트의 언어가 둘 이상일 때: 웹), On this device(모델 받기·업데이트·지우기·취소, `shared/models`), Your work(Recent 보관 `setWorksKept`, 끌 때 물음), Keys(모든 단축키를 다시 매핑: 키를 누르고 새 키를 누름, Esc 취소, ⌫ 지움, 다른 명령의 키면 "is used by …"에서 가져오고 고정 키(방향키)는 안 됨, 줄마다·모두 초기화, `settings()`의 `toollyst:keymap`), About(버전은 호스트의 `version`: desktop은 package.json, 피드백). 패널은 정의에 `settings`(칸: `order`로 자리, AI는 `editor-ai`의 `aiSettings` = 예전 Connections)와 `keys`(Keys에 나올 키 묶음이자 키맵의 명령, 비기너는 `BEGINNER_KEYS`, 홈의 사진은 `place: 'library'`, 크게 보기는 `place: 'look'`, 선택 영역의 ⌘A·⌘D·⇧⌘I는 에디터의 `AREA_KEYS`. desktop의 Edit › Select All은 앱의 명령 `select-all`이라 글자 칸에 있으면 그 글자를, 아니면 사진 전체를 고르고 메뉴의 키는 키맵을 따름)를 더함. 들어가는 길: 홈 오른쪽 위와 편집기 상단 바의 톱니(피드백 옆), desktop 앱 메뉴 Settings… ⌘,(`AppCommand` `settings`), Agents › Connections…와 구의 연결 설정은 AI 칸(AI가 없으면 Start with AI). 지금 있는 설정만 둠(사용자, 2026-10-11) |
| 패널 사이 넘기기 | 패널끼리는 서로 import하지 않고 콜백 prop도 받지 않음. 배포판이나 셸이 에디터의 등록 함수로 정함: `handleLutFiles`. |
| 화면(1차) | 디자인 캔버스의 프로덕션 화면이 1차의 전부(docs/release-plan.md). desktop과 테스트 빌드의 스튜디오는 **라이트·다크, 시스템 설정을 따름**(next-themes `defaultTheme="system"`; 웹이 내놓는 사이트는 늘 라이트: 아래 사이트 글), **Quick/Pro는 내림**(2026-10-08), ⌘K·투어·헤더 없음. 홈 `packages/editor-home`(`HomeScreen`: `home-hero`, Open a photo ⌘O·New canvas ⌘N, 보관한 사진 전부(`features/library`의 `Library`: 높이가 같은 줄, 찾기·거르기·차례·크기·여러 장 고르기; 5,000장도 목록 파일 하나로 열림), 스페이스로 크게 보며 넘기고 견주고 표시하기(`features/look`, 그림은 에디터의 `widgets/photo-looks`가 원본을 열지 않고 읽음), 왼쪽에 모음·사람·키워드(B), 오른쪽에 고른 것의 정보(I, `features/photo-info`: 크게 보기도 같은 칸), 얼굴에 이름 붙이기(`features/people`), 가져오기(`features/import-photos`; 자세한 것은 [docs/features/library.md](docs/features/library.md)), 스크롤하면 글이 사라지고 카드가 올라옴(CSS scroll-driven, `home-fade`·`home-dim`), `NewCanvasDialog`). 비기너 편집기 `packages/editor-beginner`(S-01의 틀, [docs/build/items/S-01.md](docs/build/items/S-01.md), 자세한 것은 [docs/features/editor-features.md](docs/features/editor-features.md)의 "편집기의 틀"): **늘 보이는 것은 맞춘 사진을 가리지 않고, 무엇을 쥐고 골라도 사진이 움직이지 않습니다.** 상단 바(이름, 보기, Export, 끝에 기둥 접기 ⌘.), 무대(`widgets/photo-stage`의 `useStageEdit`·`StageHandles` 위, 제안 미리보기를 사진 상자에 그림), 작은 독(고르기 V·손 H | 그리기·글자 묶음마다 타일 하나 | Add = | Undo/Redo | `dock-end`), 오른쪽 **기둥**(`widgets/column`: 레이어, 고른 것의 제목과 ⋯, 사진의 도구 줄, 값과 기능), 열린 사진 줄(`widgets/photo-strip`), Add 시트, Export 팝오버(JPEG·PNG·WebP·PDF·PSD·Project, 크기, 실제 용량, 복사). **늘리는 곳은 등록 한 줄**: 도구 `registerTools`(`@photo/editor`의 `shared/tools`: 이름·묶음·키·`Options`·`Stage`; 폰의 한 줄은 `Row`, 없으면 시트), 종류마다 맨 앞의 자기 칸 `registerOwnParts`(글자·도형·브러시·판·레벨·커브·한계값·흑백·색 혼합·포인트 색상·컬러 그레이딩·LUT·색감 맞추기·흐림; 거기 있는 값은 `omit`으로 폼에서 뺌), 값을 먼저 받는 기능의 폼 `registerFeatureForms`. 도구의 상태는 `useTools` 하나(쥔 것, 끝내지 않은 획, 끄는 중)이고 사진마다입니다. 도구 묶음 "영역"(`features/area-tools`: 사각형 M, 타원 ⇧M, 올가미 L, 다각형 ⇧L, 자석 올가미)은 닫을 때까지 점을 지니는 도구(`HeldTool`의 `keeps`·`ready`·`finish`)이고, 닫거나 버린 바로 다음의 Undo가 점을 돌려줍니다. 경로를 그리는 펜·곡률도 같은 틀이고, 점 편집과 함께 `features/path-tools`, 연필과 경로 지우개는 `features/hand-paths`, 모양 만들기는 `features/shape-builder`, 선과 격자는 `features/line-shapes`입니다(그은 것은 `leaveInk`가 사진이 그것으로 그려질 때까지 그 자리에 둠)(셈은 `doc`의 `pathOnPicture`·`putPathOnPicture` 하나: 사진의 픽셀로 읽고 적음). 문질러 고르는 붓은 빠른 선택(K)과 물체 도구의 칠하기이고, 무대는 `BrushSurface` 하나, 넣는 것은 에디터의 `brushSelection` 하나입니다. 찾는 도구(`registerTools`의 `finds`: 사람·물체 ⇧W·색·깊이)와 바로 하는 단추(피사체·배경·하늘)도 이 묶음이고, 모두 에디터의 `findArea`·`withThing` 한 길(`useFinding`)을 지나며 모델이 없으면 그 자리의 칸(`ThingCard`: 모델이 필요한 다른 화면도 씀)에서 받습니다. 고른 것의 가장자리는 묶음 "선택 다듬기"와 도구 둘(`REFINE_TOOL`, `TRANSFORM_TOOL`)이 고치고, 지금 선택에 일하는 도구는 `registerTools`의 `onArea`를 줍니다. 레이어의 값 하나짜리 기능 화면은 `EDITOR_FORMS`, 레이어에 따라 내는 기능은 `applies`와 feature-state의 `ON_LAYERS`입니다. 색을 고르는 자리는 모두 `ColorButton` 하나이고(시스템의 색 창은 Biome이 막음), 새 색 자리는 `doc`의 `colors.ts`에도 더해야 견본과 색 바꾸기가 따라감. 순서가 뜻인 목록은 `OrderList`. 고른 것으로 하는 여덟 가지(채우기·지우기·이 부분만 보정·마스크로·새 레이어로·배경 지우기·자르기·획)는 `features/area-work`의 `WORKS` 한 줄씩이고, 무엇에 걸리는지는 `doc`의 `areaUses` 하나가 정합니다(한 줄·단추·⌫·추가 시트·에이전트가 같은 답). 채우기의 방식은 `registerFillWays` 한 줄입니다(생성도 여기). 기능 찾기(⌘K, `widgets/finder`)와 desktop의 메뉴는 이 등록들에서 저절로 만들어지고, 화면이나 단추가 따로 있는 기능만 `where.ts`에 어디 있는지 한 줄을 적습니다. 레이어의 마스크(Q)도 같은 영역 도구가 고칩니다: 쥔 마스크는 에디터의 `useMaskHold`, 부분의 목록을 읽고 고치는 것은 `doc`의 `mask-parts.ts`, 찾은 부분과 다듬은 가장자리는 픽셀로 굽고 물음을 곁에 적어(`mask-found.ts`) 사진이 바뀌어도 모델이 다시 돌지 않습니다. 워커와 새 엔진은 끔·부분을 모릅니다: 보내기 전에 `area-drawn.ts`가 풉니다. 선택 아래에 단계를 끼우는 편집은 선택의 모양에 `without`을, 추가 시트의 칸은 `on`(`here`·`whole`·`placed`)을, 자기 자리에 단추가 있는 기능은 feature-state에 `button`을 적습니다. 사진 위에 얹는 캔버스의 자리는 `beginner-stage/lib/over-place.ts`(`placedView`) 하나로 정합니다. 손으로 칠한 것이 다 그려지기 전까지 보이는 길은 `shared/model/strokes.ts` 하나이고(앞의 그림 위에 획의 상자만), 칠하는 새 도구도 이것을 씁니다. 리터치 획이 문서의 어디에 놓이는지는 `doc`의 `retouch-place.ts` 하나가 정합니다. 지금 대상은 여럿 → 영역 → 고른 것 → 사진이고 영역과 레이어 사이에서는 마지막에 바뀐 쪽입니다. 폰의 한 줄은 `Row`(옆으로 밀림)와 `RowEnd`(완료 옆에 머묾), 나머지 옵션은 `openOptions`의 시트입니다. **전후 비교와 기록**: `\`를 누르는 동안 처음 그림, ⌥`\`는 그 값만 뺀 그림, Y와 상단 바의 단추는 나란히·나누어 보기, 기둥 맨 위(폰은 레이어 시트)의 탭 "레이어 / 기록", 기록 붓. 값·묶음·색의 이름을 누르고 있으면 그것만 뺀 그림이라 새 값의 줄에는 되돌리기와 같은 `Reset`을 `without`으로 줍니다. 그때의 그림(연 때, 스냅숏, 기록의 칸)은 `doc`의 `statePicture` 하나로 만들고 모델을 다시 돌리지 않으며(`keptOnly`), 무대에 잠깐 다른 그림을 보이는 것은 `ImageStage`의 `look`입니다. 파일을 열며 넣는 레이어는 `edit`가 아니라 `openWith`(Undo 밖). 사진의 조정은 사진 자신의 레이어(`shared/lib/photo-layers.ts`의 `PHOTO_LAYERS`: `layer:denoise`(RAW 바로 뒤)·`layer:noise-reduction`·`layer:sharpen`·`layer:adjust`·`layer:tone`·`layer:presence`·`layer:calibration`·`layer:levels`·`layer:curve`·`layer:black-white`·`layer:mixer`·`layer:point-color`(여럿)·`layer:color-grading`·`layer:lut`·`layer:vignette`·`layer:grain`·`layer:crop`·`layer:transform`·`layer:cutout`, RAW는 `layer:raw`도; 무엇이 사진 자신의 것이고 어디에 놓이는지는 `doc`의 `own.ts`: `ownStep`·`ownIndex`)이고 선택을 바꾸지 않음. 값을 처음으로는 `doc`의 `startOver`로 Undo 하나. 사진 쪽 단계는 만진 순서와 상관없이 한 차례(`doc`의 `photo-side.ts`: RAW > 노이즈 제거 > 렌즈·광각 > 원근 자르기 > 돌리기 > 자르기 > 여백·내용 인식·상품 틀 > 크기; `Step.photoSide`, `settle`이 지킴)이고 새 캔버스 종류는 `RANK`에 한 줄. 자르고 돌려도 얹은 것과 선택은 사진의 그 자리에 남고(`doc`의 `canvas-change.ts`·`reframe.ts`), 따라갈 수 없으면 셸이 한 번 말함(`move-notice.ts`: 기능마다 따로 말하지 않음). 사진을 자르는 도구는 `HeldTool.frames`에 그 레이어를 적으면 무대가 자르지 않은 사진을 보정한 채로 깖(끝내지 않고 놓으면 버리는 것은 `drops`, 일할 것이 있는 사진에서만 나오는 것은 `fits`)). AI 화면은 desktop만: `packages/editor-ai`의 `agentsPanel`(홈 히어로, 연결 흐름 03–06, 독 끝의 구와 팝오버, 편집기 위 AI 층 07–10, 닫힘 알림 16, 설정의 AI 칸 `aiSettings`(예전 Connections 17))과 그림 `packages/ui-scene`(`DotOrb`, `DotWater`, `SceneWords`, `AiMark`) |
| 태블릿·폰 | 캔버스의 T·M 페이지 그대로(2026-10-11). 같은 화면을 두 축으로 바꿈: **폭**은 `sm`(640 px) 아래가 폰(CSS `max-sm:`, 구조가 바뀌는 곳은 `@photo/editor`의 `useIsPhone()`), **손가락**은 `pointer-coarse:`(태블릿·폰: 손 도구와 보기 막대 없음(두 손가락으로 이동·확대, `use-stage-gestures`의 두 번 탭은 확대한 사진을 다시 맞춤), 독·상단 바·홈의 누르는 곳 44 px). 편집기의 배치는 기기가 아니라 창의 크기로 정함(`editor-beginner`의 `shared/lib/use-layout.ts`: `phone` 폭 640 미만, `upright` 높이가 폭보다 크고 900 이상, 나머지 `wide`). 세로로 든 태블릿은 기둥이 사진 아래(높이 340: 왼쪽 레이어 220, 오른쪽 나머지), 태블릿 가로는 데스크탑과 같음. 폰은 손에 닿는 것이 모두 사진 아래: 독은 바닥에 화면 폭, 그 위 한 줄(`PhoneRow`: 레이어 썸네일(누르면 레이어 시트), 고른 것의 이름, 값 시트를 여는 단추(Adjust·Values·Features), 사진의 도구; 도구를 쥐면 그 옵션과 Done), 값은 기둥과 같은 것이 든 시트(`ValueSheet`: 화면의 40%, 모달이 아니라 사진을 흐리지도 막지도 않음, 자르기는 내용만큼). 시트가 오가면 사진은 transform으로 옮겨 가 끝에 한 번만 그림(`ImageStage`의 `glides`). 상단 바는 표시·보기·Export·피드백·설정만(사진 이름은 무대 위), 열린 사진 줄은 상단 바 아래 48. 하고 나면 닫히는 것(더하기, 내보내기, ⋯(정렬은 아이콘 한 줄), 레이어, 홈의 New canvas(크기 두 칸, 배경 네 타일, Create 가득; 태블릿은 대화상자에 같은 타일·버튼))은 모달 시트(`shared/ui/phone-sheet`의 `PhoneSheet`: shadcn Drawer, 아래로 밀면 닫힘). 세로 태블릿의 더하기 시트는 독 바로 위. 편집기 전체가 `touch-manipulation`(두 번 빠르게 눌러도 페이지가 확대되지 않음). 홈은 키 표시를 숨기고 설명이 다음 줄, 설정은 화면을 채우고 칸이 맨 위 한 줄(제목은 읽는 이만). 폰 폭의 마우스 창은 상단 바에 배율 하나(누르면 셋) |
| 사이트 글 | 팝 스타일의 토큰은 `packages/editor/src/styles/editor.css`의 `--pop-*`(라이트만: 사이트는 시스템이 다크여도 늘 라이트, 사용자 2026-10-26; 웹 배포판의 `WebProviders`가 next-themes `forcedTheme="light"`로 첫 페인트부터 `<html>`의 class와 color-scheme까지, 테스트 빌드의 스튜디오만 시스템을 따름; `bg-pop-*`·`text-pop-*`(색)·`border-pop-line`·`shadow-pop-xs…2xl`과 색 `pop-cast-tang` 등·`rounded-pop-*`·글자 크기 `text-(length:--pop-type-md)`; 섹션마다 창 하나(사용자, 2026-10-26: 태블릿부터, 폰은 내용 높이(한 열이라 어느 높이에서도 창보다 김); `--pop-screen`은 창 높이를 760 px(첫 화면의 글이 드는 가장 작은 창, 글 크기는 너비를 따름)과 1048 px 사이로 둔 것이고 둘째 섹션부터 `sm:min-h-(--pop-screen)`, 첫 화면은 머리 막대(`--pop-bar` 5.5rem, `SiteHeader`의 높이)를 뺀 `--pop-first-screen`이라 막대와 첫 화면이 창 하나; 내용은 가운데이고 높이가 바뀌는 것이 있는 섹션(질문의 `<details>`)은 `content-start`라 연 답 위의 것이 움직이지 않음; 그림은 `pop-fit-<n>`: 섹션의 나머지(여백, 위아래 글, 첫 화면은 막대도)에 n 눈금을 남기고 남은 높이를 그림의 `--ratio`로 너비로, 글 크기는 그대로; 큰 창에서는 틀(`--pop-wrap`: 머리 막대·섹션·푸터의 너비)이 1240 px에서 첫 화면 높이 × 1.74까지, 최대 1600 px로 넓어지고(1280 × 800은 1240 그대로) 글 칸은 각 grid 템플릿의 `calc(min(<1240 틀의 폭>, 100% − 간격) × 몫)`으로 1240 틀일 때의 너비를 넘지 않아 넓어지는 것은 그림 칸·카드 줄·벽뿐(그림 칸 안의 히어로 figcaption은 일부러 그림을 따라 넓어짐); 벽은 5120 px 창의 1048 px 섹션까지 기울어진 줄이 덮음(7° 기운 띠 = 너비 × sin 7° + 높이 × cos 7°라 여섯 줄, 줄마다 한 벌은 그 창의 1.25배까지 샘플을 되풀이; 읽는 이에게는 첫 줄의 첫 차례만); 글이 그 높이를 넘는 곳(짧은 창의 태블릿, 긴 제목·요청의 샘플)은 잘리지 않고 섹션이 늘어남); 크기와 그림자 색을 `text-pop-md`·`shadow-pop-tang`으로 쓰면 `cn()`이 색·두 번째 그림자로 읽어 지움), 임의 px 대신 Tailwind 눈금과 이 토큰이고(남는 임의 값은 글자를 따르는 em 값, grid의 열·영역 템플릿, 기운 각도, 변형(`group-has-[…]`·`aria-[…]`), `transition-[left]`·`transition-[width]`(진행 막대), 폰에서 그림을 창 높이에 맞추는 너비(`max-sm:w-[min(100%,calc(62svh*var(--ratio)))]`: 사진 비율이 그림마다 다름; 태블릿부터는 `pop-fit-*`), 푸터 이름의 글자 테두리(`[-webkit-text-stroke:2px_…]`, 폰 1.5px: Tailwind에 없는 속성)뿐; 비율은 `aspect-4/5`처럼 눈금) 공통 조각은 `shared/ui/pop.tsx`(`PopStyles`·`POP_BUTTON`·`Say`·`YouSaid`·`Eyebrow`·`CountBadge`·`Tape`): shadcn 파일은 고치지 않고 className으로 입힘(`Download`의 `className`). `packages/site/src/pages/home`(웹의 홈 = Mac 앱의 랜딩 페이지, 캔버스 930; 제목은 `data-page-text`라 문장처럼 줄을 바꿈; 섹션마다 grid 영역과 반응형 클래스로 폰·태블릿·컴퓨터의 배치가 다름), 첫 화면의 커버 `widgets/layer-picker`(요청 말풍선, 완성 그림이 먼저(`loading` eager·`fetchPriority` high, 문서 머리의 assets preconnect)이고 그것이 오고 화면에 보이면 1.8초마다 다음 레이어, 누르면 그 레이어에 멈춤, 움직임을 줄이면 누를 때만; 다음 그림이 그려질 때까지 보이던 그림을 둠: `shared/lib/picture-stack`의 `usePictureStack`, 샘플 페이지도 같음; 레이어 목록은 폰은 옆으로 미는 줄, 태블릿은 그림 여덟 칸, 1280 px 아래 컴퓨터는 그림 두 줄, 그 위는 이름이 한 줄에 드는 목록; 모든 레이어의 글을 한 칸에 겹쳐 높이가 바뀌지 않음), 샘플 섹션은 전후 비교 `widgets/before-after`·단계 막대 `widgets/step-scrubber`·폰의 카드 묶음 `widgets/sheet-hand`, 끝의 샘플 벽 `widgets/sample-wall`(모든 샘플의 완성 그림이 기울어진 줄로 천천히 흐르고 샘플 그림 위에 마우스가 있거나 그 링크에 키보드 포커스가 있을 때만 멈춤(가운데 노란 카드 위에서는 계속 흐름), 누르면 그 샘플; 읽는 이에게는 첫 줄의 한 번만, 나머지는 눈으로만; 그 위에 마지막 글과 다운로드), `pages/samples`(샘플 목록, 캔버스 940: `widgets/sample-gallery`, 크게 하나와 Replay·Surprise me(누를 때만 무작위라 정적 HTML과 같음), 종류 거르기(컴퓨터는 첫 화면, 태블릿·폰은 카드 위), 카드는 CSS columns의 목록 하나로 2·3·4열(읽는 이는 카드를 한 번씩), 크게 보이는 그림은 다음 그림이 그려질 때까지 남음), 샘플 카드(`entities/sample`의 `SampleCard`: 목록과 샘플 페이지의 끝이 같이 씀, 사진 비율 그대로, 종류의 색 그림자(`SAMPLE_KINDS`·`kindOf`)와 단계 수, 마우스를 올리면 그림자가 커지고 재생 표시), `pages/sample`(샘플 하나, 캔버스 950: 레몬 필드에 돌아가기·종류와 단계·제목·요청(`YouSaid`)·Play·완성 그림(자르지 않음, 창 높이에 맞춤)과 단계 수 배지, 쓴 도구와 레이어의 테이프(`toolsOf`: `add_layer`와 레이어 종류도 한 번씩, 기록 그대로, "…"를 채우지 않음; `Tape`은 낱말이 적으면 반쪽이 넓은 창보다 넓을 때까지 되풀이하고 같은 빠르기로 흐름), 단계(`widgets/sample-steps`), 그다음 샘플 다섯(컴퓨터는 다섯 칸, 태블릿·폰은 옆으로 미는 줄)과 "See all N"(샘플 수에서), 끝의 "Just say it."(`widgets/say-it-end`, 목록과 같음); 카드들의 기울기는 `shared/lib/tilt`의 `tiltOf` 하나; 다른 샘플로 가면 단계는 그 샘플의 완성 그림부터(라우트가 샘플마다 페이지를 새로 그리고 맨 위에서 시작함: `key`를 따로 두지 않음)), 샘플의 데이터 `entities/sample`(기록에서 만든 단계의 이름·말·도구, 한국어는 `locale-ko/src/site.ts`; 그림은 assets 저장소의 `photo/replays/<id>/NN.webp`; 앱에서 지운 기능이 기록에 있는 샘플은 `held`로 다시 기록할 때까지 페이지·카드·sitemap에서 빠짐), 단계 `widgets/sample-steps`(캔버스 950: 단계마다 카드(번호·이름·`AI · 도구`·말, 고른 것은 보라이고 기울기가 0°로 부드럽게, 확인은 민트: `isCheck` 하나가 `checksOf`와 같이 정함; 키로 고른 카드는 띠 밑에 숨지 않음: 창 안에 있어 브라우저가 스크롤하지 않아도 띠 아래로 꺼냄(`clearOfBand`, WCAG 2.4.11)), 옆에 머무는 그림(컴퓨터는 왼쪽에 붙음, 태블릿·폰은 위에 붙는 띠, 태블릿은 단계 이름도: 모든 단계의 이름·도구를 한 칸에 겹쳐 띠의 높이가 바뀌지 않음)과 이전·다음 단계(끝에서는 `aria-disabled`라 포커스가 그대로)와 진행 막대; 스크롤이 단계를 이끎(사용자, 2026-10-26; `model/step-line.ts`의 `useStepLine`: 띠가 남긴 창의 가운데 선(컴퓨터는 창의 가운데)에 걸린 카드가 지금 단계, 목록 앞과 뒤는 완성 그림; 1 px 선의 IntersectionObserver로 목록과 카드를 지켜봐 스크롤마다 레이아웃을 읽지 않음), 카드·이전·다음 단계는 그 카드를 선으로 부드럽게 스크롤하고(움직임 줄이기는 바로) 가는 동안 선은 단계를 바꾸지 않아 건너는 단계가 튀지 않음(사람이 스크롤·누르면 바로 넘겨받음; 스크롤이 끝나지 않아도 1.2초가 지나 창이 멈추면 놓음); 마지막 카드 뒤에는 그 카드도 다른 카드처럼 선을 끝까지 건너는 동안 그림의 띠가 붙어 있게 빈 자리(사용자, 2026-10-27; `model/end-room.ts`의 `useEndRoom`: 카드 끝이 선에 있을 때 띠의 끝(컴퓨터)이나 창 끝까지에서 카드 밑에 이미 있는 것을 뺀 높이; 창 높이는 폰의 막대가 보일 때의 `svh`(`shownHeight`)라 스크롤로 막대가 접혀도 바뀌지 않고, 선도 같은 높이로 재서 마지막 카드 끝이 선에 맞음); 완성 그림에서 시작, Play(`PlaySteps`: `#steps`로 가는 링크라 스크립트 없이도 됨, 스크립트가 있으면 점프 대신 스스로 스크롤)는 첫 카드부터 그림이 온 뒤 2.4초마다 다음 카드로 스크롤, 사람이 스크롤하거나 누르거나 탭이 숨으면 멈춤, 움직임을 줄이면 첫 단계로만, Play를 누르면 포커스가 단계의 제목으로(새 탭으로 여는 ⌘·Ctrl 누름은 링크 그대로); 다음 그림이 그려질 때까지 보이던 그림(`usePictureStack`), 읽는 이에게는 누른 단계와 스크롤이 멈춘 단계만 한 번씩 말함(스크롤 도중과 Play가 스스로 넘기는 동안은 말하지 않고, Play의 첫 단계와 멈춘 단계만); 카드 아래 사진 출처 한 줄(`entities/sample`의 `SampleCredit`: 작가·출처·라이선스 링크, 한 사람의 사진이 여럿이면 사진마다 번호 링크(`creditsOf`), 모음의 사진은 "모음, 부서", CC BY-SA는 바꾼 것도이고 그 샘플의 공유 그림(OG)은 그림만 따로 나가 출처가 따라가지 않으므로 사이트의 것(`sharesAlike`; 벽·카드·More의 썸네일은 출처가 있는 그 샘플의 페이지로 이어지므로 그대로); 데이터는 샘플마다 `credit`, assets의 CREDITS.md와 같게, 빈 캔버스는 `'no photo'`); 모든 단계의 글이 정적 HTML에 있음) |
| 작업(works)과 Recent | `packages/editor/src/entities/work`, `features/works` — **사진의 사본을 두지 않음**(사용자, 2026-10-08, 10-19): 작업 = 원본의 참조(플랫폼 `PhotoSources`) + 우리 설정(문서, 에셋, 썸네일), 사람의 파일에서 온 에셋도 참조만(`setAssetOrigin`, `WorkRecord.linked`), 사본은 사람이 고른 Export › Project에만. 한 일(기록)도 작업에 남아 다시 열어도 ⌘Z가 이어짐(`works/<id>/history/`, `doc`의 `history-log.ts`, 칸 수의 한도 없음; 닫힌 작업을 고치는 길은 `rewriteKeptDocument`의 `edit`로 한 칸을 남김). 가져오기·폴더·라이브러리(별·깃발·키워드·모음·스택·사람·골라내기·찍은 시각·장소)·동기화·스냅숏은 [docs/features/library.md](docs/features/library.md) |
| 사진과 파이프라인 | `packages/editor/src/entities/photo` — 열린 사진, 결과, 렌더 워커 연동, Undo/Redo (zustand). 단계를 고치는 로직은 여기에 없음: 스토어 액션은 `@photo/doc`의 편집을 커밋만 함(아래 "편집은 순수 함수") |
| 캔버스 엔진과 레이어 | `packages/engine`, `packages/engine-tools` (위 "FSD 밖의 모듈") |
| 공통 동작 | `packages/editor/src/features/` — 열기(`open-photo`: New canvas, HEIC·RAW·TIFF·GIF·SVG·PDF·.ai·.cube·.psd·.toollyst), `edit-steps`, `undo-redo`, `compare-view`, `step-form`, `canvas-handles`, `add-layer`, `download-image`(Export, 설정으로 내보내기, SVG), `print-photos`(인쇄·슬라이드쇼·책), `web-gallery`, `works`, `proposal`, `send-feedback`. 무엇을 하는지는 [docs/features/editor-features.md](docs/features/editor-features.md) |

- 상태는 zustand 스토어로 관리하고, 각 슬라이스의 `model/`에 둡니다.
- **편집은 순수 함수입니다**(`packages/doc`). 사진에 한 일은 문서 `PhotoDocument { steps, groups, selection }`이고, 고치는 일은 모두 `(문서, 입력) → Edit { label, steps, groups?, selection, key?, live?, result }`입니다(`insertStep`, `addBoard`, `addLayer`, `moveStep`, `duplicate` …, 할 일이 없으면 `null`). 인자를 바꾸지 않습니다. 스토어(`entities/photo`)는 `edit(photoId, (photo, others) => …)`로 받아 정리(`settle`: canvas → layer → export 순서, 판의 단계 먼저, 빈 그룹 제거, 선택 확인)하고 Undo에 기록하고 다시 계산합니다. `key`가 같은 편집은 Undo 하나로 합쳐지고, `live`는 슬라이더처럼 계속 바뀌는 값(미리보기 후 원본 크기 계산)입니다.
  - 새 편집은 `doc`에 함수와 Vitest 테스트(`packages/doc/test`)를 먼저 만들고, 스토어나 기능은 그것을 `edit`으로 커밋합니다. 스토어나 UI 코드에 단계 배열을 직접 고치는 로직을 쓰지 않습니다. 나중의 AI 도구(document provider)가 같은 함수를 부릅니다.
  - 창이 먼저 해야 하는 편집(paper.js로 윤곽 합치기, 글꼴의 글자, 워커가 그리는 굽기·영역)은 `doc`의 flow(`flows.ts`: `combineFlow`·`toPathFlow`·`bakeFlow`·`maskFlow`·`fillFlow`·`eraseFlow`·`copyFlow`, `path-ops.ts`: `outlineStrokeFlow`·`offsetFlow`·`simplifyFlow`·`smoothFlow`·`pathfinderFlow`)가 한 번 씁니다: 문서를 읽고 창의 포트(`PhotoPorts`: `frame`, `combine`, `paper`(paper.js 자체), `outlineText`, `bake`, `maskAsset`, `pixels`(문서 한 벌을 사진과 따로 작은 사본으로 그려 잴 바이트))에 물은 뒤, 그때의 문서로 만들 순수 편집(`Prepared.make`)과 편집이 안 되면 놓을 에셋을 돌려주거나 문제(`FlowProblem`)를 말합니다. 에디터는 `entities/photo`의 `photoPorts(photoId)`(포트를 한 번 구현: CDN의 paper.js, 계산된 사진 위의 워커)와 `commitFlow`로, 에이전트 도구는 같은 포트(`WindowPorts.ports`)로 씁니다. 그림을 봐야 아는 선택(점으로 고른 물체, 한 사람, 찍은 색)은 `pick.ts`의 `pickFlow`가 포트 `answer`에 묻고 적습니다. 그런 편집을 새로 만들면 flow 하나를 더하고 둘이 그것을 부릅니다. 기다리는 동안 읽은 레이어가 바뀌면 아무것도 만들지 않도록 `make`를 `flow-reads.ts`의 `guarded`로 감쌉니다(RT-133: 에이전트에게는 "changed while it was being worked out", 화면에는 "The layers changed meanwhile"). 선택 영역을 쓰는 flow는 `areaReads`(선택과 그 모양이 본 것: 레이어 하나, 고를 때의 그림. 지금 보이는 그림은 아님), 굽기는 `planReads`(굽기 계획), 모델·워커가 그림에서 찾은 것(얼굴, 정렬, Auto)은 그 그림을 이루는 단계를 `also`로 읽습니다.
  - 문서를 읽는 함수(`stepRows`, `groupSpan`, `stepZone`, `selectedBoard`, `isStepOn` …)와 워커에 보낼 작업(`jobsOf`)도 `doc`에 있고, `entities/photo`가 다시 내보냅니다. 결과(프레임, 출력 파일)를 읽는 것(`nodeOf`, `inputAt`, `outputOf`)만 `entities/photo`에 남습니다.
- 정적 HTML과 첫 렌더가 달라지지 않도록, 브라우저에서만 알 수 있는 값(localStorage, OPFS, 테마)은 mount 후에 반영합니다.

### 설계 원칙: SOLID, 조합과 재사용 (2026-10-08 사용자)

기능은 계속 늘어나고(포토샵 + 일러스트레이터) 서로 맞물려야 하므로, **새 기능은 있는 조각을 조합해 만들고 같은 일을 두 번 쓰지 않습니다.** 코드를 쓰기 전에 그 일을 이미 하는 인터페이스·등록부를 찾고 그것을 넓힙니다.

- **단일 책임**: 모듈 하나는 한 가지 일. 순수 계산(엔진 `core/`, `retouch/`, `doc`)과 부작용(워커, 스토어, 플랫폼)을 섞지 않습니다. 파일이 여러 일을 하게 되면 나눕니다.
- **개방·폐쇄**: 종류가 늘어나는 것(레이어, 마스크, MCP 도구, 내보내기 형식, 플랫폼 기능)은 등록부나 종류마다의 정의로 늘리고, 여러 파일의 `switch`를 고치게 만들지 않습니다. 지금 있는 확장점: 레이어 spec·`renderers.ts`, `layerMenu`·`LOOKS`, provider와 `ToolContext.tools()`(새 도구는 `run`·`help`에 저절로), 레이어 spec의 능력(`vector`·`outline`·`picture`·`content`·`retouch`·`size`), `propInput`, 패널 레지스트리.
- **리스코프 치환**: 같은 인터페이스의 구현은 바꿔 끼워도 같게 동작합니다(플랫폼 계약 테스트 `@photo/platform/contract`, 같은 `ShapeTracer`에 캔버스·`Path2D`·SVG가 같은 윤곽).
- **인터페이스 분리**: 부르는 쪽이 쓰는 것만 받습니다(director-tools의 `Deps`는 도구 묶음마다: `PhotoAccess`·`Editing`·`WindowPorts` …, 플랫폼은 `Settings`·`FileStore`·`FileSaver`처럼 일마다).
- **의존 역전**: 위는 아래의 구현이 아니라 인터페이스에 기댑니다(에디터 → 플랫폼 인터페이스, director-tools → 창이 채우는 `Deps`, 엔진 → `RenderContext`).
- **조합**: 새 출력 형식은 있는 계획과 그리기 인터페이스를 다시 씁니다(SVG는 `vectorPlan` + 종류의 `vector`가 주는 `VectorDrawing` + `VectorWriter`; 다른 벡터 형식도 같은 계획에 자기 writer). 새 편집은 있는 순수 편집을 이어 만들고(`bakePlan` → 워커 `bake` → `bakeLayers`처럼), 같은 기하(상자·배치·윤곽·히트 테스트·아핀 변환·칠하기)는 `core/`의 한 곳(`placement.ts`, `geometry.ts`, `vector-path.ts`, `affine.ts`, `paint-geometry.ts`)을 씁니다.
- 두 곳이 같은 일을 하게 되면 그때 하나로 뽑습니다. 병렬 작업(워크트리)은 시작할 때 다른 쪽이 만들 것과 겹치지 않는지 보고, 합칠 때 같은 이름·같은 일이 두 번 생겼는지 확인합니다.

### 캔버스 엔진과 레이어

**엔진을 WebGPU 32비트로 옮기는 중입니다**(사용자, 2026-10-23, [docs/high-bit-pipeline.md](docs/high-bit-pipeline.md)): 그동안 옛 엔진(8비트 캔버스)에 새 레이어를 더하지 않고 책 기능 채우기를 멈춥니다. 새 엔진은 `render/gpu/`에서 자라고, 모든 레이어가 그 문서의 기준 G1–G10을 넘으면 한 번에 바꿉니다(섞인 채로 내놓지 않음; 사용자, 2026-10-25: 타일이 들어갈 자리는 바꾸는 안에서 만들고, G11 타일은 바로 다음). GPU를 쓸 수 없는 기기는 소프트웨어 WebGPU(SwiftShader)로 같은 엔진을 돌리고 느리다고 한 번 알립니다.

캔버스(엔진)가 모든 능력을 가집니다. 엔진은 할 수 있는 일을 레이어 종류로 추상적으로 갖고, 사진의 단계는 그 레이어 하나와 값입니다(`{ toolId: 'layer:<kind>', values }`; `toolId`라는 이름은 아직 남음). **툴 카탈로그·룩·레시피·준비된 레이어·동반 레이어·도구 페이지는 없습니다**(사용자, 2026-10-19: 나중에 새로 만듦). 기능은 대상(사진·글자·모양·레이어·영역·여러 사진)에 붙고, 편집기가 문서와 선택에 맞게 조합합니다([docs/features-by-object.md](docs/features-by-object.md)): `doc`의 `FEATURES`(엔진 레이어마다 하나 `layer:<kind>`와 레이어가 아닌 편집, 대상·쓰는 법 `use`)·`featuresFor(문서, { picked, photos })`, 에디터의 `widgets/features`(`useFeatures(photoId)`, `runFeature(photoId, id, input)`: 기능마다 있는 편집 하나에 묶음), 에이전트의 `get_features`(대상마다 기능과 그것을 하는 MCP 도구). 새 엔진 레이어는 저절로 기능이고, 레이어가 아닌 편집은 `FEATURES` 한 줄 + `runFeature`의 `RUNNERS` 한 줄 + director-tools의 `FEATURE_TOOLS` 한 줄(테스트가 셋이 맞는지 봄) + 한국어(`locale-ko/src/features.ts`). 화면은 비기너 편집기의 기둥과 폰의 시트가 `useFeatures`를 받아 켠 것만 보이고(S-01), 레이어가 아닌 새 편집은 `editor-beginner`의 `shared/model/feature-state.ts`에도 한 줄(켬, 전용 화면이 있음(`screen`), 또는 화면을 만들 항목 번호)입니다.

> 엔진의 능력, `doc`의 편집, 에디터의 함수, 에이전트 도구 중 비기너 편집기에 화면이 없는 것은 `docs/build`의 맡은 항목이 이 틀에 둡니다(버튼을 기능마다 따로 붙이지 않음). 아래에 "화면은 아직"이라고 쓴 것이 그것입니다.

- **레이어** (`packages/engine/src/layers/<kind>/`): 엔진이 할 수 있는 일 하나입니다. `spec.ts`(속성 스키마, 메인과 워커 공용)와 `render.ts`(워커 전용, `ImageBitmap` → 캔버스나 비트맵)로 나눕니다. `role`은 `pixel`(불투명도와 블렌드 모드가 자동으로 붙음), `geometry`(크기가 바뀜), `output`(인코딩 설정) 중 하나입니다. **종류가 할 수 있는 일(능력)도 spec에 한 번 선언합니다**(`layers/define.ts`): `vector`(벡터 파일에 벡터로 들어감: 그리는 표시를 `VectorTracer`로 그리는 윤곽·채우기·외곽선·그림자로, `layers/vector.ts`; 글자처럼 불러올 것이 있으면 `can`·`load`), `outline`(상자에 대한 0–1 윤곽과 채우기 규칙: Convert to path·Combine shapes·`drawsVectors`), `picture`(상자에 그림을 그려 원근·워프로 휨: image, bitmap), `content`(판 없이 넣으면 자기 판에: 글자·이미지·도형·경로·채우기·그라디언트·브러시), `retouch`(리터치 레이어), `moves`(아래 그림을 옮김: 판에 있으면 그 판의 마스크도 함께), `size`(geometry: 값만으로 그릴 크기, 렌더러와 같은 함수로. `layerSize`·`doc`의 `layerCanvas`가 그리기 전에 레이어 아래 캔버스를 원본 크기로 셈: `layerFrame`·`ports.frame`·에이전트의 `frame`이 이것이라 미리보기·늦은 그림을 읽지 않음, RT-184. 그려야만 아는 trim·framing·panorama·이어 붙인 collage는 없고, 그 결과가 그려지는 동안은 `frameSettled`가 기다림), `places`(사진 위에서 끄는 자리: `point`·`zone`·`way`·`turn`·`pins`·`path`. 무대는 자리의 종류만 알고 레이어를 모름), `keepsScene`(제자리에서 색·질감만 바꿈: 깊이를 자르기 전 사진에 묻는 근거. 적지 않은 종류는 장면을 바꾸는 것으로 봄). 다른 코드는 종류 목록을 두지 않고 spec에 묻습니다(`getLayerSpec(kind)?.vector`, `layerIs`, `kindsWith`, 타입은 `KindWith<'retouch'>`). 그래서 새 종류는 자기 폴더(와 `layers/index.ts`·`renderers.ts`의 등록 한 줄)만 고칩니다.
- **속성 스키마** (`packages/engine/src/schema`): 그림의 자리나 방향인 숫자와 상자는 자르기·돌리기에서 어떻게 움직이는지 표시합니다: 점은 `across`, 옮긴 거리는 `shift`, 각도는 `heading`, 여덟 방향은 `compass`, 거울에서 뒤집히는 것은 `handed`, 이 사진의 자리가 아닌 상자는 `elsewhere`, 뒤집어도 읽혀야 하는 글은 `reads`, 그림을 휘는 레이어는 spec의 `bends`. 표시가 없으면 `packages/doc/test/turned-canvas.test.ts`가 실패합니다. **읽는 것은 자리와 크기를 바꾸지 않고, 한계는 값을 넣는 곳이 정합니다**(S-28): 짧은 변의 % 같은 길이에는 `of`를 적고, `normalizeValue`는 그것과 자리를 한계로 깎지 않습니다(좁게 자르면 40%가 267%가 되고, 풀면 40%). 사람·에이전트·파일·다른 사진에서 새로 넣는 값은 `givenValue`를 지납니다. 모든 종류의 모든 값을 `packages/doc/test/crop-kept.test.ts`가 자르고 풀어 봅니다. 모든 설정은 `prop.number/select/boolean/color/rect/text`(그 밖에 `transform`, `line`, `strokes`, `curve`, `lut`, `photos`)로 한 번만 정의합니다. `prop.curve`는 채널(RGB, 빨강, 초록, 파랑)마다 0–1 점 목록이고, 점 사이는 넘치지 않는 단조 3차 곡선(`curveFunction`, `core/curve.ts`)이라 워커와 Settings의 곡선 편집기가 같은 곡선을 그립니다. `prop.lut`는 `.cube` 파일(3D 256³·1D까지)을 그 격자 그대로 float32 표로 읽어 에셋으로 두고 단계 값은 이름과 에셋 id입니다(`core/lut.ts`, docs/features/photo.md의 LUT). 코드로 만든 LUT는 `lutFromFunction`으로 만듭니다. 값 검증과 폼이 모두 이 정의를 씁니다.
- **렌더 워커** (`packages/engine/src/render`): 단계마다 결과를 `ImageBitmap`으로 캐시하고, 바뀐 단계부터 다시 계산합니다. 중간 단계는 인코딩하지 않고(무손실), 최종 출력만 인코딩합니다.
  - 픽셀은 캐시일 뿐입니다. 예산은 RAM의 70% 하나(캐시·GPU 풀·표와 모델 워커가 불러 둔 모델을 함께 셈, `render/memory-budget.ts`, 사용자 2026-10-24, RT-126; 모델은 `model-worker/held.ts`, RT-186)이고, 넘으면 풀 → 쉬는 모델(가장 오래 안 쓴 것부터, 5분 안 쓴 것도) → 표 → 에셋 → 오래 안 쓴 픽셀 순서로 비웁니다. 원본과 단계 결과는 버리지 않고 디스크 스크래치(`render/scratch.ts`, 플랫폼 `Machine.scratch()`가 준 폴더)에 써 두었다가 다시 읽고, 디스크에 자리가 없을 때만 버리고 다시 계산합니다.
  - 긴 변이 2560px보다 큰 사진은 먼저 2048px 사본으로 바뀐 단계를 계산해 보여 주고(미리보기), 편집이 멈추면(슬라이더는 250ms) 원본 크기로 계산합니다. 끄는 값은 한 번에 한 장씩 그립니다: 앞의 그림이 나온 뒤 그때의 가장 최근 값으로(`entities/photo/model/pipeline.ts`의 `drawing`, 느린 레이어는 1.5초까지만 기다림). **100%는 사진 픽셀 하나 = 화면 픽셀 하나입니다**(사용자, 2026-12-25): 보기(`views`의 `zoom`)는 CSS px로 지니고, 사람이 읽는 배율과 원본 픽셀의 문턱은 에디터의 `screenZoom` 하나로 셉니다. 화면의 픽셀로 그리는 것은 `window.devicePixelRatio`를 그리는 중에 읽지 않고 `useScreenRatio`를 받습니다. 100% 이상에서 선명도·노이즈·그레인을 끌면 보이는 곳만 원본 픽셀로 그립니다(`render/part.ts`)(배율 2에서는 가운데부터, 손이 멈추면 둘레: `part-pieces.ts`·`part-pace.ts`): 잘라 그려도 되는 종류는 `render/part-rules.ts`에 적고, 적지 않은 레이어는 2048 사본입니다. 다운로드는 항상 원본 크기이고, 기다리던 편집을 먼저 계산합니다(`computePhoto`).
- **모델 워커** (`packages/engine/src/model-worker`): 모델(ONNX Runtime Web, MediaPipe)은 창과 렌더 워커 밖의 자기 워커에서 돕니다. 모델은 도는 동안 자기 스레드를 붙잡으므로(CPU의 ONNX, MediaPipe는 늘), 그래야 화면도, 다른 사진의 계산·프레임도 기다리지 않습니다. 렌더 워커의 레이어는 `render/onnx.ts`의 `onnxSession`(ONNX Runtime과 같은 모양, `run`마다 포트로 건너감)과 `modelOf`를, 창은 `renderEngine.findFaces`를 씁니다. 모델 워커는 처음 쓸 때 창이 띄우고(`model-port`), 모델 파일은 창에 `model` 메시지로 물어 `Blob`째로 받고, 바이트로 펴는 것은 이 워커입니다(창은 모델을 펴지 않음). 죽으면 물은 것이 실패하고 다음에 다시 띄웁니다. 모델을 쓰는 새 레이어도 `onnxSession`만 부르면 이 길입니다. 몇 초 걸리는 모델의 `run`에 `patient`를 주면 사람이 값을 끄는 동안(1초 쉴 때까지, `render/hand.ts`) 그 run이 GPU에 보내는 일이 쉬었다가 이어집니다(`model-worker/gpu-line.ts`, 지금은 노이즈 제거만). 끄는 값이 그 모델의 답을 기다리는 레이어에는 주지 않습니다. 테스트: 대역이 스레드를 붙잡아도(`hold`) 다른 사진과 화면이 도는지(`apps/web/test-e2e/engine/model-thread.spec.ts`, desktop `models.spec.ts`).
- **파일 워커** (`packages/engine/src/file-worker`): 앱이 만든 픽셀(굽기·마스크의 float TIFF)의 Deflate·풀기는 렌더 워커 밖의 파일 워커 몇 개(코어 수 − 2, 1–8)가 타일 한 줄씩 나눠 합니다. 렌더 워커는 float를 넘기고(transfer) 파일을 묶기만 합니다(`render/files.ts`의 `writePixelFile`·`readPixelFile`). 크기를 모르는 다른 파일의 Deflate도 파일 워커가 합니다: 사람이 연 TIFF의 스트립(몇 개씩 앞서, 파일의 slice로), ZIP·프로젝트의 파일, CMYK PDF의 잉크(창은 `renderEngine.decodeTiff`·`inflate`·`deflate`), 렌더 워커의 PNG-8·벡터 PDF 그림(`deflateOnFiles`). 창은 파일에 `CompressionStream`·`DecompressionStream`을 만들지 않습니다(editor Vitest가 막아 봄). 선택 영역의 경계는 렌더 워커가 마스크를 쓰면서 잽니다(`AreaReport.bounds`). 받은 모델의 조각을 하나로 뭉치고 SHA-256을 셈하는 것도 파일 워커입니다(`join`). 모델 워커와 같은 길: 처음 쓸 때 창이 띄우고(`file-ports`, 창의 `render/worker-pool.ts`, 렌더 워커의 `render/given-ports.ts`), 죽으면 물은 것이 실패하고 다음에 다시 띄웁니다. 테스트: `packages/engine/test/render/files.test.ts`·`file-streams.test.ts`, E2E `apps/web/test-e2e/engine/file-thread.spec.ts`(`holdFiles`).
- **합치기 워커** (`packages/engine/src/merge-worker`): 사진 합치기(HDR·파노라마·초점·겹쳐 찍기)의 셈은 렌더 워커 밖의 워커 몇 개(파일 워커와 같은 수)가 나눠 합니다. 렌더 워커는 사진을 읽고 그리기만 합니다(`render/merging.ts`의 `away`·`sharedOut`·`fusionAway`). 여러 사진을 읽는 무거운 레이어는 spec에 `oneByOne`을 적고 `context.shots`로 한 장씩 쥐었다 놓습니다. 테스트: `packages/engine/test/stack/strips.test.ts`, E2E `merge-dialog.spec.ts`, 재는 스펙 `bench/merge-photos.spec.ts`.
- **추적 워커** (`packages/engine/src/trace-worker`): 이미지 추적(우리 셈: `trace/trace.ts`)과 마스크의 가장자리를 경로로 만드는 것(`trace/outline.ts`)은 렌더 워커 밖의 자기 워커에서 합니다. 오래 걸리는 추적 동안에도 다른 사진이 기다리지 않고, 멈추면(사람은 토스트의 Cancel, 에이전트는 `notifications/cancelled`) 창이 그 워커를 끝냅니다. 워커를 끝낼 수 있는 것은 창뿐이라 포트로 렌더 워커에 주지 않고 창이 쥡니다: 렌더 워커는 그림을 그려 바이트로 돌려주고(`trace-picture`), 창(`render/tracer.ts`의 `Tracer`, 한 번에 하나)이 추적 워커에 넘깁니다. 처음 쓸 때 띄우고, 멈추거나 실패하면 다음 추적이 다시 띄웁니다. 테스트: `packages/engine/test/trace/tracer.test.ts`, E2E `apps/web/test-e2e/engine/trace-thread.spec.ts`(`holdTrace`), desktop `trace.spec.ts`.
- **브러시 워커** (`packages/engine/src/brush-worker`): 긋고 있는 획만 화면의 픽셀로 이어 그립니다(`render/live-brush.ts`, 창의 `renderEngine.brush`). 셈은 렌더러와 같은 함수라 떼도 그림이 그대로입니다. 브러시 목록의 그림은 같은 코드의 다른 워커(`brushPictures`)가 그려 손을 기다리게 하지 않습니다. 새 붓도 이 길을 씁니다.
- **LUT 워커** (`packages/engine/src/lut-worker`): `.cube`를 읽는 것과 격자의 그림에 쓰는 작은 표를 만드는 것은 창이 쥔 자기 워커 하나에서 합니다(`render/lut-reader.ts`의 `LutReader`, `renderEngine.readLut`). 멈추면 창이 그 워커를 끝내고 다음에 다시 띄웁니다.
- **선 워커** (`packages/engine/src/line-worker`): 자동 수평의 곧은 선(`leanOf`)과, 원근을 저절로 펴는 셈(`gather`: 선·소실점·초점 거리를 쓰지 않음, 특허 때문. [photo.md](docs/features/photo.md)의 "곧게 맞추기")을 `renderEngine.lines`로. 답 하나에 워커 하나입니다.
- **선택 워커** (`packages/engine/src/selection-worker`): 선택의 경계를 그리는 것과 세는 것은 창과 렌더 워커 밖에서 같은 코드의 워커 둘이 합니다. 하나는 무대의 OffscreenCanvas에 도는 점선만 그리고, 하나는 셈(윤곽 선택의 마스크, 자석 올가미의 길, 누르기 전과 문지르는 동안의 칠)을 해서 자석을 끄는 동안에도 경계가 끊기지 않습니다. 창(`render/selections.ts`의 `Selections`)이 첫 선택 때 띄우고 그 전에는 워커도 캔버스도 없습니다. 그림의 답(사람의 판, 깊이의 지도, 원본 픽셀, 물체의 답)은 `renderEngine.answer`로 한 번 받아 `Selections`가 지닙니다. 쥔 마스크와 답, 그림의 부분은 메모리 예산에 셈하고, 죽으면 다시 띄워 그립니다(`whenLost`). 테스트: `packages/engine/test/selection`, E2E `selection-edge.spec.ts`·`area-*.spec.ts`, 재는 스펙 `bench/area-tools.spec.ts`·`bench/area-brush.spec.ts`.
- **옮기기 워커** (`packages/engine/src/warp-worker`): 유동화·핀·평면을 끄는 동안의 그림은 창이 쥔 자기 워커 하나가 무대가 가진 그림의 픽셀에서 셈합니다(`renderEngine.bending`, 도구를 쥐는 동안만). 필드와 읽기는 놓은 뒤 그려지는 사진과 같은 `warp/` 하나입니다. 사진을 손으로 옮기는 새 도구는 `editor-beginner`의 `setBending`만 부르면 이 길을 탑니다([docs/features/layers.md](docs/features/layers.md)). 테스트: `packages/engine/test/warp`, E2E `liquify.spec.ts`·`reshape.spec.ts`, 재는 스펙 `bench/reshape.spec.ts`.
- **선택의 가장자리 다듬기**의 셈은 `packages/engine/src/selection/edging` 하나입니다. 렌더 워커의 `EdgeWork`가 원본 크기로, 선택 워커의 `SeenEdge`가 끄는 동안 보이는 크기로 같은 셈을 하고(손을 못 따라가면 움직이는 동안만 큰 픽셀로), 자동의 값은 손과 에이전트 모두 `autoEdge`입니다. 사진의 잡음은 자르지 않은 사진에서 모델 없이 재어 그림의 열쇠로 지니고 문서에 적지 않습니다. 머리카락을 찾는 모델(A-06)은 `find.ts`의 `findUnder` 자리에 끼웁니다.
- **레이어의 크기 값**: 크기는 되도록 이미지에 대한 %로 정의합니다. 픽셀(px)로 받는 값(목표 크기, 반경 등)은 렌더러에서 `context.scale`을 곱합니다. 미리보기에서는 1보다 작고, 곱하지 않으면 미리보기와 결과가 달라집니다(`resize`, `collage`, `sharpen`, `grain` 참고).
- **단계의 폼** (`packages/engine/src/tool`): 레이어 하나를 단계로 만드는 것이 `layerTool(kind)`입니다(필드마다 `{ bind: 'layer.<prop>' }`, 레이어의 속성 그대로). 이름·아이콘·요약은 `packages/engine-tools/src/layers.ts`(`LOOKS`, `manualLayerTool`), 그것들의 목록은 `layerTools`, 찾기는 `getTool('layer:<kind>')`입니다. 폼 계약(`ToolDefinition`의 바인딩 필드와 계산 필드 `{ prop, apply }`)은 남아 있어 나중의 기능이 여러 레이어를 한 폼으로 묶을 수 있습니다.
- **레이어의 설정 폼**(에디터의 `ToolForm`): 값은 `engine-tools`의 `settingGroups`가 정한 묶음으로 나오고, 바뀐 값 표시와 되돌리기가 있습니다. 비기너 편집기의 기둥(폰은 시트)이 모든 묶음을 보여 주고, 자기 칸이 이미 보여 주는 값은 뺍니다(`omit`)([docs/features/editor-features.md](docs/features/editor-features.md)의 "레이어의 설정"). 출력(형식, 품질, 용량)은 출력 레이어(`encode`)가 정하고, Export의 크기(Original / Instagram / Small, `SAVE_FOR`)는 픽셀 크기만 바꿉니다.
- **사진 위의 입력**: 입력이 사진 위의 자리(크롭·블러 프레임, 글자·그림 상자, 첫 레이어 spec의 `handles`)이면 무대가 그 프레임이나 상자를 그리고 사진 위에서 끌어서 정합니다(`packages/editor/src/widgets/photo-stage`의 `StageHandles`). 크롭처럼 프레임을 바꾸는 단계는 그 단계의 입력 위에, 나머지는 완성된 사진 위에 그립니다. 손잡이의 끌기는 모두 한 길(`entities/photo`의 `lib/follow.ts`, 스토어의 `startDrag`)을 씁니다: 끌기 하나가 Undo 하나, 끄는 중의 Escape와 pointercancel은 그 끌기만 되돌리고, 그 사이 에이전트가 고친 것은 남습니다.
- `summarize`는 레이어의 한 줄 라벨입니다(레이어 스택의 이름 옆, 에이전트의 `get_photo`). 25자 정도만 들어가므로, 바뀐 슬라이더를 늘어놓을 때는 `packages/engine-tools/src/labels.ts`의 `listChanges`("… · 3 more")를 씁니다.
- 단계는 `{ toolId, values, overrides }`만 저장합니다. 레이어는 `materialize()`로 그때그때 만듭니다.
- 캔버스 핸들: 단계의 **첫 레이어**의 spec에 `handles`가 있고, 그 속성에 바인딩된 필드가 보이면 캔버스에 드래그 프레임이 나타납니다.
  - `points` 핸들(조명·렌즈 플레어의 빛, 왜곡의 중심)은 % 속성 한 쌍마다 **결과** 위의 점 하나이고, 마스크 손잡이와 함께 나옵니다.
  - `rect` 핸들(crop, blur 영역)은 단계의 **입력** 위에 프레임을 그립니다. `transform` 핸들(오버레이)은 **결과** 위에 상자를 그리고 이동, 크기, 회전을 합니다(모서리는 비율 유지, Shift는 자유. 가운데와 가장자리에 스냅. 방향키 이동, Alt+방향키 크기, `[` `]` 회전). 상자는 뒤집기·기울이기를 그대로 지니고(기울인 상자는 기울어진 채로 그려지고 그 틀에서 크기가 바뀜), 그림(이미지·Pixels)은 모서리를 ⌘(Ctrl)-끌면 그 모서리만 옮겨 원근이 됩니다(`moveCorner`, 포토샵의 Distort). 원근이 된 그림은 네 모서리 점이 따로 보여 그대로 끌고, 구부러진 그림은 덮는 윤곽이 점선으로 보입니다(새 버튼은 없음).
- **오버레이 레이어**(`overlay: true`): 렌더러는 투명한 캔버스에 자기만 그리고, 엔진이 입력 위에 불투명도와 블렌드 모드로 얹습니다. 위치는 `prop.transform`(이미지에 대한 % 상자와 회전, 가장자리 밖으로 나갈 수 있음)으로 받고 `placementBox()`로 픽셀로 바꿉니다. `image`(다른 열린 사진을 놓음. `selfFirst: false`인 `photos` 속성, `shapeOf`로 상자가 그림 모양을 따름), `shape`, `fill`(한 가지 색), `text`가 있습니다.
  - `text`는 `position: 'free'`("Anywhere")일 때 `placement` 상자를 씁니다. 글자가 상자를 꽉 채우고(크기는 상자가 정함), 상자는 `handles.aspect(props)`로 글자 모양을 따릅니다. 메인 스레드는 워커와 같은 `text/layout.ts`로 글자를 재므로 상자와 그려진 글자가 맞습니다.
- **수동 레이어**: 사람이 비기너 편집기의 Add 시트(글자·도형·이미지·채우기·그라디언트·브러시, 보정, 효과, 필터)나 글자(T: 사진 위에서 바로 씀)·브러시(B)로, 에이전트가 `add_layer`로 엔진 레이어 하나를 직접 추가한 단계입니다. 단계는 `{ toolId: 'layer:<kind>', values: <모든 속성> }`이고(`layerTool`), 이름·아이콘·요약·메뉴 구성은 `packages/engine-tools/src/layers.ts`에 있습니다. 따로 모드를 두지 않고, 수동 레이어를 선택하면 기둥(폰은 시트)이 그 종류의 자기 칸(`registerOwnParts`)과 모든 속성의 폼을 보여 주고 무대에 상자가 나옵니다. 무대는 위에 있는 레이어까지 합친 그림을 보여 줍니다(포토샵처럼. 프레임을 바꾸는 단계 앞까지, `lastInFrame`). 메뉴에 레이어를 넣을 때는 `LOOKS`에 이름과 아이콘을, `layerMenu`에 항목을 추가합니다. 레이어 목록(기둥의 맨 위, `editor-beginner`의 `widgets/layer-stack`)은 포토샵처럼 최신 레이어가 위, 사진(Background, 코드 이름은 source)이 맨 아래이고 레이어만 있습니다. 블렌드·불투명도는 선택한 레이어의 값에서 바꿉니다.
- **캔버스와 내보내기**: 단계의 자리(`toolZone`, `packages/engine-tools/src/zones.ts`)는 레이어의 role로 정합니다: `canvas`(geometry: 크롭·크기·회전), `export`(output: 형식·품질·용량·PDF), 나머지 `layer`. 스토어의 `change()`가 단계를 늘 canvas → layer → export 순서로 정렬하므로(`inZoneOrder`), 어디에 넣든 제자리로 갑니다. canvas·export 단계는 레이어가 아니라 사진의 설정이라 레이어 스택에 나오지 않습니다(비기너 편집기에서는 Crop 도구와 Export가 그 값을 고침). 판의 행은 그 판이 시작하는 곳에 한 번만(`groupSpan`) 나옵니다. 미리보기 렌더(`renderSteps`)도 같은 순서를 씁니다. 화면 글에서는 단계(step) 대신 레이어(layer), 숨기기는 Hide/Show라고 씁니다.
- **기능마다의 자세한 설명은 [docs/features/](docs/features/README.md)에 있습니다**(사용자, 2026-10-22: AGENTS.md는 규칙만, 기능의 설명은 docs). 기능을 더하거나 바꾸면 그 파일의 그 절을 고치고, 새 영역이면 파일 하나와 README의 한 줄을 더합니다:
  - [design.md](docs/features/design.md): 도형·획·브러시·모양·효과·3D·글자, 벡터 경로와 SVG, 모양 합치기·패스파인더, 라이브 페인트, 그래프, 치수, 반복·블렌드, 이미지 추적
  - [layers.md](docs/features/layers.md): 에셋과 굽기, 아트보드·캔버스 크기, 원근 자르기·내용 인식 비율, 뒤집기·기울이기·원근·워프·유동화, 판(board)·고급 개체·인스턴스, 레이어 스타일, 블렌드 모드, 패턴, 마스크, 클리핑 마스크
  - [files.md](docs/features/files.md): 프로젝트 파일(.toollyst), PSD
  - [drawing.md](docs/features/drawing.md): 글자·브러시 엔진·혼합 브러시·브러시 프리셋·패스 획·채우기·선 도구·손 도구·유동화 도구
  - [canvas.md](docs/features/canvas.md): 키보드와 선택, 안내선·격자·붙기·단위·해상도, 측정, 분할 영역과 에셋, 확대·이동, 여러 개 함께, 고정 위치 글자의 상자
  - [selection.md](docs/features/selection.md): 영역 선택, AI 마스크, 저장한 선택(알파 채널), 레이어 구성, 변수와 데이터 세트, 채널 계산
  - [photo.md](docs/features/photo.md): 리터치 레이어, 조정 레이어, SVG 필터·필터·응용 광각·렌즈 교정, 세부, 효과, 매팅, 적목 현상, Camera RAW, 화이트 밸런스 스포이트, 카메라 보정, 프로필, 색 맞추기, 합성 마무리, 색 관리, 이미지 적용, 사진 합치기·파노라마·자동 정렬·혼합
  - [models.md](docs/features/models.md): 얼굴·몸 다듬기, 누끼(cutout), 제품 사진(framing), 업스케일, 노이즈 제거, 색 입히기
  - [automation.md](docs/features/automation.md): 액션과 일괄 처리, 여러 장 맞추기(노출·자동 동기화·Auto·현상 사전 설정), 편집 붙여넣기와 액션 하기(여러 장에: 홈·편집기·에이전트가 `widgets/put-on-photos` 하나), 내보내기(파일은 모두 완성된 픽셀에서 한 번만 압축: `withFinished`, 창은 `widgets/export-photos`의 `askExport`). 사진을 보고 정하는 편집(자동, 수평)은 `doc`의 `foundBy`로 무엇을 물었는지 적습니다(액션이 사진마다 다시 물음)
  - [motion.md](docs/features/motion.md): 프레임 애니메이션, 비디오 타임라인, 비디오 클립, 오디오, 클립 속도, 전환

새 능력을 추가하는 순서:

1. 필요한 능력이 엔진에 있는지 봅니다. 없으면 레이어를 추가합니다(`packages/engine/src/layers/<kind>/`, `layers/index.ts`, `layers/renderers.ts`). 일부 영역에만 적용되는 레이어는 `REGION_PROPS`와 `withinRegion`을 씁니다. 크기를 바꾸는(`geometry`) 레이어는 spec의 `size`를 렌더러와 같은 함수로 더하고 `packages/engine/test/layers/geometry-sizes.test.ts`에 값을 둡니다(그려야만 알면 `DRAWN_ONLY`). 여러 기능이 다시 쓸 수 있게 일반적으로 만듭니다.
2. 레이어의 이름·아이콘·요약은 `packages/engine-tools/src/layers.ts`의 `LOOKS`, Add 메뉴에 둘 것은 `layerMenu`에 더합니다.
3. 레이어를 고치는 편집은 `doc`에 순수 함수와 Vitest 테스트로 만듭니다(위 "편집은 순수 함수").
4. 한국어를 넣습니다: 레이어의 글은 `packages/locale-ko/src/engine.ts`, 이름·메뉴는 `tools.ts`.
5. `apps/web/test-e2e/engine/`에 에이전트로(`add_layer`) 동작을 보는 스펙을 더합니다.

**여러 사진을 쓰는 레이어와 여러 파일 출력**

- 다른 사진을 읽는 레이어는 `prop.photos`로 사진 id 목록을 받고, 렌더러에서 `context.photo(id)`로 그 사진의 최신 결과를 얻습니다. 워커가 그 사진의 결과를 캐시 키에 넣으므로, 그 사진이 바뀌면 이 사진도 다시 계산됩니다(`packages/editor/src/entities/photo`가 다시 실행을 예약합니다).
- 레이어를 추가하면 비어 있는 `photos` 값은 다른 열린 사진으로 채워집니다(PDF 페이지, 콜라주 자리).
- `split` 레이어(`role: 'output'`)는 결과를 격자로 잘라 여러 파일로 인코딩합니다(아트보드가 있으면 아트보드가 이김). Export는 조각을 모두 ZIP 하나로 저장합니다(`exportedFile`).
- `pdf` 레이어(`role: 'output'`)는 이 사진을(아트보드가 있으면 쪽마다) 1쪽으로, `photos`의 사진을 다음 쪽으로 해서 PDF 하나를 만듭니다(`render/export/pdf.ts`, 각 쪽은 JPEG 그대로). "Same as photo" 쪽은 문서의 해상도(`layout.ppi`, 없으면 96 px/inch) 크기이고, 그 값은 `doc`의 `jobOf`가 레이어의 숨은 `ppi`에 채웁니다(해상도만 바뀌어도 다시 그림: `samePicture`). 이미지 출력은 미리보기로 남고, Export는 PDF를 저장합니다.
- 느린 레이어는 `context.status('…')`로 지금 하는 일을 알립니다. 계산하는 동안 캔버스에 "Recalculating" 대신 보입니다.

- 무거운 연산은 렌더 워커에서 처리해 메인 스레드를 막지 않습니다.
- 무거운 라이브러리(WASM, AI 모델 등)는 그 레이어의 `render.ts` 안에서 dynamic import합니다.

## 언어 (영어, 한국어)

영어는 `/`, 한국어는 `/ko/...`입니다(2026-10-06 사용자 결정: 정적 `/ko` 경로, 화면과 사이트 전부). 서버가 없으므로 언어는 주소가 정하고, 두 언어 모두 빌드할 때 정적으로 만듭니다. 언어를 바꾸면 다른 문서라서 페이지를 새로 로드합니다. desktop 앱은 영어만입니다.

- **코드는 영어로 쓰고, 글이 곧 키입니다**(`packages/editor/src/shared/i18n`, 패널과 배포판은 `@photo/editor`에서, 서버 컴포넌트와 데이터는 `@photo/editor/i18n`에서 가져옴). 영어는 글을 그대로 돌려주므로 영어 화면은 번역 구조가 없을 때와 같습니다.
  - 렌더링 중에는 `const t = useT()`, `t('Download')`, `t('{count} photos', { count })`. 정적 HTML에도 그 언어로 들어갑니다.
  - 렌더링 밖(클릭 핸들러, 스토어 액션, toast)에서는 `translate('…')`. 렌더링 중에 부르면 정적 HTML은 영어라 hydration이 어긋납니다.
  - 상수에 둔 글은 `msg('Tools')`로 표시하고, 그리는 곳에서 `t(tab.label)`.
  - 문장 안에 요소가 들어가면 `rich(t('Press {key} to undo'), { key: <Kbd>⌘Z</Kbd> })`. 번역한 조각을 이어 붙이지 않습니다(어순이 다름). 복수형은 갈래마다 온전한 문장으로 씁니다.
  - 서버 컴포넌트(사이트)는 `locale`을 prop으로 받아 `translatorFor(locale)`.
  - 사이트 안 링크와 `navigate`는 `useLocalePath()`(서버는 `localePath(locale, path)`)를 거칩니다.
  - 같은 영어가 두 뜻이면 문맥을 줍니다: `t('Black', undefined, 'color')`는 한국어 세트의 `'Black {{color}}'`를 먼저 찾고 없으면 `'Black'`.
- **카탈로그(엔진, 레이어)는 영어 데이터 그대로**이고, 그리는 쪽이 `t(tool.name)`, `t(field.label)`, `t(option.label)`처럼 말합니다. 사용자가 지은 이름(파일, 고친 레이어 이름)은 세트에 없어서 그대로 나옵니다. 사진의 문서와 설정에는 영어(또는 사용자가 쓴 글)를 저장하고, 보여 줄 때 번역합니다. 레이어의 `summarize(values, t)`는 낱말을 `t`로 말합니다(MCP는 `plainText`).
- **한국어 세트**(`packages/locale-ko/src/<패키지>.ts`): `{ '영어 글': '한국어' }`. 웹 배포판의 `@photo/distribution-web/ko`가 등록하고, `/ko` layout(서버 그래프)과 한국어 Provider(클라이언트 그래프)만 import하므로 영어 페이지의 번들에는 들어가지 않습니다.
  - `packages/test-locale`(여러 패키지를 읽는 시험이라 그 패키지들을 모두 의존으로 적음: docs/repo-structure.md §3)이 지킵니다: 코드의 `t('…')`·`translate('…')`·`msg('…')` 글자마다 한국어가 있는지, 템플릿 문자열로 만든 키가 없는지(`'Add {name}'`과 `{ name }`으로 씀), `{자리}`가 같은지, 한 글을 파일마다 다르게 옮기지 않았는지, 엔진의 모든 레이어·속성·옵션과 레이어의 이름·요약·Add 메뉴·글자 모양에 한국어가 있는지. **화면 글이나 레이어를 추가하면 한국어도 같이 넣어야 `pnpm test`가 통과합니다.**
  - 한국어는 번역투가 아니라 제품의 말로 씁니다. 라벨·버튼은 명사형("레이어 추가"), 문장은 합니다체("~하세요"). 한글은 라틴 글자 두 개 폭이므로 한 줄 라벨은 영어보다 넓지 않게 짧게 씁니다. 상품 이름, 파일 형식, 단위는 영어 그대로입니다.
- **검색**: 페이지마다 `canonical`은 자기 언어 주소, `hreflang`은 `en`·`ko`·`x-default`(영어)이고(`pageMetadata`의 `locale`), `sitemap.xml`은 두 언어를 모두 싣고, `/ko/llms.txt`가 있습니다. 페이지 끝의 언어 링크(`LocaleLinks`)와 설정 General의 Language가 같은 페이지의 다른 언어로 갑니다.
- 편집의 이름(`doc`의 `label`)은 기록에 나오므로 새 이름은 `locale-ko/src/history.ts`에 한국어를 넣습니다.
- **아직 영어로 남는 것**: 렌더 워커가 숫자를 넣어 만드는 안내문(용량 맞춤, 너무 큰 이미지, LUT 파일 오류), 사진에 들어가는 기본값("Your text"), desktop 앱(AI 화면 포함).
- 새 언어는 `LOCALES`에 코드, `packages/locale-<코드>`, 배포판의 등록 모듈, `app/<코드>` 라우트입니다.

## AI 에이전트 (Director)

외부의 Claude가 MCP로 사진을 고치게 하는 구조입니다([docs/ai-and-platform.md](docs/ai-and-platform.md) §5). **photo의 것입니다**: video 저장소를 기다리거나 맞추지 않습니다(2026-10-02).

- **지금 있는 것(A1, A2)**: Director와 도구, 제안(Propose) 흐름, 테스트 빌드의 클라이언트, desktop 앱의 외부 연결. **일반 웹 빌드는 Director를 싣지 않습니다**(`NEXT_PUBLIC_E2E`가 `true`일 때만 `distribution-web`이 `@photo/editor-ai`를 동적 import, `next.config.ts`의 `env`가 이 값을 늘 상수로 넣어 다른 빌드에서는 청크도 생기지 않음). 외부 에이전트 연결(localhost MCP)은 desktop 배포판에서만 합니다. AI를 쓰지 않으면 "사진은 기기를 떠나지 않는다"는 그대로입니다.
- **외부 연결(A2)**: desktop 홈의 Start with AI(흐름 03–06: Claude Desktop·Claude Code 고르기, Claude Desktop 찾기(`AgentHost.findClaudeDesktop`·`openClaudeDesktop`), 모드 Look only / Suggest changes / Make changes, 기다림)나 설정의 AI 칸(예전 17 Connections: 독 끝 구의 팝오버, 앱 메뉴 Agents › Connections…)에서 짝을 지으면, 무엇이 어디로 가는지 먼저 보여 준 뒤 Claude Code 명령(`claude mcp add --transport http …`)과 Claude Desktop의 **Install in Claude Desktop** 버튼이 토큰과 함께 한 번만 나옵니다. 그 버튼은 main이 토큰이 짝의 것인지 확인한 뒤 확장 파일(.mcpb, MCPB manifest 0.3: manifest와 다리 `server/index.js`, 주소·토큰은 `mcp_config.env`)을 데이터 폴더(`extensions/<에이전트>`, 0600)에 만들고 시스템으로 열어 Claude Desktop이 설치를 묻게 합니다(`AgentHost.installClaudeExtension`, Remove하면 파일도 지움, 테스트는 `PHOTO_DESKTOP_OPEN_LOG`로 열기 대신 경로를 적음). Claude가 자기 Node로 다리를 돌리므로 Node.js 설치가 필요 없습니다. 모드는 언제든 바꾸고 다음 호출부터 적용되며(Caller의 `scopes`가 지금 모드를 읽음), 모드 옆의 Share where photos were taken(사용자, 2026-10-25: 기본 켬, `PairedAgent.shareLocation`; desktop main이 폴더처럼 짝짓기 옆 `agent-settings.json`에 두고(`electron/agent-settings.ts`) 목록에서 짝짓기와 합침, Remove하면 같이 지움)을 끄면 그 에이전트는 다음 호출부터 찍은 곳을 받지 않습니다: 읽기에서 빠지고 자리로 찾기·`geotag`는 거절(director-tools의 `PlaceSharing`·`placesFor`, 창은 `editor-ai`의 `sharesLocation`), 건네는 파일에도 없음(`exportedFile`의 `place: false`: 모든 형식, ZIP 안의 파일까지 `fileWithoutPlace`로; `export_photos`·인쇄·책·웹 갤러리·슬라이드쇼도 `editor-ai`가 같은 것으로; RT-172). Remove하면 세션이 끝나고 토큰이 401이 됩니다. 앱 main이 짝짓기를 갖고 매 요청 토큰을 확인하고, 세션 메시지는 IPC로 창(`editor-ai`의 `serveAgents`)에 가서 창의 Director가 답합니다. 에이전트가 붙으면 toast가 뜨고, 붙어 있는 동안 독 끝의 구가 그 상태를 보여 줍니다.
- **도구**(`packages/director-tools`, 원칙: **사람이 앱에서 하는 일은 에이전트도 한다**, 계획과 진행은 [docs/agent-parity.md](docs/agent-parity.md)): 
  - **목록(`tools/list`)에는 몇 개만, 부르기는 모두**(2026-10-08, [docs/desktop-strategy.md](docs/desktop-strategy.md) §1의 2: "목록이 짧은 것이 목적이 아니라 완전한 제어, 짧은 것은 그 결과"): 목록은 `LISTED_TOOLS`(`director-tools/src/instructions.ts`) `list_photos`·`get_photo`·`render_photo`·`export`·`check`·`capture_window`(desktop)·`run`·`help`이고(웹 7.2 KB, desktop 7.7 KB; 전에는 36개 36.5 KB가 매 턴 실림), 서버의 `listed`(`packages/director-mcp`)가 정합니다. 나머지 도구도 이름으로 그대로 부를 수 있고(`tools/call`, 테스트와 바깥 스크립트), 모델은 `run`의 `photo.<camelCase>` 메서드로 부르고 `help`로 찾습니다. 그림·파일을 돌려주는 도구(`render_photo`·`export`·`capture_window`)만 목록에 있어야 합니다(스크립트에는 종류만 감). **새 도구는 아무 provider에 더하기만 하면** `run`의 메서드와 `help`에 저절로 들어가고(둘 다 `ToolContext.tools()`로 서버의 등록부를 읽음) 목록에는 나오지 않습니다. 목록에 넣는 것은 모델이 그것 없이 시작할 수 없거나 그림·파일을 줄 때만입니다.
  - document: 읽기 `list_photos`·`get_photo`(`detail`: 기본은 단계마다 한 줄, `"layers"`는 기본값과 다른 값까지, 단계·그룹 id는 그것 하나를 모든 값으로), 편집 `add_layer`(요소는 `layer:<kind>`, `layerId`로 그 판에)·`set_values`(`props`: 단계의 엔진 레이어 속성을 `"layer.<prop>"`으로; `doc`의 `editStepProps`)·`set_hidden`·`remove`·`move`·`group_into_layer`(판도 넣음, `layerId` 판 안에)·`move_into_layer`(판 안으로·밖으로)·`layer`(잠금·복제·풀기·이름·프레임 `frame`(`with`의 사진이 채움)·경로로 `to_path`: 도형, 또는 Google 글꼴 글자를 글자 모양 그대로(창의 포트 `outlineText`가 글꼴을 불러옴), 굽기 `merge`(`with`의 레이어와, 없으면 아래 레이어와)·`rasterize`·`stamp`: 창의 포트 `bake`가 그리고 편집은 제안으로)·`combine_shapes`(unite·subtract·intersect·exclude, 조각: divide·trim·merge·crop·minus_back·outline, 라이브 페인트 만들기 live_paint)·`shape_builder`(셰이프 빌더: 겹친 모양이 만든 조각 가운데 `merge` 획이 지나는 것을 하나로, `erase` 점이 있는 것을 뺌, 손대지 않은 모양은 라이브 도형 그대로; `knife` 선이면 `ids`를 그 선을 따라 조각으로; `intertwine` 고리면 `ids[0]`의 그 부분을 맨 앞에, 원본을 따라감; [editor-features.md](docs/features/editor-features.md)의 "모양 합치고 자르기")·`edit_path`(점 더하기·지우기·자르기·잇기·뒤집기·닫기·열기·부드럽게·모서리로)·`path_ops`(outline_stroke·offset·simplify·smooth, 라이브 페인트 통 paint_face·paint_edge와 expand·release)·`trace`(이미지 추적: `logo`·`sketch`·`photo`, `colors`, `detail`, `speck`, 레이어 하나만 `from`; 새 판의 경로마다 색을 돌려줌)·`align`·`transform`(여러 개를 함께 옮기기·크기·회전)·`arrange`(여러 개를 격자·줄(`row`·`column`)·원(`circle`, `turn`이면 바깥을 봄)으로 늘어놓거나 함께 가운데로, `within` 상자 안에서, `gap`; 각자 모양은 그대로이고 모자랄 때만 줄임. `doc`의 `arrangeSteps`가 자리를 정하고 `transformSteps`로 옮김, Undo 하나)·`reshape`(뒤집기·기울이기, 그림 하나나 레이어(판) 하나의 원근 `corners`·워프 `warp`: 판은 고급 개체처럼 그 `placement`가 휨, 한 호출이 Undo 하나)·`liquify`(픽셀 유동화 레이어에 획을 0–1 좌표로, 없으면 맨 위에 새로)·`clip`(클리핑 마스크, `by` null이면 풀기)·`select_area`(영역 선택: rect·ellipse·lasso·subject·color·layer·all, replace·add·subtract·intersect)·`selection`(feather·invert·deselect·refine(가장자리 다듬기, 값이 없으면 자동), 쓰기 mask·fill·delete·copy·new_layer·clean_edge(색 번짐만 빼기): 마스크는 창의 포트 `maskAsset`이 그림)·`retouch`(clone·heal·spot·remove(`box` 또는 획 → 지우기 모델로 채움)·fill(같은데 둘레 질감으로)·dodge·burn·desaturate·saturate, 획은 0–1 좌표와 `from`, `stepId`로 같은 레이어에 획 추가)·`copy_to_all_photos`(`to`로 고른 사진에, `only`로 고른 부분만: 라이트룸의 설정 동기화; `only`면 `to`에 Recent의 작업 id도: 열지 않고 바로, 쓰기 권한), 라이브러리(F14) `set_metadata`(별·깃발·라벨·키워드·IPTC 글, 열린 사진과 작업 모두, 편집이 아니라 바로)·`get_metadata`(read: 그것과 파일의 EXIF)·`list_collections`(read)·`collection`(모음·스마트 모음)·`snapshots`(list·take·restore·rename·remove, restore는 편집)·`virtual_copy`, `list_recent`의 `filter`·`collection`, 얼굴 `get_scene`(read: 기기의 모델이 찾은 얼굴의 번호와 상자)·`focus_blur`(깊이로 흐리기의 초점을 자리 `at`·네모 `box`로, 없으면 처음 초점)·`reshape_face`(`set`·`by`, 피부 보정 `skin`·`texture`도, 결과의 `moves`는 윤곽·눈·입이 움직인 정도, 말 → 손잡이는 `help("faces")`), 기기의 모델 `models`(항목, 모델, 라이선스, 크기, 상태)·`manage_model`(download·update·remove, write), `undo`(write), `history`(목록 읽기, 한 칸으로 가기 `go`·버린 갈래 `bring_back`은 write), 대지 `artboards`(list·add·remove·change, 쪽마다 px와 캔버스의 0–1 상자)·`canvas_size`(기준 위치, 위의 것은 px 그대로), 사진 `new_canvas`(`pages`·`gap`: N쪽 아트보드)·`open_image`(base64, 16 MB. SVG는 마크업도 받고 레이어로: 새 사진(`openSvg` Deps) 또는 `photoId`의 사진 위에 편집(제안))·`duplicate_photo`·`rename_photo`(새로 만드는 것이라 제안이 아니라 바로 하고 toast).
  - render: `render_photo`(기본 긴 변 512 px, 4096까지, `region`: 0–1 사각형이나 단계·그룹 id로 일부만 더 자세히), `export`(Download가 만드는 그 파일을 MCP embedded resource로: 이미지·PDF·분할 ZIP, `format: "svg"`면 Download as SVG의 SVG, `"project"`면 프로젝트 파일, 20 MB까지; `download-image`의 `exportedFile`). `export_photos`(라이트룸의 Export: 프리셋 + 설정으로 여러 장, 하나면 그 파일·여럿이면 ZIP, `save`면 사람에게도 저장; `run` 안에서는 파일이 아니라 이름·크기만 오므로 `save`가 그 길)·`export_presets`(list는 읽기, save·remove는 Propose·Auto).
  - files(desktop만, `AgentHost`가 있을 때): `open_file`·`save_file`·`import_folder`(폴더의 사진을 Recent로). 에이전트를 위해 읽은 파일은 그 경로를 지닌 채 창에 오므로(main의 `allowPhoto`, 창의 `AgentFile.file`) 그것으로 연 작업도 파일을 참조함. **에이전트는 경로를 직접 다루지 않고 앱이 대신합니다**: 설정의 AI 칸에서 에이전트마다 허락한 폴더 안은 바로, 그 밖은 시스템 열기/저장 대화상자로 사람이 고름(`apps/desktop/electron/agent-files.ts`: `~`·`..`·심볼릭 링크를 풀고 나서 검사).
  - workspace(화면, 사진을 바꾸지 않아 제안이 아님): `get_workspace`(홈인지 어느 사진인지, 열린 사진)·`show`(사진·홈)·`select`(그 레이어의 설정이 보임; `same`이면 일러스트레이터의 Select › Same: 그 단계와 칠·획·획 두께·칠과 획·불투명도·블렌드·모양새·그래픽 스타일·종류·모양(크기와 상관없이, 전역 편집)·인스턴스·글꼴·글자 크기가 같은 보이고 잠기지 않은 것을 모두 함께 고름(`doc`의 `sameAs`·`SAME_BY`, 에디터의 `pickSame`이 `usePicked`로, 기능 `select-same`); 고른 것은 여러 개 편집(`transform` 등)이 받음)·`close_photo`(write, 작업은 홈의 Recent에 남음)·`capture_window`(desktop만: 플랫폼의 `WindowCapture`).
  - run(스크립트 한 번, [docs/desktop-strategy.md](docs/desktop-strategy.md) C0): 에이전트가 짧은 JavaScript(async 함수 본문)를 보내면 `photo.<도구 camelCase>(같은 인자)`로 다른 도구를 모두 부르고, 돌아가는 것은 스크립트의 반환값(JSON)·`console` 줄·바뀐 것 요약뿐입니다(몇 KB로 자름). `code: null`이면 `help()`와 같은 메서드 목록을 줍니다. 메서드는 부를 때마다 서버의 등록부(`ToolContext.tools()`)에서 만들어집니다. 스크립트 안의 호출은 `ToolContext.call`(`packages/director-mcp`)로 그 Caller의 보통 호출이 되므로 scope·검사·기록·제안·toast가 같습니다(호출의 `_meta`에 `RUN_META`). 실행은 창이 정합니다(`RunDeps.sandbox`): `editor-ai`의 `lib/sandbox.ts`가 실행마다 워커를 새로 만들고, 시작 전에 네트워크·저장소·다른 워커·문자열로 코드 만들기를 지우고 코드를 불러오는 `import()`·`import.meta`는 거절하며(낱말 import는 됨: `variables`의 action), 시간이 지나면 terminate합니다(기본 20초, 최대 120초). Auto에서 한 실행이 바로 고친 것은 사진마다 Undo 한 번입니다(같은 undo `key`, 스크립트 안의 `undo` 뒤로는 새 묶음). desktop CSP는 이미 `worker-src blob:`과 `unsafe-eval`이라 바꾸지 않았습니다. 새 도구는 저절로 메서드가 됩니다.
  - help(`help`, read, `run/help.ts`·`run/sdk.ts`): 필요할 때만 읽는 짧고 정확한 글. `help()`는 메서드마다 한 줄(인자 이름, write만 되는 것 표시; 사진을 받는 `photoId?`는 줄마다 쓰지 않고 이름 뒤 `*`로), `help("addLayer")`는 그 도구의 인자를 타입·범위·설명으로(스키마에서 찍음), `help("elements" | "layers")`는 카탈로그, `help("layer:text")`(또는 종류 이름)는 그 요소의 값(기본값, 다른 사진을 쓰는지, 모델을 받는지), `"masks"`·`"styles"`·`"faces"`는 접어 둔 값, 그 밖의 말은 검색. 레이어를 더하면 따로 할 일이 없습니다.
  - check(`check`, read): 그림 대신 숫자로 봄. 상자를 넘친 글자(`overflow`, `broken-word`)·캔버스에 잘림(`clipped`)·밖(`outside`), 글자 위에 겹침(`overlap`), 글자 대비(WCAG 비율, `contrast`), 가장자리에 붙음(`edge`), 아트보드 경계를 넘음(`artboard-edge`)·어느 쪽에도 없음(`off-artboard`)을 단계 id로, 리터처가 확대해 보듯 헤일로(`halo`: 사진에도 있던 가장자리의 색이 양쪽 색 사이에 있지 않음, 옛 하늘의 테두리·샤픈 테두리; `off`는 사진에 있던 것보다 레이어가 더한 만큼, Oklab × 100; 문턱마다 부드러운 가중치라 작은 보정 변화에 판정이 이어짐: RT-26), 이음매(`seam`: 사진이 고르던 곳에서 바뀐 것이 부드럽게 끝남, 두 쪽이 색까지 다르게 바뀜(새 하늘 옆에 물든 옛 하늘도), 짧은 변의 2·6·12%를 사이에 두고 재서 넓은 띠도; 수평선에 못 미친 새 하늘·벽을 가로지르며 사라지는 보정; `change`는 Oklab × 100)와 질감 손실(`flattened`: 색은 그대로인데 사진의 결이 40% 아래로; `texture`는 남은 %)을 레이어 없는 사진과 견줘 1024 px에서 그림의 `area`로(`check/quality.ts`의 순수 함수 `qualityOf`, 32 px 칸, 가장 큰 셋, 나머지는 `moreAreas`가 셈; 보이는 곳이 모두 한 색인 빈 캔버스 위의 디자인은 지킬 사진이 없으므로 셋 다 말하지 않음: `blankCanvas`), 지우거나 옮긴 곳은 옛 사진의 같은 자리와 견주지 않음: 메운 곳은 둘레의 사진보다 흐린지(원본 크기에서), 옮긴 것은 가져온 곳의 제 윤곽에 없던 옛 배경의 띠가 있는지(`check/mending.ts`, `quality-now.ts`), 그리고 주요 색과 톤. `print`(A4·A3·letter·4x6·`20x30cm`·`8x10in`)를 주면 그 종이를 채워 인쇄할 때의 dpi와 good(300 이상)·acceptable(150 이상)·low, 300에 닿는 가장 작은 업스케일(`upscale: { factor, dpi }`; `doc`의 `print-check.ts`의 순수 함수 `printCheck`, 종이는 사진 방향으로 돌림). 목록에 실리는 도구라 설명을 줄여 7 500자 상한을 지킴, 가장 밝은 고른 부분(`lightest`: 화이트 밸런스의 `area`로 줄 상자와 그 색). 배치는 `doc`의 `placedItems`·`layoutFindings`(순수 함수; 상자는 캔버스가 그리는 그대로 `drawnPlacement`: 통째로 그린 그림·글자의 모양에 맞춘 상자, 기울이기·원근·워프까지 `turnedBounds`; 고급 개체 위의 것은 그 판의 변형(`source` → `placement`)을 지나 보이는 자리), 픽셀은 창이 작게 렌더한 것(`editor-ai`의 `pixelsForAgent`, 글자 대비는 글자를 숨긴 그림에서)으로 `director-tools/src/check/pixels.ts`가 잼.
  - sample(`sample`, read, 목록에는 없음): 포토샵의 정보·히스토그램 패널. 점마다의 색(점의 수는 한계 없음, 1–101 px 사각형 평균, 그림의 원래 크기에서: hex·RGB·HSB·Lab(D50, 엔진 `core/color-space.ts`의 `labOf`·`hsbOf`))과 일부나 전체의 히스토그램(채널마다 평균·중앙값·표준 편차, 잘린 섀도·하이라이트 %, 16칸), `upTo`(단계·그룹 id)면 그 레이어와 그 아래만(Current & Below). 순수 계산은 `check/sample.ts`, 창은 `pixels`의 `parts`를 원래 크기로 읽음.
  - **토큰을 아낍니다**: 편집 결과는 사진 전체가 아니라 바뀐 것만(`doc`의 `diffDocuments` → `added`·`edited`(바뀐 값 `set`)·`removed`·`moved`), 읽기는 짧게 시작합니다. `packages/director-tools/test/tokens.test.ts`가 대표 작업(빈 캔버스 포스터, 보정한 사진, 10레이어 디자인)에서 에이전트가 읽는 글자 수의 상한을 지키므로, 결과나 설명을 늘리면 이 테스트를 봅니다.
  - 편집 도구는 `doc`의 편집을 만들어 창에 넘기기만 합니다(커밋도 제안도 창이 함). 넘기는 길은 하나입니다(`document/hand-over.ts`의 `editHelpers`: 바뀐 것만 돌려줌, 영역 선택은 `area`). 도구는 관심사마다 파일 하나(`add`·`change`·`layer`·`place`·`vectors`·`distort`·`retouch`·`areas`·`photos`·`read`)이고, 창이 주는 것(`DocumentDeps`)은 `PhotoAccess`·`Editing`·`UndoHistory`·`PhotoOpening`·`WindowPorts`·`Library` …로 나뉘어 묶음마다 쓰는 것만 받습니다. 목록과 `help`의 카탈로그는 `catalogue.ts` 한 곳에서, 붓질 입력은 `schema.ts`의 `strokeInput`(retouch·liquify는 더할 것만 더함)에서 나옵니다. 테스트의 에이전트 연결은 `test/connect.ts`의 `connectAgent` 하나입니다. 새 동작을 UI에 더하면 MCP 도구도 같이 더합니다(`director-tools`의 Deps를 창이 `editor-ai`에서 채움).
  - **레이어마다 MCP 도구를 만들지 않습니다.** `add_layer { toolId, values }` 하나와 필요할 때 값을 주는 `help("layer:<kind>")`를 씁니다. 값의 스키마는 엔진의 속성 스키마에서 저절로 나옵니다(`schema.ts`의 `propInput`: 모든 필드에 설명 = label + hint, 선택 대신 nullable. 붓질 `strokes`는 0–1 점과 크기, LUT는 `.cube` 글을 받아 그 표를 에셋으로 편집에 실음; 에셋(`asset`)만 굽기(`layer`의 merge·rasterize·stamp)로 생김). **새 레이어나 속성 종류를 추가하면 따로 할 일이 없고**, `packages/director-tools/test/schema.test.ts`가 모든 레이어(`layerTools`)의 스키마를 검사합니다. 새 속성 종류(`prop.*`)를 만들면 `propInput`에 한 줄 더합니다.
  - 도구 설명은 모델이 읽습니다: 무엇을 하는지, 언제 쓰는지, 무엇을 돌려주는지를 쓰고, 결과에는 늘 사진·단계 id를 담습니다. 특정 모델이나 공급자를 가정하지 않습니다.
  - 작업 요령(무엇을 먼저 읽는지, 자주 쓰는 메서드와 그 인자를 한 줄로(`newCanvas`·`addLayer`의 글자·도형·채우기·보정 값·`setValues`·`combineShapes`: `help`를 먼저 부르지 않고 스크립트를 쓰게), 배치는 계산하지 말고 `arrange`·`align`, 모드마다 편집이 어떻게 되는지, 그림은 작게 한 번)은 `initialize`의 `instructions` 하나(`director-tools`의 `DIRECTOR_INSTRUCTIONS`, 1.5 KB 미만)에 둡니다. 목록의 도구를 모두 말하고, 거기 적은 도구 이름과 `photo.` 메서드는 테스트가 실제 도구인지 봅니다.
- **Caller와 scope**(`packages/director-mcp`): 연결은 한 번 자격을 증명하고 Caller가 됩니다. scope는 `read`·`render`·`propose`·`write`이고 모드가 정합니다(Ask: 읽기와 보기, Propose: + 제안, Auto: + 바로 적용). Director는 누가 부르는지 모릅니다(`kind`만 다름: `external` | `assistant`). 모든 호출은 기록됩니다(`editor-ai`의 `useCallLog`: 누가, 어떤 도구, 결과. 사진이나 값은 담지 않음).
- **제안**(`packages/editor/src/features/proposal`): `write` scope가 없는 Caller의 편집은 사진을 바꾸지 않고 초안(사진의 문서에 편집을 적용한 것)으로 쌓입니다. 같은 Caller의 다음 호출은 초안을 읽습니다. 미리보기는 초안을 워커에서 따로 렌더하고(`renderDocument`, 무대의 `ProposalPreview`), 받기·버리기는 desktop의 AI 층(`editor-ai`)이 보여 줍니다. **Accept는 초안을 편집 하나로 커밋합니다(Undo 한 번).** 사람이 그 사진을 직접 고치면 그 전 상태에 대한 제안은 버려집니다(`startProposalSync`). 제안·Accept·Undo는 에디터의 것이라 외부 에이전트와 나중의 AI 패널이 같이 씁니다.
- **테스트**: E2E는 `callTool(page, name, args, mode)`(`apps/web/test-e2e/fixtures.ts`)로 에이전트가 되어 같은 도구를 부릅니다(`window.__photoE2E`, 모델도 전송도 없음). 도구를 추가하거나 제안 흐름을 바꾸면 `apps/web/test-e2e/agent.spec.ts`와 `packages/director-tools/test`를 고칩니다. `packages/director-tools/test/inventory.test.ts`는 에이전트가 할 수 있는 일 전부를 지킵니다: 2026-10-08까지의 도구와 그 선택지(`CAPABILITIES`, 잃으면 실패; 새 도구는 여기에 한 줄 더함)와, 모든 도구·엔진 레이어와 속성·요소가 `run`과 `help`로 닿는지(스크립트로 실제로 모두 넣어 봄). desktop은 `apps/desktop/test-e2e`가 Electron을 띄우고 AI 칸에서 짝지은 뒤 HTTP로 Claude Code처럼 붙습니다(`@photo/director-mcp-http/testing`의 `connectHttp`). 테스트마다 데이터 폴더와 포트가 따로입니다(`PHOTO_DESKTOP_USER_DATA`, `PHOTO_DESKTOP_MCP_PORT`). 앱은 창도 Dock 아이콘도 없이 뜹니다(`PHOTO_DESKTOP_HIDDEN=1`, 샘플 기록도 같음; 보려면 `PHOTO_DESKTOP_HIDDEN=0`).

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

광고를 따로 집행하지 않으므로 유입은 검색(Google, Bing, Naver)과 AI 답변 엔진(ChatGPT, Perplexity, Google AI Overviews)에서 옵니다.

- **도구 페이지(`/tools/<slug>`)는 툴과 함께 지웠습니다**(사용자, 2026-10-19). 검색 랜딩 페이지는 기능을 다시 만들 때 새로 설계합니다. 지금 정적 페이지는 홈(`/`, `/ko`: Mac 앱 페이지), 샘플 목록(`/samples`, 캔버스 940), 샘플 하나(`/samples/<id>`, 캔버스 950)이고 `sitemap.xml`·`llms.txt`도 그것을 싣습니다(샘플 목록은 `@photo/site/seo`가 넘김).
- 메타데이터와 구조화 데이터는 `packages/site/src/shared/lib/seo.ts`로만 만듭니다. 직접 `<meta>`나 JSON-LD를 쓰지 않습니다.
  - 일반 페이지: `pageMetadata({ title, description, path })` (canonical, Open Graph, Twitter 포함)
- 본문은 정적 HTML에 들어가야 합니다. 페이지 내용을 mount 후에만 렌더링하지 않습니다.
- `robots.txt`, `sitemap.xml`, `llms.txt`는 `packages/site/src/shared/lib`에서 만들고, `app/`에는 `force-static` 진입점만 둡니다.
- 공유 이미지(OG)는 외부 CDN에 올리고 `siteConfig.ogImage`에 URL을 넣습니다. Vercel에서 이미지를 생성하거나 서빙하지 않습니다(`opengraph-image.tsx` 금지).

## UI/UX 원칙

- **디자인 캔버스**의 규칙(사용자, 2026-10-09–10-11): **화면의 기준은 한 캔버스**([Toollyst Photo · 프로덕션](https://claude.ai/artifact/YGX9VctCHKqzJ9mxWQpT95))이고 **단위마다 페이지**(2026-10-19: 진입 · 샘플 · Recent · 편집(공통 · 사진 · 디자인 · 여러 사진) · AI · 설정 · 나가기 · 부품), 한 페이지 안에서 위부터 데스크탑 · 태블릿 · 모바일 줄입니다. **에디터는 하나이고 다루는 것으로 조립합니다**(사용자, 2026-10-19: 포토샵·일러스트레이터·라이트룸을 에디터로 나누지 않음, 진입에서 하려는 일을 고르면 같은 편집기가 그 일의 모습으로 열림). 편집 페이지는 다루는 것으로 나눕니다. 새 화면의 안은 그 페이지 맨 아래 "제안" 줄에 두고(데스크탑부터), 고르면 앱에 넣고 원래 보드를 바꾸며 안 고르면 지웁니다. 번호는 `NNN-D`·`NNN-T`·`NNN-M`이고 백의 자리는 그 화면이 생긴 흐름이라 페이지를 옮겨도 그대로입니다(100 홈, 200 AI 연결, 300 AI 작업, 400 편집, 500 샘플, 600 설정·피드백, 700 떠나기, 800 열기·다시 찾기). 앱에서 지운 것(룩, 샘플)의 보드는 그 페이지의 "레거시" 줄에 두고, 다른 화면이 다 되면 지웁니다(사용자, 2026-10-19). 같은 화면은 기기가 달라도 같은 NNN이고, 한 플랫폼에만 있는 화면은 이름 뒤에 "· Mac 앱"·"· 웹"을 붙입니다(200·300과 601 AI는 Mac 앱이라 T·M이 없음). 차수마다 줄을 두지 않습니다: 보드는 늘 지금 앱의 모습이고, 무엇을 언제 넣었는지는 [docs/releases.md](docs/releases.md)에 적습니다. 데스크탑은 앱에 있는 화면 그대로, 태블릿·모바일은 같은 화면을 손가락에 맞춘 구현의 기준입니다(바꾸는 것은 그 페이지의 메모: 손 도구·보기 막대 없음, 44 px, 모바일은 아래 시트·세로 버튼 등). **가안 캔버스는 없습니다**(2026-10-11 지움): 새 화면은 앱에 넣으면서 이 캔버스에 같은 번호 공간으로 더하고, 앱에 있는 화면을 바꾸면 그 보드를 그대로 고칩니다. 사용자가 짚지 않은 보드는 고치지 않습니다. 보드의 부품(`TopBar`·`Dock`·`MTopBar`·`MDock`·`MPop`·`HomePage` 등)을 고치면 그것을 쓰는 모든 기기의 보드가 같이 바뀝니다.
- 모바일 퍼스트로 만들고 모든 화면을 반응형으로 합니다. 라이트·다크 모두 지원하고 시스템 설정을 따릅니다(사용자, 2026-10-08; 웹의 사이트만 늘 라이트, 2026-10-26). 다크의 색은 `packages/editor/src/styles/editor.css`의 `.dark`가 shadcn 토큰을 디자인의 색으로 바꿔서 정하고, 라이트는 shadcn 토큰과 우리 토큰의 라이트 값입니다. 새 화면은 두 테마에서 모두 봅니다.
- 사진 입력은 드래그 앤 드롭, 붙여넣기(Ctrl/Cmd+V), 파일 선택을 모두 지원합니다.
- 모든 동작에 즉각적인 피드백을 줍니다. 처리 중에는 진행 상태나 스켈레톤을, 완료와 오류는 toast로 알립니다.
- 애니메이션은 부드럽고 절제되게 씁니다. `prefers-reduced-motion`을 존중합니다.
- **깜빡임이 없어야 합니다.** 그림이 바뀔 때 빈 화면이 한 프레임이라도 보이면 버그입니다.
  - 선택이 바뀔 때 캔버스를 `key`로 다시 마운트하지 않습니다. 선택마다 초기화할 상태는 렌더 중에 비교해 되돌립니다(`photo-canvas`의 `shownFor`).
  - 무대의 그림은 이중 버퍼입니다(`StageLayer`). 다른 파일이나 노드로 바뀌면 새 그림이 그려질 때까지 이전 그림을 밑에 둡니다. 크기 계산은 `useLayoutEffect`로 첫 페인트 전에 합니다.
  - 편집기의 무대는 저장 파일이 아니라 워커의 최신 프레임을 보여 줍니다. 드래그나 슬라이더를 따라가고, 인코딩을 기다리지 않습니다.
  - 계산 중 표시(Recalculating, Updating)는 400ms 넘게 걸릴 때만 보입니다(`useDelayed`). 테스트는 글자 대신 무대의 `aria-busy`를 기다립니다.
- 색상, 그림자, 간격, radius는 디자인 토큰만 씁니다. 하드코딩하지 않습니다. shadcn 토큰은 `globals.css`, 프로젝트 토큰(`brand`, `success`, `warning`, `checker`, `histogram-*`, 무엇이 드리우는지로 이름 지은 그림자 `shadow-panel`·`float`·`card`·`card-lifted`·`picture`·`split`: 다크 값도 같이)과 유틸리티는 `packages/editor/src/styles/editor`에 있습니다. 사이트(`packages/site/src/**/*.tsx`)에 rgb()·hsl()·hex 색을 쓰면 Biome이 막습니다(`packages/config/biome/site-colors.grit`).
- 스크롤바는 Tailwind 유틸리티(`scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent`)로 처리합니다.
- 설명 문구는 화면에 늘어놓지 않고 `HelpTip`(`?` 아이콘, `@photo/ui-fields`)으로 숨깁니다. 정말 중요한 것만 보여줍니다.
- **내용이 영역을 넘치지 않게 합니다.** 파일 이름처럼 길이를 예측할 수 없는 값은 항상 긴 값으로 확인합니다.
  - grid 목록은 `grid-cols-1`(`minmax(0, 1fr)`)을 쓰고, 텍스트의 flex/grid 부모에는 `min-w-0`을 줍니다.
  - **문구를 자르지 않습니다.** `truncate`, 말줄임, `line-clamp`를 쓰지 않습니다.
  - **한 줄짜리 라벨은 창이 좁아져도 두 줄로 꺾이지 않습니다.** 버튼, 탭, 행 이름(레이어, 스텝), 창 헤더, 폼 라벨, 짧은 요약이 여기에 해당합니다. `whitespace-nowrap`을 주고, 가장 좁은 레이아웃(사이드 열 최소 280px, 뷰포트 1024px)에서도 들어갈 자리를 만듭니다.
    - 자리가 모자라면 글자를 꺾지 말고 배치를 바꿉니다. 덜 중요한 요소를 컨테이너 쿼리로 숨기거나(좁은 레이어 스택은 썸네일만), 행 버튼을 아이콘만 남겨 줄이거나(레이어 행의 Hide·Remove), 열 수를 자리에 맞춥니다(`repeat(auto-fill, minmax(...))`). 열 수를 뷰포트(`sm:grid-cols-*`)로 정하지 않습니다. 캔버스는 뷰포트보다 좁을 수 있습니다.
  - 문장(설명, 안내, 본문, FAQ)과 사용자가 정한 이름(파일 이름, 레이어 이름)은 `[overflow-wrap:anywhere]`로 줄을 바꿉니다. 문장은 `<p>`에 넣어 라벨과 구분합니다.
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
pnpm check:loop # 개발 루프의 기록 검사 (docs/build/README.md)
pnpm verify     # lint → check → typecheck → test → build
pnpm --filter @photo/desktop bench  # 토큰 벤치마크: Claude Code(claude -p)가 desktop 앱에 붙어 대표 작업을 함. 사용량이 듦, 일반 테스트 아님 (docs/bench/README.md)
```

**바꾼 범위만, 끝에 전체**(사용자, 2026-10-19): 변경마다 영향받는 패키지의 시험(`turbo run test --affected`)과 그 화면·엔진의 E2E만 돌리고, 사이클·단계가 끝날 때 `pnpm verify`와 `pnpm test:e2e`(웹·desktop 하나씩)를 한 번 돌립니다([docs/repo-structure.md](docs/repo-structure.md) §4).

## 테스트

**기능 자체에 오류가 없어야 합니다.** 화면 동작을 바꾸면 E2E 테스트를 함께 추가하거나 고칩니다.

- E2E 테스트는 `apps/web/test-e2e/`에 있고, 정적 빌드(`out/`)를 띄워 Playwright로 데스크톱(1280 × 800), 모바일(`*.mobile.spec.ts`, Pixel 7), 태블릿(`*.tablet.spec.ts`, 820 × 1180 터치) 세 환경에서 실행합니다. 폰·태블릿의 편집기는 `editor.mobile.spec.ts`·`editor.tablet.spec.ts`.
- **E2E는 내놓는 것의 분리를 따릅니다**: 웹의 홈페이지(사이트: Mac 앱 페이지, 샘플, 언어, sitemap·llms.txt)는 내놓는 그대로의 빌드(`build:site`: 테스트 빌드가 아닌 `NEXT_PUBLIC_E2E=false`, 광고·분석 끔, `SITE_OUT=out-site`로 `out-site/`에, `build` 다음에 차례로)를 Playwright 프로젝트 `site`·`site-mobile`(`apps/web/test-e2e/site/`, 다음 포트)이 봅니다. 스튜디오의 홈(첫 페인트, Recent)은 desktop 앱의 것이라 `apps/desktop/test-e2e/first-paint.spec.ts`가 봅니다. 편집기와 엔진은 웹의 테스트 빌드(`out/`)에서 그대로 돕니다. 사이트만은 `pnpm test:e2e:site`.
- **엔진의 동작은 화면 없이 지킵니다**: `apps/web/test-e2e/engine/`은 에이전트가 되어(`callTool`, 도움 함수는 `engine/agent.ts`) 도구·레이어·파일·벡터·영역·리터치·굽기·PSD를 부르고 결과를 숫자와 픽셀로 봅니다. 화면 요소를 건드리지 않으므로 화면을 바꿔도 그대로입니다. 새 능력은 여기에 스펙을 더하고, 화면 스펙(홈, 편집기)은 그 화면이 하는 일만 봅니다. Playwright 프로젝트 `engine`이라 따로 돌립니다: `pnpm test:e2e:engine`, 화면만은 `pnpm test:e2e:screens`.
- 손으로 돌릴 때 포트(`E2E_PORT`)에 다른 작업 폴더의 서버가 있으면 시작하지 않고 까닭을 말합니다(`test-e2e/serves.ts`): 그대로 돌면 남의 빌드를 시험합니다.
- `apps/web/test-e2e/fixtures.ts`의 `test`를 씁니다. **콘솔 에러가 하나라도 나면 테스트가 실패**합니다. 브라우저의 "Leave site?"(beforeunload)는 사람처럼 받아들이고 `leavePrompts`에 남깁니다(Playwright에 맡기면 거절되고, 그 페이지는 파일 선택기를 받지 못함).
- 화면의 픽셀을 재는 시험은 `deviceScaleFactor`만으로 보지 않고 브라우저 자신의 배율을 함께 줍니다(`launchOptions: { args: ['--force-device-scale-factor=2'] }`, `refine-dense.spec.ts`): 배율만 흉내 낸 페이지는 자리를 CSS px에 맞춰 옮겨 그려 실제 화면과 다릅니다.
- 테스트용 이미지는 코드로 만듭니다(`photo()`, `heicPhoto()`, `jpegWithExif()`). 바이너리 파일을 커밋하지 않습니다.
- 테스트는 실제 CDN에 요청하지 않습니다. CDN에서 불러오는 코드는 `stubHeicDecoder`, `stubCutoutModel`처럼 대역으로 가로채 테스트합니다. 새로 CDN 코드를 쓰면 대역도 함께 만듭니다.
  - desktop E2E는 VS Code에서 돌릴 때 `ELECTRON_RUN_AS_NODE`를 지우고 샌드박스 밖에서 돌립니다.
- 사진 열기는 파일 선택, 드래그 앤 드롭, 붙여넣기를 모두 확인합니다(`openWithPicker`, `dragFiles`, `pasteFiles`). 드래그는 드롭, 이탈, 취소까지 확인합니다.
- 길이를 예측할 수 없는 값은 `LONG_NAME`처럼 아주 긴 값으로 확인하고, `expectNoHorizontalOverflow`로 넘침이 없는지 검사합니다(페이지 전체와, 창마다: `section[aria-label]`·`section[aria-labelledby]`·`main > section`; 일부러 띠 밖으로 넘치게 만든 장식, 흐르는 테이프·벽의 기울어진 줄은 `data-bleed`로 표시해 그것을 자르는 상자만 봄. 넘치는 띠는 페이지 루트가 아니라 자기 섹션이 자름: 자르지 않으면 브라우저가 벽 밖의 그림까지 가깝다고 보고 바로 불러옴).
- 새로고침 후 첫 화면이 최종 화면과 같아야 합니다. 깜빡임이나 레이아웃 튐도 버그로 봅니다.
- 가장 좁은 레이아웃에서 라벨이 두 줄로 꺾이면 실패합니다(`apps/web/test-e2e/single-line.spec.ts`). 문구가 잘리면 실패합니다(`expectNoCutText`). hover, 선택, 추가로 항목이 덜컹거려도 실패합니다(`apps/web/test-e2e/layout-shift.spec.ts`의 `measureLayout`/`layoutChanges`). 새 행이나 컨트롤을 만들면 이 테스트가 지나가는지 확인합니다.
- 버그를 고칠 때는 먼저 그 버그를 재현하는 테스트를 만들고, 고치기 전 코드에서 실패하는지 확인합니다.
- **사진 하나에 맞춘 코드를 쓰지 않습니다**(사용자, 2026-10-21): 샘플이나 시험 사진을 통과시키려고 엔진·`doc`·`check`에 그 사진에 맞춘 규칙·상수를 넣지 않습니다. `check`가 짚은 것이 틀려 보이면 에이전트가 그 자리를 확대해 보고 레이어로 고치거나 본 것을 말하고, 코드는 빠진 능력을 일반적으로 더할 때만 바꿉니다.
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
