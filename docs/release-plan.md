# 1차·2차 계획 (2026-10-08)

> **2026-10-19에 지운 것**(사용자): 툴 카탈로그, 룩(11c), 레시피(Marketplace Ready·Low-Light Rescue 같은 것), 준비된 레이어, 도구 페이지(`/tools/<slug>`), 샘플 패널(`editor-samples`), 규격 레이어(`id_photo`). 웹은 이제 사이트만 내놓습니다(Mac·Windows 앱 페이지와 샘플 리플레이). 아래에서 이것들을 말하는 줄은 그때의 계획과 기록이고, 지금 있는 것은 AGENTS.md를 봅니다.

1차는 디자인 캔버스 [Toollyst Photo · 프로덕션](https://claude.ai/artifact/YGX9VctCHKqzJ9mxWQpT95)에서 정한 화면만으로 끝냅니다. 그 밖의 것은 모두 2차입니다. **1차의 화면은 만들었고**(무엇을 언제 넣었는지는 [releases.md](releases.md)), 이 문서의 화면 번호(01–21)는 그때의 보드 번호입니다. 지금의 캔버스는 단위마다 페이지(안에 데스크탑·태블릿·모바일 줄)와 `NNN-D`·`NNN-T`·`NNN-M` 번호이고(AGENTS.md "UI/UX 원칙"), 가안 구역은 2026-10-11에 지웠습니다. 화면은 데스크탑과 웹이 따로 조립합니다. 화면 패키지는 둘이 같이 쓰고, 다른 점은 각 배포판(`distribution-*`)이 자리(slot)에 넣고, 앱(`apps/*`)은 조립만 합니다.

## 0. 정한 것

- **1차 범위 = 캔버스의 "🧪 가안" 구역 위 전부**(사용자, 2026-10-08):
  - 1줄 처음 켤 때(01 홈, 01b 내린 홈, 02 빈 캔버스, 03 AI로 시작, 04 Claude Desktop 찾기·실패, 05 고치는 방식, 06 기다림)
  - 2줄 AI가 일할 때(07 첫 인사, 07b 사진 없이 시작, 08 작업 중, 09 제안 확인, 10 독으로 돌아옴)
  - 3줄 비기너 편집(11 쉬는 상태, 11b 더하기, 11c 룩, 11d 레이어, 12·12b 글자, 13 도형, 14 사진, 15 내보내기)
  - 4줄 상태와 예외(16 Claude가 닫힘, 17 연결 설정)
  - 5줄 샘플(18 처음 켤 때의 홈, 19 AI 샘플, 20 다시 보기, 21 손으로 만든 샘플)
  - 공통 부품(상단 바, 독, AI 구, 독의 네 상태, 레이어 줄)
- **웹도 비기너 편집기를 씁니다**(사용자, 2026-10-08). Quick과 Pro 창은 1차에서 내렸고, 쓰지 않게 된 패키지는 지웠습니다(사용자, 2026-10-08: "필요 없는 프로젝트는 지워도 됨"). 새 화면이 쓸 로직은 지우기 전에 에디터로 옮겼습니다.
- **화면은 shadcn 위에 만듭니다**(사용자, 2026-10-08). 없는 것만 직접 만들고(점 구, 물결, 무대), 다크 모양은 shadcn 토큰을 바꿔서(`editor.css`의 `.dark`).
- **만드는 순서: 부품 → 조립**(사용자, 2026-10-08). 중간에 멈출 수 있으므로 각 패키지의 부품을 따로 만들어 커밋하고, 배포판에 등록하는 조립은 마지막에 합니다. 
- 화면 원칙(넘침 없음, 한 줄 라벨, 깜빡임 없음, 덜컹임 없음)과 구조 원칙(SOLID, 등록부, 순수 편집)은 AGENTS.md 그대로입니다. 비기너의 모든 동작은 에이전트와 다음 화면이 쓸 것과 같은 `doc` 편집을 부릅니다. 비기너만의 로직을 만들지 않습니다.
- **3차는 따로**(사용자, 2026-10-08): 포토샵·일러스트레이터 기능 더하기, 툴 재배분(룩·캔버스·내보내기 프리셋), LLM 최적화는 3차이고 지금은 계획만 있습니다. 차수마다 넣는 것과 날짜는 [releases.md](releases.md), 기능의 순서는 [roadmap.md](roadmap.md). 1·2차는 지금의 툴 카탈로그와 엔진 능력을 그대로 씁니다.

## 1. 화면과 어디에 나오나

| 화면 | 웹 | desktop | 패키지 |
| --- | --- | --- | --- |
| 홈 01·01b·18 (구, 두 길, Recent·Samples 폭포수) | "Start with AI" 대신 Mac 앱 권유, 아래에 SEO 글 | 그대로 | `editor-home` |
| 02 빈 캔버스 | 같음 | 같음 | `editor-home` |
| 03–06 AI 연결 | 없음 | 있음 | `editor-ai` |
| 07–10, 07b AI 오버레이 | 없음 | 있음 | `editor-ai` + `ui-scene` |
| 11–15 비기너 편집 | 같음(독의 AI 구 없음) | 같음 | `editor-beginner` |
| 16 닫힘, 17 연결 설정 | 없음 | 있음 | `editor-ai` |
| 19–21 샘플 | 같음("Make one with my photo"는 Mac 앱 권유) | 같음 | `editor-samples`, `ui-scene` |

## 2. 구조: 조합

### 새 셸

`packages/editor/src/pages/studio`의 `StudioShell`(새 것). 화면 둘(홈, 편집기)을 상태로 오갑니다: 열린 사진이 없으면 홈, 있으면 편집기(지금처럼 한 페이지, 주소는 그대로). 셸은 화면을 import하지 않고, 패널 레지스트리(`definePanel`, `registerPanels`)의 자리에 등록된 것을 그립니다. 주소는 그 뒤 경로로 바뀌었습니다(AGENTS.md "주소와 뒤로 가기").

| 자리(Place) | 무엇 | desktop | 웹 |
| --- | --- | --- | --- |
| `home` | 홈 화면 | `editor-home` | `editor-home` |
| `home-hero` | 홈 위쪽(구와 두 길) | AI 구 + Start with AI (`editor-ai`) | Mac 앱 권유(`distribution-web`의 `desktopAppPanel`) |
| `editor` | 편집기 화면 | `editor-beginner` | `editor-beginner` |
| `dock-end` | 독 오른쪽 끝 | AI 구와 상태 패널(`editor-ai`) | 없음 |
| `overlay` | 편집기 위 전체를 덮는 층 | AI 오버레이, 다시 보기 | 다시 보기 |

홈 아래의 SEO 글은 자리가 아니라 `home`의 `content`(라우트의 글)입니다. 광고 자리(`ad`)는 자리를 정할 때 더합니다(§5).

### 새 패키지

- `editor-home`(웹·desktop): 홈 틀과 자리, Recent 폭포수(`@tanstack/react-virtual` `lanes`, 4열, 썸네일 비율로 높이를 미리 앎), 글이 사라지고 카드가 올라오는 것은 CSS scroll-driven animation, Recent | Samples 탭, 빈 캔버스 대화상자(`features/open-photo`의 New canvas 로직을 그대로, 화면만 새로).
- `editor-beginner`(웹·desktop): 상단 바(가운데 파일 이름, 저장 상태, Export), 무대(`ImageStage`, `canvas-handles`, `CanvasPicker` 재사용), 레이어 줄(접힘·펼침, 우클릭 메뉴), 독(Select·Add·Text·Looks·Adjust·Crop, Undo·Redo, `dock-end` 자리), 더하기·룩·내보내기 시트, **고른 것 옆 막대의 등록부**(`defineLayerBar({ when, Bar })`: 글자·도형·사진·판·툴 레이어; 없으면 툴의 `knobs`를 그리는 기본 막대), All settings(에디터의 `step-form`을 고른 것 옆에 뜨는 패널에; 2026-10-19 서랍에서 바꿈).
- `ui-scene`(웹·desktop, 그림만): 점 구(얼린 프로토타입 Dots v8를 옮김), 점 물결(22 px 격자, 말 둘레만 11 px·색), 오버레이 틀(요청 한 줄, AI의 말, 단계 목록). 에이전트 코드를 import하지 않으므로 웹 번들에 Director가 들어가지 않습니다.
- `editor-ai`(desktop만, 원래 계획의 `editor-agents`: 패널 패키지는 서로 import하지 않으므로 에이전트 화면은 Director 연결이 있는 이 패키지에 둠): 03–06 연결 흐름, 독의 AI 구와 네 상태 패널, 실제 세션으로 움직이는 07–10·07b 오버레이, 16 닫힘, 17 연결 설정. `editor-ai`의 상태(`useAgents`, 호출 기록, 제안)를 씁니다. 예전 Connections 화면은 17(지금은 설정의 AI 칸 `aiSettings`)로 바뀌었습니다.

### 배포판과 앱

- `distribution-desktop`: `StudioShell`에 `editor-home`, `editor-beginner`, `editor-ai`(hero·dock-end·overlay)를 등록, `startAgents()`, `createDesktopPlatform`, 말(`words`), 테마는 시스템을 따름. 광고·분석·사이트 없음.
- `distribution-web`: `editor-home`, `editor-beginner`, `editor-samples`, GA, 한국어 등록, `home-hero`의 Mac 앱 권유(`desktopAppPanel`을 옮김). 테스트 빌드만 Director(지금처럼).
- `apps/web`, `apps/desktop`: 라우트와 시작만. 웹의 라우트(`/`, `/tools/<slug>`, `/tools`, `/desktop`, `/ko/...`)는 그대로이고, 각 라우트의 글이 홈 아래(`home`의 `content`)에 들어갑니다.

### 내린 창에서 꺼낸 것

내린 패널에만 있던 로직 중 새 화면이 쓰는 것은 에디터의 공개 API로 옮겼습니다: 룩의 미리보기(`features/presets`의 `useRecipeThumb`), 실제 파일 크기(`download-image`의 `fileFor`), 레이어 썸네일, 주요 5색 `palette`(엔진 `core/`). 

## 3. 화면별 할 일

있는 것은 연결만 하고, 없는 것만 새로 만듭니다.

| 화면 | 있는 것 | 새로 할 것 |
| --- | --- | --- |
| 11 쉬는 상태 | 무대, 고르기, 끌기, Undo | 점 격자 배경, 사진 위 이름·크기, 독 |
| 11b 더하기 | 도형(`layerMenu`), 준비된 레이어 8종 모두(`layerPresets`), 채우기·그라디언트·브러시 레이어, 테두리 툴 | **글자 프리셋 8종**(Big title, Subtitle, Body, Quote, Label, Date, Handwritten, Outline title: `layerPresets` 같은 데이터), 파일·붙여넣기 그림을 Pixels 레이어로, "Cut out a person"(그림 + 피사체 마스크), 끌어서 사진 위에 놓기 |
| 11c 룩 | 색 보정 레시피(`isLook`)와 Strength(`atStrength`), 사용자 사진으로 미리보기 | 분류 탭(All·Portrait·Film·Food: 레시피 데이터에 태그) |
| 11d 레이어 | 복제·순서·숨김·잠금·지우기(`runLayerAction`) | 접힘(썸네일만)·펼침 줄, 우클릭 메뉴 |
| 12·12b 글자 | 글꼴·색·그림자·배경, 판의 외부 광선 | 글꼴 6종 타일(그 글꼴로 "그 글자"), **Bricolage Grotesque·Geist를 `GOOGLE_FONTS`에**(굵기 확인), 사진에서 뽑은 5색, 스타일 4종(Plain·Shadow·Box·Glow를 있는 값으로) |
| 13 도형 | 모양 바꾸기, 채우기·그라디언트, 외곽선 | 막대 |
| 14 사진 | 밝기·따뜻함(`adjust-colors`의 `light.brightness`·`light.temperature`), Auto(`auto-enhance`), 자르기 비율(`crop.aspect`), 오려내기(`remove-background`), 지우개 = 내용 인식 지우기(`removeArea`) | 막대, 비율을 모양으로, 지우개 붓(획 → `removeArea`), 막대 색이 효과를 보여 주는 슬라이더 |
| 15 내보내기 | JPEG·PNG·WebP·PDF·PSD·Project, 크기(Original·Instagram·Small), 클립보드 | 시트, 실제 용량 표시, Save…(desktop은 저장 대화상자, 웹은 다운로드) |
| All settings | `step-form` | 고른 것 옆 패널(폰은 아래 시트) |
| 01·01b·18 홈 | 사진 기록(그때의 `photo-history`) | 홈 전체, Recent에 쓸 기록 썸네일·이름·때 |
| 02 빈 캔버스 | 크기·배경 로직 | 대화상자 |
| 03–06 연결 | 짝짓기, 모드, .mcpb 설치, Claude Code 명령 | Claude Desktop 찾기(설치 여부, 이 Mac에서 도는지)와 "Check again", 모드 이름(Look only·Suggest changes·Make changes), 기다리기 화면, 예시 요청 복사 |
| 07–10, 07b | 세션, 호출 기록, 제안(Keep all·Discard, 눌러서 원본) | 오버레이, AI의 말과 단계 목록(아래 §4), 독이 사라지고 물결, 아무 데나 누르면 독으로, "Kept 4 changes · Undo" |
| 16 닫힘 | 없음 | Claude Desktop이 닫힌 것을 앎(§4), 다시 여는 버튼 |
| 17 연결 설정 | 모드, 허락한 폴더, Remove | 새 화면, 오늘의 호출 기록 목록, "Add another AI" |
| 19–21 샘플 | 프로젝트 파일, 단계까지 그리기(`renderSteps`) | §4의 만든 기록, 오른쪽 카드, 다시 보기(재생·멈춤·단계 점), 레이어를 누르면 그때 모습, "Use these on my photo"(레이어를 레시피처럼, 자르기는 사진마다 다시) |

## 4. 엔진·편집·MCP·플랫폼에 더할 것

새 기능의 순서는 AGENTS.md 그대로입니다: 순수 편집과 Vitest → 스토어 커밋 → MCP → 화면.

1. **AI의 말과 단계(07–09, 20)**: MCP로는 사람의 요청과 Claude의 말이 앱에 오지 않습니다. `run`에 선택 인자 `say`(사람에게 보일 한 문장)와 `steps`(할 일 이름 목록), `asked`(요청의 짧은 요약)를 더하고 `DIRECTOR_INSTRUCTIONS`에 한 줄로 부탁합니다. 비면 오버레이는 호출 기록의 바뀐 것 요약만 보입니다. 토큰은 `pnpm --filter @photo/desktop bench`로 잽니다.
2. **이전 작업 찾기(07b)**: 사진 기록을 읽고 여는 도구(`list_recent`·`open_recent`, director-tools의 photos에 한 줄씩, `CAPABILITIES`에 한 줄).
3. **Claude Desktop 찾기·열기(04, 16)**: `AgentHost`에 `findClaudeDesktop()`(설치·macOS 버전)과 `openClaudeDesktop()`. 인터페이스 → 계약 테스트 → `platform-desktop`(main: 번들 id로 찾기)·`platform-memory`.
4. **닫힘 알기(16)**: .mcpb 다리가 세션의 SSE GET 스트림을 열어 두고, 앱은 그 스트림이 끊기면 "닫힘"으로 봅니다. Claude Code(직접 HTTP)는 세션이 끝나면 "연결 안 됨".
5. **샘플의 만든 기록(19–21)**: 프로젝트 파일에 `making`(AI: 요청, 단계마다 이름·도구·그때의 마지막 단계 id / 손: 레이어를 만든 순서)을 더합니다. `PROJECT_VERSION`을 올리고 migration. 사진과 값은 담지 않습니다(호출 기록과 같은 원칙). desktop의 lab 명령 "Save as sample"이 지금 세션의 호출 기록으로 씁니다.
6. **샘플 내용**: 10개 정도를 desktop 앱에서 실제로 Claude로(AI 샘플), 손으로(손 샘플) 만들어 `toollyst/assets`에 올리고(`pnpm assets:publish`), 목록은 `cdnConfig.assets` 아래 manifest 하나. 사진 출처는 `CREDITS.md`.
7. 글자 프리셋 데이터, Google 글꼴 둘, `palette`를 엔진 `core/`로, 레시피의 분류 태그.

## 5. 웹만의 일

- 휴대폰·태블릿: **디자인 캔버스에 지금의 프로덕션 화면을 기준으로 폰 한 세트, 태블릿 한 세트를 더 그립니다**(사용자, 2026-10-08). 웹이 쓰는 화면만: 홈(01·01b·02·18), 비기너 편집(11–15), 샘플(19–21). 폰 390×844, 태블릿 1024×1366(세로)와 1366×1024(가로) 중 고른 것. 2026-10-11에 정함: 프로덕션 캔버스의 태블릿(820×1180)·모바일(390×844) 페이지가 데스크탑과 같은 번호로 웹의 모든 화면을 그리고(홈, 편집 401–416, 샘플, 설정·피드백, 떠나기, 열기·다시 찾기), 그것이 구현의 기준입니다. 웹 S2는 이 세트로.
- 테마: **라이트·다크 모두, 시스템 설정을 따름**(사용자, 2026-10-08: "다크만 하라고 하지 않았다, shadcn이 알아서 지원한다"). 디자인의 색은 다크(`editor.css`의 `.dark`가 shadcn 토큰을 바꿈), 라이트는 shadcn 토큰과 우리 토큰의 라이트 값.
- 광고: **보류**(사용자, 2026-10-08). 구조에는 `ad` 자리를 두되 1차 웹 배포판은 아무것도 등록하지 않습니다. 자리를 정하면 등록 한 줄.
- SEO: 정적 HTML에 글이 있어야 합니다. 홈 아래의 글(h1, intro, 본문, FAQ)은 라우트가 서버에서 그려 `home`의 `content`로 넘깁니다. 도구 페이지에서 사진을 열면 그 도구가 레이어로 들어가고 그 레이어의 기본 막대(툴의 `knobs`)가 열립니다(`setPendingTool` 그대로). 여러 사진을 쓰는 툴(콜라주, PDF)은 기본 막대에 다른 열린 사진 고르기.
- Recent와 저장은 아래 §5a.
- 한국어: 새 화면의 글은 모두 `locale-ko`에. desktop은 영어만(지금 그대로).
- 1차에 없는 것: ⌘K(디자인에 없음; 언어는 페이지 끝 링크와 설정의 General, 테마는 시스템), 안내 투어, 레시피 링크 버튼(`#recipe=` 링크를 여는 것은 남김, 내 레시피의 링크 복사는 설정의 Your work).

## 5a. 작업(Recent)과 저장: 사진은 참조, 우리 것만 저장

사용자(2026-10-08): 사진 자체를 저장하는 것이 아니라, **참조한 사진과 우리 설정을 저장해야** 불러오기·저장하기가 됩니다. 웹에도 폴더를 쓸 수 있는 것(File System Access API)이 있습니다.

그 전에는 사진 기록(`photo-history`)이 원본 사본·출력·단계·에셋을 기기 저장소(웹 OPFS, desktop 데이터 폴더)에 넣고, 기본이 꺼짐이었습니다. 이것을 "작업" 하나로 바꿨습니다(`entities/work`, `features/works`; 사람의 파일에서 온 에셋도 참조만: AGENTS.md "작업(works)과 Recent").

- **작업**(work) = `{ id, 이름, 원본 참조, 문서(savedDocument), 에셋, 작은 썸네일, 고친 때 }`. 원본은 복사하지 않고 가리킵니다. 우리가 만든 픽셀(에셋: 붙여넣은 그림, 굽기)과 문서만 우리 것입니다.
- **원본 참조**는 기기마다 다릅니다. 새 플랫폼 기능 `PhotoSources`(인터페이스 → 계약 테스트 → 구현):
  - desktop: 파일 경로 + 크기·수정 시각(바뀌었거나 없으면 "Locate photo"로 다시 고름).
  - 웹(Chromium: Chrome·Edge, Android Chrome 132+): `FileSystemFileHandle`을 브라우저 저장소에 두고, 다시 열 때 권한을 묻습니다(Chrome의 "매번 허용"이면 묻지 않음). 파일 선택은 `showOpenFilePicker`, 끌어 놓기는 `getAsFileSystemHandle()`로 핸들을 얻습니다.
  - 웹(Safari, iOS, Firefox)과 붙여넣기: 핸들이 없습니다. **그래도 사본을 저장하지 않습니다**(사용자, 2026-10-08: "사본 저장하면 망한다"). 작업에는 설정과 썸네일만 남고, 다시 열 때 "사진을 다시 골라 주세요"로 원본을 받습니다(크기·비율이 다르면 알림).
  - 테스트: `platform-memory`.
- **Recent** = 작업 목록(썸네일 비율 그대로 폭포수). 작업은 문서와 썸네일뿐이라 가벼우므로 **기본으로 켭니다**. 끄는 설정은 남깁니다.
- **저장**: 고칠 때마다 작업이 저절로 저장됩니다(상단 바의 "Edited just now"). 원본은 절대 덮어쓰지 않고, 결과는 Export로만 나갑니다.
- **다른 곳으로 옮기기**: Export › Project(`.toollyst`)는 지금처럼 원본까지 담은 한 파일입니다. 그 파일을 열면 원본은 그 파일 안의 것을 참조합니다(desktop은 그 파일의 자리, 웹은 그 파일의 핸들).
- 폴더(`showDirectoryPicker`, desktop의 허락한 폴더)는 1차에 화면이 없습니다. 2차에 "작업 폴더"(한 폴더의 사진을 Recent에)로.
- **원본 사본은 어디에도 두지 않습니다.** 예전 기록이 넣던 원본 사본과 출력은 없앴습니다: 예전 기록은 한 번 읽어 설정만 남은 작업으로 바꾸고 사본은 지웁니다(migration). Export › Project만은 사람이 고른 곳에 쓰는 파일이라 원본을 담습니다.

## 6. 단계

각 단계는 끝에 `pnpm verify`. E2E는 사이클이 끝나고 합친 뒤 한 번(web, desktop Electron).

0. **D0 디자인(사용자와)**: 폰·태블릿 세트(§5). S1과 함께 갈 수 있고, 웹 S2 전에 정함.
1. **S0 바탕(직렬)**: `StudioShell`과 새 자리, 배포판 두 개의 뼈대(빈 홈 ↔ 빈 편집기), 내린 창에서 로직 꺼내기(§2), Google 글꼴 둘. → 두 앱이 새 셸로 뜨고 사진을 열면 편집기로.
2. **S1 화면(병렬 워크트리 셋)**:
   - A `editor-beginner` 11–15와 All settings
   - B `editor-home` 01·01b·02·18 + 작업(§5a: `PhotoSources`, 작업 저장, Recent)
   - C `ui-scene`(구, 물결) + `editor-ai` 03–10·07b·16·17 + §4의 1–4
   → 각자 Vitest와 자기 화면의 E2E 초안. 합칠 때 같은 이름·같은 일이 두 번 생겼는지 봄.
3. **S2 샘플과 웹**: §4의 5–6과 19–21, 웹의 폰 배치·라이트·광고·SEO 자리·한국어.
4. **S3 테스트와 문서**: E2E 정리(아래), AGENTS.md를 새 구조로, `HANDOFF.md`, bench 다시 재기.
5. **S4 내놓기**: desktop 서명·공증과 첫 릴리스(Apple Developer ID 필요), `siteConfig.desktopDownload.mac`, 웹 배포(Vercel Root Directory `apps/web`). 단, 1·2차는 공개 배포가 아닙니다(사용자, 2026-10-08): desktop의 서명·업데이트·공개 릴리스는 3차([releases.md](releases.md), [roadmap.md](roadmap.md) §2d D0).
   - 내놓기 전 확인: 자동 업데이트는 서명한 빌드에서만 켜집니다(RT-101). `apps/desktop/electron-builder.yml`의 `mac.identity`를 채우고(`null`이 아님) Windows를 내놓으면 `win`의 `signtoolOptions`(또는 `azureSignOptions`)도 채워야 `scripts/signed.mjs`가 업데이트를 켭니다. 첫 서명 릴리스에서 업데이트 확인과 실패 기록(main의 `checkForUpdates`, 콘솔)을 실제로 봅니다.

### E2E

내린 화면만 보던 E2E(quick, tabs, starred, tour, command-palette, histogram, 창 배치)는 지웠고, 엔진의 동작을 보던 것(masks, retouch, psd, svg, vectors, distort, bake, layer-styles …)은 화면과 상관없는 `callTool`(에이전트) E2E(`apps/web/test-e2e/engine/`, Playwright 프로젝트 `engine`)와 Vitest로 옮겼습니다. 새 화면은 지금의 규칙 테스트(single-line, layout-shift, `expectNoCutText`, `expectNoHorizontalOverflow`, 새로고침 후 첫 화면, 콘솔 에러)를 그대로 받습니다.

## 7. 위험

- `run`의 `say`·`steps`를 모델이 늘 채우지는 않습니다. 비어도 오버레이가 어색하지 않아야 합니다(호출 기록만으로).
- 닫힘 알기는 Claude Desktop이 다리를 어떻게 끝내는지에 달려 있습니다. 실제 Claude.app으로 확인해야 합니다(사용자의 Claude 설정을 바꾸므로 사용자와 같이).
- 점 구·물결은 매 프레임 그립니다. 편집 중 렌더 워커와 메인 스레드를 다투지 않게, 보일 때만 돌고 `prefers-reduced-motion`이면 멈춥니다.
- 서명 없는 desktop은 Gatekeeper가 경고하고 자동 업데이트가 안 됩니다.

## 8. 2차

- 전문가가 더 빨리 쓰는 법: 같은 화면에서 더 많이(모두 펼침, 모든 단축키). 새 화면을 설계할 때 정함
- 화면이 없는 능력의 화면: 영역 선택(개미 행렬 `selectionMask`), 리터치 붓(clone·heal·dodge), 유동화, 원근·워프 메시, 경로 점 편집·펜, 모양 합치기, 마스크, 레이어 스타일 전체, 확대 컨트롤, 병합·래스터화, 글자를 모양으로
- 여러 사진: 사진 목록, "Use these layers on all photos", 일괄 레시피
- ~~GPT 연결~~ → 나중에(사용자, 2026-10-08)
- desktop 한국어, Undo 이름 번역
- 편집기의 독 팝오버(V2-16 Looks, V2-17 Adjust, V2-18 Crop): 사진을 가리던 Looks 시트와 사진 막대의 Adjust·Crop 패널 대신 독의 아이콘 위로 뜸. 만듦(2026-10-11)
- 설정 다이얼로그(V2-20–23): 지금 있는 설정만 한 곳에. desktop은 AI(1차 17 연결 설정이 이 칸으로)·On this device(V2-1 모델 목록)·Your work(Recent 보관, 내 레시피)·Keys·About, 웹은 AI 대신 General(언어). 홈 오른쪽 위와 편집기 상단 바의 톱니, desktop 앱 메뉴 Settings… ⌘,. 만듦(2026-10-11)

### 8b. 사람들이 고통받는 것에서 고른 2차 기능 (2026-10-08)

사용자: "사람들이 고통받는 리스트 확인후 우리가 넣을 수 있는거 넣어봐 그래야 2차지". Adobe Community, Trustpilot(Adobe·remove.bg·Photoroom·Remini·Facetune·Photopea), Etsy·Shopify 포럼, 클리앙, 크몽 가격표에서 32개를 모아 (고통 × 닿는 사람) ÷ 일로 줄 세웠습니다(Reddit·지식iN은 막혀 못 봄). 앞쪽 넷(구독료, 크레딧, 낮은 해상도·워터마크, 업로드)은 기능이 아니라 우리가 이미 하는 것("올리지 않음, 계정·크레딧 없음, 원본 해상도, 워터마크 없음")이라 도구 페이지와 `/desktop`의 말로 씁니다. Photopea의 광고 불만은 우리의 경계(고정 슬롯 하나, 동영상·광고 차단 벽 없음)입니다.

| # | 기능 | 조각 | 상태 |
| --- | --- | --- | --- |
| 1 | 마켓 상품 사진 일괄(흰 배경, 가운데, 여백, 자연 그림자, 마켓 크기) | 누끼 + 피사체 틀 레이어 + 접지 그림자 + 레시피 | 됨(2026-10-09): 피사체 틀·접지 그림자, 레시피 Marketplace Ready |
| 2 | 머리카락까지 누끼 | BiRefNet lite 1024(WebGPU), 없으면 U²-Netp | 됨. 가장자리 다듬기·색 번짐 제거는 아직 |
| 3 | 눌러서·이름으로 지우기 | LaMa(됨) + SAM 2.1·Florence-2(아직) | 지우기만 됨 |
| 4 | 완성된 증명·여권 사진(머리 크기, 흰 배경, KB) | 얼굴 점 + 누끼 + 규격 + 용량 맞춤 | 됨(2026-10-09): 규격별 `id_photo` |
| 5 | 키우기와 인쇄 확인 | 업스케일 모델 + `check`의 dpi | 됨(2026-10-09): Real-ESRGAN ×2·×4, `check`의 인쇄 dpi |
| 6 | 노이즈·JPEG 지우기 | 노이즈 모델 레이어 | 됨(2026-10-09): SCUNet, 레시피 Low-Light Rescue |
| 7 | 사진들의 색 맞추기 | 화이트 밸런스 스포이트, 참조 사진에 색 맞추기(모델 없음) | 됨(2026-10-09) |
| 8 | 오래된 사진 복원 | RestoreFormer++·DDColor·LaMa | 아직(모델 셋) |
| 9 | 자연스러운 피부 보정(사진 세트 전체에) | 얼굴 점의 피부 마스크 + 질감 지키는 주파수 분리 | 됨(2026-10-09): 얼굴 레이어의 Smooth skin·Skin texture |
| 10 | 플랫폼 자르기·크기, 상세페이지 860 px | 피사체 기준 자르기, 긴 캔버스 준비된 레이어 | 피사체 틀은 1번과 같이, 상세페이지는 아직 |

다음 줄: 로고를 벡터로(됨, S-57에서 우리 셈으로), RAW 열기(라이선스 확인, 큼), 감은 눈 얼굴 바꾸기, 깊이로 배경 흐림. 버튼·메뉴는 2차 화면 설계에서 붙이고, 지금은 엔진·편집·MCP(에이전트가 말로)입니다.

## 8a. 3차 (계획만)

3차에 무엇을 넣는지, 언제 정했고 언제 하는지는 [releases.md](releases.md)에, 기능의 순서는 [roadmap.md](roadmap.md)에 있습니다. 1·2차가 끝난 뒤 시작합니다.

## 9. 사용자가 정할 것

AskUserQuestion으로 묻고 답을 여기에 적습니다.

- ~~폰 배치~~ → 프로덕션 기준으로 폰·태블릿 세트를 그림(§5)
- 라이트 모드: 시스템 설정을 따라 라이트·다크 모두(§5)
- 광고 자리: 보류(§5)
- ~~기록 기본값~~ → 사진은 참조, 우리 것만 저장, 기본으로 켬(§5a)
- ~~핸들이 없을 때~~ → 사본 없음, 설정만 두고 다시 고름(§5a)
