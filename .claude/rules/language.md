---
paths:
  - 'packages/locale-ko/**'
  - 'packages/test-locale/**'
  - 'packages/editor*/src/**/*.tsx'
  - 'packages/site/src/**/*.tsx'
---

# 언어 (영어, 한국어)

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
