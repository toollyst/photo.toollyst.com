---
paths:
  - 'packages/site/**'
  - 'packages/distribution-web/**'
  - 'apps/web/app/**'
  - 'apps/web/src/**'
  - 'apps/web/*.ts'
---

# 웹: 사이트, 배포판, 광고, 분석, 검색

- **사이트**(웹의 전부: 홈 = Mac·Windows 앱의 랜딩 페이지(목적은 다운로드, 디자인 캔버스 930의 팝 스타일(사용자, 2026-10-26): 첫 화면은 "Just say it."과 레이어마다 스스로 쌓이는 샘플 커버(누르면 그 레이어), 기능 낱말 테이프, 샘플 세 섹션(사진: 전후 비교, 디자인: 단계 막대, 여러 사진: 맞춘 시트, 폰은 카드 묶음; 제목은 스티커까지 한 문장 키(`withPart(t('Just {say}'), 'say', …)`)), FAQ, 끝은 모든 샘플의 벽과 다운로드; 태블릿·폰은 좁힌 것이 아니라 섹션을 다시 배치; 화면 글은 Claude가 아니라 AI, Mac이 아니라 Mac·Windows(사용자, 2026-10-20); 모든 페이지가 같은 막대 `SiteHeader`(이름·Samples·What it does·Questions·다운로드(768 px 아래는 Samples만)), `SoftwareApplication`·FAQ JSON-LD), 샘플 목록 `/samples`(캔버스 940), 샘플 하나 `/samples/<id>`(캔버스 950: 단계마다 카드), not-found, 메타데이터·JSON-LD, robots·sitemap·llms.txt·manifest)는 `packages/site/src`(`@photo/site`)이고, 안은 FSD입니다. `next`를 import하지 않습니다: 링크는 에디터의 호스트(`@photo/editor/host`의 `Link`), 메타데이터는 일반 객체(`PageMetadata`)이고, 앱의 라우트가 Next의 `Metadata`·`MetadataRoute`에 넣어 컴파일러가 맞는지 봅니다. 페이지마다 진입점이 있고(`/home`, `/samples`, `/sample`, `/not-found`), React가 없는 데이터는 `/seo`입니다. 우리 이미지의 주소는 호스트의 `assetUrl(path)`(개발 중에는 assets 체크아웃, 아니면 `cdnConfig.assets`의 태그)입니다.
- **웹 배포판**(`packages/distribution-web`, `@photo/distribution-web`)은 웹에서 내놓는 것을 조립합니다: **웹은 사이트만 내놓습니다**(사용자, 2026-10-19: 웹 에디터는 지우고 나중에 되는 것만 추려 다시. 지금은 Mac 앱 설명과 샘플). `Workspace`는 배포 빌드에서 라우트의 페이지 그대로이고, **테스트 빌드(`NEXT_PUBLIC_E2E`)만 스튜디오**(`next.config.ts`의 `resolveAlias`가 `@photo/distribution-web/workspace`를 `studio-workspace`로 바꿔 `studio.tsx`를 바로 import: lazy면 미리 그린 홈이 숨은 경계에 있다가 첫 페인트 뒤에 나타나 깜빡이고 그 사이의 클릭을 잃음. 홈·비기너 패널과 Mac 앱 권유 히어로(`desktopAppPanel`)의 등록, 툴팁·토스트, `StudioShell`, 테스트 MCP 클라이언트)로 감싸서 엔진·화면 E2E가 웹에서 그대로 돕니다(다른 빌드에는 그 코드가 들어가지 않음). 그 밖에 플랫폼(`createWebPlatform()`), 광고(AdFit, 자리를 정할 때까지 등록하지 않음), 분석(GA), Provider(언어, 테마는 늘 라이트: 테스트 빌드만 시스템을 따름). 배포 빌드의 페이지는 `@photo/editor` 전체(barrel)를 import하지 않습니다(`/i18n`·`/host`·`/platform`만: 에디터가 번들에 들어감). 라우터를 모릅니다: 앱이 시작할 때 Next의 `Link`, `Image`, `Script`를 `startWebDistribution`으로 넘기고, 배포판이 에디터의 호스트와 플랫폼(`registerPlatform`)을 등록합니다.
- **웹에서 Mac 앱으로**: 웹의 홈(`/`, `/ko`)이 desktop 앱의 페이지입니다(예전 `/desktop`은 `vercel.json`의 redirect로 홈). 테스트 빌드의 스튜디오 홈 위 "Make it with AI in the Mac app"(`desktopAppPanel`)은 홈의 `#app`으로 갑니다. 다운로드 주소는 `siteConfig.desktopDownload.mac`이고 첫 릴리스 전에는 null이라 "Coming soon for Mac"(링크 없음)이 나옵니다. 릴리스는 공개 저장소 `toollyst/photo-desktop`(소스 저장소도 공개), `.dmg`는 고정 이름 `Toollyst-Photo.dmg`(universal). 코드에서 페이지를 옮길 때는 `useHostNavigate()`(웹은 Next 라우터, 열린 사진이 남음).
- **앱**(`apps/web`)은 조립만 합니다: 라우트(`app/`), 시작(`src/app/host.ts`: 루트 layout과 클라이언트 Provider가 함께 import해서 서버·클라이언트 모듈 그래프 둘 다에서 `startWebDistribution`을 부름), 폰트, 스타일 진입점(`src/app/styles/app.css`). 언어마다 루트 layout이 따로입니다(`app/(en)`, `app/ko`: `<html lang>`이 layout의 것이라서). 둘이 같이 쓰는 문서 틀은 `src/app/document.tsx`이고, 404는 문서 전체를 그리는 `app/global-not-found.tsx`입니다(`experimental.globalNotFound`). 아래 "언어" 참고.
- **라우트**: `app/(en)/(workspace)/`와 `app/ko/(workspace)/` — 각 `page.tsx`는 사이트의 페이지(홈 = Mac 앱 페이지)를 렌더링하고(샘플 페이지 `samples/[id]`는 스튜디오 밖, `generateStaticParams`), 공통 layout(`Workspace`)이 테스트 빌드에서만 그것을 스튜디오(`StudioShell`)의 홈 카드 아래에 둠. 한국어 쪽은 같은 페이지에 `'ko'`만 넘김. 아래 스튜디오 설명은 desktop 앱과 웹의 테스트 빌드의 것

## 사이트 글

- **사이트 글**: 팝 스타일의 토큰은 `packages/editor/src/styles/editor.css`의 `--pop-*`(라이트만: 사이트는 시스템이 다크여도 늘 라이트, 사용자 2026-10-26; 웹 배포판의 `WebProviders`가 next-themes `forcedTheme="light"`로 첫 페인트부터 `<html>`의 class와 color-scheme까지, 테스트 빌드의 스튜디오만 시스템을 따름; `bg-pop-*`·`text-pop-*`(색)·`border-pop-line`·`shadow-pop-xs…2xl`과 색 `pop-cast-tang` 등·`rounded-pop-*`·글자 크기 `text-(length:--pop-type-md)`; 섹션마다 창 하나(사용자, 2026-10-26: 태블릿부터, 폰은 내용 높이(한 열이라 어느 높이에서도 창보다 김); `--pop-screen`은 창 높이를 760 px(첫 화면의 글이 드는 가장 작은 창, 글 크기는 너비를 따름)과 1048 px 사이로 둔 것이고 둘째 섹션부터 `sm:min-h-(--pop-screen)`, 첫 화면은 머리 막대(`--pop-bar` 5.5rem, `SiteHeader`의 높이)를 뺀 `--pop-first-screen`이라 막대와 첫 화면이 창 하나; 내용은 가운데이고 높이가 바뀌는 것이 있는 섹션(질문의 `<details>`)은 `content-start`라 연 답 위의 것이 움직이지 않음; 그림은 `pop-fit-<n>`: 섹션의 나머지(여백, 위아래 글, 첫 화면은 막대도)에 n 눈금을 남기고 남은 높이를 그림의 `--ratio`로 너비로, 글 크기는 그대로; 큰 창에서는 틀(`--pop-wrap`: 머리 막대·섹션·푸터의 너비)이 1240 px에서 첫 화면 높이 × 1.74까지, 최대 1600 px로 넓어지고(1280 × 800은 1240 그대로) 글 칸은 각 grid 템플릿의 `calc(min(<1240 틀의 폭>, 100% − 간격) × 몫)`으로 1240 틀일 때의 너비를 넘지 않아 넓어지는 것은 그림 칸·카드 줄·벽뿐(그림 칸 안의 히어로 figcaption은 일부러 그림을 따라 넓어짐); 벽은 5120 px 창의 1048 px 섹션까지 기울어진 줄이 덮음(7° 기운 띠 = 너비 × sin 7° + 높이 × cos 7°라 여섯 줄, 줄마다 한 벌은 그 창의 1.25배까지 샘플을 되풀이; 읽는 이에게는 첫 줄의 첫 차례만); 글이 그 높이를 넘는 곳(짧은 창의 태블릿, 긴 제목·요청의 샘플)은 잘리지 않고 섹션이 늘어남); 크기와 그림자 색을 `text-pop-md`·`shadow-pop-tang`으로 쓰면 `cn()`이 색·두 번째 그림자로 읽어 지움), 임의 px 대신 Tailwind 눈금과 이 토큰이고(남는 임의 값은 글자를 따르는 em 값, grid의 열·영역 템플릿, 기운 각도, 변형(`group-has-[…]`·`aria-[…]`), `transition-[left]`·`transition-[width]`(진행 막대), 폰에서 그림을 창 높이에 맞추는 너비(`max-sm:w-[min(100%,calc(62svh*var(--ratio)))]`: 사진 비율이 그림마다 다름; 태블릿부터는 `pop-fit-*`), 푸터 이름의 글자 테두리(`[-webkit-text-stroke:2px_…]`, 폰 1.5px: Tailwind에 없는 속성)뿐; 비율은 `aspect-4/5`처럼 눈금) 공통 조각은 `shared/ui/pop.tsx`(`PopStyles`·`POP_BUTTON`·`Say`·`YouSaid`·`Eyebrow`·`CountBadge`·`Tape`): shadcn 파일은 고치지 않고 className으로 입힘(`Download`의 `className`). `packages/site/src/pages/home`(웹의 홈 = Mac 앱의 랜딩 페이지, 캔버스 930; 제목은 `data-page-text`라 문장처럼 줄을 바꿈; 섹션마다 grid 영역과 반응형 클래스로 폰·태블릿·컴퓨터의 배치가 다름), 첫 화면의 커버 `widgets/layer-picker`(요청 말풍선, 완성 그림이 먼저(`loading` eager·`fetchPriority` high, 문서 머리의 assets preconnect)이고 그것이 오고 화면에 보이면 1.8초마다 다음 레이어, 누르면 그 레이어에 멈춤, 움직임을 줄이면 누를 때만; 다음 그림이 그려질 때까지 보이던 그림을 둠: `shared/lib/picture-stack`의 `usePictureStack`, 샘플 페이지도 같음; 레이어 목록은 폰은 옆으로 미는 줄, 태블릿은 그림 여덟 칸, 1280 px 아래 컴퓨터는 그림 두 줄, 그 위는 이름이 한 줄에 드는 목록; 모든 레이어의 글을 한 칸에 겹쳐 높이가 바뀌지 않음), 샘플 섹션은 전후 비교 `widgets/before-after`·단계 막대 `widgets/step-scrubber`·폰의 카드 묶음 `widgets/sheet-hand`, 끝의 샘플 벽 `widgets/sample-wall`(모든 샘플의 완성 그림이 기울어진 줄로 천천히 흐르고 샘플 그림 위에 마우스가 있거나 그 링크에 키보드 포커스가 있을 때만 멈춤(가운데 노란 카드 위에서는 계속 흐름), 누르면 그 샘플; 읽는 이에게는 첫 줄의 한 번만, 나머지는 눈으로만; 그 위에 마지막 글과 다운로드), `pages/samples`(샘플 목록, 캔버스 940: `widgets/sample-gallery`, 크게 하나와 Replay·Surprise me(누를 때만 무작위라 정적 HTML과 같음), 종류 거르기(컴퓨터는 첫 화면, 태블릿·폰은 카드 위), 카드는 CSS columns의 목록 하나로 2·3·4열(읽는 이는 카드를 한 번씩), 크게 보이는 그림은 다음 그림이 그려질 때까지 남음), 샘플 카드(`entities/sample`의 `SampleCard`: 목록과 샘플 페이지의 끝이 같이 씀, 사진 비율 그대로, 종류의 색 그림자(`SAMPLE_KINDS`·`kindOf`)와 단계 수, 마우스를 올리면 그림자가 커지고 재생 표시), `pages/sample`(샘플 하나, 캔버스 950: 레몬 필드에 돌아가기·종류와 단계·제목·요청(`YouSaid`)·Play·완성 그림(자르지 않음, 창 높이에 맞춤)과 단계 수 배지, 쓴 도구와 레이어의 테이프(`toolsOf`: `add_layer`와 레이어 종류도 한 번씩, 기록 그대로, "…"를 채우지 않음; `Tape`은 낱말이 적으면 반쪽이 넓은 창보다 넓을 때까지 되풀이하고 같은 빠르기로 흐름), 단계(`widgets/sample-steps`), 그다음 샘플 다섯(컴퓨터는 다섯 칸, 태블릿·폰은 옆으로 미는 줄)과 "See all N"(샘플 수에서), 끝의 "Just say it."(`widgets/say-it-end`, 목록과 같음); 카드들의 기울기는 `shared/lib/tilt`의 `tiltOf` 하나; 다른 샘플로 가면 단계는 그 샘플의 완성 그림부터(라우트가 샘플마다 페이지를 새로 그리고 맨 위에서 시작함: `key`를 따로 두지 않음)), 샘플의 데이터 `entities/sample`(기록에서 만든 단계의 이름·말·도구, 한국어는 `locale-ko/src/site.ts`; 그림은 assets 저장소의 `photo/replays/<id>/NN.webp`; 앱에서 지운 기능이 기록에 있는 샘플은 `held`로 다시 기록할 때까지 페이지·카드·sitemap에서 빠짐), 단계 `widgets/sample-steps`(캔버스 950: 단계마다 카드(번호·이름·`AI · 도구`·말, 고른 것은 보라이고 기울기가 0°로 부드럽게, 확인은 민트: `isCheck` 하나가 `checksOf`와 같이 정함; 키로 고른 카드는 띠 밑에 숨지 않음: 창 안에 있어 브라우저가 스크롤하지 않아도 띠 아래로 꺼냄(`clearOfBand`, WCAG 2.4.11)), 옆에 머무는 그림(컴퓨터는 왼쪽에 붙음, 태블릿·폰은 위에 붙는 띠, 태블릿은 단계 이름도: 모든 단계의 이름·도구를 한 칸에 겹쳐 띠의 높이가 바뀌지 않음)과 이전·다음 단계(끝에서는 `aria-disabled`라 포커스가 그대로)와 진행 막대; 스크롤이 단계를 이끎(사용자, 2026-10-26; `model/step-line.ts`의 `useStepLine`: 띠가 남긴 창의 가운데 선(컴퓨터는 창의 가운데)에 걸린 카드가 지금 단계, 목록 앞과 뒤는 완성 그림; 1 px 선의 IntersectionObserver로 목록과 카드를 지켜봐 스크롤마다 레이아웃을 읽지 않음), 카드·이전·다음 단계는 그 카드를 선으로 부드럽게 스크롤하고(움직임 줄이기는 바로) 가는 동안 선은 단계를 바꾸지 않아 건너는 단계가 튀지 않음(사람이 스크롤·누르면 바로 넘겨받음; 스크롤이 끝나지 않아도 1.2초가 지나 창이 멈추면 놓음); 마지막 카드 뒤에는 그 카드도 다른 카드처럼 선을 끝까지 건너는 동안 그림의 띠가 붙어 있게 빈 자리(사용자, 2026-10-27; `model/end-room.ts`의 `useEndRoom`: 카드 끝이 선에 있을 때 띠의 끝(컴퓨터)이나 창 끝까지에서 카드 밑에 이미 있는 것을 뺀 높이; 창 높이는 폰의 막대가 보일 때의 `svh`(`shownHeight`)라 스크롤로 막대가 접혀도 바뀌지 않고, 선도 같은 높이로 재서 마지막 카드 끝이 선에 맞음); 완성 그림에서 시작, Play(`PlaySteps`: `#steps`로 가는 링크라 스크립트 없이도 됨, 스크립트가 있으면 점프 대신 스스로 스크롤)는 첫 카드부터 그림이 온 뒤 2.4초마다 다음 카드로 스크롤, 사람이 스크롤하거나 누르거나 탭이 숨으면 멈춤, 움직임을 줄이면 첫 단계로만, Play를 누르면 포커스가 단계의 제목으로(새 탭으로 여는 ⌘·Ctrl 누름은 링크 그대로); 다음 그림이 그려질 때까지 보이던 그림(`usePictureStack`), 읽는 이에게는 누른 단계와 스크롤이 멈춘 단계만 한 번씩 말함(스크롤 도중과 Play가 스스로 넘기는 동안은 말하지 않고, Play의 첫 단계와 멈춘 단계만); 카드 아래 사진 출처 한 줄(`entities/sample`의 `SampleCredit`: 작가·출처·라이선스 링크, 한 사람의 사진이 여럿이면 사진마다 번호 링크(`creditsOf`), 모음의 사진은 "모음, 부서", CC BY-SA는 바꾼 것도이고 그 샘플의 공유 그림(OG)은 그림만 따로 나가 출처가 따라가지 않으므로 사이트의 것(`sharesAlike`; 벽·카드·More의 썸네일은 출처가 있는 그 샘플의 페이지로 이어지므로 그대로); 데이터는 샘플마다 `credit`, assets의 CREDITS.md와 같게, 빈 캔버스는 `'no photo'`); 모든 단계의 글이 정적 HTML에 있음)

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

## Vercel의 에셋과 정적 빌드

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
