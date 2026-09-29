# AGENTS.md

photo.toollyst.com 에서 작업하는 모든 에이전트가 반드시 지켜야 하는 규칙입니다.

## 프로젝트 개요

- **사진 관련 도구(기능)를 모아서 제공하는 서비스입니다.** 도구는 매일, 매주, 또는 수시로 하나씩 추가됩니다.
- **로그인과 결제는 없습니다.** 수익원은 광고뿐입니다.
- **서버가 없습니다.** 사진 처리는 브라우저에서 합니다(Canvas, OffscreenCanvas, Web Worker, WASM 등). 사용자의 사진을 서버로 업로드하지 않습니다.
- **UI/UX는 최고 수준이어야 합니다.** 아래 UI/UX 원칙을 따릅니다.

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
     - font-family는 `src/app/styles/globals.css`의 `@theme inline`에 정의합니다.
     - 폰트를 추가할 때는 같은 URL에 family를 추가하고, 필요한 weight만 요청합니다.

## 아키텍처: FSD (Feature-Sliced Design)

```text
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

- 레이어 의존 방향은 `app → pages → widgets → features → entities → shared`입니다. 위 레이어만 아래 레이어를 import할 수 있습니다.
- 같은 레이어의 슬라이스끼리는 서로 import하지 않습니다.
- 슬라이스는 `index.ts`(Public API)로만 외부에 노출합니다. 내부 파일을 직접 import하지 않습니다.
- 경로 alias는 `@/src/...`를 씁니다.
- **루트 `pages/`에는 절대로 코드를 넣지 않습니다.** FSD의 pages 레이어는 `src/pages/`입니다.

### 워크스페이스 구조

| 무엇 | 어디에 |
| --- | --- |
| 라우트 | `app/(workspace)/` — 공통 layout이 워크스페이스 셸을 그리고, 각 `page.tsx`는 Start 탭에 보일 내용(SEO용 글)만 렌더링 |
| 셸 조합 | `src/pages/workspace` (창 배치, 전역 단축키, 기록 동기화 시작) |
| Start 탭 내용 | `src/pages/home` (도구 페이지도 같은 방식으로 `src/pages/tool-<slug>`) |
| 창 | `src/widgets/` — `photos-panel`, `steps-panel`, `photo-canvas`, `editor-tabs`, `tools-panel`, `settings-panel`, `status-bar`, `app-header`, `mobile-nav`, `command-palette` |
| 사진과 파이프라인 | `src/entities/photo` — 단계 레시피, 재계산 엔진, Undo/Redo (zustand) |
| 도구 계약과 레지스트리 | `src/entities/tool` — `defineTool`, `registerTools`, `getTool` |
| 공통 동작 | `src/features/` — `open-photo`, `edit-steps`, `undo-redo`, `compare-view`, `download-image`, `workspace-layout`, `photo-history`(OPFS), `command-palette`, `theme-toggle` |

- 상태는 zustand 스토어로 관리하고, 각 슬라이스의 `model/`에 둡니다.
- 정적 HTML과 첫 렌더가 달라지지 않도록, 브라우저에서만 알 수 있는 값(localStorage, OPFS, 테마)은 mount 후에 반영합니다.

### 새 도구 추가하기

도구는 **순수한 단계**입니다. "입력 이미지 + 설정값 → 출력 이미지"만 구현하면 순서 변경, 재계산, 끄기, Undo/Redo, 기록 저장은 파이프라인이 처리합니다.

1. `src/features/tool-<slug>/`에 `defineTool({...})`로 도구를 만듭니다.
   - `run({ input, params, getPhotoOutput })` → `{ canvas }` 또는 `{ blob, width, height }`를 반환합니다. 포맷을 지정하지 않으면 입력 포맷을 유지합니다.
   - `Settings` 컴포넌트는 `params`와 `onChange`만 받습니다. 바뀐 값은 바로 반영되고 Undo 한 번으로 묶입니다.
   - `summarize(params)`는 Steps 목록에 보일 짧은 요약입니다.
   - 다른 사진을 읽는 도구는 `dependencies(params)`로 그 사진 id를 알려줘야 그 사진이 바뀔 때 다시 계산됩니다.
2. `src/app/tools/index.ts` 목록에 추가합니다. 등록은 앱 시작 시 한 번 일어납니다.
3. 도구 페이지가 필요하면 `app/(workspace)/tools/<slug>/page.tsx`와 `src/pages/tool-<slug>`를 만듭니다.

- 새 도구를 만들기 전에 `features`, `entities`, `shared`에 이미 있는 것부터 찾아서 재사용합니다.
- 도구 전용 코드라도 다른 도구에서 쓸 가능성이 있으면 하위 레이어로 내립니다.
- 무거운 연산은 Web Worker에서 처리해 메인 스레드를 막지 않습니다.
- 무거운 라이브러리(WASM 등)는 쓰는 도구에서만 dynamic import합니다.
- 도구 페이지는 정적(`○`)으로 빌드되어야 합니다.

## 광고

광고가 유일한 수익원입니다. 그렇다고 도구 사용성과 성능을 해치면 안 됩니다.

- 광고 스크립트는 `next/script`로 늦게 로드합니다(`lazyOnload` 등). LCP와 첫 상호작용을 막지 않게 합니다.
- 광고 영역은 크기를 미리 잡아 둡니다. 레이아웃 이동(CLS)이 생기면 안 됩니다.
- 광고가 핵심 동작을 가리거나 방해하면 안 됩니다. 업로드, 결과 미리보기, 다운로드 버튼이 여기에 해당합니다.
- 광고 슬롯은 `src/shared/ui/ad-slot`의 `AdSlot` 하나로 통일합니다. 위치는 캔버스 아래(`canvas`)와 Start/도구 페이지 본문(`content`) 두 곳입니다.
- 광고 네트워크를 붙이기 전까지 프로덕션에서는 슬롯을 렌더링하지 않고, 개발 모드에서만 자리 표시를 보여줍니다(`src/shared/config/ads.ts`).

## UI/UX 원칙

- 모바일 퍼스트로 만들고 모든 화면을 반응형으로 합니다. 라이트/다크 모드를 모두 지원합니다.
- 사진 입력은 드래그 앤 드롭, 붙여넣기(Ctrl/Cmd+V), 파일 선택을 모두 지원합니다.
- 모든 동작에 즉각적인 피드백을 줍니다. 처리 중에는 진행 상태나 스켈레톤을, 완료와 오류는 toast로 알립니다.
- 애니메이션은 부드럽고 절제되게 씁니다. `prefers-reduced-motion`을 존중합니다.
- 색상, 간격, radius는 디자인 토큰만 씁니다. 하드코딩하지 않습니다. shadcn 토큰은 `globals.css`, 프로젝트 토큰(`brand`, `success`, `warning`, `checker`)과 유틸리티는 `src/app/styles/app.css`에 있습니다.
- 스크롤바는 Tailwind 유틸리티(`scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent`)로 처리합니다.
- 설명 문구는 화면에 늘어놓지 않고 `HelpTip`(`?` 아이콘)으로 숨깁니다. 정말 중요한 것만 보여줍니다.
- **내용이 영역을 넘치지 않게 합니다.** 파일 이름처럼 길이를 예측할 수 없는 값은 항상 긴 값으로 확인합니다.
  - grid 목록은 `grid-cols-1`(`minmax(0, 1fr)`)을 쓰고, 줄일 텍스트의 flex/grid 부모에는 `min-w-0`을 줍니다.
  - 목록과 헤더의 긴 텍스트는 `truncate`로 줄이고, 라벨처럼 줄면 안 되는 쪽은 `shrink-0`을 줍니다.
  - 알림(toast)이나 확인창처럼 줄일 수 없는 곳에는 `shortenMiddle()`로 가운데를 생략한 이름을 씁니다.
- 비슷한 아이콘 버튼은 `ButtonGroup`으로 묶고, 아이콘만으로 충분한 버튼은 글자 없이 `IconButton`(툴팁 포함)을 씁니다.
- 접근성을 지킵니다. 키보드로 조작할 수 있어야 하고, 포커스가 보여야 하고, 대체 텍스트와 레이블이 있어야 합니다.

## shadcn/ui

- 컴포넌트 위치는 `src/shared/ui/shadcn/`입니다. 설정은 `components.json`에 있습니다.
- 추가나 업데이트는 **shadcn CLI**(`pnpm dlx shadcn@latest add ...`)로만 합니다. 생성된 파일을 손으로 고쳐 버전을 맞추지 않습니다.
- 이 경로는 Biome 린트와 import 정렬에서 제외되어 있고, 포맷만 적용됩니다.
- **shadcn 파일(`src/shared/ui/shadcn/*`, `globals.css`)은 직접 수정하지 않습니다.** className, `render` prop, 래퍼 컴포넌트(`src/shared/ui/*`)로 주입해서 씁니다.
- `components.json`이 `"rsc": false`라 일부 컴포넌트에 `'use client'`가 없습니다. 서버 컴포넌트에서 직접 쓰지 말고 클라이언트 컴포넌트 안에서 씁니다.

## 기술 스택과 명령어

- 스택: Next.js 16 (App Router, React Compiler), React 19, Tailwind CSS 4, TypeScript 7, pnpm 11
- 린트와 포맷은 **Biome**만 씁니다. ESLint와 Prettier는 쓰지 않습니다.

```bash
pnpm dev       # 개발 서버
pnpm build     # 프로덕션 빌드 (타입 체크 포함)
pnpm lint      # biome check
pnpm format    # biome check --write
pnpm test:e2e  # 빌드 후 Playwright E2E 테스트 (e2e/)
```

작업을 마치기 전에 `pnpm lint`, `pnpm build`, `pnpm test:e2e`가 모두 통과하는지 확인합니다.

## 테스트

**기능 자체에 오류가 없어야 합니다.** 화면 동작을 바꾸면 E2E 테스트를 함께 추가하거나 고칩니다.

- E2E 테스트는 `e2e/`에 있고, 정적 빌드(`out/`)를 띄워 Playwright로 데스크톱과 모바일 두 환경에서 실행합니다.
- `e2e/fixtures.ts`의 `test`를 씁니다. **콘솔 에러가 하나라도 나면 테스트가 실패**합니다.
- 테스트용 이미지는 코드로 만듭니다(`photo()`). 바이너리 파일을 커밋하지 않습니다.
- 사진 열기는 파일 선택, 드래그 앤 드롭, 붙여넣기를 모두 확인합니다(`openWithPicker`, `dragFiles`, `pasteFiles`). 드래그는 드롭, 이탈, 취소까지 확인합니다.
- 길이를 예측할 수 없는 값은 `LONG_NAME`처럼 아주 긴 값으로 확인하고, `expectNoHorizontalOverflow`로 넘침이 없는지 검사합니다.
- 새로고침 후 첫 화면이 최종 화면과 같아야 합니다. 깜빡임이나 레이아웃 튐도 버그로 봅니다.
- 버그를 고칠 때는 먼저 그 버그를 재현하는 테스트를 만들고, 고치기 전 코드에서 실패하는지 확인합니다.
- 불안정한 테스트를 막기 위해 새 테스트는 `pnpm exec playwright test --repeat-each=3`으로 반복 실행해 봅니다.

## 커밋

- Conventional Commits 형식을 따릅니다(`feat`, `fix`, `refactor`, `chore`, `style`, `perf`, ...). 메시지는 영어로 씁니다.
- 논리 단위로 쪼개 커밋합니다. 의존성 업그레이드, 설정 변경, 포맷팅, 기능 변경을 한 커밋에 섞지 않습니다.
