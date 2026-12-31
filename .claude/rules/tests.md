---
paths:
  - '**/test/**'
  - '**/test-e2e/**'
  - 'apps/web/playwright.config.ts'
  - 'packages/config/**'
---

# 테스트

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
- 가장 좁은 레이아웃에서 라벨이 두 줄로 꺾이면 실패합니다(`apps/web/test-e2e/screens/single-line.spec.ts`). 문구가 잘리면 실패합니다(`expectNoCutText`). hover, 선택, 추가로 항목이 덜컹거려도 실패합니다(`apps/web/test-e2e/screens/layout-shift.spec.ts`의 `measureLayout`/`layoutChanges`). 새 행이나 컨트롤을 만들면 이 테스트가 지나가는지 확인합니다.
- 버그를 고칠 때는 먼저 그 버그를 재현하는 테스트를 만들고, 고치기 전 코드에서 실패하는지 확인합니다.
- **사진 하나에 맞춘 코드를 쓰지 않습니다**(사용자, 2026-10-21): 샘플이나 시험 사진을 통과시키려고 엔진·`doc`·`check`에 그 사진에 맞춘 규칙·상수를 넣지 않습니다. `check`가 짚은 것이 틀려 보이면 에이전트가 그 자리를 확대해 보고 레이어로 고치거나 본 것을 말하고, 코드는 빠진 능력을 일반적으로 더할 때만 바꿉니다.
- 불안정한 테스트를 막기 위해 새 테스트는 `pnpm exec playwright test --repeat-each=3`으로 반복 실행해 봅니다.
