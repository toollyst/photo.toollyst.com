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

### 새 도구 추가하기

도구는 계속 늘어납니다. 한 도구 안에 코드를 몰아넣지 말고, **다른 도구에서도 다시 쓸 수 있게 처음부터 레이어별로 나눕니다.**

| 무엇 | 어디에 | 예 |
| --- | --- | --- |
| 라우트 | `app/<tool>/page.tsx` | `src/pages/<tool>`을 re-export하고 `metadata`만 정의 |
| 화면 조합 | `src/pages/<tool>/` | 위젯과 피처를 배치만 하고, 로직은 두지 않음 |
| 여러 도구가 함께 쓰는 큰 UI 블록 | `src/widgets/` | 사진 드롭존+미리보기, 도구 레이아웃, 광고 슬롯 |
| 사용자 행동 단위 기능 | `src/features/` | 사진 불러오기, 크롭, 리사이즈, 포맷 변환, 다운로드 |
| 사진 도메인 모델 | `src/entities/` | 사진 타입, 메타데이터(EXIF), 미리보기 |
| 순수 유틸과 공용 UI | `src/shared/` | 이미지 처리 함수(`lib/image`), 파일 유틸, shadcn |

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
- 광고 슬롯은 위젯 하나로 만들어 모든 도구에서 같은 방식으로 씁니다.

## UI/UX 원칙

- 모바일 퍼스트로 만들고 모든 화면을 반응형으로 합니다. 라이트/다크 모드를 모두 지원합니다.
- 사진 입력은 드래그 앤 드롭, 붙여넣기(Ctrl/Cmd+V), 파일 선택을 모두 지원합니다.
- 모든 동작에 즉각적인 피드백을 줍니다. 처리 중에는 진행 상태나 스켈레톤을, 완료와 오류는 toast로 알립니다.
- 애니메이션은 부드럽고 절제되게 씁니다. `prefers-reduced-motion`을 존중합니다.
- 색상, 간격, radius는 디자인 토큰(`globals.css`의 CSS 변수와 Tailwind 테마)만 씁니다. 하드코딩하지 않습니다.
- 접근성을 지킵니다. 키보드로 조작할 수 있어야 하고, 포커스가 보여야 하고, 대체 텍스트와 레이블이 있어야 합니다.

## shadcn/ui

- 컴포넌트 위치는 `src/shared/ui/shadcn/`입니다. 설정은 `components.json`에 있습니다.
- 추가나 업데이트는 **shadcn CLI**(`pnpm dlx shadcn@latest add ...`)로만 합니다. 생성된 파일을 손으로 고쳐 버전을 맞추지 않습니다.
- 이 경로는 Biome 린트와 import 정렬에서 제외되어 있고, 포맷만 적용됩니다.

## 기술 스택과 명령어

- 스택: Next.js 16 (App Router, React Compiler), React 19, Tailwind CSS 4, TypeScript 7, pnpm 11
- 린트와 포맷은 **Biome**만 씁니다. ESLint와 Prettier는 쓰지 않습니다.

```bash
pnpm dev       # 개발 서버
pnpm build     # 프로덕션 빌드 (타입 체크 포함)
pnpm lint      # biome check
pnpm format    # biome check --write
```

작업을 마치기 전에 `pnpm lint`와 `pnpm build`가 통과하는지 확인합니다.

## 커밋

- Conventional Commits 형식을 따릅니다(`feat`, `fix`, `refactor`, `chore`, `style`, `perf`, ...). 메시지는 영어로 씁니다.
- 논리 단위로 쪼개 커밋합니다. 의존성 업그레이드, 설정 변경, 포맷팅, 기능 변경을 한 커밋에 섞지 않습니다.
