# AGENTS.md

photo.toollyst.com 에서 작업하는 모든 에이전트가 반드시 지켜야 하는 규칙입니다.

## 대전제: Vercel 무료(Hobby) 플랜 배포

모든 변경은 아래 세 가지를 만족해야 합니다.

1. **항상 최적화한다.**
   - 라우트는 정적 렌더링(`○ Static`)이 기본입니다. 변경 후 `pnpm build` 출력에서 라우트가 `ƒ (Dynamic)`로 바뀌었다면 그럴 만한 이유가 있어야 합니다.
   - 번들, 폰트, 네트워크 요청을 최소화합니다. 무거운 라이브러리는 동적 import하거나 더 가벼운 대안을 먼저 검토합니다.
2. **Edge Function(서버 함수 포함)은 최소한으로만 쓴다.**
   - `middleware.ts` / `proxy.ts`, `export const runtime = 'edge'`를 추가하지 않습니다.
   - Route Handler, Server Action, 동적 렌더링(`cookies()`, `headers()`, `no-store` fetch 등)은 다른 방법이 없을 때만 씁니다. 가능하면 클라이언트에서 처리합니다.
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
