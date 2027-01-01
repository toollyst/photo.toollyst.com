# 캔버스에서 일하기

AGENTS.md에서 옮긴 기능의 자세한 설명입니다(키보드와 선택, 안내선·격자·붙기·단위·해상도, 측정, 분할 영역과 에셋, 확대·이동, 여러 개 함께, 고정 위치 글자의 상자). 규칙은 [AGENTS.md](../../AGENTS.md)에 있습니다.

## 키보드와 선택

**키보드와 선택**(포토샵과 같게): Delete(선택한 레이어 지움. 대상이 사진에서 고른 영역이거나 영역의 도구를 쥔 동안은 지우지 않음), ⌘J(복제), ⌘G(묶기), ⇧⌘G(묶음 풀기), ⌘]/⌘[(이웃 하나의 위·아래로, 묶음의 끝에서는 그 밖으로), ⌥]/⌥[(목록에 보이는 위·아래 줄 고르기), ⌘E(병합), ⌥⇧⌘E(보이는 것 합치기), F2(이름), ⌥⇧⌘F(찾기), 방향키(선택한 상자를 1px, Shift 10px. 여러 개면 모두), `/`(잠금, `Step.locked`·`StepGroup.locked`, `isStepLocked`). 동작은 `features/edit-steps`의 `runLayerAction`·`LAYER_KEYS`·`useLayerShortcuts` 하나로, 비기너 편집기의 키와 레이어 스택의 오른쪽 클릭 메뉴가 같이 씁니다. 잠긴 단계·판은 무대에서 상자·고르기·방향키 이동이 없고, 에이전트의 `transform`·`align`·`reshape`도 옮기지 않습니다(doc `placedOf`). 무대에서 글자·도형·이미지를 누르면 선택되고 그대로 끌면 옮겨지며, 사진의 빈 곳을 누르면 사진이, 사진 밖을 누르면 아무것도 선택되지 않습니다(`useStageEdit`). 도구의 키는 V(고르기), H(손), B(브러시), T(글자), J(지우기), C(자르기), W(화이트 밸런스 스포이트), 영역의 M·⇧M·L·⇧L이고 도구마다 자기 등록에 적습니다([editor-features.md](editor-features.md)의 "편집기의 틀"). 사진에서 고른 영역의 키는 ⌘A(전체)·⌘D(해제)·⇧⌘I(반전)입니다("선택 도구"). 추가 시트는 =, 보기의 키는 ⌘+/−, ⌘0, Space, 기둥 접기 ⌘.입니다(아래 "확대·이동"). **키는 모두 키맵에서 옵니다**(`packages/editor/src/shared/keymap`, 사용자 2026-10-19: 사람이 모두 다시 매핑): 명령은 id·이름(`msg`)·기본 바인딩(`mod+j`, `shift+mod+g`, `[`, `space`; `mod`는 ⌘나 Ctrl)이고, 그 목록은 패널 정의의 `keys`(`KeyGroup`)와 에디터의 `PHOTO_KEYS`(열기·새 캔버스·Undo·Redo·desktop의 Settings)라 Keys 칸과 키맵이 한 곳에서 나옵니다. 핸들러는 `keyCommand(event) === 명령 id`로 묻고(정확히 맞는 바인딩이 먼저, 없으면 Shift만 더한 것: ⇧⌘=도 ⌘+), 툴팁·메뉴의 키는 `useKeyLabels()`(Mac은 `⇧⌘G`, 그 밖은 `Ctrl+Shift+G`), desktop 메뉴의 열기·새 캔버스·Settings 키도 따라 바뀝니다(`AppMenu.showKeys`). 새 단축키는 그 패널의 `keys`에 명령 한 줄(기본 키가 없어도 됨)과 핸들러의 `keyCommand` 한 줄입니다. 고정(다시 매핑하지 않음): 방향키 이동(Keys에 id 없는 줄로 보이고 다른 명령이 가져가지 못함), 포커스한 상자·핸들·슬라이더의 키(방향키, Alt+방향키, `[` `]` 회전, Delete), Escape(닫기), ⌘V·⌘C(시스템의 붙여넣기·복사).

## 안내선·격자·붙기·단위·해상도

**안내선·격자·붙기·단위·해상도**(포토샵의 View › Guides·Grid·Snap To, 눈금자 단위, Image Size의 해상도; 일러스트레이터의 스마트 가이드): 문서의 `layout`(`DocumentLayout`: `guides`(캔버스 px, `{ id, axis, at }`), `grid`(`every`·`subdivisions`·`visible`), `snap`(false면 끔), `units`, `ppi`; 출력에는 들어가지 않고 Undo·제안·작업·프로젝트 파일과 함께 감, 문서 버전 6). 편집은 `doc`의 `guides.ts`(`addGuides`·`moveGuide`(끌기는 Undo 하나)·`removeGuides`·`layoutGuides`(열·행·간격·여백, New Guide Layout)·`guidesFromLayers`(New Guides From Shape)·`setGrid`·`setMeasure`), Canvas size는 안내선을 그림과 같이 옮김. 붙기는 엔진 `core/place/snap.ts`의 순수 함수 `snapRect`·`snapPoint`(안내선·다른 레이어의 가장자리와 가운데·아트보드·캔버스·보이는 격자·한 줄의 같은 간격, 가까운 것이 이기고 같으면 안내선 먼저, 붙은 선과 간격을 돌려줌)이고 `doc`의 `snapSceneOf`(문서 → 붙을 것, 움직이는 것은 뺌)가 장면을 줌. 무대의 끌기(`TransformHandles`, `CanvasPicker`의 눌러 끌기)가 `features/canvas-handles/lib/snap.ts`의 `snapPlacement`로 붙고 `SnapMarks`가 선·간격을 보이며(`data-snap`), 무대는 안내선과 보이는 격자를 그림(`GuideLines`, 누르지 않음). 단위는 `core/graph/units.ts`(`toPixels`·`fromPixels`·`parseLength`: "210mm"·"2in"·"50%"), 해상도는 내보낸 JPEG(JFIF)·PNG(pHYs)에 들어감(`codecs/density.ts`의 `withDensity`, `download-image`). 기능 `guides`·`grid`·`document-settings`, MCP `guides`(길이에 단위). 

- **따라감**: 자르기·돌리기·뒤집기·크기가 바뀌면 안내선·개수·분할·0의 자리가 사진의 그 자리에 남습니다(`doc`의 `layout-moved.ts`의 `mapLayout` 하나, `settleOn`이 부름). 비스듬히 돌리면 안내선은 가까운 가로·세로로 남습니다.
- **눈금자**(⇧R, `compare-view/ui/rulers.tsx`): 문서의 단위로, 배율마다 1·2·5의 눈금(엔진 `core/graph/ruler.ts`, 인치는 1/16까지). 고른 것과 포인터의 자리, 안내선의 표시. 모서리를 끌면 0의 자리(`layout.zero`, 문서의 것)이고 두 번 누르면 돌아옵니다. 자리의 숫자도 거기서부터입니다. 폰에서는 켜면 사진이 눈금자만큼 비켜섭니다.
- **안내선**(`features/guides`): 눈금자에서 끌어 만들고(⌥면 가로와 세로가 바뀜), 눈금자의 표시를 끌어 옮기고, 표시를 누르면 숫자, 눈금자로 되돌리면 지워집니다. 선도 끌리는데 밑에 레이어가 있으면 레이어가 잡힙니다(`grabEmpty`). 칸에는 목록과 숫자, 열과 행(사진·쪽·고른 것 안), 레이어에서, 모두 지우기.
- **비스듬한 안내선**(S-95): 안내선을 고르고 끝의 손잡이를 돌리거나(⇧는 15도씩) 각도를 적습니다. 문서에는 `layout.slants`(지나는 점과 각도), 붙기는 엔진 `snap.ts`의 `Slant`·`snapSlants`: 상자의 모서리와 가운데, 펜의 점이 선에 붙습니다. 자르기·돌리기를 함께 따라갑니다. 각도는 수평에서 시계 방향이고, 에이전트는 `guides`의 `angle`.
- 눈금자·안내선 보이기·잠그기는 문서가 아니라 기기의 설정입니다(`useStageAids`). 숨긴 안내선에는 붙지 않습니다. 키는 ⇧R 눈금자, ⌘; 안내선, ⌘' 격자, ⇧⌘; 붙기.
- **단위**: 자리·간격·쪽·캔버스·선택의 크기는 모두 `LengthNumber`(문서의 단위로 보이고 "20mm", "2in"처럼 다른 단위로 써도 됨). 새로 길이를 받는 칸도 이것을 씁니다. 해상도는 픽셀을 바꾸지 않고 인쇄 크기를 바로 보입니다.

## 측정

**측정**(포토샵의 눈금자 도구·Straighten Layer·Analysis › Record Measurements·개수 세기 도구, 모델 없음): 엔진 `core/graph/measure.ts`의 순수 함수 `lineMeasure`(두 점의 가로·세로·길이와 수평에서 반시계 방향 각도), `levelTurn`(수평이나 더 가까우면 수직이 되게 캔버스를 돌릴 각, 45° 안), `areaMeasure`(선택의 알파로 넓이(부드러운 가장자리는 그만큼), marching squares로 반쯤 선택된 곳의 둘레, 원형도 4π넓이/둘레², 상자, 포토샵의 회색(0.3·0.59·0.11)의 평균·중앙값·최소·최대와 통합 밀도). `doc`의 `measure.ts`: `measureLine`·`measuredInUnits`(문서의 단위와 ppi로, `%`면 px), `straightenAlong`(`layer:transform`의 Straighten에 더함, ±45, Undo 하나; 비는 모서리는 그 레이어의 `edges`: 잘라 내기·캔버스 넓히기·내용 인식 채우기(포토샵의 내용 인식 수평 맞추기: 넓힌 뒤 돌린 사진이 닿지 않는 곳만 파노라마의 `fillEdges`(PatchMatch)로, 사진 자신의 투명은 그대로)), 개수 세기 무리 `layout.counts`(`CountGroup`: 이름·색·보임·표시·숫자 크기·캔버스 px의 점; 그림에 그리지 않고 안내선처럼 캔버스 크기와 같이 옮김; `addCountGroup`·`addCounts`·`removeCount`(뒤 번호가 하나씩 당겨짐)·`clearCounts`·`changeCountGroup`). 에디터의 `measureSelection(photoId)`(`features/area-selection`: 선택 마스크와 레이어까지의 그림), 기능 `straighten`·`count`·`record-measurements`, MCP `measure`(read: `line` 또는 `selection`)·`count`·`straighten`. 

- **재기**(I)와 **개수 세기**(⇧I)는 도구 묶음 "재기"의 도구입니다(`features/measure`). 재기는 문서에 아무것도 남기지 않고, "수평으로"가 그 선으로 사진을 돌리고, "실제 길이"를 쓰면 `layout.scale`(몇 px이 몇 단위인지)이 정해집니다.
- **떨어진 곳 세기**: 선택이 여럿으로 떨어져 있으면 한 번에 하나씩 셉니다(엔진 `areaParts`, 여덟 방향으로 이어진 것이 하나, 가장 작은 넓이 아래는 뺌). 셈은 자기 워커(`measure-worker`, `renderEngine.measure`)에서 합니다.
- **기록**(`layout.records`, `doc`의 `measure-records.ts`): 선, 선택 전체, 떨어진 곳마다, 무리마다의 수가 한 줄씩 쌓여 작업과 함께 남고, 이름을 고치고 지우고 CSV(`recordsCsv`, BOM과 CRLF, 수식으로 읽힐 이름은 막음)로 저장합니다. 에이전트는 `measurements`(line·selection·parts·counts·rename·remove·scale·list)와 `count`의 `places`입니다.

## 분할 영역과 에셋

**분할 영역과 에셋**(포토샵의 슬라이스·Slices From Guides·Image › Trim, 일러스트레이터의 Asset Export): 문서의 `layout.slices`(`Slice`: 이름과 상자(캔버스 px, 안내선처럼 캔버스 크기와 같이 옮김) 또는 `of`(단계·판 id: 그 레이어가 그린 곳의 상자, 효과까지), `alone`이면 그 레이어만 투명 위에(에셋))와 `layout.sliceScales`(일러스트레이터의 1x·2x…: `ScreenScale`의 배율·접미사·형식, 없으면 1x PNG). 편집은 `doc`의 `slices.ts`(`addSlice`(레이어의 것은 그 레이어 이름)·`changeSlice`·`moveSlices`·`copySlices`·`divideSlices`(사진이나 고른 하나를 열과 행으로)·`addAssets`(레이어 여럿을 에셋으로)·`removeSlices`·`slicesFromGuides`(상자 분할 영역을 안내선 사이 칸마다 다시, 레이어의 것은 남음)·`setSliceScales`), 하나만 다른 배율은 `Slice.scales`, 에셋의 "꼭 이 크기로"는 `Slice.room`(가운데에 놓고, 레이어가 더 크면 줄임). 나올 파일은 만들기 전에 `slice-files.ts`의 `sliceFilesOf`가 이름·크기까지 정하고(칸에 보이는 것이 곧 파일), 그리기는 같은 파일의 `sliceRender`(완성된 그림에서 자르기)와 `assetRender`(레이어가 있는 자리에만: 24 MP에서도 캔버스 전체를 그리지 않음). 맞닿은 상자는 어느 배율에서나 같은 픽셀에서 끝나고 시작하고, 에셋은 가장 가까운 정수 픽셀로 옮겨 그려(`sliceLayer`) 64 px짜리는 늘 64 px입니다. SVG 형식은 벡터인 레이어를 벡터로, 배율과 상관없이 한 번 만들고 `viewBox`는 0 0에서 시작합니다. 에디터의 `slicesTold`·`makeSlices`·`sliceFiles`(`features/download-image/lib/slices.ts`: 레이어가 그린 곳은 작게 먼저 찾고 그 자리만 정확히(`findDrawn`), 자르기와 압축은 워커의 한 번, 아무것도 그리지 않는 레이어의 것은 빠짐), `exportedFile(…, 'slices')`, 폴더·ZIP·공유로 저장하는 `SlicesExport`(`widgets/export-photos`). 화면은 자르기 묶음의 분할 도구(⇧X, `editor-beginner`의 `features/slice-tool`: 그리기·옮기기·⌥ 복제·크기·붙기는 아트보드와 같은 `shared/ui/stage/box-stage.tsx`)와 레이어 메뉴의 "에셋으로 만들기". **재단**(Trim)은 엔진 `trim` 레이어(geometry: 투명 픽셀·왼쪽 위·오른쪽 아래 픽셀 색, 위·아래·왼쪽·오른쪽; 순수 함수 `core/pixels/trim.ts`의 `trimBox`)이고 캔버스 자리라 레이어 아래 그림을 봄. 기능 `slices`, MCP `slices`(add·change·move·copy·divide·remove·from_guides·scales)와 `export`의 `format: "slices"`.

## 확대·이동(zoom/pan)

**확대·이동(zoom/pan)**: 그림과 화면이 만나는 곳은 `ImageStage`(`packages/editor/src/features/compare-view`)의 상자(`box`) 하나입니다. 사진의 그림, `overlay`의 모든 것(핸들, 고르기, 펜·그리기, 마스크, 분할 선)과 눈금자가 이 상자 안에서 0–1 좌표(또는 상자의 `getBoundingClientRect`)로 그리므로, 확대·이동은 상자만 바꾸고 각 오버레이는 아무것도 하지 않습니다. 새 오버레이도 `overlay`에 두고 자기 컨테이너 기준으로 셉니다. 비기너 편집기의 무대가 `zoom`(사진 id)을 넘깁니다. 보기는 `useStageView`(사진마다 `{ zoom, center }`, 이번 방문에만)에 있고 계산은 순수 함수(`lib/view.ts`: `boxOf`, `zoomAt`, `panBy`, `nextZoom`)입니다. **100%는 사진 픽셀 하나 = 화면 픽셀 하나**입니다(사용자, 2026-12-25, S-26, 포토샵처럼): 배율 2인 Mac 화면에서 사진 픽셀 하나는 0.5 CSS px입니다. 보기(`views`의 `zoom`)는 CSS px로 지녀 창을 다른 화면으로 옮겨도 보이는 크기가 그대로이고, 사람이 읽고 오르내리는 배율(상단 바, `data-zoom`, `zooms`, 단계 `ZOOM_LEVELS`, 한도 2%–12,800%, 원본 픽셀이 시작되는 문턱)은 모두 `screenZoom(CSS 배율, devicePixelRatio)` 하나로 셉니다. 맞춤은 CSS px로 자기 크기까지라 작은 사진과 새 캔버스는 배율 2에서 200%로 열립니다. 화면이 바뀐 것은 `useScreenRatio`(`matchMedia`)가 알리고, 화면의 픽셀로 그리는 것(사진, 선택 경계, 다듬기 보기, 칠, 자석)은 그것을 받아 다시 그립니다. **픽셀이 꼭 맞게**(`lib/pixels.ts`): 맞춤이 아니고 배율이 정수면 상자를 화면 픽셀에서 시작하게 옮기고(그릴 때만: 보기의 `center`는 옮기지 않아 반 칸보다 작은 휠도 쌓임), 무대나 반쪽에 잘리는 자리는 온전한 화면 픽셀까지 넓혀 그리고, 캔버스의 픽셀 수는 브라우저처럼 두 끝을 따로 반올림합니다(`pixelAt`, 덮개의 `over-place.ts`와 함께 씀). 맞춘(fit) 사진도 조금 움직입니다: 맞춘 보기도 `center`를 지니고, 가운데에서 `SLACK`(96 px, 공간의 1/4까지)만큼 옮겨지고, 창이 바뀌어도 맞춘 채입니다(확대한 사진은 공간의 가운데가 사진 끝에 닿을 때까지). 무대의 안쪽 공간은 변마다 자기 padding을 뺍니다(비기너 무대는 독 때문에 아래가 넓음). 제스처는 `lib/use-stage-gestures.ts`: ⌘·Ctrl-스크롤과 트랙패드 핀치(Safari는 `gesture*`)는 포인터 쪽으로 확대, 그냥 스크롤은 이동, 두 손가락은 확대와 이동, 가운데 버튼은 끌기. 무대의 `hand` prop(`'pan'` 손, `'zoom'` 돋보기: 클릭은 한 단계 확대, ⌥-클릭은 축소, 옆으로 끌면 부드럽게)은 핸들 위를 덮는 층이라 누르기는 보기만 옮기고 아무것도 고르지 않습니다(누르는 동안 `data-pressed`로 쥔 손 커서). 그림은 보이는 부분만 그리고(`StageLayer`의 `clip`), 워커에 그 확대에 맞는 크기(512부터 두 배씩, 원본 크기까지)를 요청하므로 원본보다 크게 보면 원본 픽셀이 보입니다(3배부터 네모 픽셀). 무대의 `data-zoom`이 지금 배율입니다. **비기너 편집기의 보기 막대**(`editor-beginner`의 `features/view-zoom`: `ZoomBar`, `useZoomKeys`): 상단 바에 축소·배율(누르면 맞춤, 가장 긴 "12800%"의 자리를 늘 잡음)·확대. 폰 폭의 마우스 창에서는 배율 하나(`ZoomButton`)이고 누르면 셋. 손은 독의 Select 옆(`Hand tool`). 키는 ⌘+·⌘−·⌘0(편집기가 받을 때만 브라우저 확대 대신), Space(누르는 동안 손; H는 독의 키), 글을 입력하는 동안은 없음. 손은 다른 도구와 같은 쥐는 도구(`features/point-tools`의 `handTool`)라 다른 도구를 쥐거나 Escape를 누르면 내려놓고, Space는 누르는 동안만 빌려 줍니다(`lendTool`: 쥔 도구와 칠한 획은 그대로). 무대는 `isolate`라 독이 손 층 위에 있습니다. 쓰는 것: `zoomStage(photoId, 'in' | 'out' | 'fit' | 배율)`, `useStageView`(`views[photoId]`, `zooms[photoId]`: 지금 보이는 배율), `ZOOM_LEVELS`, `useScreenRatio`, `ImageStage`의 `zoom`·`hand` prop. ⌘1이 100%입니다(`VIEW_KEYS`). 돋보기 도구는 두지 않습니다: 어떤 도구를 쥐었든 ⌘-스크롤·핀치·⌘+·⌘−가 그 자리에서 되어, 도구를 바꿔 쥘 까닭이 없습니다. 시험은 `screen-pixels-*.spec.ts`(배율 1·1.5·2·3), `screen-moved.spec.ts`(다른 화면으로 옮기기): 브라우저 자신의 배율(`--force-device-scale-factor`)로 돌립니다.

**돌려 보기와 뒤집어 보기**(N-22, 사진은 그대로): 보기(`StageView`)가 각도(`turn`, 시계 방향)와 좌우 뒤집기(`flipped`)를 지니고, `ImageStage`가 상자를 CSS로 통째로 돌립니다(맞춘 공간의 가운데를 축으로, 화면 픽셀에 맞춘 점). 그래서 그림과 덮개는 아무것도 하지 않아도 함께 돕니다.

- **누른 자리는 `boxOn(요소)`와 `flatAt(이벤트)`로만 읽습니다**(`shared/lib/stage-turn.ts`, `@photo/editor`). 돌린 상자의 `getBoundingClientRect`는 둘레를 감싼 사각형이라 그대로 쓰면 틀립니다. 두 함수는 돌리지 않았을 때의 자리를 주므로 셈은 그대로입니다. 어기면 `editor-beginner/test/on-stage.test.ts`가 실패합니다.
- 화면의 자리가 필요한 것(돋보기를 띄울 곳)은 `onScreen`, 방향은 `flatWay`(화면 → 사진)와 `seenWay`(사진 → 화면), 방향키는 `flatKey`(본 쪽으로 감). `panStage`는 화면의 방향을 받습니다.
- 덮개 안에서 바로 서야 하는 글에는 `stage-upright`를 붙입니다. 크기 조절 커서는 저절로 돌아갑니다.
- 들어가는 길: ⇧H 도구(끌기, ⇧는 15°씩, 90°의 3° 안에서 붙음), 두 손가락과 Mac 트랙패드(12° 넘게 돌려야 시작), 명령 `view.mirror`·`view.upright`. 돌린 동안 사진 위의 막대(`TurnBar`)가 각도, 뒤집기, 바로 세우기를 보입니다. 이름과 눈금자는 그동안 숨습니다.
- 시험: `turned-view.spec.ts`가 도구마다 똑바로 한 것과 돌리고 뒤집어 한 것을 견줍니다. 무대를 쓰는 새 도구는 거기 한 줄 더합니다.

**옆에 두고 보기**(N-22, `editor-beginner`의 `features/beside`): ⇧N이나 열린 사진 줄의 단추로 다른 사진을, 열린 것이 하나면 같은 사진을 한 번 더 옆 칸에 둡니다. 보기만 하고 누르면 옮겨집니다(`ImageStage`의 `aside`·`hand="pan"`, 보기의 이름은 `beside`). 넓으면 왼쪽, 좁으면 위. 다른 사진은 확대·자리·각도가 함께 움직이고(`goTogether`: 한쪽이 바뀌면 그 자리에서 다른 쪽에 적어 한 프레임에 그림), 같은 사진은 옆이 전체로 남습니다. 막대에서 사진 고르기, 함께/따로, 맞춤, 바꿔서 편집, 끝내기. 칸의 너비는 가운데 선으로. 편집도 작업도 아니라 창을 닫으면 사라집니다. 폰에는 없습니다.

**창이 보이는 모습**(N-22, `editor-beginner`의 `features/screens`): 편집도 작업도 아니고, 편집기를 떠나면 처음으로 돌아옵니다.

- 사진만 화면 가득(⇧⌘↵): 막대·독·기둥·사진 줄이 모두 없어지고 브라우저 전체 화면이 됩니다(거절되면 창 안에서만). 도구의 키는 그대로입니다(`useDockKeys`는 독이 아니라 편집기가 부름). Escape나 구석의 단추로 돌아옵니다.
- 둘레를 어둡게(⌥L): 흐리게 → 검게 → 처음으로. 어둠은 누르는 것을 막지 않고, 사진의 자리에 난 구멍이 확대·이동·돌리기를 따라갑니다(`clipToRect`로 무대에 자름).
- 둘째 창(찾기와 View 메뉴): 지금 사진을 다른 창에 크게 그립니다(React portal이라 상태는 하나). 거기서 따로 확대하고, 그대로 두거나(다른 사진으로 넘어가도) 함께 움직이게 할 수 있습니다. 그 창은 빈 문서라 스타일의 규칙을 글로 옮기고(`sheetFor`), 크기는 그 창의 `ResizeObserver`로 잽니다. Mac 앱은 이름이 `toollyst-second-screen`인 창 하나만 열게 하고, 다른 화면이 있으면 거기에 가득 띄우며, 앱의 파일에는 닿지 못합니다.
- 폰에는 옆에 두고 보기와 둘째 창이 없고, 찾기가 까닭을 말합니다.

**다르게 보며 고치기**(N-22, `features/seen-as`, 상단 바의 눈 단추·찾기·View 메뉴): 보는 동안에도 도구와 손잡이는 그대로이고, 기록도 내보내기도 바뀌지 않습니다. 상태는 `shared/model/stage/seen-as.ts`, 무대에는 `StageGround`로 그립니다(`use-seen-ground.tsx`).

- 고른 것만(⌥I): 그 레이어만 투명 바둑판 위에, 막대의 단추로 사진 위에. 보정만 고르면 늘 사진 위입니다. 셈은 `doc`의 `onlyPicture`. 보이지 않는 것은 눌러도 잡히지 않습니다.
- 윤곽만(⌥O): 레이어마다 자기 선(`doc`의 `layerLines`), 글자는 글꼴 파일을 받은 뒤 글자 모양으로, 그림과 기기 글꼴의 글자는 상자에 가위표.
- 파일의 픽셀로(⌥P): 막대에 친 긴 변으로 줄인 픽셀을 네모 그대로. 고른 것을 픽셀에 맞추기는 ⋯ 메뉴(`toWholePixels`; 홀수 px의 가운데 선은 반 픽셀에, 비스듬한 것은 그대로). 에이전트는 `transform`의 `pixels`.
- 재단선 안만: 아트보드와 도련 밖을 덮고 안내선을 숨깁니다(`insideOf`).
- 인쇄 크기로: 문서의 해상도(없으면 300)로 실제 크기. 화면의 인치는 카드를 대고 한 번 맞추고 화면마다 기억합니다(`toollyst:screen-inch`).
- 색각 이상으로: 적색맹·녹색맹·청색맹(Machado·Oliveira·Fernandes 2009의 가장 심한 행렬, 선형 RGB). SVG 필터라 사진과 대신 그린 그림(`data-seen-by`)에만 걸리고 손잡이는 그대로입니다.
- 이어 붙인 모습으로: 둘레 여덟 칸에 같은 사진. 붓이 가장자리를 넘으면 그리는 동안에도 반대편에 이어지고(`Symmetry`의 `tile`), 놓으면 넘은 만큼이 획 하나씩 더해집니다(`tiledStrokes`, Undo 하나).
- 다른 사진을 얹어: 열린 사진을 골라 불투명도로. 내보내지 않습니다.
- 가운데와 안전 영역: 아트보드마다 가운데, 93%(움직임)와 90%(글자).
- 저장한 보기: 배율, 가운데, 돌린 각도를 이름으로(`layout.views`, `saveView`). 캔버스의 픽셀이라 자르거나 크기를 바꿔도 같은 곳이고, 작업과 프로젝트에 남습니다.

**값 칸의 셈**(N-22, `ui-fields`의 `counted`): 모든 숫자 칸이 셈을 받습니다: `1200/2`, `(40+8)*3`, `+20`(있던 값에서), `50%`(있던 값의), `200+10%`. 길이 칸은 단위를 섞어 씁니다(`2in+5mm`). 읽을 수 없으면 값이 그대로입니다. ↑↓는 한 칸, ⇧는 열 칸. 새 숫자 칸은 `NumberInput`이나 `SettledNumber`를 쓰고 `type="number"`를 쓰지 않습니다(셈을 칠 수 없음).

**글자에 붙기**(N-22): 끄는 것이 다른 글자의 잉크 좌우 끝과 줄마다의 밑줄, 소문자(x)와 대문자(H) 높이에 붙습니다(`SnapScene.letters`, `snapLettersOf`). 글꼴 파일에서 읽으므로 무엇을 고를 때 미리 읽어 둡니다(`readLetters`). 돌리거나 휜 글자, 기기 글꼴은 상자에만 붙습니다.

**길이 자**(N-22, `doc`의 `addScaleBar`): 잰 축척이나 문서의 단위로 너비의 1/5쯤 되는 반듯한 길이(1·2·5의 배수)의 막대와 글을 왼쪽 아래 레이어 하나로 넣습니다. 에이전트는 `measurements`의 `bar`.

## 여러 개 함께

**여러 개 함께**: ⇧·⌘-클릭이나 상자로 여러 개를 고르거나(`usePicked`), 판(레이어)을 고르면 캔버스에 그것들을 감싸는 상자 하나(`GroupHandles`)가 나옵니다. 고른 것 중 하나를 끌면 모두 옮겨지고(`CanvasPicker`의 `together`), 모서리는 상자 기준으로 모두의 위치와 크기를 바꾸고(비율 유지, Shift는 자유, Alt는 가운데 기준), 위 손잡이는 모두를 돌리고, 방향키는 모두를 옮깁니다. 편집은 `doc`의 `transformSteps(문서, ids, { from, to, rotation, size })` 하나이고 끌기 하나가 Undo 하나입니다(끌기 시작의 문서에서 계산해 쌓이지 않고, 바뀐 값만 지금 문서에 얹어(`replayChange`) 그 사이 에이전트가 고친 것이 남음). 상자마다 그룹의 아핀 변환(`groupAffine`)을 상자의 변환 뒤에 이어 붙이고 엔진의 `placementFromAffine`으로 상자(가운데·크기·회전·x 기울기·뒤집기)를 한 번 읽어 내므로, 돌린 상자를 한쪽으로만 늘리면 일러스트레이터처럼 기울어진 평행사변형이 됩니다(RT-108). Transform Each(`transformOne`)도 같은 길입니다. 고정 위치 글자는 Align처럼 움직이지 않습니다. 에이전트는 MCP `transform`(`to` 상자 또는 `by`·`scale`·`rotate`).

## 고정 위치 글자의 상자

**고정 위치 글자의 상자**: `text` 레이어는 `handles.anchor`로 고정 위치(오른쪽 아래 등)에 그려진 상자(`anchoredBox`)를 알립니다. 캔버스는 그 자리에 상자를 그리고, 끌면 `position: 'free'`와 상자를 한 번의 편집(`editStepProps`)으로 바꿉니다. Settings에서 Anywhere를 골라도 상자가 글자가 있던 자리에서 시작합니다(`freeWhereItWas`).
