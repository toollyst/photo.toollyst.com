---
paths:
  - 'packages/ui/**'
  - 'packages/ui-fields/**'
  - 'packages/ui-scene/**'
  - 'packages/editor*/src/**/*.tsx'
  - 'packages/site/src/**/*.tsx'
---

# UI/UX와 shadcn/ui

- **디자인 캔버스**의 규칙(사용자, 2026-10-09–10-11): **화면의 기준은 한 캔버스**([Toollyst Photo · 프로덕션](https://claude.ai/artifact/YGX9VctCHKqzJ9mxWQpT95))이고 **단위마다 페이지**(2026-10-19: 진입 · 샘플 · Recent · 편집(공통 · 사진 · 디자인 · 여러 사진) · AI · 설정 · 나가기 · 부품), 한 페이지 안에서 위부터 데스크탑 · 태블릿 · 모바일 줄입니다. **에디터는 하나이고 다루는 것으로 조립합니다**(사용자, 2026-10-19: 포토샵·일러스트레이터·라이트룸을 에디터로 나누지 않음, 진입에서 하려는 일을 고르면 같은 편집기가 그 일의 모습으로 열림). 편집 페이지는 다루는 것으로 나눕니다. 새 화면의 안은 그 페이지 맨 아래 "제안" 줄에 두고(데스크탑부터), 고르면 앱에 넣고 원래 보드를 바꾸며 안 고르면 지웁니다. 번호는 `NNN-D`·`NNN-T`·`NNN-M`이고 백의 자리는 그 화면이 생긴 흐름이라 페이지를 옮겨도 그대로입니다(100 홈, 200 AI 연결, 300 AI 작업, 400 편집, 500 샘플, 600 설정·피드백, 700 떠나기, 800 열기·다시 찾기). 앱에서 지운 것(룩, 샘플)의 보드는 그 페이지의 "레거시" 줄에 두고, 다른 화면이 다 되면 지웁니다(사용자, 2026-10-19). 같은 화면은 기기가 달라도 같은 NNN이고, 한 플랫폼에만 있는 화면은 이름 뒤에 "· Mac 앱"·"· 웹"을 붙입니다(200·300과 601 AI는 Mac 앱이라 T·M이 없음). 차수마다 줄을 두지 않습니다: 보드는 늘 지금 앱의 모습이고, 무엇을 언제 넣었는지는 [docs/releases.md](../../docs/releases.md)에 적습니다. 데스크탑은 앱에 있는 화면 그대로, 태블릿·모바일은 같은 화면을 손가락에 맞춘 구현의 기준입니다(바꾸는 것은 그 페이지의 메모: 손 도구·보기 막대 없음, 44 px, 모바일은 아래 시트·세로 버튼 등). **가안 캔버스는 없습니다**(2026-10-11 지움): 새 화면은 앱에 넣으면서 이 캔버스에 같은 번호 공간으로 더하고, 앱에 있는 화면을 바꾸면 그 보드를 그대로 고칩니다. 사용자가 짚지 않은 보드는 고치지 않습니다. 보드의 부품(`TopBar`·`Dock`·`MTopBar`·`MDock`·`MPop`·`HomePage` 등)을 고치면 그것을 쓰는 모든 기기의 보드가 같이 바뀝니다.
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

- `@photo/ui-fields`는 `@photo/ui`만 import합니다. 사진, 호스트, 에디터 상태, 엔진을 모릅니다(엔진의 속성 스키마에 묶인 컨트롤은 에디터의 `features/step-form`).
