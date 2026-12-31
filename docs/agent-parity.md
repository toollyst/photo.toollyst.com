# 에이전트가 사람만큼: MCP 기능 계획

2026-10-02 사용자: "MCP는 툴만이 아니라 창, 레시피 만들기까지 다 할 수 있어야 한다. AI가 붙었으니 포토샵 + 일러스트레이터다." 이 문서는 지금 사람이 앱에서 하는 일과 에이전트(MCP)가 하는 일을 비교하고, 같아지게 하는 단계를 정합니다. 구조와 규칙은 [ai-and-platform.md](ai-and-platform.md) §5, AGENTS.md "AI 에이전트"를 따릅니다.

## 1. 원칙

1. **사람이 앱에서 할 수 있는 일은 에이전트도 할 수 있다.** 새 동작을 UI에 더하면 MCP 도구도 같이 더합니다(같은 커밋 또는 바로 다음).
2. **같은 함수를 부른다.** 사진의 문서를 바꾸는 일은 `doc`의 편집, 창을 바꾸는 일은 에디터가 UI에서 부르는 그 함수입니다. 도구 전용 로직을 따로 만들지 않습니다.
3. **권한은 일의 무게대로**(아래 표). 사진을 바꾸는 일은 지금처럼 Propose에서 제안이 되고, 그 밖의 바뀜은 사람이 알아보게 toast로 알립니다.
4. 비슷한 동작은 하나의 도구에 `action`으로 묶고, 툴마다 도구를 만들지 않습니다(`add_tool` + `get_tool`). 목록(`tools/list`)에는 `LISTED_TOOLS` 몇 개만 나오고 나머지는 `run`의 메서드와 `help`로 닿으므로(2026-10-08), 도구 수는 목록 크기를 늘리지 않습니다.

| 무게 | 예 | 필요한 scope | Propose 모드에서 |
| --- | --- | --- | --- |
| 읽기 | 사진·레이어·창 상태·레시피 목록 | `read` | 바로 |
| 보기 | 사진 렌더, 창 화면 캡처, 출력 파일 받기 | `render` | 바로 (그림이 에이전트로 감) |
| 화면 옮기기 | 다른 사진·홈 보이기, 레이어 선택 | `propose` | 바로 (사진은 안 바뀜) |
| 사진 편집 | 레이어 추가·값·순서·그룹·잠금·복제 | `propose` | **제안** (Accept로 Undo 한 번) |
| 새로 만들기 | 빈 캔버스, 사진 복제, 이미지 열기, 레시피 저장 | `propose` | 바로 하되 toast(되돌리기: 닫기·지우기) |
| 되돌리기 어려움 | 사진 닫기, 레시피 지우기, Undo/Redo, 파일로 저장 | `write` | 거절 (Auto만) |

## 2. 지금

에이전트가 할 수 있는 일 전부는 AGENTS.md "AI 에이전트"에 있고, `packages/director-tools/test/inventory.test.ts`가 지킵니다(도구와 선택지, 카탈로그의 모든 툴·요소·레시피·준비된 레이어, 엔진의 모든 레이어와 속성이 `run`·`help`로 닿는지). 1차(2026-10-08)에 사람의 화면이 비기너 편집기가 되면서, 굽기·영역 선택·리터치·벡터 편집·PSD처럼 에이전트만 부르는 능력이 있습니다. 그 화면은 새 화면을 설계할 때 둡니다(AGENTS.md "캔버스 엔진과 툴").

## 3. 단계

한 줄 = 커밋 하나 또는 몇 개. 단계마다 `director-tools` 단위 테스트, `apps/web/test-e2e/screens/agent.spec.ts`(같은 페이지 클라이언트), 필요하면 `apps/desktop/test-e2e`(HTTP)를 더합니다.

### P1 편집을 사람만큼 (작음, 엔진·UI 변화 없음)

- `layer` 도구 하나에 `action`: `lock`·`unlock`·`duplicate`·`ungroup`·`rename`·`strength`. 모두 `doc`의 편집이라 제안이 됩니다.
- `copy_to_all_photos`: `copySteps`(사진을 합치는 단계는 빼는 규칙 그대로).
- `undo` / `redo`(`write`): 스토어의 `undo`·`redo`. Propose에서는 제안을 버리는 것이 같은 일이라 안내만 함.
- `get_photo`에 그룹 이름·잠금·Strength를 더 읽게 함.

### P2 창 (작음)

- `get_workspace`(`read`): 홈인지 어느 사진인지, 열린 사진, 사진마다 선택.
- `show`(`propose`): 사진 하나나 홈 보이기, `select`: 레이어·판 선택(그 설정이 보임).
- `close_photo`(`write`).
- `capture_window`(`render`, desktop만): 앱 창 그대로의 그림(`webContents.capturePage`, 플랫폼에 `Screen` 인터페이스 하나). 에이전트가 "사람이 보는 것"을 봄. 웹에는 없음.

### P3 레시피 (작음)

- `save_recipe`(`propose`): 사진의 레이어(또는 고른 레이어)를 이름 붙여 저장. "Save as recipe"와 같은 규칙. Propose에서는 바로 저장하고 toast(되돌리기: 지우기).
- `recipe`(`write`): `rename`·`delete`.
- `recipe_link`(`read`): 공유 링크(`recipeLink`, 웹 주소).

### P4 문서와 파일 (중간)

- **빈 캔버스**(사람에게도 새 기능): 홈의 New canvas(⌘N), desktop File › New Canvas. 너비·높이(프리셋: Instagram 1080², Story 1080×1920, A4, 16:9 썸네일), 배경(색 또는 투명). 엔진은 그대로: 그 크기의 PNG를 만들어 사진으로 엶. MCP `new_canvas`(`propose`).
- `duplicate_photo`, `rename_photo`(`propose`).
- `open_image`(`propose`): 에이전트가 준 그림(base64, 지금 요청 한도 4 MB → 16 MB로)이나 공개 URL을 새 사진으로 엶. 로고·소재를 이미지 레이어로 놓는 길.
- `export`(`render`): 지금 출력 설정(또는 형식·크기 지정)으로 만든 **파일**을 돌려줌(이미지 또는 리소스 blob; PDF·분할·여러 장 ZIP 포함).
- desktop `open_file`·`save_file`: 앱이 대신하는 파일 접근(§4의 2: 허락 폴더는 바로, 그 밖은 대화상자로 사람이 확인).

### P5 일러스트레이터 (a): 빈 캔버스 위의 구성 (중간~큼, 엔진)

사람과 에이전트가 같이 얻는 엔진 기능입니다(수동 레이어와 Elements에 같이 나옴).

- 도형: 다각형(변 수), 별, 화살표, 말풍선; 도형 채우기에 그라디언트; 점선 외곽선.
- 글자: 정렬(왼·가운데·오른), 줄 간격, 자간, 상자 안 여러 줄 맞춤; 글꼴을 Google Fonts에서 고름(CDN, 필요한 것만).
- 정렬·분포: 고른 레이어들을 캔버스나 서로에 맞춰 정렬(`align`).
- 여러 개 함께 옮기기·크기·회전(사람: 무대의 상자, 에이전트: `transform`).
- Samples에 디자인 예시(포스터, 썸네일, 카드) 추가.

### P6 일러스트레이터 (b): 진짜 벡터 (큼, 결정 필요)

- 경로 레이어(펜: 점·곡선 핸들), 경로 합치기, SVG 가져오기·내보내기, 벡터 PDF.
- 엔진에 벡터 문서 개념이 들어가는 일이라 P5를 써 본 뒤 정합니다.

## 진행 (2026-10-02–10-08)

그때 사람의 화면(Pro 캔버스, ⌘K, 창)에 둔 진입점은 1차(2026-10-08)에 내렸습니다. 능력과 에이전트 도구는 그대로입니다.


- **P1 끝**: `layer`(lock·unlock·duplicate·ungroup·rename·strength), `copy_to_all_photos`, `undo`(write, `DocumentDeps.history`).
- **P2 끝**: workspace provider(`get_workspace`·`show`·`select`·`close_photo`, desktop의 `capture_window`: 플랫폼 `WindowCapture`, main의 `capturePage`).
- **P3 끝**: `save_recipe`(Propose에서도 바로 저장하고 toast), `recipe`(rename·remove, write), `recipe_link`. 레시피로 만드는 규칙은 `doc`의 `recipeSteps`(일부 단계·그룹만도 됨).
- **P4 끝**: 빈 캔버스(사람에게도: 홈의 New canvas ⌘N·desktop File › New Canvas, 크기 프리셋 전부와 직접, 배경), `new_canvas`, 사진 복제·이름(`duplicate_photo`·`rename_photo`), `open_image`, `export`(MCP embedded resource, `director`의 `ResourceContent`), desktop 파일 프록시(`open_file`·`save_file`, 플랫폼 `AgentHost`의 folders·openFile·saveFile, 설정 AI 칸의 폴더 목록). 플랫폼에 `AppMenu`(desktop 메뉴 명령)도 더함.
- **P5 끝**(일러스트레이터 (a)): 도형(다각형·별·화살표·말풍선, 그라디언트 채우기, 점선·점 외곽선), 글자(정렬, 줄 간격, 자간, 상자 안 줄바꿈 `fit: 'wrap'`), Google Fonts 46종(`layers/text/fonts.ts`: 쓸 때 CDN에서, 글자에 필요한 서브셋만, 패밀리마다 있는 굵기만 요청하고 없으면 가까운 굵기로 그림), 정렬·분포(`doc`의 `alignSteps`, MCP `align`), 디자인 준비된 레이어와 샘플.
- **P6 진행**(사용자가 이어서 하라고 함): 경로 레이어(`path`, `prop.path`), 에이전트는 `add_layer`의 `layer:path`. **SVG 내보내기(2026-10-08)**: Download as SVG(desktop File › Export as SVG…), 에이전트는 `export`·`save_file`의 `format: "svg"`. 맨 위의 도형·경로·채우기는 벡터, 글자·이미지 등 위에 얹힌 레이어는 각각 투명 그림, 그 아래는 한 장의 그림(빈 캔버스면 색 `<rect>`).
- **C0 `run`(2026-10-08, [desktop-strategy.md](desktop-strategy.md) §1의 1)**: 스크립트 한 번으로 여러 도구를 부름. 모든 도구가 `photo.*` 메서드(camelCase), 결과는 반환값·로그·바뀐 것 요약. 창의 워커(네트워크 없음, 시간 제한)에서 돌고, 호출마다 그 Caller의 보통 호출(scope·제안·기록 그대로). Auto에서는 한 실행이 사진마다 Undo 한 번(같은 undo key: 편집 사이가 1.5초를 넘으면 나뉨).
- **P6 모양 핵심(F1, 2026-10-08)**: 모든 도형 → 경로(Convert to path, `shapePath`·`convertToPath`), 모양 합치기(Unite·Subtract front·Intersect·Exclude, paper.js를 CDN에서, `combinePaths`·`replaceWithPath`). 에이전트는 `layer`의 `to_path`와 `combine_shapes`.
- **토큰 줄이기(2026-10-08, desktop-strategy C0의 4·5)**: `check`(그림 대신 숫자: 넘침·잘림·겹침·대비·가장자리·색·톤), `get_photo`의 `detail`(기본은 한 줄씩), 편집 결과는 바뀐 것만(`added`·`edited`·`removed`·`moved`), `render_photo` 기본 512 px와 `region`. 대표 작업에서 에이전트가 읽는 글자 수: 포스터 편집 6번 5 659 → 2 107, 10레이어 `get_photo` 8 447 → 2 066, 10레이어 편집 8 626 → 3 645(`director-tools/test/tokens.test.ts`).
- **P6 글자·SVG·경로 편집(F2, 2026-10-08)**: 글자를 모양으로(Google 글꼴 파일을 CDN의 opentype.js로 읽어 윤곽, 워커와 같은 배치 `planText`; `convertTextToPath`), SVG 내보내기에서 그런 글자는 경로로(못 내면 그림), SVG 가져오기(`readSvg` → `importSvgLayers`: 그룹마다 판, 경로·도형·단순한 글자·그림, 못 가져온 것은 알림), 경로 편집 마저(점 더하기·지우기·자르기·잇기·뒤집기·닫기·열기, 펜으로 이어 그리기). 사람은 .svg 열기·드롭·desktop File › Open. 에이전트는 `layer`의 `to_path`(글자도), `edit_path`, `open_image`의 SVG. 글자를 모양으로의 버튼·메뉴는 새 화면에서(`convertTextToShapes`, `editPath`, `joinPathLayers`).
- **P6 남은 것**: 벡터 PDF, 기기 글꼴 글자의 윤곽(파일을 읽을 수 없음), SVG의 클리핑·마스크·필터·패턴·원형 그라디언트.
- **작은 목록, 완전한 제어(2026-10-08, [desktop-strategy.md](desktop-strategy.md) §1의 2)**: `tools/list`는 `list_photos`·`get_photo`·`render_photo`·`export`·`check`·`capture_window`(desktop)·`run`·`help`(웹 7.2 KB, desktop 7.7 KB). 다른 도구는 하나도 빠지지 않고 이름으로 불리며, 모델은 `run`의 `photo.*`로 부르고 `help`로 인자와 카탈로그를 찾습니다. 새 도구는 provider에 더하기만 하면 메서드와 `help`에 들어갑니다(서버의 `ToolContext.tools()`). 사람만 하던 붓질(`strokes`)과 LUT(`.cube` 글)도 이제 값으로 넣고, `set_values`의 `props`로 툴 단계의 엔진 레이어 속성까지 바꿉니다. `director-tools/test/inventory.test.ts`가 이때까지 할 수 있던 일(도구와 그 선택지)과 카탈로그·엔진 레이어·속성·레시피·준비된 레이어 전부가 닿는지 지킵니다.

## 4. 정한 것 (2026-10-02 사용자)

1. **일러스트레이터는 P5(빈 캔버스 위의 구성)를 먼저**, P6(진짜 벡터)는 P5를 써 본 뒤 정합니다.
2. **파일 접근은 언제나 앱이 대신합니다(프록시).** 에이전트는 경로를 직접 열거나 쓰지 않고 앱에 부탁합니다. 앱은:
   - 사람이 설정의 AI 칸(Connections)에서 그 에이전트에게 허락한 **폴더 안**이면 대화상자 없이 읽고 씁니다.
   - 그 밖이면 macOS 열기/저장 대화상자를 에이전트가 제안한 이름·폴더로 채워 보여 주고, 사람이 OK할 때만 합니다.
   - 허락 폴더는 에이전트마다, 기본은 없음. 모든 파일 접근은 호출 기록에 남습니다. 경로는 앱이 정규화해 폴더 밖으로 나가지 못하게 합니다(`..`, 심볼릭 링크).
3. **Propose 모드에서 "새로 만들기"(빈 캔버스, 레시피 저장, 이미지 열기)는 바로 하고 toast로 알립니다.** 사진을 바꾸는 편집만 제안(Accept)입니다.
4. **앱 창 캡처는 desktop에만** 둡니다.

순서: P1 → P2 → P3 → P4(빈 캔버스, `open_image`, `export`, 파일 프록시) → P5. P1–P3은 각각 하루 안쪽, P4는 이틀 안팎, P5는 항목마다 따로입니다.
