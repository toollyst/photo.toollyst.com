# 에디터의 공통 동작(features/)

AGENTS.md의 워크스페이스 구조 표에서 옮긴 자세한 설명입니다. 규칙은 [AGENTS.md](../../AGENTS.md)에 있습니다.

`packages/editor/src/features/` — `open-photo`(빈 캔버스 New canvas: 홈의 New canvas ⌘N·desktop File › New Canvas ⌘N, SNS·인쇄 300 dpi·화면 크기 또는 직접, 흰색·검정·색·투명, 그 크기의 PNG를 사진으로 엶. 8비트 HEIC는 열 때 JPEG로 바꿈(Safari는 자체 디코딩, 나머지는 libheif를 CDN에서 불러옴). 10·12비트 HEIC·AVIF는 그 깊이로 엶([files.md](files.md)의 깊은 HEIC·AVIF). 카메라 RAW(`isRaw`: 확장자 26종)는 열 때 PNG로: LibRaw(`cdnConfig.libraw`, libraw-wasm 1.6.0, pthread 빌드)를 자기 워커에서(CDN 주소에서는 워커를 못 띄우므로 페이지가 만든 blob 모듈이 glue를 import하고, 스레드도 `mainScriptUrlOrBlob`의 blob으로) 카메라 화이트 밸런스·sRGB 원색의 선형 16비트로 받고 엔진의 `developRaw`(`core/color/raw-develop.ts`: 밝은 0.5%를 뺀 곳을 0.9로, 올리기만 최대 3스톱, 0.8부터 하이라이트를 색조 그대로 굴림)가 8비트로. 작업은 RAW 파일 자체를 가리킴. E2E는 `stubRawDecoder`. TIFF는 엔진의 `decodeTiff`(`codecs/tiff.ts`, 의존성 없음: 스트립·타일, 두 바이트 순서, LZW·PackBits·Deflate, 8·16비트)로 PNG로 바꿔 엶(작업을 다시 열 때도). 내보내기 형식은 JPEG·PNG·WebP·AVIF·TIFF(`encodeTiff`, LZW + 예측기)·GIF와 PNG-8(포토샵의 Save for Web: `encode` 레이어의 `format: 'image/gif'`, PNG의 `png8`, 둘의 `colors` 2–256·`dither`; 엔진 `codecs/gif.ts`의 `indexColors`(애니메이션 GIF와 같은 팔레트, 같은 색은 한 번)를 `encodeGif`·`codecs/png8.ts`의 `encodePng8`(팔레트 PNG, 투명은 tRNS 한 칸, CompressionStream의 zlib)이 씀; "원본과 같게"인 GIF 원본은 PNG로)(`render/encode.ts`의 `toBlob` 한 곳이라 용량 맞춤도 같음). **비트 수**(P6, [high-bit-pipeline.md](../high-bit-pipeline.md)): `encode` 레이어의 `depth`(Auto·8·16·32; Auto는 원본의 것이고 32비트 엔진(P7) 전까지는 8). PNG는 16(PNG-8은 8), TIFF는 32(부동소수점: 선형 빛과 선형 sRGB 프로필, 포토샵의 32 Bits/Channel처럼)까지 담고, 더 물으면 담는 만큼(PNG에 32면 16, 알림), 다른 형식은 8. 판단은 `layers/encode/spec.ts`의 `outputBitsOf` 한 곳. 깊은 파일은 `codecs/deep-file.ts`의 `encodeDeepFile`(float 그림을 받아 `encodePng16`·`encodeDeepTiff`로)이 쓰고 Deflate는 파일 워커(`deflateOnFiles`, TIFF는 스트립마다 함께). P7 전까지는 8비트 엔진의 바이트 / 255를 담아 그 단계 그대로의 올바른 파일이고, P7에 GPU의 `floatPictureOf`가 바로 들어감. 에이전트는 `export`의 `bits`(8·16·32): 그 사진의 파일 형식이 담으면 그 형식, 아니면 TIFF로, 저장된 파일을 다시 읽지 않고 레이어에서 다시 그림(`doc`의 `bitsRender`, 에디터의 `exportedFile(…, bits)`; 대지·분할은 그 비트 수의 파일들의 ZIP, 비디오·애니메이션·PDF는 거절), desktop `save_file`의 `bits`도 같음. 출력 레이어의 숨은 `profile`(숫자가 속한 RGB 공간)이면 파일을 쓸 때 그 프로파일을 넣음(32비트 TIFF는 그 공간의 선형 빛과 선형 프로파일); 해상도는 `withDensity`가 JPEG·PNG·TIFF(태그만 제자리에서)에. GIF는 첫 프레임을 사진으로 엶. `.svg`는 그림이 아니라 레이어로 엶(`openSvg`: 그림의 크기인 투명 캔버스(긴 변이 1000 px보다 작으면 키움, 한 변 MAX_CANVAS를 넘으면 그 크기로 줄이고 말함); 열린 사진 위에는 `putSvgOnPhoto`, Undo 하나; 못 가져온 것은 toast). `.pdf`도 그림이 아니라 레이어로 엶(`openPdfFiles`, 일러스트레이터처럼): pdf.js 3.11.174(`cdnConfig.pdfjs`, `shared/lib/pdfjs.ts`의 `loadPdfJs`: SVG로 그리는 마지막 버전, 자기 워커: desktop 페이지는 CDN 주소로 워커를 못 띄우므로 워커의 글을 받아 blob으로 띄움; 그림은 ImageBitmap이 아니라 픽셀로 받아야 SVG가 그림: `isOffscreenCanvasSupported: false`)가 쪽마다 SVG로 그리고 `openSvg`가 레이어로, 쪽마다 사진 하나(20쪽까지, 96 px/inch), 에이전트의 `open_image`는 `pages`로 모든 쪽의 id; 일러스트레이터 파일 `.ai`(`application/illustrator`)도 같은 길(기본인 PDF 호환으로 저장한 것은 안이 PDF, 아니면 PDF 호환으로 다시 저장하라고 알림; desktop File › Open·Finder도 `.pdf`·`.ai`); E2E는 spec 안의 대역이 node_modules의 같은 버전을 줌. 드롭하거나 붙여넣은 `.cube` 파일은 편집 중인 사진에 LUT 단계로 들어감(`StudioShell`이 `handleLutFiles`로 정함). 붙여넣은 `.psd`·`.toollyst`도 열림), `edit-steps`(레이어 키와 메뉴 `runLayerAction`, 굽기 `bakeLayers`; 모든 사진에 복사는 에이전트의 `copy_to_all_photos`), `undo-redo`, `compare-view`(캔버스 표시), `step-form`(레이어의 폼: 묶음, 접기, 되돌리기, 줄의 폭은 아래 "레이어의 설정(S-03)". 두 열: 이름 왼쪽·컨트롤 오른쪽(`FORM_GRID`, 컨트롤마다 그 열의 subgrid라 묶음 안의 이름이 줄을 맞춤), 슬라이더는 이름·값 아래 가득, 넓은 컨트롤(곡선·사진·색 목록 등 `UNDER`)은 이름 아래. 기둥과 폰의 시트가 씀), `canvas-handles`(크롭 프레임, 오버레이 상자와 드래그 중 X·Y/W·H/각도 표시. 단계에 끌 수 있는 핸들이 있는지는 `stepHandles()`. `CanvasPicker`: 보이는 프레임에 그려진 텍스트·이미지·도형을 hover하면 윤곽과 이름, 클릭하면 그 단계를 선택. 프레임을 바꾸는 단계(crop, resize) 앞의 레이어는 고르지 않음. 수동 레이어를 선택하면 `ImageStage`의 `rulers`가 이미지 px 눈금자와 상자 범위를 보여 줌. 마스크는 `maskHandles()`: 사각형·타원은 점선 프레임(`RectHandles` `variant="mask"`), 선형 그라디언트는 두 점(`LineHandles`), 브러시는 칠하기(`BrushHandles`, Paint/Erase와 크기는 `useBrush`, 한 획이 Undo 하나). 상자와 마스크가 둘 다 있으면 마스크 종류를 고를 때 마스크 편집으로 넘어감(다른 도구를 쥐면 상자로 돌아감)), `add-layer`(`addLayer()`와 `layerMenu`, 비기너의 Add 시트가 씀; 그림 파일을 레이어로 `placePictureFile`), `download-image`(`exportedFile`·`fileFor`: 형식(JPEG·PNG·WebP)과 크기를 골라 만든 출력, 비기너의 Export가 씀. `downloadAllPhotos`: 모든 사진의 출력을 ZIP 하나로(기능 `export-all`). **설정으로 내보내기**(라이트룸의 Export): `doc`의 `export-settings.ts`(`ExportSettings`: 형식·품질·용량 한도, 크기(상자·치수(어느 방향이든)·긴 변·짧은 변·메가픽셀·%, px·in·cm·mm를 ppi로, 키우지 않음), 출력 선명하게(화면·무광·유광 × 낮음·보통·높음, 종이는 ppi로 반경), 메타데이터(none·copyright·all; 카메라·장소는 늘 뺌), 워터마크(글자, 또는 열린 다른 사진(로고)을 그 비율로, 또는 설정과 함께 둔 로고 `logo`(파일 id와 크기, `withKeptLogo`; 그 사진이 열려 있든 닫혔든 그 파일로 그림); 셋 중 하나, 아홉 자리·여백·불투명도), 파일 이름 템플릿(`{name}` `{n}` `{n:3}` `{date}` `{taken}` `{title}` `{caption}` `{rating}` `{camera}` `{width}` `{height}`), 기본 프리셋 `EXPORT_PRESETS`, 일러스트레이터의 Export for Screens `screens`(배율마다 원래 크기의 몫·형식·이름 뒤 접미사, `SCREEN_SCALE_SETS`의 iOS·Android·웹; `screenRuns`가 배율마다 한 번, 아트보드가 있으면 쪽마다 따로: 에디터가 아트보드 상자를 그림이 실제로 나온 크기에 비례해 키운(`exportedBoards`) `layer:artboards`를 붙여 `renderStepsFiles`로 쪽마다의 파일; 캔버스가 만드는 것보다 크게 물으면 그 크기로 만들고 말함: `exportSizing`의 `asked`, 사람에게 toast, 에이전트는 파일마다 `smaller`, 용량 한도가 픽셀을 줄인 것도), 색 공간(`colorSpace`)과 비트 수(`bits`: Auto·8·16·32, 형식이 담지 못하면 그 최대와 알림))가 `exportSteps`로 엔진 레이어(`resize` → `sharpen` → `text`·`image`·`bitmap`(둔 로고) → `encode`)가 되고, 에디터의 `exportPhotos`·`downloadPhotos`(`features/download-image/lib/export-photos.ts`: 사진마다 완성된 그림에 `renderSteps`, 하나면 그 파일, 여럿이면 ZIP)가 돌림. 프리셋은 `model/export-presets.ts`(앱의 것 + 사람의 것, 설정 `toollyst:export-presets`, 마지막 설정 `toollyst:export-last`). 라이트룸이 워터마크의 파일을 프리셋에 담듯, 프리셋과 마지막 설정은 사진 id를 두지 않고 그림 워터마크를 그 로고로 바꿔 둡니다: 저장할 때 열린 로고 사진의 완성된 그림을 PNG로(PNG가 아니면 엔진이 다시 만듦) 파일 저장소의 `export-presets/logos/<SHA-256>`에(`library/` 밖이라 Recent를 꺼도 남음, 내용의 해시라 여러 프리셋이 이름 지어도 한 파일), 로고를 먼저 쓰고 그것을 이름 짓는 설정을 나중에 씀. 어느 쪽이든 쓰지 못하면 새 로고를 지우고 프리셋은 그대로 두며 까닭을 말함("Couldn’t save the preset: …"; 로고 사진이 닫혀 있으면 그렇다고). 아무 프리셋·마지막 설정도 이름 짓지 않는 로고는 지움. 내보낼 때는 그 파일을 렌더의 에셋으로 넘겨 그림(`bringKeptLogo`), 그 사진이 열려 있지 않아도 됨. 기능 `export-photos`, MCP `export_photos`(`save`면 사람에게도 저장)·`export_presets`. 분할 출력은 파일마다, PDF 출력은 PDF로. `downloadSvg`: Download as SVG), `print-photos`(**라이트룸의 인쇄**, 창은 [automation.md](automation.md)의 "인쇄와 책": `doc`의 `print.ts`(`PrintSettings`: 종이(in·cm·mm)·여백·해상도, 격자(행·열·간격) 또는 직접 정한 칸(`cells`), `repeat`면 쪽마다 한 장을 모든 칸에(사진 패키지), 칸 채우기(Zoom to Fill)·맞게 돌리기(Rotate to Fit)·인쇄 조정(Print Adjustment: `adjust`의 밝기·대비 −100–100, 사진마다 그 상자의 사각형 마스크를 단 `adjust` 레이어라 종이·글은 그대로)·테두리(pt)·사진 아래 캡션(파일 이름 템플릿, `{caption}`도; 인쇄·책·슬라이드쇼의 글은 모두 라이트룸의 텍스트 스타일 `TypeStyle`(글자 레이어의 글꼴·굵기·기울임·자간, `typeStyleOf`)을 받음)·아이덴티티 플레이트(아홉 자리)·쪽 번호·재단선(선·모서리 표시)·인쇄 선명하게(무광·유광), PDF 하나나 쪽마다 JPEG; `PRINT_TEMPLATES`)를 `printPages`가 쪽마다 빈 쪽 위의 엔진 레이어(`image`(그 사진의 완성된 그림)·`shape`·`text`·`sharpen`·`encode`)로 만들고, 에디터의 `printPhotos`·`downloadPrint`가 쪽마다 그려(`PageMaker`) PDF(엔진의 `writePdf`, 종이 크기)나 JPEG(여럿이면 ZIP)로. 기능 `print`, MCP `print_photos`(`template`, `save`)), `slideshow`(**라이트룸의 슬라이드쇼**, 창은 [automation.md](automation.md)의 "인쇄와 책": `doc`의 `slideshow.ts`(`SlideshowSettings`: 슬라이드 크기(짝수 px, 한 변 16384까지; 비디오는 기기의 인코더가 받는 크기로, 줄면 말함)·여백(짧은 변의 %)·맞춤·채움(Zoom to Fill Frame)·테두리·배경색·뒤 사진(`backdrop`, 열린 사진을 덮어 깔고 불투명도)·글(`texts`: 파일 이름 템플릿, 아홉 자리, 높이의 %)·처음·끝 제목 슬라이드·슬라이드 초·페이드 초·`video`·`pdf`·fps·품질; `SLIDESHOW_TEMPLATES`)를 `slideshowSlides`가 슬라이드마다 빈 슬라이드 위의 엔진 레이어로(인쇄의 `placeInCell`·`placementOf`·`words`·`borderSteps`를 같이 씀), `slideshowLength`·`slideAt`(그 순간의 슬라이드와 다음 것으로 페이드한 몫)가 타임라인. 에디터의 `slideshowPhotos`·`downloadSlideshow`(`features/print-photos/lib/slideshow.ts`, 사진은 `page-photos.ts`를 인쇄와 같이 씀)가 슬라이드마다 한 번 비트맵으로 그린 뒤(사이에 JPEG 없음), 비디오는 프레임마다 그 순간의 슬라이드(페이드면 둘을 섞어)를 WebCodecs `VideoEncoder`(H.264, 없으면 VP9)로 인코딩해 엔진의 `writeMp4`(`codecs/mp4.ts`, 의존성 없음: 한 영상 트랙, `mdat` 다음 `moov`, `avcC`는 인코더의 것·`vpcC`는 직접)로, PDF는 슬라이드마다 한 쪽(96 px/inch). **음악**(라이트룸의 Slideshow › Music): 비디오에 소리 파일을 주면(사람의 파일은 내보낼 때만 읽고 두지 않음) 처음부터 `musicVolume`으로 슬라이드쇼(나 음악)의 끝에서 2초 동안 줄어들며 나오고(타임라인과 같은 `mixAudio`·`encodeAudio`), `fitToMusic`이면 `doc`의 `fittedToMusic`이 슬라이드 길이를 음악에 맞춤(0.1–60초). 기능 `slideshow`(`music`), MCP `slideshow_photos`(`template`, `save`, `music`: base64)), `book`(**라이트룸의 책**, 창은 [automation.md](automation.md)의 "인쇄와 책": `doc`의 `book.ts`(`BookSettings`: Blurb 크기(`BOOK_SIZES`)나 직접 정한 쪽·해상도·여백·배경·맞춤·채움, 쪽 레이아웃(`BOOK_LAYOUTS`: full(여백 없이 채움)·spread(사진 하나를 마주 보는 두 쪽에 반씩: 쪽 너비 두 배의 칸을 왼쪽은 0, 오른쪽은 −쪽 너비에)·one·two-across·two-down·three·four·six, 여백 안 0–1 칸)을 차례로, 표지(첫 사진을 끝까지, 제목 템플릿을 그 위에: 글꼴·굵기·기울임·자간·크기(pt)·자리(쪽 높이의 몫 `at`)·정렬; 그 밖의 글은 쪽 글의 0쪽), 캡션, 쪽 글(`texts`: 표지 다음 몇째 쪽, 위·가운데·아래, 정렬·크기·색, 캡션 템플릿), 배경 그래픽(`backdrop`: 열린 사진을 표지 말고 모든 쪽 뒤에 덮어 깔고 불투명도), 쪽 번호(표지 다음부터)·PDF·JPEG)를 `bookPages`가 쪽마다 그 레이아웃의 칸으로 인쇄의 `printPages`에 맡겨 만듦. 에디터의 `bookPhotos`·`downloadBook`(`lib/book.ts`)이 인쇄와 같은 `pagesFile`로 그려 저장. 기능 `book`, MCP `book_photos`(`save`)), `web-gallery`(**라이트룸의 웹**, 창은 [automation.md](automation.md)의 "인쇄와 책": `doc`의 `web-gallery.ts`(`WebGallerySettings`: 제목·설명, 썸네일 격자(정사각형으로 자르거나 제 모양, 열 수; 좁은 화면은 3·2열), 썸네일·큰 그림의 긴 변, 캡션 템플릿, 배경·글자 색, 글꼴(sans·serif), 품질)의 `webGalleryPages`가 스크립트 없는 사이트의 글(`index.html` 격자, 사진마다 `photos/001.html`: 큰 그림·캡션·이전·다음·격자로, `style.css`; 사람이 쓴 글은 escape)을, `webGalleryExports`가 큰 그림·썸네일의 내보내기 설정(JPEG, 긴 변, 키우지 않음, 메타데이터는 저작권까지)을 줌. 에디터의 `galleryPhotos`·`downloadGallery`(`download-image/lib/web-gallery.ts`)가 내보내기의 `exportEntries`(`exportPhotos`와 같이 씀: 사진마다 파일과 그 사실)로 `images/`·`thumbs/`를 만들어 ZIP 하나로. 기능 `web-gallery`, MCP `web_gallery`(`save`)), `duplicatePhoto`(`entities/photo`, 이름 뒤에 "copy"), `works`, `proposal`, `send-feedback`

## 편집기의 틀(S-01)

안 나(고른 것이 패널, 사용자 2026-12-23)이고 기획서는 [docs/build/items/S-01.md](../build/items/S-01.md)입니다. 코드는 `packages/editor-beginner`.

- **자리**: 창의 크기로 셋(`shared/lib/use/use-layout.ts`). 가로는 기둥이 오른쪽(`Column`: 기본 320, 1200 미만 창은 280, 280–480, 접기 ⌘.), 세로로 든 창은 사진 아래(`ColumnBelow`, 340), 폰은 한 줄(`PhoneRow`)과 시트(`ValueSheet`). 셋이 같은 조각을 씁니다: 제목 `Title`, 도구 `ToolRow`, 내용 `Values`. 폭·레이어 칸의 높이·접은 것은 이 기기에 기억하고(`shared/model/column.ts`의 `useColumn`), 접힌 채 옵션이 있는 도구를 쥐거나 레이어를 넣으면 펴집니다.
- **사진을 가리지 않음**: 늘 보이는 것(상단 바, 독, 기둥, 사진 줄, 폰의 한 줄)은 맞춘 사진과 겹치지 않고, 쥐고 고르고 값을 바꿔도 사진은 그대로입니다. 창마다의 크기는 `test-e2e/frame*.spec.ts`가 표대로 잽니다. 폰의 시트가 오가면 사진을 transform으로 옮기고 끝에 한 번만 배치하고 그립니다(`ImageStage`의 `glides`, `compare-view/lib/glide.ts`). 확대해서 사진이 독·사진 줄·폰의 아래쪽 밑으로 들어가면, 사진 위에서 끄는 동안만 그것들이 흐려져 누름도 받지 않고 놓으면 그 자리로 돌아옵니다(`shared/lib/use/use-aside.ts`).
- **레이어 목록**(`widgets/layer-stack`): 줄의 나무는 `doc`의 `layerTree` 하나이고 화면, 끌기, ⌥[·⌥], 에이전트의 `move`가 같이 씁니다. 하나만 든 레이어는 그것이 줄이고 그것에만 건 보정이 그 아래에, 여럿이 든 레이어는 묶음이고 든 것이 모두 그 아래에 나옵니다. 사진 자신의 보정·잇달은 리터치·블렌드가 만든 단계는 둘 이상이면 한 줄(`gathers`)이고 처음에는 접혀 있습니다. 레이어의 접힘은 문서(`StepGroup.folded`)에 있지만 편집이 아니라서 Undo에 들어가지 않고(`foldLayers`), 다시 열어도 그대로이고 PSD로도 갑니다. 고른 것이 접힌 곳에 있으면 저절로 펴집니다(`features/edit-steps/model/layer-list.ts`).
  - **끌기**(`ui/use-row-drag.ts`, 놓일 자리의 셈은 `model/drop-place.ts`): 줄 사이는 순서이고, 묶음의 끝에서는 좌우로 어느 단에 놓일지 고릅니다. 묶음의 가운데는 그 안, 다른 줄에서 0.45초 멈추면 "묶기 · 안에 넣기 · 마스크로" 셋이 나옵니다(`doc`의 `dropsOn`·`dropLayersOn`). ⌥는 사본, Escape는 그만, 가장자리에서는 저절로 스크롤. 손가락은 줄 끝의 손잡이로 끕니다. 두 줄 사이를 ⌥클릭하면 위의 것이 아래 것 안에만 보입니다.
  - **여럿**: ⇧는 이어서, ⌘는 하나씩, 손가락은 "여럿 고르기" 단추. 고른 것 모두에 하는 일(`doc`의 `layer-list.ts`: 숨기기·잠그기·지우기·복제·섞기·이름·색)은 저마다 Undo 하나입니다. 무대에서 고른 것과 같은 상태(`usePicked`)입니다.
  - 목록 아래의 한 줄(`LayerBar`)은 고른 것의 블렌드·불투명도(`MixButton`), 묶기, 잠금, 숨김이고 무엇을 골라도 같은 자리입니다. 보통이 아닌 섞기는 고르지 않은 줄에도 이름 아래에 나옵니다. 눈을 ⌥클릭하면 그 레이어만 보이고 다시 누르면 전처럼 돌아옵니다.
  - 줄의 오른쪽 클릭, 제목의 ⋯, 폰의 시트가 내는 것은 한 목록입니다(`shared/model/layer-actions.ts`의 `layerCommands`). 새 명령은 거기에 한 줄입니다.
  - 찾기(⌥⇧⌘F, `model/find.ts`)는 접힌 것까지 이름·종류·상태·색으로 거르고, 거른 채로 고르고 숨길 수 있습니다. "목록만 크게"는 기둥 전체를 목록으로 씁니다.
  - 이름은 두 번 누르거나 F2로 고칩니다. 사람이 지은 긴 이름은 그 자리에서 줄을 바꾸고 두 줄을 넘으면 스크롤합니다. 줄은 보이는 것만 그리고(`useRowWindow`), 줄마다의 내용도 보이는 것만 셉니다(`rowsOf`). 빠르기는 `BENCH=1 bash scripts/e2e-web.sh bench/layer-list --project=bench`로 잽니다.
- **지금 대상 하나**(`shared/model/stage/looking.ts`의 `useTarget`): 여럿 → 영역 → 고른 것 → 사진이고, 영역과 레이어와 사진 사이에서는 **마지막에 바뀐 쪽**입니다. 선택(`area`)이 바뀌면 영역, 고른 레이어가 바뀌거나 같은 레이어를 다시 누르면 그 레이어, 사진을 누르면 이미 골라져 있어도 사진이고, 자르기를 따라 옮겨진 선택은 바뀐 것으로 치지 않습니다. 제목을 누르면 다른 대상이나 "열린 사진 N장"으로 옮기고, 고른 것은 풀리지 않습니다. 영역의 제목은 모양이 하나면 "영역 · 사각형"(타원, 올가미, 전체), 아니면 "영역"이고(`shared/lib/area-name.ts`), 그 아래에 크기와 자리(`useSelectionBox`: 절반 넘게 고른 픽셀의 상자)가 있습니다. 글자나 모양 하나만 든 레이어는 사진에서 고르든 목록의 줄로 고르든 그 글자나 모양입니다(`doc`의 `selectedThing`, 기능은 `featureTargets`). 레이어 전체에 하는 것(아래로 병합, 클리핑 풀기)은 그때도 레이어에 걸립니다.
- **도구**(`@photo/editor`의 `shared/tools`): 쥐는 도구(`HeldTool`)와 한 번 하는 것(`OnceTool`)을 `pages/beginner-editor/model/tools.ts`에 한 줄로 등록합니다. 독이나 도구 줄의 타일(묶음이 `color`면 없음: 단추가 사진의 값 옆에 있음), 키와 설정의 Keys, "모든 기능" 맨 위의 도구 묶음, 옵션, Escape가 저절로 따라옵니다. `Options`는 값의 자리에, `Row`는 폰의 한 줄에 나오고 `Row`가 없으면 폰에서도 시트입니다(자르기). 사진에 쓰는데 `Options`가 없는 도구(스포이트)를 쥐면 무엇을 골랐든 사진의 값이 나오고 고른 것은 그대로입니다. 끝내지 않은 획은 `addPiece`, 끝내면 `finish`(지우기). 쥔 도구와 획은 사진마다 따로입니다. 사진을 자르는 도구는 `frames`에 그 레이어를 적으면 무대가 아무것도 자르지 않은 사진을 보정한 채로 깝니다(아래 "자르기와 기하"). 끝내지 않고 놓으면 버릴 도구는 `drops`(원근 자르기), 일할 것이 있는 사진에서만 "모든 기능"에 나올 도구는 `fits`(광각의 선)입니다. 오래 걸리는 일을 담는 도구(다각형, 자석 올가미)는 `keeps: true`입니다: Enter와 폰의 완료가 `finishPieces`로 닫기만 하고 도구는 손에 남고, `ready`가 아니라고 하면 닫지 않으며, 닫힌(`keepBack`) 바로 다음이나 버린 바로 다음의 Undo가 도구와 찍던 것을 돌려줍니다. 찍던 점이 있는 동안 H와 독의 손 타일은 빌려 쓰는 것입니다(`shared/lib/stage/lent-hand.ts`). 폰의 한 줄에서 `RowEnd`는 완료 옆에 붙어 있고 `Row`는 넘치면 옆으로 밀리며, 묶음에 도구가 여럿이면 줄의 맨 앞에서 고릅니다. `Row`가 있는 도구의 나머지 옵션은 `openOptions`로 시트에 띄우고, 닫아도 도구는 그대로입니다.
- **끌기**: 무대의 손잡이·상자·점·붓과 기둥의 레벨·커브·히스토그램은 모두 에디터의 `follow`(`entities/photo/lib/follow.ts`) 하나를 씁니다. 끌기 하나가 Undo 하나이고, Escape·pointercancel·두 번째 손가락은 그 끌기가 바꾼 것만 되돌리며, 에이전트가 그 사이 고친 것은 남습니다. 끄는 동안 기둥은 다시 그리지 않습니다(`useStill`). 끄는 것이 기둥 안에 있거나 거기서 읽히면(레벨의 손잡이, 사진에서 톤 찍기) `live`를 주어 기둥이 따라오고 폰의 시트도 남습니다. 누른 곳의 색을 먼저 알아야 하는 끌기는 `until`에 그 답을 주면 올 때까지 움직임을 들고 있습니다(아래 "사진의 색 읽기"). 끄는 중인지는 `useTools`의 `following`이 말합니다(`live`여도). 움직일 때마다 무대가 읽는 함수는 단계의 레이어를 `materialize`가 아니라 `doc`의 `stepLayers`(단계마다 한 번 만들고 얼린 것)로 읽습니다: 레이어가 아무리 많아도 움직인 것의 레이어만 한 번 만드는지 `packages/editor/test/features/stage-layers.test.ts`가 세고, 빠르기는 `BENCH=1 bash scripts/e2e-web.sh bench/editor-frame --project=bench`로 잽니다.
- **Escape는 한 번에 하나**(`useEscape`): 열린 목록·창 → AI 장면 → 끌기 → 기능의 값이나 "모든 기능"에서 뒤로(폰은 그다음 값 시트) → 칠한 획·찍던 점 → 쥔 도구 → 고른 레이어. 사진에서 고른 영역은 Escape로 풀리지 않습니다(⌘D와 단추로만).
- **기능 목록**(`widgets/column/ui/features.tsx`): `useFeatures`를 지금 대상으로 거르고 켠 것만. 켠 35개와 전용 화면이 있어 목록에 안 나오는 것(`'screen'`: 카메라 RAW, 화이트 밸런스 스포이트, 렌즈 프로필, 수평 맞추기, 영역을 그리는 도구 넷과 찾는 도구 넷 …), 나머지를 맡은 항목은 `shared/model/feature-state.ts`의 표 하나이고, 새 기능이 어느 쪽에도 없으면 시험이 실패합니다. 누르면 모두 에디터의 `pressFeature`를 지나 결과(기다리는 중, 할 일이 없음, 조건, 실패)를 한 번만 말합니다. 값을 먼저 받는 기능은 `registerFeatureForms`에 폼 한 줄이면 목록에 나오고, 내용 자리에서 뒤로와 적용(Undo 하나)을 얻습니다.
- **자기 칸**(`registerOwnParts`): 글자·도형·브러시·판이 폼 앞에 먼저 보여 주는 것. 거기 있는 값은 `omit`에 적어 폼에서 뺍니다. 레벨·커브·한계값 레이어(`features/tone-parts`, 아래 "레벨과 커브")와 색 혼합·포인트 색상·컬러 그레이딩·흑백 레이어(`features/color-parts`, 아래 "색"), 선명하게 레이어(`features/sharpen-part`, 아래 "선명도와 노이즈")도 자기 칸이 있습니다.
- **알림의 자리**: 편집기에서는 독 오른쪽의 빈자리(좁으면 독 위, 폰은 줄과 시트 위)에 뜹니다(`useSaidRoom`의 `--editor-said`, `editor.css`). 기둥과 시트를 덮지 않고, 사진을 조금 가려도 단추 말고는 손이 그대로 지나가 밑의 손잡이가 잡힙니다(`--editor-said-press`).
- **열린 사진 줄**(`widgets/photo-strip`): 사람이나 에이전트가 연 사진(`tabs`)이 둘 이상일 때. 넘길 때 앞 사진이 자기 상자와 이름으로 남아 있다가 새 사진의 그림이 준비되면 한 프레임에 바뀝니다(`useSteadyPhoto`, 400 ms를 넘으면 썸네일부터). 노출 맞추기는 줄의 다른 사진 모두에 걸리고 알림의 "모두 되돌리기"로 사진마다 그 편집만 되돌립니다.
- **시험**: 옛 화면에서 되던 것 20줄은 `test-e2e/selection/places.ts`가 기둥과 가장 작은 폰에서 줄마다, 등록 한 줄이 주는 것은 `registered.ts`가 시험용 도구·기능·자기 칸(`distribution-web/src/test-parts.tsx`)으로 봅니다.

## 기능 찾기(S-90)

- ⌘K나 상단 바의 돋보기. 도구, 할 수 있는 일, 사진과 고른 레이어의 값, 보기, 앱의 일, 추가할 것이 한 목록이고(`widgets/finder/model/commands.ts`), 화면들이 쓰는 같은 등록에서 만들어져 새 도구·기능·값은 저절로 들어간다.
- 화면이나 단추가 따로 있는 기능은 `model/where.ts`에 어디 있는지 한 줄(도구, 값의 묶음, 고른 것의 칸, 여는 것). 적지 않으면 컴파일이 안 된다. 다른 말(포토샵의 이름)은 `model/words.ts`.
- 세 프로그램의 메뉴에 적힌 이름은 `model/their-names.ts`(한국어는 `locale-ko/src/editor-finder.ts`). 우리 이름과 다른 것만 적고, 명령마다의 답은 [docs/menus](../menus/README.md)의 표. 같은 만큼 맞으면 지금 할 수 있는 것이 먼저다.
- 찾기는 추가 시트와 같은 `findItems`: 화면의 말과 영어로, 띄어쓰기 상관없이, 한글은 자모로 풀어 치는 동안에도, 초성만으로도.
- Enter 한 번에 첫 결과. 값은 묶음을 펴고 숫자 칸에 커서를 둔다(손가락에서는 자판을 올리지 않음). 지금 못 하는 것은 옅게 나오고 무엇이 먼저 있어야 하는지 말한다. 마지막에 쓴 여섯이 맨 위.
- desktop 앱의 메뉴(File, Edit, Layer, Select, View)는 같은 명령에서 나온다(`model/app-menus.ts`, 플랫폼 `AppMenu.showItems`): 못 하는 것은 옅고, 사람이 바꾼 키가 보인다. Mac에서는 ⌘·⌥가 없는 키를 메뉴에 보이지 않는다.
- 이름으로 부르는 명령도 그 키의 처리기가 받는다(`pressCommand`).
- 함께 생긴 키: ⌘1(100%), ⌘S·⇧⌘S(프로젝트 저장), ⇧⌘D(다시 선택), ⌘U(자동), ⇧⌘U(자동 화이트 밸런스), ⌥⇧⌘B(흑백), 백틱(묶음의 다음 도구), 마스크를 쥔 동안의 ⇧⌘I(마스크 반전). 값의 이름을 두 번 누르면 처음으로, 묶음의 이름을 ⌘(Ctrl)과 함께 누르면 모두 펴고 접는다.
- **누르면 무엇인가 됨**(S-92): 할 수 없는 명령은 목록에서 까닭을 말하고, 안내선·붙기·잘린 곳처럼 눈에 안 보일 수 있는 전환은 켜고 꺼진 것을 말한다. 메뉴의 명령은 `LayerCommand.why`, 기능은 `doc`의 `applies`, 값의 자리가 나오지 않으면 `reveal`의 `missed`. 한 레이어를 까는 기능은 `where.ts`의 `does` 하나로 그 이름과 기능의 이름 모두로 찾힌다. 단위 시험(`finder.test.ts`)이 모든 명령이 어느 장면에선가 되는지, E2E(`every-command.spec.ts`)가 일곱 장면에서 하나씩 눌러 무엇인가 보이는지 본다. 새 명령은 저절로 들어간다.
- ⌘O(사진 열기)와 ⌘N(새 캔버스)은 홈과 편집기 어디서나 듣는다(`pages/studio/lib/opening-keys.ts`).
- **값의 슬라이더**: 누른 때부터 놓을 때까지가 한 끌기다(에디터의 `followSlider`). 얼마나 쉬었다 이어도 Undo 하나이고, 끄는 중의 Escape나 취소는 처음 값으로 돌리고 놓을 때까지 가만히 둔다. 새 슬라이더는 shadcn의 것 대신 `@photo/ui-fields`의 `ValueSlider`를 쓴다: 손잡이에도 이름이 있다.
- **손가락이 누르는 칸**: 값과 옵션이 놓이는 자리(`Values`)는 `editor.css`의 `finger-tall` 하나로 칸·목록·단추·스위치를 44 px로 만든다. 자기가 그린 작은 손잡이는 `pointer-coarse:after:`로 누르는 자리를 넓힌다. `settings-panels`의 `hardToPress`가 모든 레이어의 설정에서 44 px보다 낮은 것과 이름 없는 슬라이더를 찾는다.

## 복사하고 붙여넣기(S-93)

- 창의 `copy`·`cut`·`paste` 이벤트를 받는다(`pages/beginner-editor/lib/use-copy-paste.ts`): 키, 앱의 Edit 메뉴, 브라우저의 메뉴가 모두 이 길. 메뉴와 찾는 창은 같은 함수(`shared/model/copying.ts`의 `copyHere`·`cutHere`·`pasteHere`)를 부른다.
- 무엇을 복사하나: 고른 것이 사진의 한 부분이면 그 부분을 레이어로(⌘J와 같은 셈), 아니면 고른 레이어. 복사한 것은 에디터의 `widgets/copy-paste`가 창이 닫힐 때까지 에셋째 지니므로 원래 사진을 닫거나 고쳐도 된다. 만드는 동안 붙이면 끝나기를 기다린다.
- 자리: 있던 자리에 같은 픽셀 크기로, 고른 레이어 바로 위(`doc`의 `pasteElement`). 다 안 들어갈 때만 줄인다. 여럿은 여럿으로.
- 같은 사진에는 따르던 견본·원본·다른 레이어를 읽는 것이 그대로, 다른 사진에는 혼자 서는 것이 붙는다. 그럴 수 없으면(다른 레이어를 보고 그리는 것) 까닭을 말한다.
- 시스템 클립보드에는 그 그림(PNG)을 준다. 창을 떠났거나 글자를 복사한 뒤에는 클립보드의 그림이 우리가 준 것인지 견주어(크기와 48 px로 줄인 그림) 더 새 것을 붙인다.
- 다른 앱의 그림은 이미지 레이어, SVG 글은 그 레이어들, 다른 글은 글자 레이어. PSD·HEIC·LUT·프로젝트 파일은 홈에서처럼 연다.
- 다른 자리(N-23, `doc`의 `layers/paste.ts`): 선택 안에(⌥⇧⌘V)와 밖에는 선택이 마스크인 레이어를 새로 만들고 붙인 것을 그 안에서 고른 채로 두므로 끌면 그림만 움직인다(선택과 겹치지 않으면 선택의 가운데로). 고른 것의 뒤에. 모든 쪽에는 쪽의 왼쪽 위부터의 거리를 지키고, 원래 것이 남은 쪽은 건너뛴다. 단추는 저마다 그 일이 되는 곳에만 나온다: 선택의 묶음, 레이어의 메뉴, 사진의 ⋯, 찾는 창.
- 보이는 그대로 복사(⌥⌘C): 사진에는 아무 일도 생기지 않는다. 선택이 있으면 ⌘C와 같다.
- 코드로 복사(레이어의 메뉴): CSS는 엔진의 `css/layer-css.ts`(도형과 경로, 글자, 불투명도, 섞임, 그림자와 획)이고 담지 못한 것은 `/* Not in CSS: … */`에 이름으로 남긴다. SVG는 그 레이어만 든 그림.
- 에이전트는 `layer`의 `copy_to`(`with`: 사진 id, `name`: `under`·`inside`·`outside`·`pages`)와 `css`.

## 여러 장을 레이어로, 바뀐 파일(N-23)

- **한 사진의 레이어로 열기**(`widgets/merge-photos/model/layers.ts`의 `stackAsLayers`): 홈에서 고른 사진이나 열린 사진을 가장 넓고 높은 것에 맞춘 투명한 캔버스에 하나씩, 화소 그대로, 첫 사진이 맨 위. 손대지 않은 JPEG·PNG·WebP는 그 파일을 참조하고, 나머지(RAW, HEIC, 보정한 것)는 완성된 그림을 앱이 만든 픽셀로 둔다. 에이전트는 `merge_photos`의 `layers`.
- **레이어마다 파일로**(찾는 창, 앱의 File 메뉴): 보이는 레이어를 모두 에셋(S-82)으로 만든다.
- **바뀐 파일**(`features/open-photo/model/changed-files.ts`, 셸이 시작): 창에 돌아올 때와 다른 사진을 보일 때 그 사진이 읽은 파일의 크기와 바뀐 때를 견주고(읽지 않음), 다르면 이름으로 한 번 말한다. 다시 읽으면 레이어의 그림만 새 에셋으로 바뀐다(`doc`의 `readAnew`: 화면에서의 너비, 가운데, 마스크, 효과는 그대로, Undo 하나). 사진 자신의 파일이면 작업을 닫고 다시 연다(Recent가 켜져 있을 때). 프로젝트 안의 것은 프로젝트의 저장이 맡는다.

## 잠그기, 잇기, 여럿의 값(S-94)

- **잠그기**는 전부(`Step.locked`)와 일부(`holds`: `place` 자리, `content` 그려진 것, `clear` 빈 곳). 레이어와 묶음에 붙고, 묶음의 것은 안의 것에 모두 걸린다. 막는 곳은 `doc`의 `withinLocks`(`locks.ts`) 하나이고 `settle`이 부르므로 손, 에이전트, 새로 만드는 편집이 저절로 걸린다. 잠근 것의 값은 앞의 것으로 되돌리고, 무엇이 막았는지는 스토어가 한 번 말하고(`kept-back.ts`) 에이전트는 `note`로 듣는다.
- 새 값이 자리를 말하면 `locks.ts`의 `PLACE`에, 얹히는 방식이면 `isLaid`에 한 줄. 나머지는 그려진 것이다.
- 잠근 것도 따라가야 하는 편집(쪽 옮기기, 전역 색과 스타일, 레이어 구성, 데이터 세트, 받아들인 제안)은 `Edit.overLocks`를 준다. 자르기를 따라가는 것은 그 뒤(`settleOn`)라 걸리지 않는다.
- 빈 곳을 잠근 칠에는 획이 `onPaint`로 들어가 이미 칠한 곳의 색만 바꾼다(투명도는 그대로). 칠이 아닌 레이어면 새 칠이 그 레이어 모양으로 잘린다. 끄는 동안의 화면은 `brush-tool/model/clear.ts`.
- **잇기**는 같은 `tie`를 지닌 것들(`ties.ts`). 여럿을 옮기는 셈(`moveAll`)과 하나를 상자·숫자로 옮긴 편집(`withLinked`)이 함께 데려간다. 순서와 묶음은 그대로.
- **여럿의 값**: 같은 종류면 그 종류의 칸 전부(`widgets/column/ui/many-values.tsx`). 첫째의 값을 보이고, 첫째만 바꾼 편집을 스토어가 나머지에도 편다(`setTogether`, `doc`의 `spreadOver`). 저마다의 것(글, 경로, 획, 그림, 자리)은 `spread.ts`의 `ITS_OWN`과 `PLACE`. 종류가 섞이면 칠·선의 색과 굵기(`paintLayers`).
- **변형 되돌리기**(`resetTransform`): 돌리기, 뒤집기, 기울이기, 원근, 휘기를 떼고 상자는 그대로. 통째로 옮긴 레이어는 그려진 자리로.
- **고른 곳은 그대로**: 아래 레이어가 바뀌어도 이미 고른 곳의 그림을 쓴다(`area-kept.ts`). 그리기 전에 바뀌면 바뀌기 전의 사진으로 그리고(`keep-pictures.ts`의 `noteChange`), 그것으로 하는 일은 `selectionKept`를 기다린다. 같은 것을 다시 고르면 지금 사진에서 찾는다.

## 현상 패널(S-10)

사진을 고르면(또는 고른 것이 없으면) 기둥과 폰의 시트에 나오는 사진 자신의 값(`packages/editor-beginner`의 `features/develop`, 기획서 [docs/build/items/S-10.md](../build/items/S-10.md)). 한 값은 한 번만 나오고, 사람·자동·스포이트·에이전트가 모두 그 자리에 씁니다.

- **묶음과 순서**: 맨 위에 히스토그램(아래), 자동과 누끼 단추, 그 아래는 `lib/groups.ts`의 목록 하나. 빛(이름 줄에 프로필 고르기) → 색(이름 줄에 흑백, 화이트 밸런스 줄에 자동과 스포이트) → LUT(S-13) → 효과(비네팅과 그레인, 저마다 접힌 자세히) → 레벨 → 커브 → 색 혼합(흑백이면 흑백 혼합) → 포인트 색상 → 컬러 그레이딩 → 선명도 → 노이즈 → 렌즈 → 원근(S-15, 아래 "자르기와 기하") → 카메라 보정. **새 묶음이나 값은 이 목록에 한 줄**이고, 이름을 바꾸거나(`name`·`short`) 처음을 달리 두거나(`start`) 눈금에 색 띠를 줄 수 있습니다(`track`: `editor.css`의 `band-temperature`·`band-tint`·`band-color`). 줄마다의 슬라이더가 아닌 묶음은 `Own`에 자기 컨트롤을 적습니다(레벨, 커브, 색 혼합, 그레이딩): 줄은 그대로 있어 바뀐 수·되돌리기·잠금이 거기서 나옵니다. 레이어가 원하는 만큼인 묶음은 `Many`(포인트 색상): 바뀐 수는 레이어의 수이고 되돌리면 모두 지웁니다. 값이 처음이면 할 일이 없는 레이어(LUT)의 묶음은 `goes`: 되돌리면 단계째 없앱니다. 값 하나에 딸린 것은 그 줄의 `more`(접히는 자세히)와 `Under`, 묶음의 값들 위에 놓는 것은 `Lead`, 스위치로 켜고 끄는 레이어는 `switched`(켠 동안만 나오는 줄도 `switched: true`). 화면 밖의 묶음은 스크롤해 올 때 그립니다(`SettingGroupSection`의 `content-visibility`): 폰의 시트를 여는 시간이 묶음 수를 따라 늘지 않습니다.
- **사진 자신의 것**: `doc`의 `own.ts` 하나가 정합니다. 첫 판 아래, 그룹 밖, 마스크가 없는 그 종류의 첫 단계(`ownStep`). 마스크가 붙은 것과 둘째부터는 얹은 것이라 패널의 값이 아닙니다. 포인트 색상만 몇 개든 모두 사진 자신의 것입니다(`ownStepsOf`). 읽는 것만 하는 부분은 `own-steps.ts`이고 `isStepOn`이 그 위에 있습니다.
- **그리는 순서**: 새로 생기는 단계는 `ownIndex`의 자리(사진 쪽(`raw` → `denoise` → `lens-correction`, [photo.md](photo.md)의 "사진 쪽 단계의 차례") → 캔버스 → `noise-reduction` → `sharpen` → `adjust` → `tone` → `presence` → `calibration` → `black-white` → `mixer` → `point-color` → `levels` → `curve` → `color-grading` → `lut` → `vignette` → `grain`)라 만진 순서와 상관없이 같은 그림입니다. 추가 시트와 에이전트의 `add_layer`(레이어가 없는 사진에서)도 같은 규칙(`ownPlace`)으로 그 자리에 넣습니다. 모델이 도는 단계(`runsModel`) 밑에는 새로 넣지 않습니다. **사진 자신의 값인 새 레이어는 `OWN_ORDER`에 한 줄**. 화면의 묶음 순서와는 따로입니다.
- **RAW**: 노출·색온도·틴트가 카메라 데이터에 걸립니다([photo.md](photo.md)의 Camera RAW). 읽는 동안 그 줄과 자동 노출 스위치만 꺼지고, 못 읽으면 까닭과 다시 시도가 나옵니다.
- **접기**: 여닫은 것은 `settings()`의 `toollyst:setting-groups`에 `develop`으로. 접힌 묶음에는 바뀐 값의 수.
- **되돌리기**: 값·묶음은 `resetOwnValues`, "값을 처음으로"는 `startOver`(패널의 단계를 지우되, 같은 종류를 위에 얹어 두었으면 값만 처음으로, `raw`는 남김). 늘 Undo 하나. 비네팅의 처음은 레이어의 45가 아니라 0입니다. 흑백과 찍은 색도 지웁니다.
- **숨기거나 잠근 레이어**: 값을 움직이거나 자동·스포이트를 눌러도 문서는 그대로이고, 패널 위에 까닭과 "다시 켜기"(`releaseOwn`)가 나옵니다(`HeldNote`). 자기 단추로 켜고 끄는 것(흑백, AI 노이즈 제거, 찍은 색의 눈: `own.ts`의 `SWITCHED`, 켜고 끄기는 `switchOwn`)은 꺼져 있어도 막힌 것이 아니고, 잠갔을 때만 말합니다.
- 값마다 한 줄(`Value`)이고 자기 값이 바뀔 때만 다시 그립니다. 폭이 32rem을 넘으면(세로 태블릿) 두 줄씩, 읽는 순서는 줄 먼저입니다.
- **0에서 채우기**(S-95): 0의 양쪽으로 가는 슬라이더는 모두 0에서 값까지만 채워집니다. 화면이 하는 일은 없고 `@photo/editor`의 `shared/lib/from-zero.ts`가 슬라이더의 범위와 값에서 셈해 `fill-from-zero` 유틸리티(`editor.css`)로 칠합니다.
- **자주 쓰는 값**(S-95): 사진의 ⋯ "자주 쓰는 값 고르기"를 켠 동안만 값마다 별이 나옵니다. 별을 단 값은 맨 위의 묶음에 단 순서대로 모이고, 제자리에도 남아 어디서 바꾸든 같은 값입니다(`DevelopRow.twice`). 이 기기의 설정(`toollyst:favorite-values`)이고 모든 사진에서 같습니다(`shared/model/favorites.ts`).

### 선명도와 노이즈(S-14)

기획서 [docs/build/items/S-14.md](../build/items/S-14.md).

- **100%로 보기**(`shared/ui/see-at-100.tsx`, 두 묶음의 맨 위): 보던 곳을 가운데로 100%(사진 픽셀 하나 = 화면 픽셀 하나, [canvas.md](canvas.md)의 확대·이동), 다시 누르면 누르기 전의 배율과 자리(`shared/model/stage/at-100.ts`). 맞춤이 꼭 100%인 사진에서만 꺼 둡니다: 배율 2인 화면에서 200%로 맞는 작은 사진과 새 캔버스는 눌러 100%로 갑니다. 100% 이상에서 끄는 값이 사본으로 그려질 때는 어느 레이어나 값 때문인지 한 줄(`soft-because.ts`, 엔진의 `partReaches`에 물음).
- **가장자리 보기**: 마스킹을 ⌥를 누른 채 끌면 사진 자리에 흑백 마스크, 손가락과 키보드는 그 아래 단추(`EdgesButton`, 상태는 `shared/model/stage/edges-view.ts`). 히스토그램의 ⌥ 보기와 같은 캔버스(`ClippingMarks`)에 나옵니다. 묶음을 접거나 다른 것을 고르면 꺼집니다. 얹은 선명하게 레이어도 같은 칸(`features/sharpen-part`).
- **시작값**: 선명도 양 0·세부 25, 노이즈 감소의 색상 0(레이어는 25), 그레인 양 0. 에이전트가 넣는 레이어의 처음 값은 그대로입니다.
- **AI 노이즈 제거**(`shared/ui/own-model.tsx`, `shared/model/own-model.ts`: 사진 자신에 거는 모델의 스위치 하나. 흔들림 줄이기(`AI_SHAKE`)도 같은 것이고, 새 모델은 `OwnModel` 하나): 스위치 하나. 켜기 전에는 아무것도 받거나 돌리지 않고, 모델이 없으면 받기 칸(`ModelsCard`)이 나와 다 받으면 이어서 켭니다. 받기 칸은 늘 통째로 보이게 옵니다(`shared/lib/stage/show-whole.ts`: 스위치로 켜면 모자란 만큼만, 추가 시트에서 부르면 묶음 이름부터). 켜면 세기 70(진짜 고감도 사진에서 50·70·100을 나란히 보고 고름: 피부와 돌의 결이 남음), 꺼도 세기는 남습니다. 바닥에 사진이 없으면 까닭만.
- **오래 도는 것의 진행**(`shared/ui/long-layer.tsx`): 무대 위쪽 가운데, 사진 밖(무엇을 찾는 중의 알약과 아래위로)과 묶음 안에 한 일의 수·남은 시간·멈추기. 멈추기는 스위치를 끄는 것과 같습니다(Undo 하나, 값은 그대로). 다만 이 창에서 편집이 넣고 아직 한 번도 다 그려지지 않은 레이어(방금 한 둘레로 채우기)는 없어져 누르기 전으로 돌아갑니다(에디터의 `drawnFirst`: 작업·프로젝트·복제로 열린 것, 지웠다가 되돌린 것은 아님). 에이전트의 제안을 그리는 것이면 멈추기 없이(버리면 멈춤) 같은 자리에. 화면 읽기에는 하는 일만 말하고 수는 진행 막대의 값입니다.

### 히스토그램과 잘린 곳(S-11)

기획서 [docs/build/items/S-11.md](../build/items/S-11.md). 화면은 `features/develop/ui/photo-histogram.tsx`, 모양을 셈하는 순수 함수는 `shared/lib/histogram.ts`.

- **자리**: 대상이 사진일 때 내용 칸의 맨 위 80. 옆 기둥에서는 붙어 있고(`--over`가 그 높이를 말해 그 아래 붙는 것과 스크롤이 비켜 감), 세로 태블릿과 폰에서는 값과 함께 스크롤됩니다. 바탕은 두 테마 모두 어둡습니다(`dark`): 세 채널이 모두 잘린 곳의 알림이 흰색이라서.
- **세는 그림**: 사진 자신의 것(`ownPictureOf`: 첫 판 아래의 마지막 단계). 얹은 글자의 흰색이 하늘이 날아갔다고 말하지 않습니다. 바닥에 사진이 없으면(새 캔버스, PSD·SVG, 그것을 저장했다가 다시 연 프로젝트) 완성된 그림이고, 그때는 끄는 자리가 없습니다. 바닥이 비었는지는 출처가 아니라 연 그림으로 가릅니다(`shared/model/stage/counted-picture.ts`의 `useBlankBottom`: 한 가지 색이거나 투명. 콜라주·파노라마가 바닥을 채우면 아님).
- **세는 일**: `shared/model/stage/counting.ts` 하나가 렌더 워커에 묻습니다(엔진의 `renderEngine.count`, `render/histogram.ts`). 한 번에 하나이고, 끝나면 그때의 가장 새 그림. 끄는 동안은 맨 위의 것만 긴 변 512로 100 ms마다, 그 사진의 계산이 끝나면(`computing`) 보이는 것을 모두 원본에서 1024로. 안 보이면 묻지 않습니다(`useSeen`). 새로 세는 것이 필요하면 `useLevels(사진, 단계)`를 부릅니다. 큰 그림은 화소를 섞지 않고 뽑아 셉니다(엔진 `core/color/histogram.ts`의 `pickedPixels`·`countLevels`): 섞으면 잘린 화소가 사라집니다. 에이전트의 `sample`이 같은 물음으로 답해 두 수가 같습니다.
- **끌어서 고치기**: 마우스와 펜으로 폭의 0–10% 블랙, –30% 섀도, –70% 노출, –90% 하이라이트, –100% 화이트. 히스토그램의 폭이 슬라이더의 범위입니다. 손가락은 세모와 스크롤만.
- **잘린 곳**(`shared/model/stage/clipping.ts`): 위 모서리의 세모가 어느 채널이 잘렸는지 색으로 알리고, 누르면 사진에 하이라이트는 빨강, 섀도는 파랑으로 표시합니다. 켠 것은 사진을 넘겨도 남고 앱을 다시 열면 꺼집니다. 빛의 다섯 값과 레벨의 두 점을 ⌥를 누른 채 끌면 잘린 채널만 보입니다(`aloneWhileAlt`, 값마다 `loses`). 무대 위의 캔버스 한 장(`widgets/beginner-stage/ui/clipping-marks.tsx`)이라 밑의 사진은 늘 있고 파일에는 들어가지 않습니다. 대상이 사진이 아니거나, 옵션이 있는 도구를 쥐었거나, 제안을 보는 동안은 감춥니다. 같은 캔버스가 "걸리는 곳"도 보이고(아래 "색"), 앞서는 차례는 제안 → ⌥ 보기 → 걸리는 곳 → 잘린 곳입니다.

### 스코프와 색의 숫자(N-03)

기획서 [docs/build/items/N-03.md](../build/items/N-03.md). 히스토그램 칸의 오른쪽 아래 단추(`features/develop/ui/scope-menu.tsx`)로 히스토그램·벡터스코프·파형·RGB 퍼레이드 가운데 하나를 고르고, 고른 것과 색의 표기(RGB·HSB·Lab·Hex)는 `settings()`에 남습니다(`shared/model/stage/scope-look.ts`).

- **셈**: 순수 함수는 엔진 `core/color/scopes.ts`(`countScope`, 그림으로는 `scopePicture`). 벡터스코프는 Rec. 709의 Cb·Cr이고 빨강이 위, 파랑이 오른쪽이며 가운데를 두 배로 볼 수 있습니다. 피부색 선은 123°, 둘레의 띠는 좌우 9°입니다. 렌더 워커의 `count`가 히스토그램과 같은 그림, 같은 때, 같은 크기로 함께 셉니다(`counting.ts`의 `useCounted`). 눈금과 선은 화면이 위에 그립니다(`ui/scope.tsx`).
- **선택한 곳만**: 선택이 있으면 네 보기 모두 그 안의 픽셀만 셉니다(`shared/model/stage/selected-within.ts`). 칸에 그렇다고 적히고, 색이 있으면 피부색 선에서 몇 도 떨어졌는지도 적힙니다(엔진의 `fromSkin`).
- **마우스 아래의 색**: 어떤 도구를 쥐고 있어도 사진 위의 색이 칸 안에 숫자로, 벡터스코프와 파형에는 자리로 나옵니다(`shared/model/stage/color-under.ts`). 손가락에는 없습니다.
- **색 표본**: 도구 `color-samples`(`features/color-samples`). 사진을 누르면 꽂고, 끌면 옮기고, ⌥를 누른 채 누르면 지웁니다. 문서의 `layout.samples`에 있고(`doc`의 `color-samples.ts`), 자르고 돌려도 사진의 그 자리에 남고, 저장한 그림에는 나오지 않습니다. 다른 도구를 쥐어도 표시는 남습니다. 숫자는 도구의 옵션에 있습니다.
- **에이전트**: `color_samples`(꽂기·지우기·크기·목록), `sample`의 `pinned`(꽂은 것의 색)·`selected`(선택한 곳만)·`skin`(피부색 선에서의 각도).

### 레벨과 커브(S-11)

컨트롤은 `shared/ui`의 `LevelsEditor`·`CurveEditor`·`ThresholdEditor`이고, 사진 자신의 것이든 고른 레이어이든 같은 것입니다: 값은 `LayerValues`(`shared/model/layer-values.ts`의 `ownLayer`·`selectedLayer`)로 받습니다. 뒤의 히스토그램은 그 레이어에 **들어오는** 그림이고, 손잡이는 `HandleTrack` 하나를 같이 씁니다(누른 만큼이 아니라 끈 만큼 움직임, 화살표 1, ⇧ 10).

- **레벨**: 검은 점·중간·흰 점과 출력 둘. 숫자 칸이 곧 그 값의 줄입니다. 중간 손잡이는 중간 회색이 되는 톤 위에 섭니다(검은 점 + 폭 × 0.5^감마). 검은 점과 흰 점은 1 떨어져 멈춥니다(`shared/lib/levels.ts`의 `withinLevels` 하나를 손잡이·숫자·화살표가 같이 씀). 자동은 양 끝 0.5%를 뺀 자리로 손잡이를 옮기고, 레이어의 `auto`(에이전트가 넣으면 켜짐)는 켜져 있다고 보이고 끌 수 있습니다. 패널로 넣는 레벨은 `auto`가 꺼진 채입니다.
- **커브**: RGB·빨강·초록·파랑의 점, 또는 구간 넷(엔진의 parametric)을 한 번에 하나씩. 엔진이 구간 → 채널 → RGB 순서로 걸므로 점 뒤의 히스토그램은 앞의 표를 지난 자리로 옮겨 그립니다(`tablesBefore`, `movedBy`). 상자의 폭은 칸의 폭이고 높이는 보이는 만큼입니다(`cqh`). 그래프 자체는 에디터의 `CurveGraph`(`features/step-form`)이고 점을 잡고 놓는 규칙은 `lib/curve-points.ts`. 구간을 나누는 자리는 1 이상 벌어집니다(`shared/lib/splits.ts`).
- **사진에서 톤 찍기**(`features/curve-pick-tool`): 커브 곁의 단추로 쥐는 도구. 사진을 누르면 그 밝기(채널을 골랐으면 그 채널)에 점이 생기고 위아래로 끌면 1 px가 1단계입니다. 5단계 안의 점과 끝점 곁은 그 점을 잡습니다. 기둥이 보이는 커브(사진의 것, 고른 커브 레이어)에 걸리고, 다른 것을 고르거나 구간으로 바꾸면 놓입니다. 키보드는 방향키와 Enter, 그다음 초점이 그래프의 그 점으로 갑니다.

### 색(S-12)

기획서 [docs/build/items/S-12.md](../build/items/S-12.md). 컨트롤은 레벨·커브처럼 `shared/ui`에 있고(`MixerEditor`·`GrayEditor`·`PointEditor`·`GradingEditor`) `LayerValues`를 받아 사진 자신의 것이든 고른 레이어이든 같습니다. 어느 색·구간을 보고 있는지는 화면의 것(`shared/model/stage/color-view.ts`의 `useColorView`)이고 문서에 없습니다. 바퀴·색 단추·색 혼합 눈금의 색은 사진의 색을 뜻하므로 테마를 따르지 않습니다.

- **색 혼합**: 색 단추 여덟(손댄 색에 점)과 고른 색의 색상·채도·광도. 색상 눈금의 두 끝은 엔진이 실제로 돌리는 ±30°입니다.
- **사진에서 색 끌기**(`features/color-pull-tool`): 색 혼합이나 흑백 혼합의 단추로 쥐는 도구. 누른 색을 위아래로 끌면 1 px에 1씩, 곁에서 고른 것(색상, 채도, 광도)이 바뀝니다. 두 색 사이의 색이면 엔진이 그 색에 거는 무게(`bandShares`, 흑백은 `grayShares`)로 둘을 함께: 저마다 끈 양 × w ÷ (w1² + w2²)라 누른 색이 끈 만큼 바뀝니다(`lib/pull.ts`). 한계에 닿은 색은 거기서 멈추고 남은 양을 넘기지 않습니다. 끄는 동안 기둥은 더 무거운 색으로 가고 움직이는 둘을 밝힙니다. 색이 거의 없는 곳(최대 − 최소 0.02 이하)은 까닭을 말합니다. 키보드는 방향키와 Enter, 그다음 초점이 그 색의 슬라이더로 갑니다.
- **포인트 색상**: 찍은 색 하나가 `layer:point-color` 하나이고 몇 개든 됩니다. 스포이트(`features/point-color-tool`)의 확대경은 그 레이어에 들어오는 그림이라 보이는 색이 곧 찍히는 색이고, 찍으면 놓입니다(거절된 곳에서만 쥔 채로). 고른 색의 색 칸을 누르면 그 색을 다시 찍고 값은 남습니다. 눈은 그 단계의 숨김이고 "숨겨짐" 안내를 부르지 않습니다.
- **컬러 그레이딩**(`shared/ui/color/grade-wheel.tsx`, 기하는 `shared/lib/wheel.ts`): 바퀴 하나에 섀도·중간 톤·하이라이트·전체의 점이 함께. 각도가 색상(빨강이 오른쪽, 시계 반대 방향), 거리가 채도. 빈 곳을 누르면 그리로, 가장자리와 ⌘(Ctrl)은 색상만, ⇧는 채도만, ⌥는 1/5씩, 손잡이를 두 번 누르면 색이 없어집니다. 바퀴의 색은 `tintOffsets`와 같은 색상이고 더 진할 뿐입니다. 혼합과 균형은 전체에 듣지 않아 그때는 자리에 남은 채 멈춥니다.
- **흑백**: 색의 이름 줄의 단추(`doc`의 `switchGray`). 사진 자신의 `black-white`를 넣고, 다시 누르면 지우지 않고 숨겨 값이 남습니다. 켜져 있고 불투명도 100·보통 혼합이면 **그 위의 사진 자신의 색 혼합과 포인트 색상은 그리지 않습니다**(`isGrayedOut`, `isStepOn` 한 곳이라 화면·파일·PSD·에이전트가 같음). 두 레이어의 값과 눈은 그대로이고, 레이어 목록의 줄이 흐려지며 까닭을, 포인트 색상 묶음은 컨트롤 대신 까닭을 말합니다. 컬러 그레이딩은 그대로 그려져 흑백을 물들입니다. 자동은 이 넷과 LUT를 뺀 그림에서 잽니다(`withoutOwnColor`): 흑백이든 컬러든 답이 같습니다.
- **프로필이 흑백일 때**(Monochrome, 세기 100 이상): 맨 앞에서 색이 빠져 뒤의 셋이 할 일이 없으므로 그 묶음의 맨 위에 한 줄과 표준 프로필로 바꾸는 단추.
- **걸리는 곳 보기**(`ReachButton`): 고른 색이나 찍은 색이 닿는 만큼만 색으로, 나머지는 회색. 그 레이어에 **들어오는** 그림으로 렌더 워커가 만듭니다(엔진 `render/reach.ts`, `renderEngine.count`의 `marks`). 아무 값도 끌지 않을 때와 보고 있는 색의 범위를 끌 때만 보이고, 다른 것을 끄는 동안과 스포이트를 쥔 동안은 걷습니다(`useReachView`). 끄는 중인지는 손잡이·바퀴·사진은 `following`, 슬라이더는 값 칸 한 곳에서 듣는 `useValuePress`. 단추가 사라지면(접음, 다른 대상, 흑백, 다른 사진) 꺼집니다. 범위를 끄는 동안에도 따라오게 세는 물음은 보기만 갈아 끼웁니다(`watchMarks`의 `look`): 이미 물은 답을 그리고 그때의 가장 새 값으로 다시 묻습니다.
- **사진의 색 읽기**(`shared/lib/step-color.ts`): 사진에서 톤 찍기, 색 끌기, 포인트 색상의 스포이트가 같이 씁니다. 창에 있는 그 단계의 그림이 지금 것이면(`useStepPictureNow`의 `now`: 그 단계까지의 문서가 그 그림을 만든 때와 같음) 원본 크기를 계산하는 중이어도 바로 읽고, 아직 없으면 그 그림이 올 때까지만 기다립니다(`stepPictureSoon`, 커서는 `progress`). 렌더 워커는 단계의 그림이 생길 때마다 누가 그렸든(밀려난 실행, 프레임) 지금 실행의 것으로 창에 알립니다(엔진 `PhotoState.tell`): 창은 계산이 끝났는데 알려 오지 않은 단계를 못 그린 것으로 봅니다. 바닥에 사진이 없으면 읽지 않고 까닭을 말합니다. **누르는 도구에서 `photoPorts(id).patch`를 부르지 않습니다**: 사진 전체의 계산이 끝나기를 기다립니다.

### 사진에 걸어 보고 고르기(S-13)

기획서 [docs/build/items/S-13.md](../build/items/S-13.md). LUT와 프로필은 이름이 아니라 내 사진에 건 그림의 격자에서 고릅니다. 둘 다 도구 등록부의 도구(`features/lut-browser`, `features/profile-browser`; 묶음 `color`라 독에 타일이 없음)이고 격자는 `Options`, 무대의 큰 그림은 `Stage`입니다.

- **값의 자리에 서는 도구**(`HeldTool.inValues`): 창을 띄우지 않고 기둥의 값 자리(폰은 값 시트, 값과 같은 높이)에 서고, 완료·Escape로 놓으면 값의 목록으로 돌아가 연 단추(`data-opens`)에 초점이 갑니다(`shared/model/tools/pick-grid.ts`). 이런 고르는 화면을 새로 만들면 같은 필드를 씁니다.
- **격자**(`shared/ui/color/look-grid.tsx`, 줄과 키의 셈은 `shared/lib/look-rows.ts`의 순수 함수): `role="grid"`이고 화면에 있는 줄만 만듭니다(`@tanstack/react-virtual`). 화살표·Home·End·Page로 옮기고, Enter로 걸고, F2로 칸의 단추(별)에 들어가고 Escape로 나옵니다. 위에 묶음이 생기거나 없어져도 쓰던 칸은 그 자리에 있습니다. 세기는 맨 위에 붙어 있고(`shared/ui/stuck.tsx`) 옆 기둥에서는 찾기도 함께, 폰과 세로 태블릿에서는 찾기가 격자와 함께 스크롤됩니다.
- **둘러보기는 편집이 아님**(`shared/model/stage/looks.ts`): 마우스를 대거나 화살표로 옮긴 칸이 무대에 걸려 보입니다. 문서·Undo·작업·에이전트가 읽는 값은 그대로이고, 엔진의 `renderEngine.look`(지난 실행의 그림 위에 달라진 단계부터만 미리보기 크기로, `render/screen/look.ts`)이 그립니다. 한 번에 하나만 묻고 답이 오면 가장 새 것만 묻고, 다음 그림이 올 때까지 앞의 그림이 남습니다. 마우스가 스스로 움직여야 걸리고(스크롤로 밑을 지나가는 칸은 아님), 떠나거나 닫거나 제안이 오면 원래 그림입니다. 손가락에는 없습니다.
- **모델이 도는 단계가 위에 있으면**(`runsModel`) 무대에 걸지 않고 까닭을 세기 아래에 말합니다(`PressedAlone`). 누를 때만 한 번 돕니다.
- **누르기**: 연 동안 잇따라 누른 것은 시간과 상관없이 Undo 하나입니다(`mergeAnyTime`과 연 때의 `key`). 누른 그림은 사진이 다 계산될 때까지 무대에 남습니다(`pressLook`).
- **연 때의 자리에만 걺**(`shared/model/lut-pick.ts`): 사진 자신의 LUT, 고른 LUT 레이어, 추가 시트가 말한 새 자리 중 하나(`LutFor`). 다른 것을 고르거나 그 레이어가 없어지면 놓입니다. 큰 파일을 읽는 동안 닫거나 사진을 넘겨도 누른 그 사진의 그 자리에 걸립니다.
- **칸의 그림**: LUT는 그 단계에 들어오는 작은 그림(`useSmallPicture`)을 한 번 만들고 칸마다 작은 표만 바꿔 겁니다(세기 100, 창에서 한 번에 하나씩: `inTurn`). 프로필은 `adjust`의 값이라 `TilePictures`에 "들어오는 그림 + 프로필만 바꾼 `adjust` + 그 위의 사진 자신의 단계"를 줍니다(`features/profile-browser/model/profiles.ts`).
- 현상 패널의 LUT 묶음과 얹은 LUT 레이어의 자기 칸은 같은 `LutEditor`(작은 그림과 이름, 빼기, 세기). 바닥에 사진이 없으면 까닭과 "맨 위에 얹기"만 있습니다.

## 전후 비교와 기록(S-18)

기획서 [docs/build/items/S-18.md](../build/items/S-18.md). 말뜻: **처음 그림**은 연 파일의 그림(PSD·SVG처럼 레이어가 든 파일은 그 레이어까지)을 지금의 자르기·원근·크기에 놓은 것, **전**은 비교에서 지금과 견주는 쪽(처음 그림, 스냅숏, 기록의 한 칸).

- **그때의 그림은 함수 하나**(`doc`의 `statePicture`): 자리를 옮기는 단계(자르기, 돌리기, 원근, 렌즈, 크기)는 지금 것, 나머지는 그때 것이고 그때의 레이어는 그 뒤의 자르기를 따라 옮겨집니다. `use: 'compare'`는 그때 없던 모델 키우기를 같은 크기로 늘리기만 하고(모델이 무엇을 그렸는지 보이게), `'paint'`(기록 붓)는 그대로 둡니다. 자리를 맞출 수 없으면 까닭(`moved`, `judged`)입니다. 비교, 기록 붓, 에이전트의 `render_photo`(`before`)가 모두 이것을 씁니다.
- **모델을 다시 돌리지 않음**: 되돌아보는 그림은 모두 `keptOnly`로 묻습니다(`pictureWith`·`pictureWithPart`·`pictureWithSoon`, 굽기는 `BakePlan`). 지닌 답이 없으면 `NotKept`이고 까닭을 말합니다. 키우기만은 늘려 그린 뒤 그랬다고 알립니다.
- **잠깐 빼고 보기**: 값·묶음·색의 이름을 누르고 있으면(250 ms, 키는 ⌥`\`로 바로) 되돌리기 단추가 만들 그림이 보입니다. 되돌리기와 보기가 `doc`의 `Reset` 하나(`resetEdit`, `pictureWithout`)를 지나므로 바이트까지 같습니다. 누르기는 훅 하나(에디터의 `useHold`: 100 ms에 준비, 250 ms에 보임, 놓으면 그만둠. 손가락의 메뉴와 글자 고르기를 막음)이고, 이름이 무엇을 뜻하는지는 `Without { photoId, reset }`입니다. 새 값의 화면은 `ValueRow`·`PropControl`·`SettingGroupSection`·`ToolForm`의 `without`에 그것을 주기만 하면 됩니다(자기 값을 스스로 다루는 칸은 `LayerValues.without(keys)`). 무엇을 보일지는 편집기가 `LookWithoutContext`로 정합니다(`shared/model/stage/looks.ts`의 `holdLook`). 편집이 아닙니다: 문서, Undo, 작업, 에이전트가 읽는 값이 그대로입니다. 그 위에 모델이 도는 단계가 있으면 무대는 그대로이고 까닭을 말합니다.
- **전**(`shared/model/stage/before.ts`의 `useBefore`): 처음 그림이 엔진에 이미 있는 그림이면(사진 자신의 자리 단계까지) 그것을 그대로 쓰고, 아니면 한 번 그려 사진마다가 아니라 하나만 지닙니다. 놓아도 끝까지 그리고, 고른 것·자리 단계·사진이 바뀔 때만 놓습니다. 100% 이상에서는 원본 크기로 한 번 더 그립니다. 무엇을 고를 수 있는지는 `shared/model/stage/moments.ts`의 `Moment`(연 때, 스냅숏, 기록의 칸)이고 메뉴는 `shared/ui/moment-menu.tsx`의 `MomentItems`입니다.
- **비교**(`features/compare`): 상단 바의 단추(배율 옆)를 누르고 있거나 `\`를 누르는 동안 전이 보이고, 단추를 짧게 누르면 선 하나로 나누어 보기, Y는 나란히입니다. 무대는 `ImageStage`의 `look`(지금 그림 위에 얹는 그림)과 `compare`(전, `split`·`beside`, 이름표)를 받아 그립니다. 지금 그림의 요소는 그대로이고 전을 그 위나 옆에 얹으므로 켜고 끌 때 빈 프레임이 없습니다. 확대와 이동은 하나를 함께 쓰고(`compare-view/lib/panes.ts`가 두 칸과 배율을 정함), 끄면 켜기 전의 자리로 돌아갑니다. 켜 둔 동안 값은 고칠 수 있고 지금 쪽만 따라옵니다. 사진에 그리거나 끄는 도구를 쥐거나 제안이 오면 꺼집니다.
- **100%의 픽셀**: 값을 뺀 그림도 보이는 곳만 원본 픽셀로 그립니다(엔진의 `renderEngine.lookPart`, 규칙은 S-14의 `render/screen/part-rules.ts`). 잘라 그릴 수 없는 레이어가 있으면 2048 사본이고 어느 레이어 때문인지 말합니다(`soft-because.ts`).
- **기록**(`widgets/history`, 기둥 맨 위와 폰의 레이어 시트의 "레이어 / 기록" 탭): 최신이 위, 맨 아래가 "연 때". 보이는 줄만 만들고 셈합니다. 한 칸의 말은 편집 앞뒤 문서의 차이에서 나옵니다(`doc`의 `historyWords`: "노출 0 → 35", "빛 · 노출 외 3개", 자리 단계가 바뀌면 그것만: 수평 맞추기는 각도 "0 → 3°"이고 따라 옮겨진 자르기는 세지 않음; 자르기를 지운 "처음으로"는 수평 맞추기를 함께 지웠어도 "자르기 초기화"; 아트보드 추가처럼 다른 것을 더한 편집은 그 이름). 에이전트의 `run` 하나는 편집이 하나면 그 편집의 말, 여럿이면 한 레이어의 값만 바꾼 때는 그 값, 아니면 "Claude의 변경 3개"(`changesBy`)입니다. 누르면 한 번에 가고(`goTo`), 되돌아가 고쳐서 떨어진 작업은 그 칸 오른쪽 끝의 숫자에 남아 되살릴 수 있습니다(`bringBack`). 셈은 `doc`의 `history.ts`(순수 함수: 칸 수의 한도는 없음). 스냅숏 줄 옆의 ⋯에서 "기록 지우기"를 누르면 사진은 그대로 두고 목록만 비우며, 알림의 실행 취소로 되살립니다. 닫은 뒤에도 남습니다([library.md](library.md)의 "작업의 기록"). 에이전트는 같은 목록을 도구 `history`(`list`·`go`·`bring_back`·`clear`)로 읽고 갑니다(읽기 말고는 바로 고칠 수 있는 모드에서만).
- **작업 과정 영상**(N-29, `features/work-video`): 기록의 문서를 그대로 그려 정한 길이의 MP4로 만듭니다. 미리 녹화하지 않으므로 지난 일도 됩니다. 순수한 셈은 `doc`의 `history/work-video.ts`(그림이 바뀐 때, 프레임마다 어느 때의 사이인지, 두 문서의 사이, 바뀐 곳을 따라가는 화면)이고, 그리는 것은 `pictureWith`(모델은 묻지 않고, 그릴 수 없는 칸은 앞의 그림으로 두고 몇 칸인지 말함)와 `encodeVideo`입니다. 획은 그려지는 대로, 옮긴 것과 수는 사이를 지나가고 나머지는 겹쳐 바뀝니다. 에이전트는 `work_video`.
- **새 편집의 이름**: `label`이 새로우면 `locale-ko/src/history.ts`에 한국어를 넣습니다(`packages/test-locale/test/history.test.ts`가 모든 레이어·값·편집 이름을 두 언어로 돌려 봄).

## 선택 도구(S-20)

사진의 한 부분을 고르는 도구 다섯입니다. 선택의 모양과 셈은 [selection.md](selection.md), 기획은 [S-20](../build/items/S-20.md).

- **도구**(`features/area-tools`, 묶음 `area`, 도구 줄의 첫 타일): 사각형 M, 타원 ⇧M, 올가미 L, 다각형 ⇧L, 자석 올가미(처음 키 없음). 사각형·타원은 `ShapeStage`, 나머지 셋은 `OutlineStage`이고 둘 다 `AreaSurface` 위에 그립니다: 사진 밖까지 넓게 누름을 받고, 누른 ⇧·⌥를 커서와 단추에 보이고, 화살표로 선택을 밀고(고른 레이어는 움직이지 않음), 키보드의 십자를 가집니다. 값(방식, 비율·크기, 매끄러운 가장자리, 폭·대비)은 `useAreaTools` 하나라 도구를 오가도 남고 편집이 아닙니다.
- **누름 하나**(`lib/press-on-photo.ts`): "새로"로 선택 안을 끌면 옮기기, 그 밖은 그리기입니다. 안인지는 `selectionHolds`에 묻고, 마스크가 아직이면 누름을 지녔다가 답이 온 뒤 이어 갑니다. 끌기는 `follow` 위의 `dragOnStage`가 사진의 픽셀로 말합니다: 확대·휠로 사진이 움직이면 다시 셈하고, 무대 가장자리에서는 `panStage`로 사진을 데려오고, 끄는 동안의 Space는 손이 아니라 그리던 것을 옮깁니다.
- **⇧와 ⌥**(`lib/keys.ts`의 `KeysHeld`): 선택이 있을 때 모양을 시작하는 누름에 이미 눌려 있던 키는 방식(더하기·빼기·겹치기)이고, 그 밖에는 정사각형·가운데, 다각형의 45°, 올가미의 이어 찍기, 자석의 직선과 손으로입니다.
- **윤곽 잇기**: 누르면 꼭짓점, 끌면 손으로 그린 마디(놓을 때 0.5 px로 줄임, `thinLine`)이고 점은 `pieces`에 0–1로 쌓입니다. 첫 조각이 방식을 지닙니다. 첫 점(마우스 8 px, 손가락 44 px), 두 번 누르기, Enter, 완료로 닫히고, 이은 선이 무언가를 둘러야 닫힙니다(`goesRound`). 손가락은 250 ms 멈췄다가 움직이면 선을 그리지 않고 자리를 맞춥니다.
- **자석**: 엔진의 `Magnet`이 포인터가 간 자리를 따라 가장자리의 길을 찾고, 세 번 이어 바뀌지 않은 앞부분을 저절로 굳힙니다(굳은 것 하나가 Undo 하나). 길은 창이 아니라 선택 워커가 `EdgeFinder`가 읽어 준 보이는 부분에서 찾습니다([selection.md](selection.md)).
- **방금 그린 선**: 놓은 뒤 새 경계가 올 때까지 그 자리에 남습니다(`shared/model/stage/shown-edge.ts`의 `noteDrawn`). 끄는 동안의 선은 React가 아니라 `LiveLine`이 200점씩 나눠 그려서 선이 길어져도 움직임 하나의 값이 같습니다.
- **키**(설정 › Keys의 "선택 영역" 묶음, 에디터의 `AREA_KEYS`): ⌘A 전체, ⌘D 해제, ⇧⌘I 반전. 글자 칸의 ⌘A는 글자의 것이고, desktop의 Edit › Select All도 같은 `selectAllHere`를 부릅니다. 대상이 영역이거나 이 묶음의 도구를 쥔 동안 Delete·Backspace는 레이어를 지우지 않고, Backspace는 마지막 점을 뺍니다.
- **무대의 덮개 순서**: 사진 → 잘린 곳·걸리는 곳(`ClippingMarks`) → 누르면 골라질 곳의 칠(`PaintedArea`) → 선택의 경계(`SelectionEdge`, 방금 그린 선) → 손잡이와 쥔 도구 → 에이전트의 제안. 제안이 있는 동안만 그 초안의 경계가 제안 그림 위로 갑니다.
- **손가락**: 그리는 동안 `LineLoupe`가 그 밑의 픽셀과 그리는 선을 손가락 위에 보입니다(화이트 밸런스와 같은 유리, `shared/ui/stage/loupe.tsx`). 영역의 도구를 쥔 동안 두 번 탭은 확대를 되돌리지 않습니다.
- **읽어 주기**: 고른 것이 바뀌면 모양과 크기를 한 번 말합니다(`SelectionSaid`).
- **시험**: `area-tools.spec.ts`·`area-magnetic.spec.ts`(데스크톱), `area-finger.ts`(태블릿·폰), `selection-edge.spec.ts`(경계), `engine/areas/area-edges.spec.ts`(마스크), 창이 쓰는 시간은 `BENCH=1 bash scripts/e2e-web.sh bench/area-tools --project=bench`.

## 찾아서 고르기(S-21)

피사체·배경·하늘·사람·물체·색·깊이를 찾아서 고릅니다. 그리는 도구와 같은 묶음 `area`이고 새 타일은 없습니다. 모양과 셈은 [selection.md](selection.md)의 "AI 마스크", 기획은 [S-21](../build/items/S-21.md).

- **자리**(`features/area-tools/ui/tool-rows.tsx`): 옵션 맨 위는 그리는 도구 다섯과 빠른 선택의 아이콘 한 줄, 그 아래 누르면 바로 하는 단추 셋(피사체·배경·하늘), 쥐는 칩 넷(사람·물체 ⇧W·색·깊이). 찾는 도구는 정의의 `finds: true`이고(`registerTools`), `GroupTools`가 그것으로 줄을 가릅니다. 폰의 한 줄은 찾는 도구를 쥔 동안에도 옆으로 밀리고 완료는 그 자리입니다.
- **말로 찾기**(A-05, `ui/named.tsx`): 찾는 도구 줄 끝의 돋보기로 글칸을 열어 이름을 적고 Enter. 하나면 바로, 여럿이면 모두 골라지고 번호가 글칸 아래와 사진 위에 나와 누르면 그것만 빼거나 다시 넣습니다(이어 누른 것이 Undo 하나, 하나 남은 것을 빼면 선택이 없어짐). Enter 뒤에는 키가 사진의 것이라 ⌘Z와 ⌫가 바로 되고 폰의 자판은 내려갑니다. ⌘K에 적은 말이 어떤 명령도 아니면 그 말을 사진에서 찾는 줄이 나옵니다. 마스크의 부분이면 "무엇으로 찾았는지"에 같은 번호가 있습니다.
- **찾는 길 하나**(에디터의 `features/area-selection/model/find.ts`): 단추·도구·기능 목록·누끼 단추가 모두 `findArea`나 `withThing`을 지나고, 지금 무엇을 어디까지는 `useFinding` 하나입니다(`models` 받아야 함 → `waiting` 앞의 것이 도는 중 → `finding` → 끝, 또는 `failed`). 문서는 찾은 뒤에만 편집 하나로 바뀝니다. 비면(절반을 넘게 고른 픽셀이 없으면) 바꾸지 않고 말합니다. 멈추기·Escape·다른 것 찾기·도구 놓기·다른 사진은 답을 버리고, Undo·Redo와 달라진 선택도 그렇습니다. 그동안 사진을 고치면 손이 멈춘 뒤의 그림에서 다시 찾습니다. 도는 모델은 끊지 못하므로 같은 것을 다시 누르면 돌던 답을 이어 씁니다. 새로 찾는 것은 `things.ts`의 표에 한 줄(찾는 중·모델·준비됨·없음의 말)입니다.
- **모델 받기**(`shared/ui/thing-card.tsx`·`models-card.tsx`, 에디터의 `shared/models/getting.ts`): 기기에 없으면 누른 단추 아래(쥔 도구면 옵션 안, 폰은 시트)에 무엇을 하는 모델인지와 크기, 받기. 받기 전에는 아무 요청도 없습니다. 사람은 두 모델이 한 막대입니다. 받기는 "멈추기"로만 멈추고, 다 받으면 누른 일을 잇거나(그동안 다른 일로 갔으면) 준비됐다고 한 번 말합니다. 받았는데 저장하지 못한 것은 그렇게 말하고 저절로 다시 받지 않습니다. 모델이 필요한 다른 화면도 `withThing`과 이 칸을 씁니다(누끼 단추).
- **칠해 보이기**(`model/paint-ahead.ts`, 무대의 `PaintedArea`): 도구를 쥐면 사진을 읽고(`model/reading.ts`의 `PictureSays`, 모델이 기기에 있을 때만), 마우스 밑의 물체·사람·색을 누르기 전에 칠합니다. 고르면 걷힙니다. 치아는 칠하지 않고, 물체를 상자로 두르는 동안은 상자의 선만, 깊이는 손잡이를 끄는 동안만입니다. 스위치 "미리 칠하기"는 이 기기에 기억합니다.
- **값**(`model/find-values.ts`): 방금 고른 것이 그 도구의 것이면 그 값을 보이고, 바꾸면 그 모양만 바뀌고(이어 바꾼 것이 Undo 하나) 다음에 고르고 칠할 값도 됩니다. 물체의 부분·중간·전체만은 다음 물건에서 처음 답부터입니다. 색의 허용 범위는 둘입니다: 찍은 색(채널마다 0–255)과 준비된 색(0–200, 색 계열 여섯을 고른 동안은 흐림). 깊이는 고른 것이 없어도 손잡이나 화살표를 놓으면 골라집니다.
- **누름**(`ui/find-stage.tsx`): 고른 곳 위에서도 고릅니다. 물체는 누르면 그 물건, 끌면 상자. 나머지는 끌면 칠이 따라오다가 뗀 자리. 손가락은 250 ms 멈췄다 움직이면 훑고 떼면 고릅니다. 키보드는 십자로 칠해 보고 Enter.
- **그리지 못한 까닭**(`area-selection/model/masks.ts`): 고른 레이어가 없어짐, 모델이 기기에 없음("받아서 보이기"), 모델이 실패함("다시 하기")을 나눠 기둥에 말하고, 앞 선택의 선과 크기는 내립니다. 보이기만 하려고 모델을 받지는 않습니다.
- **시험**: `find-areas`·`find-values`·`find-undrawn`·`find-fit`(데스크톱), `find-finger.ts`(태블릿·폰), `engine/areas/found-areas.spec.ts`(에이전트와 마스크). 답을 아는 모델의 대역은 `found-models.ts`, 끝까지 받는 대역은 `found-downloads.ts`. 재는 것은 `BENCH=1 bash scripts/e2e-web.sh bench/find-areas --project=bench`와 desktop의 `PHOTO_DESKTOP_SPEED=1 … playwright test models`.

## 붓으로 고르기(S-25)

문질러 고르는 붓 둘입니다. 셈은 [selection.md](selection.md)의 "붓으로 고르기", 기획은 [S-25](../build/items/S-25.md).

- **빠른 선택**(K, `features/area-tools`의 `QUICK_TOOL`): 문지르면 그 물건이 가장자리까지 골라지고, 더 문지르면 더해지고, ⌥(또는 − 단추)는 뺍니다. 문지르는 동안 골라질 곳이 칠해지고(첫 답이 오기 전에는 칠한 자국, `Painted.shown`), 떼면 그대로 점선이 됩니다. 화이트 밸런스 스포이트가 W라 키는 K입니다. 두 명령이 한 키를 쓰면 `test/keys.test.ts`가 실패합니다. 네모·물체·색으로 고른 것 위에서도 이어집니다. 획 하나가 Undo 하나, Escape는 그 획만 버립니다. 모델이 필요 없습니다.
- **가장자리까지 번짐**: 끄면 칠한 그대로 고르는 붓(포토샵의 빠른 마스크)이고 "부드러운 가장자리"가 켜집니다. 붓 크기는 사진의 px이고 `[` `]`, 처음은 짧은 변의 6%입니다. 작은 붓일수록 작은 것을 봅니다.
- **물체를 칠해 고르기**(물체 도구 ⇧W의 "상자 | 칠하기"): 칠하면 그 아래의 물건을 모델이 찾아 더하고 뺍니다. 누르기와 상자는 그대로입니다. 찾는 동안 더 칠하면 차례로 이어지고, 모델이 없으면 그 자리의 칸에서 받은 뒤 칠한 것을 잇습니다.
- **부품**: 붓의 무대는 `ui/brush-surface.tsx`의 `BrushSurface` 하나(고리와 그 안의 + −, 돋보기, `[` `]`, 키보드의 십자: Enter로 시작하고 끝냄)이고 가장자리 다듬기 붓도 이것입니다. 상태는 `model/rub.ts`의 `useRub`(빼기, ⌥, 번짐, 부드러움)·`useObjectDrag`, 문지르는 동안의 칠은 `model/spread-ahead.ts`의 `SpreadAhead`, 넣는 것은 에디터의 `brushSelection`입니다. 크기 칸은 `shared/ui/px-brush-size.tsx`(리터치 붓과 같이 씀).
- **마스크**: 마스크를 쥔 채(조각 더하기 › 빠른 선택) 문지르면 그 마스크의 조각이 됩니다. 더하는 획끼리 한 조각, 빼는 획끼리 한 조각입니다. 도구는 다 문지를 때까지 손에 남습니다.
- **폰·태블릿**: 폰은 한 줄에 + −, 크기, 모두 해제, 옵션. 손가락은 바로 칠하고 돋보기에 붓의 고리가 보입니다.
- **시험**: `area-brush`·`area-brush-on`(데스크톱), `brush-finger.ts`(태블릿·폰), 도움 함수 `brushed.ts`. 재는 것은 `BENCH=1 bash scripts/e2e-web.sh bench/area-brush --project=bench`.

## 선택 다듬기(S-22)

고른 것의 가장자리를 다듬고, 옮기고 키우고 돌리고, 내놓습니다. 셈은 [selection.md](selection.md)의 "선택 다듬기", 기획은 [S-22](../build/items/S-22.md).

- **묶음**(`features/area-tools/ui/edge-group.tsx`의 `EdgeGroup`): 대상이 영역이거나 영역 도구를 쥔 동안 크기와 자리의 네 수(고칠 수 있음, 비율 잠금), 제목과 "다듬기" 단추, 가장자리 부드럽게와 옮기기. 무엇으로 골랐든 같습니다. 옵션이 긴 도구에서는 기둥의 바닥에 붙고, 선택이 없으면 흐린 채 자리는 그대로입니다.
- **값**(`model/edge-values.ts`, `shared/ui/px-slider.tsx`의 `ValueLine`): 화면은 사진의 픽셀, 문서는 짧은 변의 %. 슬라이더는 0 근처가 촘촘하고(값 = 끝 × 자리²) 끝을 넘는 값은 숫자로 넣습니다. 화살표는 1, ⇧는 10. 끌기 하나가 Undo 하나입니다(`pressName`).
- **다듬기 도구**(`REFINE_TOOL`, 묶음 `area`, `onArea`): 보기 다섯과 "다듬기 전"(⇧F를 누르는 동안), F는 다음 보기, 붓 넷(다시 찾기·더하기·빼기·되돌리기. ⌥는 누른 동안 다시 찾기 ↔ 되돌리기, 더하기 ↔ 빼기), 자동, 머리카락과 털 찾기(A-06, `HairRow`: 누르면 모델이 찾고 다시 누르면 뺌, 모델이 없으면 그 자리의 카드, 찾는 동안 무대의 알림에 %와 멈추기), 값, 얼룩, 색 번짐, 내놓는 곳, 다듬은 것 지우기. 보기는 이 기기에 기억하고(`shared/model/tools/edge-look.ts`) 도구를 놓으면 사진과 경계만 보입니다. 선택이 없으면 사진을 덮지 않고 먼저 고르라고 말합니다(`SelectFirst`).
- **붓의 부품**(`shared/model/tools/px-brush.ts`, `ui/refine-stage.tsx`): 크기 1–5000 px, 로그 눈금, 도구마다 기억, 처음은 짧은 변의 3%. 획은 화면에서 움직인 만큼 점을 받습니다.
- **손이 끄는 동안**(에디터의 `area-selection/model/edging.ts`): `useKeepEdge`가 다듬을 것을 셈하는 워커에 지니게 하고, 값이나 획이 바뀌면 `liveEdge`가 화면에 보이는 부분만 셈하게 합니다. 놓으면 `masks.ts`가 전체를 한 번 묻고, 그때까지 앞의 것이 남습니다. 손이 움직이는 동안은 45 ms 안에 셈하는 크기로(보이는 그대로, 가로세로 절반, 또는 1/4: 엔진의 `halved`, `EdgeShown.times`, `pace`, 처음은 1/4부터, 멈췄다 움직인 첫 번은 한 단계 거칠게; 무대는 `data-refined-view="near"`) 셈하고 0.15초 멈추면 보이는 그대로 다시 그립니다(`OverPicture`의 `rest`). 멈춘 보기는 조각으로 셈해 손이 다시 움직이면 그 자리에서 그만두고(`AbortSignal`, 워커의 `edge-leave`), 전체가 보이면 다음 끌기에 쓸 그림과 셈을 미리 해 둡니다(`EdgeHold.readies`, 손이 닿으면 그만둠). 획을 다시 푸는 진행은 `useEdgeHand`의 `finding`입니다. 기기에 없는 모델을 다듬으려고 받지 않습니다.
- **무대**(`widgets/beginner-stage/ui/refined-view.tsx`): 캔버스 둘을 번갈아 쓰고 밑에 사진 전체의 작은 덮개를 두어(`OverPicture`의 셋째) 확대·이동·값이 바뀌는 동안 빈 프레임이 없습니다. 캔버스의 자리는 `lib/over-place.ts`가 정합니다: 사진은 화면의 픽셀 사이에 놓이고 브라우저가 가장 가까운 픽셀로 옮겨 그리므로, 캔버스도 거기서 온전한 픽셀 수만큼 밖으로 나가 사진과 같이 옮겨지고 화면의 픽셀과 하나씩 맞습니다(경계선과 찾기의 칠도 같은 자리). 덮개는 사진 밖까지 칠하고 `overflow-hidden`이 사진이 끝나는 픽셀에서 자릅니다: 덮개에서 자르면 가장자리에 맨 사진이 한 줄 남습니다. 작은 덮개는 앞의 캔버스가 놓인 화면의 픽셀만 빼고 보입니다(`roundOf`의 `clip-path`, 사진이 움직일 때마다 다시 셈): 조금이라도 겹치면 반투명한 덮개가 거기서 두 번 칠해지고, 떨어지면 맨 사진이 보입니다. 폰의 시트가 사진을 밀어 옮기는 동안만은 아무것도 픽셀에 맞지 않아 1 px 겹칩니다. 전체 마스크가 아직 없을 때는 다듬기 전의 가장자리로 칠해 둡니다(`Edging.paintAll`). 색 번짐이 있으면 보이는 사진의 부분을 워커에 넘깁니다(`edgeShows`).
- **내놓는 곳**(에디터의 `sendSelection`): 마스크로·새 레이어로·번짐만 빼기. 저마다 Undo 하나이고, 무엇이 생겼는지 말하고, 만든 것을 고른 채 도구를 놓습니다. 선택은 남습니다. 획을 다 푼 마스크를 기다려 만듭니다.
- **오려 낸 레이어**: 마스크가 있는 레이어의 기능에 색 번짐(`EDITOR_FORMS`의 `fringeScreen`), 스스로 투명한 가장자리를 가질 수 있는 레이어에 매팅(`doc`의 `takesMatting`: 누끼, 자기 마스크가 있는 판 안의 것, 투명을 담는 형식의 얹은 그림, 선택 모양대로 자른 픽셀; 판의 마스크로만 오린 것은 아님).
- **선택 변형**(`TRANSFORM_TOOL`, 도구 줄의 맨 끝 타일: 대상이 영역이거나 영역 도구를 쥔 동안): 경계에 맞는 상자의 손잡이(⇧ 자유, ⌥ 가운데에서, 화살표 1 px)와 각도. 셈은 처음 선택에서의 합이고(`area-selection/model/shaped.ts`) 돌린 상자는 도구를 놓을 때까지 돌아간 채입니다. 뒤집은 선택은 뒤집기 전의 모양에 상자를 맞춥니다.
- **옮기는 중의 ⇧**: 새로 누르면 가로·세로·45°로 묶습니다(`lib/press-on-photo.ts`).
- **시험**: `refine-edge.spec.ts`·`refine-fit.spec.ts`(자리와 키보드)·`refine-kept.spec.ts`(다시 열기, 에이전트와 같음)·`refine-out.spec.ts`·`transform-area.spec.ts`(데스크톱), `refine-dense.*`(배율마다 사진의 네 변), `refine-finger.ts`(태블릿·폰), `hair.spec.ts`·`hair-finger.ts`(머리카락), `engine/areas/refined-edge.spec.ts`·`engine/areas/area-as-kept.spec.ts`(에이전트와 마스크). 재는 것은 `BENCH=1 bash scripts/e2e-web.sh bench/refine-edge --project=bench`, 세 번 재어 표 하나로는 `bash scripts/s22-speed.sh`.

## 선택으로 할 일(S-23)

고른 것으로 하는 아홉 가지입니다. 편집은 [selection.md](selection.md)의 "선택으로 할 일", 기획은 [S-23](../build/items/S-23.md).

- **묶음**(`features/area-work/ui/area-work.tsx`의 `AreaWork`): 대상이 영역이면 "선택 다듬기" 바로 위에 이름이 모두 보이는 단추 아홉(채우기·지우기·이 부분만 보정·마스크로·새 레이어로·옮기기·배경 지우기·자르기·획), 영역 도구를 쥔 동안은 기둥 바닥에 붙은 한 줄(앞의 넷과 "더"). 하는 일은 `model/works.ts`의 `WORKS` 한 줄씩이고, 레이어를 만드는 것은 도구를 놓고 그 레이어를, 이어서 되풀이하는 것(지우기·배경 지우기·자르기)은 도구도 고른 레이어도 그대로 둡니다. 선택은 늘 남습니다. 이 일곱 기능은 `feature-state.ts`에서 `button`이라 기능 목록에 두 번 나오지 않습니다.
- **무엇에 걸리나**: 하는 일마다의 대상과 자리는 `doc`의 `areaUses` 하나가 셈하고(고른 레이어의 보이는 곳이 선택과 겹치면 그 레이어, 아니면 사진) 한 줄(`ui/aim-line.tsx`, 글은 `lib/line.ts`), 메뉴(자동·사진·그 레이어, 사진을 채우는 방식), 단추, ⌫, 추가 시트가 그것을 읽습니다(에디터의 `useAreaUses`·`areaUsesOf`, 비기너의 `shared/model/tools/area-work.ts`). 보정은 그 레이어만이 아니라 고른 곳 안의 그 레이어와 그 아래를 바꿉니다. 긴 이름은 가운데를 줄이고, 그래도 넘치면 짧은 말로 바꿔(`lib/use/use-fitting.ts`) 늘 한 줄입니다.
- **지우기**(단추, ⌫, Delete; 에디터의 `eraseSelected`): 사진이면 없애고 채우고(모델이 없으면 그 자리의 카드에서 받거나 "둘레로 채우기"), 레이어면 마스크로 가립니다. 앞의 그림을 기다리지 않고 이어서 지우고, 같은 선택으로 그림이 나오기 전에 다시 누른 것은 하나입니다. 키는 누르고 있어도 한 번이고, 다듬기·선택 변형을 쥐었거나 점을 찍는 중이면 지우지 않습니다. 영역이 대상일 때 ⌘J는 새 레이어로.
- **폼**: 값을 먼저 받는 채우기와 획은 기능의 폼(`registerFeatureForms`, 하는 일이 다르면 `run`)이고, 쥔 도구를 놓고 열어 뒤로 가면 다시 쥐어 줍니다(`openForm`·`closeView`). **채우기의 방식은 `registerFillWays`의 한 줄**(`shared/lib/fill-ways.ts`: 이름, 값의 칸, 하는 일, 기억할 값)이고 지금은 색·패턴·둘레로·지우기 모델입니다. 마지막 방식과 색은 `toollyst:fill`. 둘레로·모델로 채운 레이어의 자기 칸(`ui/inpaint-part.tsx`)은 여유(px)와 방식입니다. 가져올 곳(`sampling`)은 손에 내놓지 않고, 에이전트가 쓴 레이어에서만 보입니다.
- **폰**: 영역 도구의 한 줄에서 완료 옆의 "할 일"이 시트에 아홉을 엽니다(`useColumn`의 `works`). 도구가 없으면 시트의 맨 위가 이 묶음이고, 세로로 든 태블릿은 도구의 옵션 옆에 나란히 둡니다.
- 한 일은 화면 읽기에 한 번 말하고(`AreaWorkSaid`), 400 ms를 넘으면 하는 일을 알립니다(에디터의 `area-selection/lib/making.ts`).

## 마스크(S-24)

레이어의 마스크를 손으로 고칩니다. 문서에 적는 것과 찾은 부분은 [layers.md](layers.md)의 "마스크의 부분", 기획은 [S-24](../build/items/S-24.md).

- **도구**(`MASK_TOOL`, Q, 도구 줄의 "마스크" 타일): 고른 레이어(사진이면 누끼)의 마스크를 쥡니다. 들어가는 길은 셋: 타일과 Q, 목록의 마스크 그림(`openMask`), 누끼의 붓 단추. 쥔 동안 다른 레이어나 사진을 고르거나 Escape를 누르면 끝나고, 사진은 움직이지 않습니다. 보정을 고르기만 한 동안은 사진 위를 끌어도 칠하지 않습니다.
- **누구의 마스크인가**(에디터의 `useMaskHold`, `area-selection/model/mask-hold.ts`): 쥔 레이어, 고른 줄, 다듬는 중인지, 어디서 찾을지를 지닙니다. 영역 도구들은 쥔 동안 선택이 아니라 이 마스크를 고칩니다: 사진 대신 `aimedPhoto`(선택이 없고 그 레이어 아래를 보는 문서)를 읽고, 고른 결과는 `put.ts`가 부분으로 넣습니다. 그래서 선택은 그대로 남고 도구를 놓으면 점선이 돌아옵니다. 새 영역 도구도 따로 할 일이 없습니다.
- **붓**(`features/area-tools`의 `mask-stage.tsx`, `model/mask-strokes.ts`): 보이기(X로 가리기와 바꿈, ⌥를 누른 동안도), 크기, 부드러움, 세기. 획 하나가 Undo 하나이고 줄은 하나입니다. 모델의 누끼를 처음 칠할 때는 지금 가린 정도를 구워 시작하며, 굽는 동안의 획은 차례를 기다립니다.
- **부분의 목록**(`ui/mask-options.tsx`): 줄마다 이름, 더하기·빼기·겹치기, 켜고 끄기, 빼기(⌫). 고른 줄의 손잡이만 사진 위에 나옵니다(선형·방사형·네모·타원). "부분 추가"의 목록은 방식을 먼저 고르고 그라디언트·찾기·그리는 도구·지금 선택을 넣습니다. 그림 레이어는 "이 그림에서"와 "아래 사진에서"를 고릅니다. 찾은 줄에는 허용 범위 같은 값과 "다시 찾기"가 있습니다.
- **마스크 전체**: 덮개(O)와 그 색(⇧O: 초록·마젠타·노랑·청록·빨강), 흑백으로 마스크만 보기, 다듬기(`REFINE_TOOL`이 마스크의 가장자리를 고침), 반전, 선택으로, 끄기, 지우기.
- **마스크만 옮기기**(S-96, `model/mask-move.ts`, `ui/mask-move.tsx`): "마스크만 옮기기"를 켜면 마스크(고른 부분이 있으면 그 부분) 둘레의 상자로 옮기고 키우고 돌립니다. 그림은 그대로입니다. 숫자 다섯, 방향키, 손가락도 되고 Escape는 상자만 치웁니다. 찾은 것과 다듬은 가장자리는 찾았던 그대로 옮겨집니다(`doc`의 `mask-moved.ts`). 사슬 단추를 끄면(`maskStays`) 그림을 옮겨도 마스크가 제자리입니다. 자르기와 돌리기는 어느 쪽이든 함께 따라갑니다.
- **덮개**(`shared/model/stage/mask-cover.ts`, `beginner-stage/ui/mask-over.tsx`): 보정은 쥐면 저절로, 그림은 O를 누를 때만 나옵니다. 값을 끄는 동안은 걷힙니다. 그림과 누끼에서는 가려진 곳이 덮개 아래로 보이도록 마스크를 뺀 그림을 바탕에 깔고(`use-mask-ground.tsx`), 획만 바뀌면 다시 그리지 않습니다. 같은 색을 누르기 전의 칠과 다듬기의 겹쳐 보기도 씁니다. 색과 세기는 이 기기에 기억합니다. 칠하는 일은 선택 워커가 합니다.
- **레이어 목록**(`widgets/layer-stack/ui/row-mask.tsx`): 마스크가 있는 줄에 작은 마스크 그림이 있습니다. 데스크톱은 레이어 그림에 대각선으로 겹치고 폰 시트는 나란하며, 마스크가 생기고 없어져도 이름의 폭과 줄의 자리가 그대로입니다. 누르면 도구, ⇧ 누름은 끄기, ⌥ 누름은 흑백 보기, ⌘ 누름은 선택으로. 한 레이어에만 건 보정은 그 레이어 아래 한 단 들어간 줄입니다(`lib/stack-rows.ts`).
- **한 레이어에만**(`features/only-below`): 값의 맨 아래 스위치 "'로고'에만"(보정)과 "'도형' 모양 안에만"(그림·글자·판, 모양으로·밝기로). 할 수 없으면 까닭이 글로 나옵니다. 목록의 오른쪽 누름 메뉴에도 있습니다.
- **폰·태블릿**: 폰은 한 줄에 보이기·가리기·크기와 끝의 "마스크"(시트에 부분과 전체)이고, 세로 태블릿은 도구의 옵션이 값 옆입니다.
- **레이어의 폼**에는 마스크 묶음이 없습니다. 마스크가 일할 곳인 레이어(`maskIsInput`)만 예전처럼 폼과 무대에서 고칩니다.
- **시험**: `mask.spec.ts`(붓과 목록)·`mask-found`·`mask-view`·`mask-refine`·`mask-only`·`mask-kept`·`mask-ends`·`mask-agent`(데스크톱), `mask-finger.ts`(태블릿·폰). 재는 것은 `BENCH=1 bash scripts/e2e-web.sh bench/mask-paint --project=bench`.

## 리터치 붓(S-30)

사진을 손으로 고치는 도구 다섯과 얼룩 보기입니다. 엔진의 레이어와 편집은 [photo.md](photo.md)의 "리터치 레이어"와 "손의 리터치", 기획은 [S-30](../build/items/S-30.md).

- **도구**(`features/retouch-tools`, 묶음 `retouch`): 지우기(J)·복구(⇧J)·도장(S)·패치·문지르기·닷지와 번(D). 묶음의 타일은 마지막에 쓴 것을 쥐고, 옵션의 맨 위 줄(`ToolSwitch`, 폰은 메뉴 `ToolMenu`)이 다섯을 바꿉니다. 그래서 `widgets/column`의 `hasGroupTools`는 이 묶음의 이름 줄을 내지 않습니다. 무엇을 쥐고 놓아도 사진은 움직이지 않습니다.
- **어디에 칠하나**(`model/stage/aim.ts`, `doc`의 `retouch-place.ts`): 대상은 셋(사진 = 모든 보정 아래, 고른 그림에만, 보이는 것 모두 위에)이고 처음은 자동입니다. 옵션의 한 줄이 칠하기 전에 말하고 누르면 바꿉니다. 잠기거나 숨은 그림이면 칠하지 않고 까닭을 말합니다. 원근을 주거나 휜 그림, 통째로 옮긴 판의 그림에도 보이는 자리에 칠하고, 다시 휘거나 옮기면 따라갑니다([layers.md](layers.md)의 "휜 그림에 칠한 것"). 위에 있는 리터치와 얽히는 획은 고른 대상이 아니라 그 바로 위로 갑니다.
- **붓**: 크기는 사진의 px(1–5000, 도구마다 따로 기억, `shared/model/tools/px-brush.ts`), 부드러움과 세기는 도구마다. 펜의 압력은 굵기나 세기로 가고 마우스는 고릅니다. X(누르는 동안은 ⌥)는 **되살리기**: 그 도구가 그 자리에 한 일만 되돌립니다.
- **복구·도장·닷지**(`model/paint.ts`): 원본을 정하지 않은 복구는 렌더 워커가 앞 그림을 기다리지 않고 원본 크기에서 찾아(`renderEngine.findSource`) 획에 적습니다(`found`). 기다리는 동안 누른 점도 모두 차례로 들어가고, ⌘Z는 마지막 하나를 거둡니다. 도장의 원본은 ⌥클릭이나 "원본 정하기"이고 붓 안에 가져올 그림이 보입니다. 닷지는 획마다 방식(밝게·어둡게·채도)·범위·세기를 적으므로 앞에서 칠한 곳은 바뀌지 않습니다.
- **문지르기**(N-24, [N-24](../build/items/N-24.md); `RUB`, 레이어 `rub`): 밀기·흐림·선명을 한 도구에서 고릅니다. 세기 하나가 얼마나 문지르는지이고(`brushes.rub.cover`가 획의 `strength`), ⌥는 흐림과 선명을 서로 바꾸고 밀기는 색을 묻혀 시작합니다. 긋는 동안은 화면의 픽셀로 같은 셈을 합니다(`on-screen.ts`의 `{ kind: 'rub' }`: 흐림과 선명은 네모 칸마다 한 번, 밀기는 손을 따라 이어서).
- **획의 점과 원본**(`ui/stroke-marks.tsx`·`layer-marks.tsx`, `model/move-source.ts`): 지난 획의 점을 누르면 고르고, 원본의 표시를 끌거나 방향키로 옮기고, R은 다른 곳, ⌫는 그 획만 뺍니다. 점 위에서 끌면 칠합니다. 목록에서 복구 줄을 고르면 도구 없이도 같습니다.
- **지우기**(`model/erase.ts`, `shared/model/tools/erasing.ts`): 손이 0.5초 쉬면 그때까지의 획을 한 번에 채우고 Undo 하나입니다. "모아 두기"를 켜면 완료까지 기다립니다(`toollyst:erase-gathers`). 내보내기·복사·저장·인쇄는 기다리는 획을 먼저 넣습니다. 멈추면 그 채움을 돌게 한 편집만 없던 일이 됩니다. 채우는 방식은 모델과 둘레로 둘이고, 모델이 없으면 받기 전에 묻습니다. 사진의 절반보다 넓으면 넣지 않습니다.
- **패치**(`model/patch.ts`, `ui/patch-stage.tsx`): 두르거나 골라 둔 곳을 끌면 가져올 그림이 그 안에 보이고, 놓으면 둘레의 빛에 맞춥니다. ⇧는 더하고 ⌥는 뺍니다. 두른 곳의 답(`use-cover.ts`)이 오기 전에 누른 것은 답이 온 뒤에 끄는 것인지 새로 두르는 것인지 정합니다. 하는 일이 셋입니다(옵션의 `ModeSwitch`, 폰은 `ModeMenu`): **덮기**(위의 것), **옮기기**, **베끼기**.
- **옮기기와 베끼기**(S-29, [S-29](../build/items/S-29.md); `model/lift.ts`, `ui/lift-stage.tsx`·`lift-options.tsx`): 고른 것이나 두른 것의 상자를 잡고 끌면 그것이 손을 따라오고, 있던 자리에는 빗금만 칩니다(새 자리의 그림을 미리 넣어 보이지 않음). 놓으면 레이어 하나이고, 다시 끌기·상자의 모서리와 돌리기·화살표·`[` `]`·크기와 각도의 줄·뒤집기가 모두 그 레이어의 값이며 저마다 Undo 하나입니다. 있던 자리는 옮기기 전의 그림만 보고 한 번 메웁니다(모델이나 둘레로, 여유, 모델로 메우면 둘레의 결). 값의 처음은 고른 방법이 정합니다(`doc`의 `putDownAs`): 테두리를 찾은 것(물체·사람·빠른 선택·다듬은 것)은 제 빛 그대로(빛 맞추기 0) 얹고 옛 배경의 색을 부드러운 테두리에서 뺍니다(색 번짐 100, 선택에 정해 둔 값이 있으면 그것). 헐겁게 두른 것은 둘레의 빛에 맞춥니다(100). 선택 아래의 단추 "옮기기"(`WORKS`의 `move`, `shared/model/stage/moving.ts`)는 이 도구를 그 선택으로 쥐여 줍니다. 모델이 없으면 놓은 채로 그 자리의 칸에서 묻고, 둘레로 메울 수도 있습니다.
- **도장과 복구의 원본**(`model/source.ts`, `ui/source-list.tsx`·`turn-lines.tsx`): 정할 때마다 목록에 남고(도구마다, 이 방문 동안, 개수에 한도 없음) 작은 그림을 눌러 오갑니다. 저마다 크기(1–1000%)·각도·뒤집기를 지니고 붓 안의 그림이 그대로 따릅니다. 다른 열린 사진에서 정한 원본도 같은 목록에 나오고, 칠한 레이어가 그 사진을 가리킵니다. 사진을 자르거나 돌리면 원본의 자리도 갑니다.
- **면을 따라**(`model/plane.ts`, `ui/plane-corners.tsx`): 도장·복구·패치의 덮기에서 켜면 네 모서리의 손잡이가 나오고, 벽에 맞추면 멀리로 가져온 것이 작게 찍힙니다. 면은 사진마다 하나이고 칠한 레이어가 저마다 지닙니다. 다른 사진에서 베낄 때는 쓰지 않습니다.
- **다음 획과 이 획**(`ui/parts.tsx`의 `ScopeSwitch`, `model/change-stroke.ts`): 크기·부드러움·세기·흐름·원본의 크기와 각도의 줄이 무엇을 고치는지 이름으로 말합니다. 칠한 직후나 표시를 누른 뒤 "이 획"이면 그 획만 바뀌고 Undo 하나입니다. 칠한 획의 원본을 지운 자리로 끌면 획이 그 지우기 위로 옮겨 가 지운 뒤의 그림을 찍습니다.
- **놓은 획이 보이는 길**(`shared/model/tools/strokes.ts`, 무대의 `strokes-over.tsx`): 창이 앞의 그림을 쥔 채 획의 상자에만 고친 그림을 얹고, 원본 크기의 그림이 다 되면 한 번에 바꿉니다. 그래서 칠한 곳이 되돌아가거나 둘레가 흐려지는 프레임이 없습니다. 모델이 채우는 것과 되살린 것은 첫 그림이 나오면 그 상자만 얹습니다(`model/show.ts`).
- **얼룩 보기**(`ui/spots-over.tsx`): 복구·도장·지우기의 스위치. 흑백 그림 위에서 누른 얼룩이 고쳐지고, 민감도는 끄는 동안 바로 바뀝니다.
- **폰·태블릿**: 폰의 한 줄은 도구 메뉴·크기(또는 원본, 방식)와 끝의 되살리기·옵션이고 나머지는 시트입니다. ⌥ 없이 다 됩니다.
- **시험**: `retouch-paint`·`retouch-erase`·`retouch-patch`·`retouch-spots`·`retouch-on`(대상과 선택)·`retouch-hand`(키, 5 px 곡선, 펜, 프레임마다)·`retouch-kept`(다시 연 작업)·`retouch-source`(원본, 다른 사진, 면, 고른 획)·`move-copy`(옮기기와 베끼기), `retouch-finger.ts`·`retouch-source-finger.ts`·`move-copy-finger.ts`(폰·태블릿), 엔진의 `engine/retouch`·`engine/retouch-cropped`·`engine/patch`. 재는 것은 `BENCH=1 bash scripts/e2e-web.sh bench/retouch --project=bench`(옮기기는 `bench/move-copy`).

## 펜과 점 편집(S-50)

[docs/build/items/S-50.md](../build/items/S-50.md). `packages/editor-beginner/src/features/path-tools`. 셋 다 독의 그리기 묶음입니다.

- **펜**(P): 누르면 모서리, 끌면 곡선(`in`은 손의 거울), 다음 선은 옅게 미리 보입니다. 첫 점이면 닫고(끌면 들어오는 손잡이), 마지막 점을 다시 누르면 나가는 손잡이를 없앱니다. 고른 경로의 열린 끝에서 시작하면 같은 레이어를 모양새 그대로 이어 그립니다(`extendPath`). ⇧ 여덟 방향, ⌥ 손잡이 하나만(그 누름 동안은 놓아도 끊긴 채), Space 점을 놓기 전에 옮기기, ⌘ 누르는 동안 그리던 선이나 고른 경로의 점.
- **곡률**(⇧P): 누른 곳을 부드럽게 지나는 선(`curvaturePath`). ⌥로 누르면 모서리, 있는 점은 끌어 옮기고 두 번 누르면 모서리와 곡선을 바꿉니다.
- **그리는 동안**: 점 하나, 고침 하나가 조각(`lib/drawn.ts`의 `Piece`) 하나이고 ⌘Z·⌫ 하나입니다. 끝내기 전에는 사진에 아무것도 없고(`keeps`), 끝낸 뒤의 ⌘Z는 점을 손에 돌려줍니다.
- **점 편집**(A, 경로나 도형을 두 번 누르기, 값의 맨 앞 단추): 점을 고르고(⇧ 여럿, 빈 곳에서 끌어 둘러 고르기, ⌘A 모두) 함께 옮깁니다. 선을 누르면 점이 생기고, 끌면 휩니다(`bendSegment`). ⌥나 두 번 누르기로 모서리와 곡선. 단추: 부드럽게, 모서리, 끊기, 잇기, 가로·세로로 나란히, 지우기, 앞뒤 점. 키: `,` `.` 앞뒤 점, 방향키, Enter, ⌫(점만 지우고 레이어는 지우지 않음). 도형은 처음 고칠 때 경로가 되고 Undo는 하나입니다.
- **셈**: 화면의 점은 사진의 픽셀로 읽고 적습니다(`doc`의 `pathOnPicture`·`putPathOnPicture`). 상자는 점에 맞춰 다시 잡되 회전·뒤집기·기울이기는 그대로라 다른 점이 움직이지 않습니다. 여러 점의 셈은 엔진의 `path-edit.ts`(`shiftPoints`·`deletePoints`·`cutPoints`·`joinPoints`·`withHandle`).
- **붙기**(`lib/landing.ts`): 다른 경로의 점, 안내선, 보이는 격자에만. 다른 레이어의 가장자리와 가운데에는 붙지 않습니다: 사진을 따라 그리는 선이 몰래 옮겨지기 때문입니다.
- **그리기**: 점이 몇 개든 SVG 길 몇 개입니다(`ui/path-marks.tsx`: 길이 없는 선의 둥글거나 네모난 끝이 점).
- **손가락**: ⇧·⌥가 하는 일은 옵션의 단추 "45°", "손잡이 하나만", "여럿 고르기"이고, 가린 곳은 돋보기에 보입니다.

## 연필과 경로 지우개(S-51)

[docs/build/items/S-51.md](../build/items/S-51.md). `packages/editor-beginner/src/features/hand-paths`. 둘 다 독의 그리기 묶음이고, 방식은 옵션 맨 위의 칩이며 도구마다 마지막 것을 기억합니다(`model/ways.ts`).

- **연필**(N): "선"(매끄러운 경로, 시작한 자리로 돌아오면 닫힘, 고른 경로의 열린 끝에서 시작하면 같은 레이어를 이어 그림: `PencilInput.from`), "도형으로"(대충 그린 것이 반듯한 라이브 도형, 도형이 아닌 것은 그은 선 그대로: 다른 모양에는 손대지 않음, 특허 때문), "채운 획"(두께가 있는 모양, 펜의 압력이면 두께가 따라감, 닿은 같은 색과 하나로), "가장자리 따라"(사진의 가까운 가장자리에 붙음). 색·두께·채우기는 펜과 같은 값입니다(`shared/model/tools/path-look.ts`).
- **경로 지우개**(⇧E): "지우기"는 채운 모양을 파내고 채우지 않은 선은 끊으며 둘이 섞여도 Undo 하나(`doc`의 `eraseDrawnFlow`), "매끄럽게", "잇기". 고른 경로나 도형이 있으면 그것만, 없으면 보이는 것 모두이고 옵션의 첫 줄이 말합니다. 고른 것 밖을 문지르면 알리고 "거기에 하기"로 바로 합니다.
- **그은 것은 새 그림이 나올 때까지 그 자리에**(`shared/model/tools/ink.ts`의 `leaveInk`): 결과와 같은 색과 두께로 남아 있다가, 무대가 그것이 든 사진을 보인 순간 사라집니다. 그 사이의 다른 그림(아래 단계의 것)에는 사라지지 않고, 되돌리면 바로 사라집니다. 펜의 끝낸 선도 같은 것을 씁니다.
- **차례로**: 셈이 끝나기 전에 또 그어도 됩니다. 획마다 앞의 결과 위에서 셈합니다(`model/run.ts`의 `next`).
- **셈의 도구**(paper.js)는 연필이나 지우개를 쥘 때 미리 받습니다. 받지 못하면 그은 것을 화면에 둔 채 까닭과 "다시 시도"를 보입니다.
- **압력이 있는 채운 획**의 윤곽은 엔진의 `core/brush/pressed-stroke.ts`(점마다 원과 그 사이를 하나로).

## 모양 합치고 자르기(S-52)

[docs/build/items/S-52.md](../build/items/S-52.md).

- **합치기 칸**(`features/combine-part`): 모양 둘 이상을 함께 고르면 기둥에 단추 열(더하기·앞 모양 빼기·겹친 곳만·겹친 곳 빼기, 조각으로·가린 곳 지우기·같은 색끼리 …)이 나옵니다. 마우스를 올리거나 키보드로 고르면 결과의 윤곽이 사진 위에 먼저 보입니다. 누를 때와 같은 편집을 만들어 보기만 한 것입니다(에디터의 `combinedOutlines`, 아래 "획과 경로 명령"의 것과 같은 틀).
- **모양 만들기**(⇧B, `features/shape-builder`): 방식 넷. "조각 합치기"와 "빼기"는 겹친 모양이 만든 조각을 끌어 지나감(⌥는 서로 바꿈), "자르기"는 그은 선에서 갈라짐(⇧ 곧게), "일부를 앞으로"는 고른 레이어의 둘러 그린 부분을 맨 앞에. 함께 고른 모양이 있으면 그것만, 없으면 보이는 것 모두입니다.
- **조각의 셈**(엔진 `core/path/shape-regions.ts`): 도구를 쥘 때 한 번 나눠 두고(`shapeRegions`: 모양 하나마다 쉼, 에디터의 `shapeParts`가 창에 차례를 줌), 끄는 동안은 어느 조각 위인지만 봅니다(`lib/hits.ts`). 놓으면 지나간 조각이 든 모양만 바뀌고 나머지는 라이브 도형 그대로입니다(`buildShapes` → `doc`의 `builtFlow`).
- **동작은 사람이 고릅니다**: 그은 자리를 보고 합칠지 뺄지 정하거나, 겹친 곳을 찾아 앞뒤를 바꾸는 것은 살아 있는 특허의 방법이라 하지 않습니다([R-14](../build/05-release.md)). "일부를 앞으로"는 원본의 살아 있는 사본을 그린 고리로 마스크한 레이어 하나입니다(`doc`의 `partInFront`).
- **도형**(N-15, `features/shape-tool`, U): 네모·타원·다각형·별·말풍선·화살표·선을 사진 위에서 끌어 그립니다(`doc`의 `drawShape`). ⇧ 가로세로 같게(선과 화살표는 45°씩), ⌥ 가운데부터, 끄는 중의 Space는 통째로 옮기기, ⌘ 붙지 않기. 누르기만 하면 바로 전과 같은 크기로 그립니다. 선과 화살표는 상자가 아니라 한쪽 끝에서 다른 끝으로 놓입니다. 끄는 동안 보이는 것은 엔진의 그 윤곽(`shapeLines`)입니다.
- **모퉁이 점**(N-15, 에디터의 `canvas-handles/ui/corner-handles.tsx`): 모서리가 있는 도형을 고르면 모퉁이마다 안쪽에 점이 있고, 끌면 모두 함께, ⌥를 쥐거나 먼저 누른 점이면 그 모퉁이만 둥글어집니다. 방향키도 됩니다. 자리는 레이어 spec의 `places`(`corners`, 도형은 `shapeCorners`)가 말하고, 상자가 너무 작아 손잡이와 겹치면 나오지 않습니다.
- **선과 격자**(`features/line-shapes`): 호, 나선, 격자, 둥근 격자를 끌어 그립니다. ⇧ 정사각형·원, ⌥ 가운데부터.
- **격자로 나누기**(`features/grid-split`): 도형의 기능 목록에서 줄·칸·사이를 먼저 묻습니다.
- **키보드**: Enter로 십자를 놓고 두 곳에서 Enter를 누르면 그 사이를 끈 것과 같습니다.
- **도구가 넷 이상인 묶음**은 기둥에서 이름 대신 그림 단추(이름은 툴팁), 폰의 시트에서 메뉴입니다(`MOST_NAMED`).

## 획과 경로 명령(S-53)

[docs/build/items/S-53.md](../build/items/S-53.md).

- **윤곽선 칸**(`shared/ui/outline-part.tsx`의 `OutlinePart`): 도형과 경로가 같은 칸을 씁니다. 켜기, 색, 굵기(px), 스타일(점선), 위치, 끝, 모서리, 화살촉과 맞바꾸기, 굵기의 모양 다섯. 굵기가 변하면 점선과 위치는 꺼지고 까닭을 한 줄로 말합니다. 여기 있는 값(`OUTLINE_KEYS`)은 긴 폼에서 뺍니다.
- **선 굵기**(⇧T, `features/line-width`): 선에서 바깥으로 끌면 그 자리가 굵어지고, 선을 따라 끌면 자리가 옮겨집니다(처음 움직인 쪽이 정함). 누르기만 하면 자리가 생기고, 고른 자리는 굵기(px)와 자리(%)를 적습니다. 키보드는 Enter로 십자를 놓고, `,` `.`로 다음 자리, 방향키로 굵기와 자리, ⌫로 지웁니다.
- **얼마나 멀리 변하는지는 사람이 정합니다**("닿는 거리", 선의 %): 자리를 놓으면 그 거리만큼 양쪽에 지금 굵기를 붙드는 자리가 함께 생깁니다(엔진 `core/path/width-edit.ts`의 `withWidthPoint`). 모서리나 선의 끝을 찾아 거기까지 바꾸는 것은 살아 있는 특허의 방법이라 하지 않습니다([R-14](../build/05-release.md)). 끝이 닿는 거리 안이면 끝까지 함께 변합니다. 닫힌 선은 시작점을 넘어 이어집니다(`widthAt`의 `closed`).
- **한쪽만**(S-95): ⌥를 누르고 끌거나 "한쪽만"을 켜면 끄는 쪽의 가장자리만 옮겨지고 다른 쪽은 그대로입니다. 점은 전체 굵기와 한쪽의 몫(`WidthPoint.one`)을 지닙니다. 숫자는 왼쪽·오른쪽이 따로이고, 키보드는 ⌥와 방향키입니다. 닿는 거리도 같은 방법이라 피한 특허의 방법을 쓰지 않습니다.
- **경로 명령의 폼**(`features/path-forms`): 간격 띄우기(패스 이동), 점 줄이기(단순화), 브러시로 따라 칠하기(패스 획). 앞의 둘은 값을 바꾸는 대로 결과의 윤곽이 사진 위에 보입니다. 누를 때와 같은 편집을 만들어 보기만 한 것입니다(에디터의 `outlinesOf`: `combinedOutlines`·`offsetOutlines`·`simplifiedOutlines`, 화면은 `shared/model/made-look.ts`의 `lookAtMade`와 `MadeOver` 하나). 점 줄이기는 줄어든 점의 수를 말하고, 더 줄일 수 없으면 그대로 둡니다.

## 칠·모양새·견본(S-54)

[docs/build/items/S-54.md](../build/items/S-54.md).

- **색 고르기는 하나입니다**(`@photo/editor`의 `ColorButton`, `shared/ui/color-picker`): 색이 있는 자리는 모두 이 단추이고, 시스템의 색 창(`type="color"`)은 Biome이 막습니다(`one-color-picker.grit`). 판과 색상 띠, HEX·RGB·HSB, 색 없음, 사진의 색, 견본, 최근 색(`settings()`의 `toollyst:colors`), 사진에서 찍기. 폰에서는 화면 아래에 열립니다. 화면이 주는 것(사진의 색, 견본, 찍기)은 `ColorSourcesContext`(비기너 편집기는 `shared/ui/color/photo-colors.tsx`)이고, 어느 레이어의 어느 색인지는 `place`(`{ stepId, at }`)로 줍니다: 그래야 견본을 눌렀을 때 따라 바뀌게 이어집니다.
- **전역 색**: 레이어의 색 자리는 모두 `doc`의 `colors.ts`(`colorsOf`·`mapColors`)가 압니다(`fill`, `fillStops.1`, `appearance.0.end`, `mesh.4`). 목록 안의 색은 그 색 옆에 견본의 id를 지녀 순서가 바뀌어도 따라갑니다. 새 색 자리를 만들면 `colors.ts`에 더합니다.
- **칠 칸**(`shared/ui/fill-part.tsx`, 도형과 경로): 없음, 한 가지 색, 직선·원형·자유형 그라데이션, 무늬. 그라데이션의 색은 띠(`GradientBar`)에서 누르면 하나 늘고, 끌면 옮겨지고, ⌫로 지워집니다. 어느 그라데이션이든 `doc`의 `GradientIn`(칠, 윤곽선, 모양새의 줄)으로 가리킵니다.
- **사진 위 그라데이션**(G, `features/gradient-tool`): 직선은 두 끝과 사이의 색, 원형은 가운데·크기·초점(⌥로 끌기), 자유형은 점과 퍼지는 원, 메시는 점. 빈 곳에서 끌면 선을 새로 긋습니다(⇧는 45도씩). `gradient` 레이어에도 됩니다. 선과 값 사이의 셈은 엔진의 `gradient-handles.ts`입니다. 키보드는 `,` `.`로 다음 색, 방향키로 옮기기, ⌫로 지우기.
- **그라데이션 메시**: 도형의 기능 "그라데이션 메시 만들기"가 점의 수와 밝은 곳을 묻고, 만든 뒤 같은 도구로 이어집니다. 메시를 누르면 그 자리에 선이 더해지고, ⇧로 여러 점을 함께 고릅니다.
- **모양새**(`features/look-part`): 채우기와 윤곽선을 더 쌓는 목록입니다. 맨 위가 맨 나중에 그려지고, 원래 채우기와 윤곽선도 목록의 한 줄이라 그 위나 아래로 옮깁니다(`doc`의 `appearanceRows`·`moveAppearanceRow`). 순서가 뜻인 목록은 `shared/ui/order-list.tsx`(손잡이를 끌거나 ↑ ↓, Escape로 제자리)를 씁니다.
- **효과**: 윤곽이 지나가는 효과 열한 가지(간격 띄우기, 거칠게, 지그재그 …)이고 모양 전체에도, 줄 하나에도 겁니다. 값의 이름과 슬라이더의 범위는 `features/look-part/lib/effects.ts`이고, 새 효과는 거기에 한 칸 더합니다(타입이 빠진 것을 말함).
- **스타일**: 모양새를 이름으로 저장해 다른 레이어에 누릅니다. 따르던 레이어의 모양이 달라지면 "이 레이어처럼 바꾸기"가 나와 따르는 것을 모두 바꿉니다.
- **견본**(`features/swatches-screen`)은 사진의 기능이고 색 고르기의 "견본 고치기"로도 엽니다: 이름, 묶음, "쓴 곳이 따라 바뀜", 파일(.ase 읽기·쓰기는 묶음까지, .aco 읽기, CSS·SCSS·LESS·HTML·SVG에 적힌 색은 엔진의 `writtenColors`가 변수의 이름까지), 어울리는 색(견본만 더하고 사진은 그대로).
- **색 바꾸기**(`features/recolor-screen`): 쓰인 색을 묶지 않고 하나씩 보이고, 저마다 다른 색으로 바꾸거나 모두의 색상·채도·명도를 함께 옮깁니다. 고르는 동안에도 처음 색에서 셈하므로(`doc`의 `recolorFrom`) 두 색이 잠깐 같아져도 다시 갈라집니다. 비슷한 색을 저절로 묶거나 조화색을 저절로 입히지 않습니다(특허, R-14).
- 한 줄 값 `ValueLine`에 `of`(`selectedLayer`)와 `keys`를 주면 되돌리기와 "그것만 뺀 그림"이 붙습니다.

## 라이브 페인트(S-55)

[docs/build/items/S-55.md](../build/items/S-55.md). 화면은 비기너 편집기의 `features/paint-bucket`(⇧K, 그리기 묶음)입니다.

- **칠하는 것**(`model/canvas.ts`의 `canvasOf`): 고른 라이브 페인트, 함께 고른 도형과 경로나 한 레이어의 것. 하나만 골랐으면(방금 그은 선) 보이는 선 모두. 아무것도 고르지 않았으면 하나 있는 라이브 페인트, 없으면 보이는 선 모두.
- **방식**: 칸, 선(만나는 곳 사이, 굵기 0이면 숨김), 지우기. 누르거나 끌어 지나가고 Undo는 하나입니다. ⌥를 누르고 누르면 그 자리의 색을 집습니다. 키보드는 십자와 Enter.
- **붓는 것**(S-95): 색 말고도 직선·원형 그라데이션과 무늬를 칸에 붓습니다(칸의 상자에 맞춤). 통의 줄에서 "색 / 붓기"를 고르고, 도형을 라이브 페인트로 만들면 도형의 그라데이션과 무늬가 남습니다. 에이전트는 `path_ops`의 paint_face에 `fill`을 줍니다.
- **처음 누를 때 만들어집니다**(`model/run.ts`의 `painter`, `makeLivePaint`). 붓·변하는 굵기·점선·효과처럼 라이브 페인트가 지니지 못하는 선이 있으면(`losesInLivePaint`) "선은 그대로 두기"가 켜진 채로 시작하고, 색은 선 바로 아래의 레이어로 들어갑니다.
- **틈**: 이어진 곳을 사진 위에 굵은 표시로 늘 보입니다. 라이브 페인트가 되기 전의 틈은 도구가 지니고, 된 뒤에는 레이어의 값입니다.
- 칸은 창 밖에서 셈하고(`renderEngine.faces`), 그동안 커서가 기다림이고 `data-bucket="working"`입니다. 칠하는 편집은 `live`라 여러 칸을 빨리 지나가도 마지막 것만 그립니다.
- 선은 점 고치기(A)로 고칩니다. 라이브 페인트의 칸(`ui/part.tsx`)에 통과 점 고치기의 단추가 있습니다.

## 사본·뿌리기·반복·패턴·블렌드(S-56)

[docs/build/items/S-56.md](../build/items/S-56.md). 하나를 고치면 그것으로 만든 모든 곳이 바뀝니다.

- **이어진 사본**(`features/linked-copy`): 기능 `linked-copy`가 고른 레이어의 `instance`를 하나 만듭니다. 사진 위의 상자는 원본의 상자(`source`)를 사본의 자리로 옮긴 것(엔진 `core/area/copy-box.ts`)이라 보이는 것을 잡고, 원본이 커지거나 돌면 정리할 때 `doc`의 `copies.ts`가 사본의 상자를 맞춥니다. 칸에는 원본으로 가기, 부분마다 이 사본만의 색과 되돌리기, 모서리 지키기.
- **뿌리기**(`features/symbol-sprayer`, ⇧S, 그리기 묶음): 붓 여덟 가지. 획 하나가 Undo 하나이고 Escape는 그 획만 버립니다.
- **반복**(`features/repeat-part`): 기능 `repeat-layer`. 방사의 가운데, 격자의 옆·아래 사본, 거울의 선을 사진 위에서 끕니다(spec의 `places`: `axis`·`spacing`). 수는 폼에서.
- **패턴**: 채우기의 패턴 칸(`shared/ui/pattern-picker.tsx`)은 준비된 것, 이 사진에서 만든 것(`patternsMade`, 그림은 `shared/model/tools/pattern-pictures.ts`가 무늬 한 칸을 그려 지님), 사진 파일을 그림으로 보여 줍니다. 만든 것을 처음 고르면 그린 크기로 놓습니다.
- **패턴 고치기**(`shared/model/tools/pattern-edit.ts`, 띠는 `features/patterns`): 만들자마자, 또는 패턴 칸의 "패턴 고치기"로 엽니다. 숨은 패턴의 레이어를 보이게 하고, 무대는 `doc`의 `patternSurround`(그 패턴을 사진 전체에 깔고 자기 자리에 원본을 둔 다른 그림, 칸은 그리는 크기의 정수 픽셀이라 줄이 없음)를 바탕으로 깝니다. 여느 도구로 고치고, 그동안 새로 그린 것은 그 편집의 일부로 패턴에 들어갑니다(`keep`). 완료·Escape·다른 레이어 고르기로 끝나고, 끝낸 것을 되돌리면 다시 이어집니다.
- **블렌드와 선 위에 놓기**(`features/laid-together`): 도형 둘을 고르고 `live-blend`, 선 하나와 여럿을 고르고 `objects-on-path`(고른 것 가운데 가장 긴 선: `lineAmong`). 그 가운데 어느 것을 골라도 칸이 나와 수·간격·따라갈 선·돌리기·방향, 시작 자리·놓이는 모습을 바꾸고 놓아줍니다.
- **블렌드의 완급**(N-06, [docs/build/items/N-06.md](../build/items/N-06.md)): 블렌드의 어느 것을 골라도 길과 손잡이 둘이 사진 위에 나옵니다(`ui/pace-over.tsx`). 끝마다 하나이고, 자기 끝에 가까울수록 그쪽에 모입니다. 칸(`ui/pace-values.tsx`)에서는 함께·자리·크기와 모양·색 가운데 무엇이 갈지, 고르게·첫 것 쪽·끝 것 쪽·양쪽·가운데, 숫자(−100–100)를 정합니다. "크기가 달라도 빈틈 고르게"는 가운데가 아니라 보이는 빈틈을 나눕니다.
- **내용 바꾸기**: 픽셀 레이어와 고급 개체의 기능 `replace-contents`가 사진 파일을 물어 그 자리에 넣습니다.
- **시험**: `linked-copy`·`repeat`·`symbol-sprayer`·`patterns`·`together`.spec.ts, `reuse.{mobile,tablet}.spec.ts`; 빠르기는 `bench/reuse.spec.ts`.

## 글자 쓰기(S-60)

- **T**(`features/text-tool`)를 쥐고 누르면 그 자리에, 끌면 그 너비에서 줄이 바뀌는 상자에 새 글을 씁니다. 손가락은 누르는 곳 없이 바로 가운데에 씁니다. 있는 글 위에서는 그 글에 밑줄이 보이고, 누르면 그 자리부터 고칩니다(⌥를 누르면 늘 새 글). 고르기에서는 고른 글을 두 번 누릅니다. 글 옆을 누르거나 Esc·⌘Enter면 끝나고, 아무것도 쓰지 않았으면 레이어도 Undo도 남지 않습니다.
- **받는 길**: 커서 자리에 둔 보이지 않는 글 칸(`ui/typing-field.tsx`)이 키보드를 받습니다. 그래서 조합 입력과 입력기 창, 폰의 자판, 화면 읽기가 그대로 됩니다. 한 글자마다 문서의 편집(`doc`의 `typeText`)이고, 조합 중인 글자도 그렇습니다. 멈추지 않고 쓴 것은 Undo 하나, 지운 것은 또 하나입니다. 쓰는 중에 글 칸이 초점을 잃지 않게 `PhotoSurface`에 `typed`를 줍니다.
- **첫 색**은 글이 놓일 자리의 밝기로 검정이나 흰색입니다(`shared/lib/stage/ink-over.ts`). 손이나 에이전트가 고른 색이면 다음 글도 그 색입니다. 글꼴·크기·자간도 마지막 글의 것을 이어 씁니다.
- **커서와 고른 글자**는 그리는 계획에서 나옵니다(엔진 `text/letters.ts`의 `TextLetters`: 글자의 자리와 상자, 누른 곳의 글자). 돌린 글, 휜 글, 세로쓰기, 여러 단에서 같은 길입니다. 커서는 그림보다 먼저 가지 않고, 그 글이 그려진 그림과 함께 옮깁니다(`useDocumentShown`).
- **크기는 그대로**: 상자를 채우는 글은 상자가 크기를 정하므로, 쓰고 꾸밀 때 상자를 함께 늘립니다(`atItsSize`, 엔진 `boxKeepingSize`). 글자를 바꾸는 새 편집도 이것을 지납니다.
- **꾸미기**(`features/text-part`, 셈은 `shared/model/tools/letters.ts`): 고른 글자에만, 고르지 않았으면 글 전체에 걸립니다. ⌘B·⌘I·⌘U·⇧⌘>·⇧⌘<는 커서만 있을 때 다음에 쓰는 글자의 것입니다. 무엇에 걸리는지는 칸의 맨 위가 말합니다. 여러 값이면 "여러 값"입니다.
- **글꼴 찾기**(에디터의 `FontPicker`, `features/step-form/ui/font-picker.tsx`): Google의 1,908 가족(엔진 `text/font-directory.ts`, 처음 열 때 28 KB), 기기의 글꼴, 이 사진이 지닌 파일, 최근, 별. 이름(한국어 이름도)과 종류, 있는 글자로 거르고, 내 글이 그 글꼴로 보입니다. 방향키로 내려가면 사진의 글이 따라 바뀝니다. 보이는 줄만 그립니다. 연결이 없으면 먼저 권하는 것만 나옵니다. 글꼴 속성(`preview: 'font'`)이 있는 다른 레이어의 폼도 이것을 씁니다.
- **가변 축**은 파일과 기기의 글꼴에만 나옵니다(Google의 파일은 축을 읽지 못함). **탭 자**(`ui/tab-ruler.tsx`)는 탭이 든 글을 쓰거나 단추를 켜면 글 위에 서고, 눌러 놓고 끌어 옮기고 밖으로 끌어 지웁니다. **글자 하나씩**(`features/one-letter`)은 글자 하나를 끌어 옮기고 돌리고 키웁니다.
- 폰에서는 쓰는 동안 값 시트를 열지 않습니다. 고른 글자의 두 끝에 손가락 손잡이가 나옵니다.

## 글자 배치(S-61)

- **어디에 있는지**: 글의 값 가운데 배치 칸(`features/text-part/ui/layout.tsx`). 단 1–4(그림 타일)와 사이, 상자 안의 높이, 다음 상자, 선 위에, 모양 안에, 떼기. 무엇이 있는지는 `shared/model/tools/text-room.ts`의 `textRoom` 하나가 말합니다(상자들, 선인지 모양인지, 자리가 없는 글자 수).
- **선 위의 글**: T를 쥐고 선이나 도형의 가장자리에 가면 그 선이 밝아지고, 누르면 거기부터 따라 씁니다(⌥는 보통 글). 있는 글은 "선 위에 놓기"(`features/text-layout`의 도구 `text-onto`)로 누르거나 Tab·Enter로 고릅니다. 모양은 처음에 남기고, 끄면 글이 써 버립니다. 선을 어느 쪽으로 그렸든 왼쪽에서 오른쪽으로 읽히게 놓습니다(`startOn`).
- **시작 자리**는 선 위의 동그라미를 끕니다. 끄는 동안 반대쪽으로 넘어가지 않습니다. "반대쪽"은 단추로만이고, 글이 덮던 구간 그대로 뒤집어 글자를 잃지 않습니다(`otherSide`). "선 고치기"는 점 고치기 도구를 쥐여 줍니다(글이 지닌 선이라 남긴 모양은 그대로).
- **다음 상자**(도구 `next-text-box`): 끌면 상자, 누르면 마지막과 같은 크기, 도형을 누르면 그 도형으로 이어집니다. 이어진 상자는 저마다 옮기고 키우고 ⌫로 지웁니다(`ui/text-room-over.tsx`). 쓰면서 사진 아래로 늘어난 상자는 단을 나누거나 이을 때 사진 끝까지로 줄입니다(`doc`의 `boxOnPhoto`).
- **자리가 없는 글자**: 마지막 상자나 선의 끝 옆에 "+24"로, 칸에는 문장으로 나오고, 맞춰 줄이거나 다음 상자로 잇습니다. 화면의 표시일 뿐이라 내보낸 그림에는 없습니다.
- **둘러 흐르기**(`ui/wrap-part.tsx`): 줄이 바뀌는 글이 있는 사진의 도형·그림·선에 나옵니다. 레이어의 차례와 상관없습니다. 상자 하나뿐인 글은 돌아 흐르느라 길어져도 상자 아래로 이어지므로(엔진 `isEndless`) 글자를 잃지 않습니다. 좁은 틈에 들어가지 않는 낱말은 쪼개지 않고 그 상자 안에서 들어갈 자리로 넘어갑니다(`flowCursor`의 `wants`).
- **한국어 조판**(N-07, `ui/east-asian.tsx`): 한글이 상자 안에서 줄을 바꾸면 "한글 줄바꿈"(어절, 글자), 한글과 영문이 붙어 있으면 "한글과 영문 사이", 전각 부호가 있으면 "전각 문장 부호"가 나옵니다. 무엇이 나오는지는 `model/east-asian.ts`의 `eastAsianIn` 하나가 말하고, 나온 것은 아래 폼에서 빠집니다. 문단의 값은 모두 `shared/model/tools/letters.ts`의 `shownParagraph`·`putParagraph`로 읽고 씁니다(고른 글자가 있으면 그 문단들, 없으면 글 전체). 세로쓰기로 바꾸면 두 자리 숫자가 한 칸에 나란히 서게 `acrossDigits`를 2로 둡니다.
- 시험: `text-layout.spec.ts`와 `text-layout.{mobile,tablet}.spec.ts`(손가락은 `text-layout-finger.ts`).

## 글 찾기와 스타일(S-62)

- **글 찾기와 맞춤법**(⌘F, `features/find-words`, 상태는 `shared/model/words.ts`): 사진의 모든 글을 보는 도구 하나에 셋. **찾기**는 쓰는 대로 사진 위에 밝아지고(선 위의 글, 돌린 글, 여러 단도), Enter·⇧Enter나 누르기로 오가고, 화면 밖이면 그리로 갑니다(`panStage`). 글자를 고른 채 ⌘F면 그 말을 찾습니다. **맞춤법**은 물결 밑줄과 권하는 말(지금 것만 물음), 여기서는 맞음, 내 사전에 넣기. **글꼴**은 사진이 쓴 글꼴을 하나씩 다른 것으로. 잠기거나 숨긴 글은 보지 않습니다. 셈은 `doc`의 `find-text.ts`(바꾸기는 `replacePlaces` 하나)와 `type-menu.ts`이고, 창의 `frame`을 주면 글자의 크기가 그대로입니다.
- **글 고치기**(글의 값의 Aa 단추, `text-part/ui/words-menu.tsx`): 대소문자 넷과 문장 부호. 고른 글자에만, 없으면 그 글 전체.
- **스타일**(`text-part/ui/styles.tsx`): 글 전체에서 만들면 단락 스타일, 고른 글자에서 만들면 글자 스타일(그 글과 다른 것만 지님). 스타일은 크기를 사진의 짧은 변의 %(`size`)로 지녀 어느 글에 걸어도 같은 크기입니다: 걸 때 그 글의 크기에 대한 `scale`로 바뀝니다(`doc`의 `styleOnText`). 손으로 바꾼 것은 `textStyleHere`의 `differs`가 말하고, "스타일을 이렇게 고치기"와 "스타일대로 되돌리기"는 Undo 하나씩입니다.
- 시험: `find-words.spec.ts`·`text-styles.spec.ts`와 폰·태블릿(`find-words-finger.ts`), 사전의 대역은 `spelling.ts`.

## 여러 나라의 글과 목록(N-28)

- **오른쪽에서 쓰는 글**: 문단의 첫 글자를 보고 저절로 오른쪽에서 시작하고(`direction` `auto`), 그런 글이 있으면 방향 단추가 나옵니다. 차례는 유니코드의 규칙(엔진 `core/text/scripts.ts`, bidi-js)이고, 서식 있는 글의 배치(`rich.ts`)가 줄마다 토막을 나눠 옮깁니다. 들여쓰기, 정렬, 탭은 거울로 셉니다. 커서와 누른 자리는 늘 보이는 글자를 따릅니다.
- **이어 쓰는 글**: 색이나 글꼴이 바뀌어 토막이 갈린 곳은 양쪽에 이음 부호를 붙여 재고 그려 이어진 꼴이 그대로입니다. 선 위의 글도 같습니다. 글자를 쪼개는 셈은 모두 `clustersOf`를 지납니다(결합하는 모음, 이모지를 가르지 않음).
- **늘임**(`kashida`): 아랍어를 양쪽 맞춤하면 낱말 사이보다 먼저 글자의 이음을 늘입니다. 늘임, 목록의 번호, 줄 끝의 숨은 하이픈은 글에 없는 글자라 커서가 세지 않습니다.
- **윤곽**: 이런 글의 꼴은 HarfBuzz(`layers/text/harfbuzz.ts`, CDN의 harfbuzzjs)가 정하고 모양은 opentype.js가 읽습니다. 다른 글은 예전 길 그대로라 픽셀도 SVG도 바뀌지 않습니다.
- **목록**: 문단의 값 `list`·`listMark`·`listLevel`·`listFrom`이고 번호는 저장하지 않고 배치할 때 셉니다(`core/text/lists.ts`). 편집은 `doc`의 `text-lists.ts`. Enter는 다음 항목, 빈 항목의 Enter와 항목 맨 앞의 ⌫는 목록 끝, Tab·⇧Tab은 단, ⇧Enter는 같은 항목의 새 줄(U+2028)입니다.
- **글꼴의 글자**(`features/text-part/ui/letter-picker.tsx`, 글꼴은 엔진 `fontLetters`): 그 글꼴에 든 글자를 모두, 갈래와 최근, 고른 글자의 다른 꼴, 이름으로 넣는 공백과 줄바꿈. 글꼴 파일을 읽을 수 없는 기기 글꼴(Sans 등)은 흔히 쓰는 글자만 보입니다. 누르면 커서 자리에 들어가고 초점은 글에 남습니다.
- **공백과 줄바꿈 보기**(`features/text-tool/ui/hidden-letters.tsx`): 쓰는 동안만 나오는 화면의 표시입니다.
- **없는 글꼴**(`features/find-words/model/missing.ts`): 사진을 열 때 한 번 이름을 말하고, ⌘F의 글꼴에서 다른 것을 고르면 모든 글이 바뀝니다. 기기가 글꼴을 알려 주지 않으면 말하지 않습니다.
- **이모지**는 어느 기기에서나 Noto Color Emoji입니다. 색이 든 글자가 있는 글은 SVG와 PDF에 그림으로 들어갑니다.
- 시험: `text/lists`·`text/font-letters`·`text/letters.{mobile,tablet}`, `engine/vectors/joined-text`·`emoji`, 엔진 `test/text/{scripts,lists,right-to-left,joined-outline,unseen-letters}`.

## 사진 속 글자(A-12)

- **도구 `photo-text`**(`features/photo-text`, 텍스트와 같은 묶음. 들어가는 길: 텍스트를 쥔 기둥, 추가 시트의 "텍스트" 맨 아래, ⌘K): 쥐면 사진의 글줄을 읽어 줄마다 상자를 보입니다. 줄을 누르면 그 글자만 지워지고 같은 자리에 같은 크기·색·기울기의 텍스트가 놓여 누른 곳부터 바로 씁니다(Enter로 누르면 모두 고른 채). "모두 텍스트로", 한 줄·모두 복사. 하나든 모두든 Undo 하나입니다.
- **읽기**: 엔진 `render/words.ts`(모델 `words`: PP-OCRv6로 찾고 PP-OCRv5 한국어로 읽음, 23 MB)와 순수한 셈 `reading/`(줄의 상자 `lines.ts`, 글자 `letters.ts`, 띄어쓰기는 글자 사이의 빈틈으로). 한글·영어·숫자. 사진 위에 올린 텍스트와 그것만 든 레이어는 보지 않습니다(`doc`의 `wordsReadOf`).
- **글자 한 줄 나누기**: 엔진의 글꼴 워커(`type-worker/`, 창 쪽은 `render/line-set.ts`, 30초 쉬면 끝남)가 글자와 배경을 가르고(`ink.ts`), 색(작은 글자는 온통 잉크인 픽셀이 없으므로 잉크의 양을 글꼴이 덮는 넓이로 나눔: `toneOf`), 남은 기울기, 지울 윤곽(`hole.ts`), 닮은 글꼴을 냅니다. 도구를 쥐고 있는 동안 줄을 차례로 미리 해 두어 누르면 바로 바뀝니다.
- **글꼴**: 모델이 아니라 읽은 글을 그 글꼴로 그려 사진의 글자와 견줍니다(`match.ts`). 한글은 Google의 한글 가족 모두, 영어는 표 `type-worker/faces.bin`(2,125 글꼴의 글자를 작게 줄인 2.3 MB, `scripts/font-faces.mjs`가 만듦)로 서른여섯만 먼저 추립니다. 글꼴 서버에는 글꼴만 묻고 읽은 글은 보내지 않습니다. 기기의 글꼴도 견줍니다(이름으로만). 나머지 후보는 텍스트의 값 "사진의 글꼴과 닮은 글꼴"에 그 글로 보이고, 고르면 같은 자리에 맞춰 바뀝니다(`shared/model/tools/photo-text.ts`; 글을 고친 뒤에는 글꼴만).
- **지운 자리**: 둘레가 고르면(벽·종이·하늘, `unevenness`) 둘레를 매끈하게 잇고 결만 얹는 `inpaint`의 `fill: 'smooth'`(모델 없음), 아니면 지우기 모델, 그것도 없으면 둘레의 결. 고른 곳을 채울 때도 "매끈하게"로 고를 수 있습니다.
- **에이전트**: `read_text`(줄·자리·모르는 정도), `text_to_layer`(줄 번호, 다른 후보도 돌려줌).
- **못 하는 것**: 원근으로 누운 글자와 휜 글자는 돌린 것까지만 맞춥니다. 세로로 쌓아 쓴 글자와 손글씨는 가까운 글꼴이 놓입니다.
- 시험: `photo-text.spec.ts`와 폰·태블릿(`photo-text-finger.ts`), 모델과 글꼴의 대역은 `photo-lines.ts`.

## 레이어 효과(S-71)

- 값의 기둥에서 그것의 자기 칸 바로 다음이 "레이어 효과"(`editor-beginner`의 `features/layer-effects`)와 레이어의 테두리(`features/border-part`)입니다. 효과마다 한 줄(그림, 이름, 보임, 순서)이고 누르면 그 값이 열립니다. 여럿을 골랐을 때는 함께 겁니다(`EffectsOfMany`).
- 손으로 더한 효과는 "빛을 함께 쓰기"(전역 조명)와 "레이어와 함께 커지기"를 켠 채로 시작합니다. 빛과 거리는 사진 위에서 끕니다. 목록의 줄에는 "fx" 표시가 붙습니다.

## 레이어 구성·저장한 선택·표(S-72)

- **레이어 구성**(`features/layer-comps`, 기능 `layer-comps`)과 **저장한 선택**(`features/area-tools`의 `saved-screen`, 기능 `saved-selections`)은 기둥에 열리는 목록입니다. 줄에 마우스를 올리면 사진이 잠깐 그 모습이 되고, 누르면 그 모습이 됩니다. 셈은 [selection.md](selection.md).
- **표로 여러 장**(`features/data-sheet`, 기능 `data-sets`)은 창입니다: 왼쪽은 그 줄의 그림, 오른쪽은 표. 열의 이름이 레이어의 이름과 같으면 저절로 이어지고, 넘치는 글과 못 찾은 그림은 그 칸에 표시되며 칸은 바로 고칩니다. 그림은 표와 함께 놓은 파일에서도 찾습니다(닫으면 다시 놓아야 함).
- 구성 하나와 표의 줄 하나는 사진의 한 "모습"(`entities/photo`의 `versions.ts`, `versionId`)이라 내보내기 창(S-45)이 사진처럼 받습니다. 새 종류의 모습도 그 id 하나로 더합니다.

## 아트보드와 캔버스(S-80)

`features/artboard-tool`. 자르기 묶음의 셋째 도구(⇧A)입니다.

- **무대**: 빈 곳에서 끌면 그린 크기의 쪽(⇧ 정사각형), 쪽을 끌면 위의 것과 함께 가고 ⌥로 시작하면 복제본이 갑니다(제자리에 한 번 복제하고 그것을 옮김), ⇧는 곧게, ⌘·Ctrl은 붙지 않게. 하나를 쥐면 여덟 손잡이(⇧ 비율, ⌥ 가운데부터. 위의 것은 그대로)와 네 쪽의 +(같은 크기의 쪽을 옆에, 창에 자리가 없으면 쪽 안쪽에 섬). 방향키로 1 px(⇧ 10), ⌫로 지움. 다른 쪽·캔버스·안내선·같은 간격에 붙습니다.
- **기둥**: 새 아트보드, 목록(차례를 끌거나 ↑↓, ⇧·⌘로 여럿, 두 번 눌러 이름), X·Y·W·H(여럿이면 함께), 준비된 크기, 복제·가로세로 바꾸기·내용에 맞추기·지우기, "위의 것도 함께", "가지런히"(줄의 수와 사이를 정하는 대로 보임). 쪽이 없는 사진에서 +를 누르면 캔버스가 첫 쪽입니다.
- **쪽의 크기와 함께 키우기**(S-95): "크기도 함께"를 켜면 손잡이나 숫자로 바꾼 만큼 쪽 위의 것도 같은 비율로 커집니다(처음은 꺼짐). 늘어나 찌그러지지 않고, 비율이 달라지면 가운데에 둡니다. `doc`의 `artboard-moves.ts`의 `withArtScaled`, 에이전트는 `artboards`의 `scaleArt`.
- **캔버스 크기**(`canvas-size`의 폼): 너비·높이, 사진이 머무는 자리(아홉), 새 공간에 색·투명·사진으로 채우기. 새 테두리가 사진 위에 먼저 보입니다.
- **재단선**(`trim-marks`의 폼): 고른 것(없으면 그려진 모두)의 둘레. 길이, 사이, 일본식과 도련. 적용할 선이 먼저 보입니다. 사진의 기능이지만 레이어와 여럿의 목록에도 나옵니다(`feature-list.ts`의 `ALSO`).
- **에이전트**: `artboards`, `arrange_artboards`(move·copy·rows), `canvas_size`, `path_ops`의 재단선.
- **시험**: E2E `artboard-tool*.spec.ts`, 재는 스펙 `bench/artboards.spec.ts`.

## 정렬과 변형(S-73)

- 셈은 `doc`의 `align.ts`·`arrange.ts`·`transform-each.ts`·`place-numbers.ts`이고 모두 **보이는 것의 똑바른 상자**(`thingsOf`: 돌림·기울기·휨까지)로 잽니다. id 하나가 하나의 것입니다: 여러 개가 든 레이어는 짜임 그대로, 고급 개체는 그 그림째로 갑니다. 옮기는 길은 `transform.ts`의 `moveAll` 하나이고 마스크가 따라갑니다. 새 변형도 이것을 씁니다.
- **정렬 칸**(`features/place-part`의 `AlignPart`): 여럿을 고르면 기둥 맨 위. 기준은 서로·사진·대지·하나이고, 다른 것을 고르면 "서로"로 돌아갑니다. "하나"의 것은 `usePicked`의 `still`이고 사진에서 다른 것을 누르면 바뀝니다. 간격 칸은 지금 간격을 보이고(제각각이면 비움) 쓰면 꼭 그만큼입니다.
- **자리와 크기**(`PlacePart`): 고른 하나나 여럿의 X·Y·너비·높이·각도, 사진의 px. 자리는 보이는 상자의 아홉 점 가운데 하나, 너비와 높이는 하나면 제 변, 여럿이면 둘레의 상자. 레이어 폼의 `placement`는 여기 있으므로 폼에서 뺍니다. 숫자 칸(`SettledNumber`)은 어디서나 `+20`, `*2`, `50%`를 셉니다(`counted`).
- **늘어놓기**와 **하나씩 변형**은 기둥에 열리는 화면이고 값을 바꾸면 사진이 바로 따라옵니다. 처음의 사진에서 매번 다시 셈하고 모두 Undo 하나입니다(`useLiveForm`).
- **붙기**: 옮기는 하나, 함께 옮기는 여럿, 끄는 변(곧은 상자)이 안내선·다른 것·대지·사진·격자에 붙고 같은 간격에는 숫자가 붙습니다. ⌘(Ctrl)를 누르고 있으면 붙지 않습니다. 붙을 곳은 끌기 시작할 때 한 번만 셉니다. ⌥는 가운데에서 크기를 바꿉니다.

- **끄는 동안의 빠르기**: 레이어가 수천 개여도 움직인 것만 다시 셈합니다. 끌거나 값을 정하는 대로 보이는 편집은 에디터의 `liveForm` 한 길(시작한 때의 문서에서 매번 셈하고, 그 사이 에이전트가 고친 것은 남김)을 쓰고, 무대가 고를 것의 목록은 바뀐 줄만 고치며(`placedItems`), `settle`은 값만 바뀐 편집의 차례를 다시 맞추지 않습니다. 기둥과 레이어 목록은 끄는 동안 그대로입니다(`useStill`, `useStillResults`). 재는 시험은 정말 움직였는지도 봅니다(`bench/line-up.spec.ts`).

## 그래프와 치수(S-59)

- **그래프**(`features/graph-part`): 추가 시트의 모양 탭에서 넣습니다(흰 바탕, 표의 예시가 든 채로). 기둥의 맨 앞에 종류 아홉 가지가 지금 표의 숫자로 그린 작은 그림으로 있고(`ui/type-tiles.tsx`), 그 아래가 표입니다.
- **표**(`ui/sheet-table.tsx`): 첫 줄과 첫 칸이 이름이고, 끝에 빈 줄과 칸이 하나씩 더 있어 거기에 쓰면 늘어납니다. 방향키·Enter·Tab으로 다니고, ⇧로 여럿을 골라 복사하고 지웁니다. 스프레드시트에서 복사한 것은 그 자리부터 들어가고, 이름이 있는 표를 왼쪽 위에 붙여넣으면 전체가 바뀝니다. 보이는 줄과 칸만 그리므로 수천 줄도 됩니다. 한 칸에 이어 쓰는 것은 Undo 하나이고, ⌘Z는 칸이 아니라 사진의 Undo입니다. 줄과 계열을 넣고 지우고 옮기는 것은 "줄과 계열" 메뉴(`model/sheet.ts`의 `actOnSheet`).
- **크게 열기**(`ui/sheet-large.tsx`): 표가 무대의 아래쪽에 서고 사진은 그 위에 맞춰집니다(`LARGE_SHEET`). 폰은 시트. 다른 것을 고르면 닫힙니다.
- **치수**(⇧D, `features/dimension-tool`, 묶음 `measure`의 첫 도구): 끌거나 한 곳씩 눌러 길이·각도·반지름을 잽니다. ⇧는 가로·세로·45°. 첫 치수의 색은 그 자리가 밝은지로 정하고 반대색으로 두릅니다. 다음 것은 고른 것(없으면 마지막 것)의 모양·단위·축척으로 시작합니다. "실제 길이"를 적으면 같은 축척이던 치수가 모두 그 축척이 됩니다(`putTrueLength`, Undo 하나).
- **손잡이**: 두 끝, 선 자체(통째로 옮기기), 치수선의 가운데(밖으로 당기기)는 도구를 쥐지 않아도 고른 치수에 나옵니다(에디터의 `ends-handles.tsx`). 선 하나를 지닌 새 레이어는 spec의 `places`에 `ends` 한 줄이면 됩니다.

## 모양 바꾸기(S-31)

사진과 얹은 그림을 손으로 옮기고 굽힙니다. 엔진의 셈은 [layers.md](layers.md)의 "뒤집기·기울이기·원근·워프·픽셀 유동화"에 있습니다. 코드는 `packages/editor-beginner/src/features/reshape-tools`(유동화·핀·평면)와 `features/bend-tools`(휘기·원근)입니다.

- **도구 다섯이 한 묶음**(`group: 'reshape'`): 유동화(⇧⌘X), 얼굴, 몸(아래의 "얼굴과 몸"), 핀, 평면. 무엇에 걸리는지는 리터치 도구와 같은 한 줄(`RetouchAimLine`)이 말하고, 이어 하면 레이어 하나에 Undo는 하나씩입니다. 레이어를 목록에서 고르면 값 위의 단추가 그 도구를 다시 쥐여 줍니다(`reshapePart`).
- **유동화**: 밀기, 되돌리기, 매끈하게, 돌리기, 오므리기, 부풀리기, 옆으로 밀기, 지키기. ⌥는 되돌리기나 반대쪽(`modeNow`), X는 되돌리기. 돌리기·오므리기·부풀리기·되돌리기·매끈하게는 누르고 있으면 이어집니다. 크기는 셋이 함께, 무르기와 세기는 붓마다. 지킨 곳은 마스크를 덮는 색으로 보이고 뒤집거나 모두 풉니다. "얼마나"와 가장자리 붙들기는 레이어의 값이고, "모두 되돌리기"는 레이어를 뺍니다. 고른 곳 안에서만은 리터치 붓과 같은 스위치(`shared/model/tools/inside.ts`).
- **핀**: 누르면 꽂고(지금 보이는 자리를 붙듦) 끌면 굽습니다. 고른 핀의 고리가 그 둘레를 돌립니다(이웃 핀까지의 0.4만큼, `roundOfPin`). 방향키, `[` `]`, ⌫.
- **평면**: "놓기"에서 벽마다 끌어 만들고(다른 평면의 변 36px 안이면 그 변을 함께 씀, `drawnPlane`) "옮기기"에서 모서리를 끕니다. 놓는 동안 사진은 옮기기 전으로 보입니다. 변을 잠그는 기능은 두지 않습니다(특허, `docs/build/05-release.md`의 R-14).
- **휘기와 원근**: 얹은 그림이나 여러 것이 든 레이어를 고르면 값 아래에 단추 둘(`BendButtons`). 휘기는 모양 열다섯의 작은 그림과 굽힘·가로·세로, 직접은 격자의 점과 그 사이를 끕니다. 원근은 네 모서리를 ⌘ 없이, 손가락으로도 끕니다. 점 여럿을 골라 상자로 옮기는 것은 없습니다(특허).
- **끄는 동안의 그림**(`widgets/beginner-stage`의 `BentOver`): 도구는 지금 사진이 무엇으로 굽어 있는지를 `setBending`(`shared/model/tools/bending.ts`)으로 말하기만 합니다. 굽지 않은 사진을 준비하고(`lib/use-still.ts`), 워커에 묻고, 무대 위에 얹는 것(`lib/bent-screen.ts`)은 무대가 합니다. 놓은 뒤에는 `layBend`가 사진이 그려질 때까지 그대로 둡니다. 사진을 옮기는 새 도구는 `setBending`과 `byHand`만 부르면 됩니다.
- **붓의 공용 부품**: 화면 위의 붓(`shared/ui/stage/photo-surface.tsx`·`brush-ring.tsx`), 획(`shared/lib/stage/hand-stroke.ts`·`follow-stroke.ts`), 겨눔(`shared/model/stage/aim.ts`), 펜(`shared/model/tools/pen.ts`), 묶음의 도구 단추(`shared/ui/tool-switch.tsx`)는 리터치 도구와 함께 씁니다.

## 3D·휘기·원근(S-58)

도형·경로·글자를 고르면 값 아래에 단추가 나옵니다(`features/bend-tools`의 `BendButtons`): 휘기, 원근, 핀, 3D, 원근 격자. 무엇을 해도 도형은 도형이고 글자는 글자입니다.

- **3D**(`features/three-d`): 종류 넷을 그 물건의 작은 그림으로 고르고, 물건을 끌면 손 아래의 면이 손을 따라 구르고 고리를 끌면 제자리에서 돕니다(`core/solid/turn.ts`의 `turnedBy`). 여덟 방향의 상자, 빛의 공, 깊이와 모서리의 값. 앞면(회전체는 둘레)과 옆면 하나에 다른 레이어를 붙이면 그 레이어는 제자리에서 숨고, 떼면 다시 보입니다. 처음의 깊이는 짧은 변의 4분의 1입니다.
- **휘기와 원근의 모서리**: S-31의 도구 둘이 도형·경로·글자에는 둘러싸기(`warp` 값)로 일합니다. 지금 어떻게 휘어 있는지는 `shared/model/tools/bent-box.ts`의 `bentOf` 하나가 말합니다.
- **핀**(`features/reshape-tools`의 `ShapePinning`): 도형이나 경로를 고른 채면 핀이 그 윤곽에 꽂히고(여럿을 골랐으면 하나처럼), 아니면 사진에 꽂힙니다.
- **유동화 붓**: 도형이나 경로를 고른 채 유동화(⇧⌘X)를 쥐면 붓 일곱(밀기, 돌리기, 오므리기, 부풀리기, 조개 무늬, 가시, 구김)이 윤곽을 밀고, 도형은 경로가 됩니다(`model/shape-liquify.ts`: 끄는 내내 처음 모양에서 다시 셈함, 한 획이 Undo 하나).
- **원근 격자**(⇧V, `features/perspective-grid`): 벽의 모퉁이 여섯 점을 사진의 벽에 맞추고, 레이어를 벽 위로 끌면 그 벽의 원근으로 놓이고 벽을 따라 움직입니다. 다른 벽 위로 가면 그 벽으로 옮겨 가고, 네 모서리로 크기를 바꿉니다(⇧는 비율을 놓음). 방향키는 0.1칸, ⇧는 한 칸. 격자는 손을 댈 때까지 문서에 적지 않고, 도구를 쥔 동안만 보입니다. 다른 물체의 점이나 소실점에 붙는 안내선은 두지 않습니다(특허, `docs/build/05-release.md`의 R-14).

## 목업(N-05)

기획서 [docs/build/items/N-05.md](../build/items/N-05.md). 고른 것(여럿도)의 값 아래 "물건에 얹기"(`data-mockup`)나 ⌘K의 "목업"으로 도구(`features/mockup`)를 쥡니다.

- **얹기**: 사진 속 물건을 누르면 물체 모델이 찾은 윤곽에서 면을 정합니다(`doc`의 `layFlow`). 평평하면 네 모서리, 둥글면 굽음까지, 면이 없으면 상자를 놓고 주름을 따르게 합니다. 어두운 물건이면 스크린, 아니면 곱하기입니다. 모델이 없으면 그 자리에서 받거나 "손으로 놓기"로 모서리를 정합니다.
- **고치기**: "얹은 것"은 그림을 끌어 면을 따라 옮기고 크기와 각도를, "면"은 모서리와 굽음의 점을 고칩니다. 끄는 것은 모두 `startDrag`라 Undo 하나이고, 방향키, ⌥방향키, `[` `]`로도 됩니다. 종류(평면·원통·천), 주름, 섞기는 도구의 옵션입니다.
- **다시 고르면** 면이 그대로 나옵니다. 같은 물건을 다시 누르면 모델을 부르지 않고 그 면에 하나 더 얹습니다. "떼어 내기"는 원래 자리로 돌립니다.
- 문서와 셈은 [layers.md](layers.md)의 "목업", 에이전트는 `reshape`의 `mockup`(`at`·`selected`·`face`와 `u`·`v`·`size`·`turn`·`strength`·`blend`·`off`)입니다.

## 얼굴과 몸(S-32)

묶음 "모양 바꾸기"의 도구 둘입니다(`features/reshape-tools`의 `model/people.ts`, `ui/people-stage.tsx`·`people-options.tsx`). 셈은 [models.md](models.md)에 있습니다.

- **찾기와 고르기**: 도구를 쥐면 그 그림(레이어가 얹히는 사진)에서 한 번 찾습니다. 하나면 바로 골라지고, 여럿이면 사진 위의 테나 옵션의 단추로 고릅니다. 이미 있는 레이어를 골랐으면 그 얼굴부터입니다. 모델이 없으면 그 자리에서 묻고, 못 찾으면 까닭과 유동화를 냅니다.
- **손잡이**: 엔진이 줍니다(`layers/face/handles.ts`·`layers/body/handles.ts`: 자리, 어느 값이 어느 쪽으로 가는지). 끈 점은 값의 끝까지 손을 따르고(`draggedTo`), 화면에서 22 px(손가락은 44)보다 가까우면 지금 부위의 것을 먼저 남깁니다(`apartOnScreen`). 방향키는 1, ⇧는 10.
- **레이어**: 얼굴마다, 몸마다 하나이고 이어 고치면 같은 레이어, 끌기마다 Undo 하나입니다. 끄는 동안은 무대가 굽혀 보이고(`setBending`의 `person`이 있으면 그 사람만), 놓으면 사진에 들어갑니다. 피부는 사진이 바로 그립니다.
- **시험**: `reshape-people`(폰·태블릿 `reshape-people-finger.ts`), `red-eye`(`red-eye-finger.ts`), 엔진의 `engine/apart`·`faces`·`body`·`skin`. 사람을 그리는 대역은 `test-e2e/retouch/people.ts`·`red-eyes.ts`.
- **다른 사진의 눈**(N-04, `ui/open-eyes.tsx`): 감은 얼굴의 단추에는 감은 눈 표시가 있고, 고르면 눈 칸이 열리며 바로 찾습니다. 뜬 눈이면 "사진 찾기"를 눌러야 찾습니다. 두 눈·왼쪽·오른쪽의 고르기가 여기에도 걸립니다. 자세한 것은 [photo.md](photo.md)의 "감은 눈 뜨게 하기".

## 추가 시트(S-02)

얹기만 하면 되는 레이어는 모두 여기서 넣습니다(`packages/editor-beginner`의 `features/add-items`, 화면은 `widgets/add-sheet`). 붓·점·영역·대상을 먼저 정해야 하는 레이어는 다른 화면의 일이고, 어느 항목의 것인지는 `model/elsewhere.ts`의 표에 있습니다. `layerTools`의 모든 종류가 시트와 표 중 한 곳에만 있어야 시험(`test/add-items.test.ts`)이 통과합니다: **새 레이어는 `layerMenu`(보정·효과)나 그 표에 한 줄**, 그리고 찾는 말(`model/words.ts`)과 그 한국어.

- **탭**: 최근(쓴 것이 있을 때만 맨 앞), 텍스트, 도형, 이미지, 보정, 효과, 필터(S-17, 아래). 보정·효과는 `layerMenu`의 Adjustment·Effect 그대로이고 필터 탭의 종류와 `repeat`·`matting`만 빼며, 카메라 RAW는 보정의 첫 칸(넣는 것이 아니라 현상 패널을 엶), 색 입히기와 AI 노이즈 제거는 끝 칸(둘 다 아이콘: 그림을 그리려면 모델을 돌려야 함). AI 노이즈 제거는 사진 자신의 것이 없으면 무엇을 골랐든 맨 밑의 그 자리로 들어가고, 모델이 없으면 노이즈 묶음을 열고 그곳으로 가서 받기부터 묻습니다(`askAiNoise`; 기다리는 동안 다시 눌러도 그대로 기다림). 이미지 크기, 상품 사진 틀(S-34, 아래), 여백 잘라 내기, 내용 인식 비율은 이미지 탭의 끝이고, 이미 있으면 그것을 다시 고릅니다(`add-items/model/framing.ts`의 `framingEdit`). 렌즈 교정과 응용 광각의 칸도 사진 자신의 것이 이미 있으면 그것을 고릅니다. 최근은 넣은 순서로 8개, id만 `settings()`의 `toollyst:add-recent`.
- **넣는 자리**: 글자·도형·이미지는 맨 위에 자기 레이어로. 보정·효과는 고른 것 바로 위(`model/over.ts`): 그룹에 든 것이면 맨 바깥 그룹 위, 사진이나 자르기·카메라 RAW를 골랐으면 사진의 보정들 바로 위, 고른 것이 없으면 맨 위. 사진 자신의 것이 될 그 종류의 첫 단계(`doc`의 `OWN_ORDER`에 있는 종류, 포인트 색상은 몇 째든)는, 얹은 것을 고른 때가 아니면, 현상 패널이 넣는 자리(`ownPlace`). 어디에도 묶이지 않아 그 아래 전부에 걸립니다. 넣으면 함께 고른 것(`usePicked`)을 놓습니다.
- **넣은 뒤**: 넣은 것이 골라져 그 값이 기둥에 나옵니다(접혀 있었으면 펴지고, 폰은 값 시트가 열림: `showColumnForLayer`). `adjust`·`tone`·`vignette`도 이미 있든 없든 새로 하나 넣습니다: 둘째부터는 얹은 것이라 사진 자신의 값은 그대로입니다.
- **끌어 놓기**: 글자·도형·"다른 열린 사진" 칸은 사진 위로 끌어 놓은 자리에 들어갑니다. 시트가 사진을 다 덮을 수 있어, 끄는 동안(`data-dragged`인 칸이 있는 동안) 떠 있는 시트(폰 폭의 아래 시트는 아님)가 보이지 않고 누름도 받지 않습니다. 사진 밖에 놓거나 Escape를 누르면 그대로 돌아옵니다.
- **찾기**(`model/search.ts`의 `findItems`): 화면의 언어와 영어로 이름, 찾는 말, 레이어의 `select` 옵션 이름을 찾습니다. 띄어쓰기는 있어도 없어도 같습니다. 검색 칸에 포커스를 둔 채 화살표로 고르고 Enter로 넣습니다. 한글 조합 중의 키는 받지 않고, Escape는 친 것 → 시트 순서입니다.
- **못 넣는 칸**: 다른 열린 사진(열린 사진 줄에 다른 사진이 없을 때), 카메라 RAW(RAW 파일로 연 사진이 아니고 raw 단계도 없을 때, `isRawPhoto`). 흐리게 있고 까닭을 칸에 씁니다(`aria-disabled`). 변위는 혼자면 `from: 'under'`로, 색감 맞추기는 혼자면 중화를 켠 채 넣습니다. "다른 사진"은 늘 `tabs`에서 찾습니다: `order`에는 줄에서 닫은 사진과 다른 사진이 읽으려고 되살린 것이 있습니다.
- **고른 곳에만**(S-23): 대상이 영역이면 시트 위에 "고른 곳에만"과 "사진 전체에"가 나오고 보정·효과·필터와 이미지 탭의 칠은 선택을 마스크로 달고 들어갑니다(`ui/on-what.tsx`, 자리와 이름은 위의 "선택으로 할 일"과 같은 것). 칸마다 `on`에 적습니다: `here`(그렇게 됨), `whole`(사진 전체에만 걸 수 있음: "사진 전체" 표시가 보이고 누르면 하던 일을 함), `placed`(자리를 스스로 갖는 글자·그림).
- **LUT 칸**은 넣지 않고 LUT의 격자를 엽니다(위의 "사진에 걸어 보고 고르기"). 레이어는 하나를 고를 때 시트가 놓을 자리에 생깁니다(`model/over.ts`의 `lutTarget`).
- **칸의 그림**(`shared/lib/tile-picture.ts`의 `TilePictures`): 완성된 사진의 가운데를 칸의 기기 픽셀 크기로 자른 한 장에 레이어를 얹어 `renderSteps`로 그립니다. 하나씩, 열려 있고 보이는 칸만, 사진이 계산 중이면 쉬므로 편집과 내보내기는 많아야 한 칸을 기다립니다(PSD·SVG·PDF처럼 워커에 여러 번 묻는 내보내기는 물을 때마다 한 칸까지). 기본값으로 눈에 안 띄는 종류의 보기 값은 `model/samples.ts`이고 넣는 값과는 상관없습니다. 색감 맞추기는 넣으면 고를 그 기준으로 그립니다(`previewOn`). NTSC·LUT·디인터레이스·카메라 RAW, 어떤 값으로도 칸에서 바뀐 것이 안 보이는 유리·바람, 한 색이거나 투명한 사진, 그리지 못한 칸은 아이콘입니다.

## 필터(S-17)

추가 시트의 필터 탭은 종류가 아니라 하는 일마다 칸 하나입니다(19종, 105칸). 묶음과 순서는 `features/add-items/model/filters.ts`의 `FILTER_GROUPS` 하나이고, 거기 있는 종류는 보정·효과 탭에 나오지 않습니다. `layerMenu`는 그대로라 에이전트의 목록은 같습니다.

- **무엇을 하는지 정하는 값**: spec의 `variants`에 그 `select` 속성의 이름 한 줄(`gallery`는 `effect`, `distort`는 `method` …). 칸은 그 옵션에서 저절로 나오고, 어느 묶음에도 없거나 두 번 있는 옵션은 `test/add-filters.test.ts`가 말합니다.
- **이름**: `engine-tools`의 `variants.ts`(`layerVariants`, `stepName`). 옵션의 이름 그대로이고, 그것만으로 모르거나 다른 것과 같은 이름(점 → 점 조명, 그레인 → 그레인 텍스처)만 표에 적습니다. 레이어 목록은 단계의 값에서 그때 읽으므로 효과를 바꾸면 이름도 바뀝니다. 저장하지 않습니다.
- **넣는 값**(`model/starts.ts`의 `startValues`): px인 크기는 캔버스의 긴 변 ÷ 1000만큼 키우고(1000 px 이하는 기본값), 키우면 무늬가 무너지는 것·키워도 약한 것·어느 크기에서도 약한 것만 `OWN` 표에 적습니다. 시트로 넣을 때만이고 spec의 기본값과 에이전트의 `add_layer`는 그대로입니다. 칸의 그림에만 쓰는 값은 `samples.ts`(`gallery:crosshatch`처럼 옵션마다). 값을 바꾸면 `bench/filters-24mp.spec.ts`로 24 MP에서 잽니다.
- **쌓기**: 하나마다 레이어 하나이고 넣은 것이 골라지므로 이어 넣으면 그 위에 쌓입니다. 필터 탭에서 넣고 시트를 다시 열면 그 탭의 그 스크롤 자리입니다(`ReturnTo`, 사진마다). 순서·숨김·지움은 레이어 목록의 것입니다.
- **사진 위의 점**: spec의 `handles: { type: 'points', points }`에 점마다 가로·세로 % 속성, 이름, 보이는 조건, 필요하면 선(다른 점에서, 또는 사진 가운데로 가는 화살표). 무대는 종류를 모릅니다(`stepPlaces` → `PlaceHandles`의 `PointHandles`). 지금은 `lens-flare`, `lighting`, `distort`(물결·잔물결·극좌표 되돌림은 없음). 마스크가 있으면 마스크 손잡이와 함께 나오고 점이 위입니다. 끌기 한 번이 Undo 하나(끌기마다 다른 key + `mergeAnyTime`), 방향키는 1%, ⇧와 함께 10%.
- **값과 점**: 값은 늘 사진 밖(기둥이나 폰의 시트)에 있어 점을 덮지 않습니다. 끄는 동안 값은 끌기 전 그대로이고 놓을 때 맞춥니다(`useStill`).

## 흐림(S-16)

셈은 [photo.md](photo.md)의 "흐림". 레이어 하나(`blur`)의 방식 14가지입니다.

- **방식 고르기**(`features/blur`의 `BlurPart`, 차례는 `shared/model/stage/blur.ts`의 `METHOD_GROUPS`): 초점(깊이로·틸트-시프트·조리개·필드), 움직임(동작·패스·회전·확대), 고르게(가우시안·렌즈·상자·평균), 매끈하게(표면·고급). 추가 시트의 효과 탭에도 같은 차례로 방식마다 칸 하나이고(`variants: 'method'`) 레이어 목록의 이름도 그 방식입니다. 새 방식은 spec의 옵션, `METHOD_GROUPS`, `engine-tools`의 `NAMES`에 한 줄씩이고 `test/blur-methods.test.ts`가 빠진 것을 말합니다.
- **사진 위의 자리**(`features/canvas-handles`의 `PlaceHandles`): spec의 `places`에 자리마다 종류 하나를 적습니다: `point`(가운데), `zone`(또렷한 띠나 타원), `way`(방향과 거리), `turn`(도는 만큼), `pins`, `path`. 무대는 레이어의 종류를 모르고 자리의 종류만 압니다. 레이어의 틀(`handles`)이나 마스크와 함께 나옵니다. 사진 밖에 있는 것은 무대의 가장자리에 서서 다시 끌립니다. 끄는 동안 쥐지 않은 것은 옅어집니다. 방향키 1%, ⇧ 10%(선의 점은 있는 `PathHandles` 그대로라 0.5%와 5%). 더하고 지우고 둥글게 하는 것은 하나마다 Undo 하나입니다(`set(값, true)`).
- **틀을 끄는 동안 결과가 보이는 것**: `use-stage-edit.ts`의 `SEEN_FINISHED`(화이트 밸런스 맞추기, 색감 맞추기, 흐림, 픽셀화). 자기 영역이 있는 레이어의 틀은 둘레를 어둡게 하지 않고 점선만 그립니다.
- **누르는 도구 넷**(`features/blur/model/tools.ts`, 묶음 `color`라 독에 타일이 없고 단추는 기둥의 흐림 칸): 초점 찍기, 초점 칠하기, 핀 놓기, 선 긋기. 옵션이 따로 없는 셋은 기둥이 흐림 칸 그대로이고, 폰은 사진 아래 한 줄(`Row`)입니다. 초점 칠하기의 두 방향은 기둥에서는 단추 둘(또렷하게·흐리게), 폭 360의 폰에도 크기 막대가 설 자리가 있어야 하는 한 줄에서는 "흐리게" 하나입니다(켜면 흐리게, 끄면 또렷하게). 추가 시트에서 깊이로·필드·패스를 넣으면 그 도구를 쥔 채 시작합니다. 다른 것을 고르거나 다른 방식으로 바꾸면 놓입니다. 키보드는 십자를 방향키로 옮기고 Enter(`PlaceSurface`).
- **깊이**(`shared/model/stage/depth-view.ts`, `DepthOver`): 고른 깊이 흐림의 지도를 무대가 한 번 읽어 두고(에디터의 `useBlurDepth`) 범위 막대, 초점 찍기, 깊이 보기가 함께 씁니다. 막대의 양 끝은 지금 보이는 부분에서 가장 가까운 것과 먼 것입니다(`lib/range.ts`). 보기는 단추로 켜고, 막대를 끄는 동안과 초점을 찍은 순간부터 새 그림이 올 때까지는 저절로 나옵니다.
- **모델**(`Thing` `blur-depth`): 추가 시트에서 누르거나 방식을 골라도 받기를 누르기 전에는 받지도 넣지도 않습니다. 추가 시트에서는 사진의 값이 열려 누끼의 받기 칸과 같은 줄에, 방식 목록에서는 목록 바로 아래에 받기 칸이 나오고 방식은 전의 것입니다. 다 받으면 초점까지 맞춰 Undo 하나로 들어갑니다(`addFocused`·`blurByDepth`).

## 이미지 크기와 상품 사진 틀(S-34)

추가 시트의 "이미지 크기"가 엽니다(`shared/model/image-size.ts`의 `openImageSize(photoId)` 하나, 화면은 `features/image-size`: 데스크톱·태블릿은 대화상자, 폰은 `PhoneSheet`). 계산은 모두 `packages/doc/src/canvas/image-size.ts`의 순수 함수입니다.

- **결과 크기 하나**: 너비·높이(비율은 묶여 있고 풀 수 있음)와 배율이 같은 `ImageSizing.size`(`scale`·`width`·`height`·`free`)를 고칩니다. 기준은 크기 단계를 뺀 문서의 캔버스(`originalSize`, 그려야만 알면 다 그려질 때까지 적용이 꺼짐).
- **만드는 단계**(`imageSizePlan`): 보통은 `resize` 하나, AI는 2배까지 `upscale` 2배·그 위는 4배에 나머지를 `resize`(Automatic)로. 픽셀로 정했거나 비율을 풀었으면 꼭 맞아도 `resize`를 남기고, 200%·400%만 `upscale` 하나. 마지막 크기와 AI의 중간 크기를 모두 `editableSize`로 보아 4배가 안 되면 2배, 2배도 안 되면 보통. 바탕이 앱이 만든 캔버스면(`blankBottom`) AI를 끕니다.
- **적용**(`setImageSize`): 캔버스 자리의 끝에 잇달아 있는 `upscale`·`resize`(숨긴 것, 에이전트가 넣은 것까지)를 바꿔 넣고, 원래 크기면 없앱니다. 아트보드·안내선·분할 영역·세기 표시·원근 격자·도련도 같은 비율로 옮기는 Undo 하나. 다시 열면 `imageSizing`이 그대로 읽습니다. 키운 뒤에 잘라도 레이어는 사진의 같은 픽셀 위에 남습니다(`movingSteps`가 끝의 크기 단계를 뺌).
- **인쇄**: 종이는 결과 크기를 읽기만 합니다. dpi·판정·권하는 배율은 에이전트의 `check`와 같은 `printCheck`(`doc/src/files/print-check.ts`)이고, 권하는 배율을 누르면 결과 크기에 곱합니다. 종이를 골라 적용하면 문서의 해상도(`layout.ppi`)도 그 dpi가 됩니다.
- **상품 사진 틀**(`features/add-items/model/framing.ts`): `framing`을 크기 단계 앞에 넣고(`insertBeforeSizing`) 그 값을 기둥에 보여 줍니다. 이미 있으면 그것을 고릅니다. 자리를 가진 레이어가 있으면 자리가 달라질 수 있다고 말하는 것은 모든 캔버스 단계가 같이 쓰는 알림입니다([layers.md](layers.md)의 "돌리고 잘라도 사진의 그 자리에"). 무대에서 만질 것이 없는 캔버스 단계를 골라도 무대는 완성된 그림입니다(`use-stage-edit`의 `finished`).
- **실패**: 셋(`upscale`·`resize`·`framing`)은 레이어 목록에 행이 없어, 그려지지 않으면 까닭과 다시 시도를 toast(`useTellSizesNotDrawn`)와 이미지 크기 화면(`NotMade`)이 말합니다.

## 자르기와 기하(S-15)

기획서 [docs/build/items/S-15.md](../build/items/S-15.md). 무엇이 어느 차례로 걸리는지와 선 찾기는 [photo.md](photo.md), 얹은 것이 사진을 따라가는 규칙은 [layers.md](layers.md).

- **자르기를 쥐기만 해서는 문서가 바뀌지 않습니다**: 단계는 틀·비율·돌리기를 처음 바꿀 때 생깁니다(`doc`의 `crop.ts`: `setCrop`·`turnPhoto`·`straightenTo`·`startCropOver`, 읽기는 `cropOf`). 다른 것을 고르면 놓입니다.
- **무대의 바닥**(`shared/model/framing.ts`의 `useFraming`, `widgets/beginner-stage/lib/use-ground.tsx`): 아무것도 자르지 않은 사진은 보이는 그림 그대로이고 1 px도 움직이지 않습니다. 자르거나 기울인 사진은 그림 둘을 겹칩니다: 지금 보이는 그림(모델이 한 것까지)과, 자르지 않고 수평인 사진 전체의 2048 사본(`wholePhoto`, 모델은 돌리지 않음). 둘을 저마다 그린 문서와 함께 지니고 지금 문서의 어디인지를 `doc`의 `pictureOn`이 말하므로, 틀·90°·뒤집기·각도가 바뀌어도 아무것도 다시 그리지 않고 CSS 행렬로 바로 놓입니다. 놓은 뒤에는 새 그림이 올 때까지 그 그림의 틀 안이 남습니다. 원근 자르기와 선 긋기는 `shared/model/stage/whole.ts`로 같은 일을 합니다(`HeldTool.frames`).
- **끄는 동안은 문서가 그대로**: 틀과 각도는 도구가 지니다가 놓을 때 한 번 적습니다(Undo 하나). Escape·취소·두 번째 손가락은 끌기 전으로.
- **수평**: 눈금자(`shared/ui/stage/ruler.tsx`의 `follow`), 자동(`levelItself`, `doc`의 `levelBy`: 못 찾으면 그대로 두고 까닭을 말함), 선 긋기(다음 끌기 한 번, 데스크톱은 ⌘(Ctrl)를 누르는 동안도, 두 점을 눌러도), 틀 밖을 끌기(N-15: 틀 가운데를 축으로 손이 돈 만큼, ±45°, 0.1° 단위). 기울었을 때만 빈 모서리 고르기(잘라 내기, 남기기, 채우기)가 나옵니다.
- **비율**: 여섯은 한 번에, "더 보기"에 3:2·4:3·5:4와 종이(`shared/lib/ratios.ts`의 `PAPERS`), 직접 적는 칸(`shared/ui/ratio-fields.tsx`). 단추와 X가 가로·세로를 바꿉니다. X는 붓의 칠하기·지우기와 같은 명령(`brush.swap`)이고 쥔 도구가 뜻을 정합니다.
- **구도 안내선**(`features/crop-tool/lib/guides.ts`): 없음·삼등분·격자·대각선·삼각형·황금 비율·황금 나선, O로 다음, ⇧O로 방향(고른 것을 다시 눌러도 돌아가고, 폰은 줄에 자리가 없어 그 길뿐). `settings()`의 `toollyst:crop-guide`에 기억하고, 돌리는 동안에는 늘 격자입니다.
- **손가락**(`shared/lib/stage/handle-room.ts`): 누르는 자리 44 px, 틀의 한 변이 132 px보다 작으면 그 변의 손잡이를 감추고 88 px보다 작으면 모서리의 자리를 바깥으로 밉니다. 끄는 동안 확대경(`shared/ui/stage/loupe.tsx`). 끌지 않고도 손잡이를 눌러 고른 뒤 옮길 자리를 누르거나 방향키로 됩니다.
- **원근 자르기**(⇧C, `features/perspective-crop-tool`): 네 모서리와 네 변, 안에 격자. 완료(Enter)가 Undo 하나이고 다른 길로 놓으면 버립니다(다음 Undo가 돌려줌). 처음 펼 때 전의 자르기와 수평은 같은 편집에서 풀립니다. 비율은 저절로·종이·직접.
- **렌즈 묶음**(`features/develop`의 `lens-profile.tsx`, `model/lens.ts`): 프로필 스위치, 찾은 렌즈의 이름, 왜곡과 비네팅의 양(비네팅 데이터가 없는 렌즈는 그 줄이 없음), 자세히에 손으로 하는 왜곡·색 번짐·비네팅. 못 찾으면 알림이 아니라 그 자리에서 이름을 쳐 고릅니다(치는 중인 마지막 낱말은 앞부분만 맞아도 됨). RAW가 아니고 카메라가 이미 폈는지 파일이 말하지 않으면 그럴 수 있다고 한 줄로 말합니다. 껐다 켜면 같은 창에 있는 동안은 골랐던 렌즈 그대로입니다(`turnedOff`). 스위치를 꺼도 어느 렌즈였는지는 단계에 남아(`off`) 다시 열어도 같은 렌즈로 켜집니다(N-15).
- **원근 묶음**(`perspective-lead.tsx`, `lib/seen-lens.ts`): 단추 줄 "자동 · 수직 맞추기 · 전체"와 "선 긋기", 돌리기·세로·가로·종횡비·배율, 자세히에 옮기기. 값은 보이는 방향으로 읽고 적습니다. 묶음을 되돌리면 `upright`까지 처음으로.
- **추가한 렌즈와 카메라가 이미 편 것**(N-20, [기획서와 잰 것](../build/items/N-20.md)): Adobe의 렌즈 프로필(`.lcp`)을 렌즈를 고르는 칸의 단추, 끌어 놓기, 파일 열기로 넣으면 그 렌즈가 기기에 남고(`lenses/own.json`: 잰 값만, 파일의 사본이 아님) lensfun보다 먼저 찾습니다(`features/lens-profile`의 `own-lenses.ts`, 읽기는 엔진의 `core/lens-lcp.ts`가 lensfun과 같은 모양으로 바꿈). 카메라가 JPEG를 만들며 이미 한 것은 파일의 제조사 정보에서 읽어(`shared/lib/lens-undone.ts`, 자리를 찾는 일은 초점 위치와 함께 쓰는 `maker-notes.ts`) 프로필의 `done`에 적고, 엔진의 `lensOn`이 그 부분을 뺍니다. 그래서 여러 장에 붙이기, 액션, 에이전트에서도 두 번 펴지 않습니다. 제조사를 더하려면 `SAYS`에 한 줄, 말하지 않고 늘 펴는 카메라는 `ALWAYS`에 한 줄입니다. lensfun의 데이터는 본 것부터 기기에 남고(`lenses/lensfun/<판>`), 설정의 "이 기기"에서 모두 받거나 지웁니다.
- **RAW가 지닌 렌즈 값**(N-30, [기획서와 잰 것](../build/items/N-30.md)): RAW의 프로필을 켜면 파일이 스스로 적은 값이 lensfun보다 먼저입니다(사람이 추가하거나 이름으로 고른 렌즈는 그대로). 읽는 곳은 `shared/lib/raw-lens.ts`의 `fileRawLens`(Sony의 휨·색 번짐 표, Fujifilm의 휨·어두워짐 표, DNG의 WarpRectilinear·WarpFisheye·FixVignetteRadial)이고, 그 표를 엔진의 `core/lens-fit.ts`(`fitLens`)가 프로필의 식으로 맞추어 슬라이더·직선·GPU가 같은 길을 씁니다. 파일에 없는 것만 lensfun의 것이고 무엇이 파일의 것인지는 `LensProfile.told`입니다. 카메라가 RAW의 밝기를 이미 고른 Sony(0x7031이 Auto)는 `done`에 비네팅을 적어 두 번 펴지 않습니다.
- **흰 종이로 고르게**(라이트룸의 Flat-Field, N-30, [기획서와 잰 것](../build/items/N-30.md)): 렌즈 묶음의 `white-paper.tsx`에서 열린 사진 가운데 흰 종이를 찍은 것을 고르면 에디터의 `applyWhitePaper`가 그 사진을 연 그대로(RAW는 현상 전의 빛으로, `paperDocument`) 재어 이 사진의 렌즈 교정에 둡니다. 셈은 엔진의 `core/flat-field.ts` 하나입니다: 타일마다 가운데 값을 내고, 채널마다 3차 B-스플라인 면을 맞추며 먼지와 주름이 있는 타일은 뺍니다. 작업에는 면의 점(숫자 500개쯤)만 남아 종이 사진이 없어져도 됩니다(새 속성 종류 `prop.flat`). 카메라를 세워 찍은 사진은 `turnedField`로 돌립니다. 밝기를 고르게 하는 동안 프로필의 비네팅은 쓰지 않습니다(종이에 그것이 이미 들어 있음). RAW는 하이라이트가 눌리기 전의 빛으로 되돌려 곱하고 다시 누릅니다(`flatKnee`: `jobs.ts`가 지금의 Camera RAW에서 채움). 사진마다 제 것이라 설정 붙이기는 옮기지 않고, 액션은 사진의 방향에 맞춰 다시 둡니다. 에이전트는 `copy_to_all_photos`의 `white_paper`.
- **먼지 지우기**(라이트룸의 Dust, N-30): 지우기 묶음의 도구 `dust`. 잡티 도구와 같은 틀(`retouch-tools`의 `found-marks.ts`: 찾고, 지우고, 동그라미로 빼고 더하기, Undo 하나)에 찾는 것만 다릅니다(`MarksKind` 하나). 찾는 셈은 엔진의 `retouch/dust.ts`이고 답 워커가 합니다: 크기 일곱 가지로 어두운 점을 찾아 기운 바탕과 둥근 그림자를 맞춰 보고, 가장자리가 딱딱한 것(못), 색이 치우친 것(잎), 너무 어두운 것(새), 비슷한 것이 둘레에 많은 것(무늬)을 뺍니다. 이름이 Dust인 자기 치유 레이어에 지우고(`doc`의 `retouch/dust.ts`, 잡티와 함께 쓰는 `retouch/marks.ts`), 붙여넣기와 액션은 사진마다 다시 찾습니다. 에이전트는 `dust`.
- **스스로 펴는 단추**(S-27, `shared/ui/straighten-buttons.tsx`·`shared/model/tools/straighten.ts`): 원근 묶음과 렌즈 보정 줄의 자기 칸(`features/lens-part`: 수평까지 다섯, 옛 `upright`가 켜져 있으면 예전 방식이라는 말과 끄기)이 같은 것을 씁니다. 찾는 동안 누른 단추에 표시가 돌고, 마지막에 누른 것만 적히고, 결과는 단추 아래의 한 줄(`role="status"`)이 말합니다: 못 찾은 까닭 셋(기준으로 삼을 줄이 없음, 이 값들로 다 세울 수 없음, 렌즈 뒤의 단계가 옮김)과 알림 셋(이미 곧음, 벽만 세움, 한도까지만 세움). 말은 에디터의 `straightWords` 하나이고, 그 뒤에 값을 손으로 바꾸거나 되돌리면 사라집니다. 셈은 [photo.md](photo.md)의 "곧게 맞추기".
- **선 긋는 도구 하나**(`shared/ui/stage/line-stage.tsx`, `features/line-tools`): 원근의 안내선(넷까지)과 응용 광각의 선(곧게·수평·수직)이 같이 씁니다. 긋고, 끝점을 옮기고, 지웁니다. 광각의 두 점 사이는 렌즈를 따라 휘어 보입니다. 응용 광각의 자기 칸은 `features/wide-angle-part`.
- **에이전트**: `straighten`의 `by`가 `level`·`auto`·`upright`·`full`(찾아서, 단추와 같은 함수), `left`·`right`·`flip-*`(보이는 대로)를 받고, 원근 자르기·렌즈·광각은 `add_layer`와 `find_lens`입니다. `.lcp`는 `add_lens`(글로)와 `remove_lens`, 카메라가 한 것까지 펴는 것은 `lens.again`입니다.
- **시험**: E2E `crop.spec.ts`·`crop-kept.spec.ts`·`crop.mobile.spec.ts`·`perspective-crop*.spec.ts`·`lens-perspective.spec.ts`·`straighten*.spec.ts`·`noise-cropped.spec.ts`·`move-notice.spec.ts`·`trim-scale.spec.ts`, `engine/files/turned-photo.spec.ts`·`photo-order.spec.ts`·`perspective-found.spec.ts`; 빠르기는 `bench/crop.spec.ts`.

## 레이어의 설정(S-03)

레이어의 값은 폼 하나(`packages/editor`의 `features/step-form`, `ToolForm`)이고 기둥이나 폰의 시트에 나옵니다. 자기 칸(`OwnPart`)이 이미 보여 주는 값은 폼에서 빠져(`omit`) 같은 값이 두 번 나오지 않고, 여럿을 함께 고르면 값은 없고 함께 되는 기능만 있습니다.

- **묶음**: `engine-tools`의 `settingGroups(kind)`. 맨 위(이름 줄이 없고 늘 펴짐) → 그 종류의 묶음 → 글자 감싸기 → 배치 → 혼합 → 영역 → 마스크 → 스타일. 자기 값이 9개 이상 보이는 종류만 `groups.ts`의 `GROUPS`에 적고 나머지는 한 묶음입니다. **새 레이어는 적을 것이 없고, 값이 많아지면 `test/groups.test.ts`가 적으라고 실패합니다**(맨 위는 기본값에서 6개, 옵션 하나를 바꿔 8개까지). 되풀이되는 넷(선택 색상, 색 혼합, 컬러 그레이딩, 채널 혼합)은 맨 위도 "빨강"처럼 갈래의 이름을 달고 접힙니다. 이 가운데 색 혼합과 컬러 그레이딩은 자기 칸이 그 값을 모두 보여 주어(위의 "색") 폼에는 나오지 않습니다. 갈래 안의 짧은 이름은 `names`이고 화면 읽기와 되돌리기 버튼은 온전한 이름입니다.
- **접기**: 편 것은 종류마다 `settings()`의 `toollyst:setting-groups`. 선택·스위치를 바꿔 나타난 값의 묶음은 저절로 펴집니다(`model/change.ts`의 `changeSetting`).
- **바뀐 값**: `doc`의 `changedValues`(`reset.ts`). 보이는 값을 그 레이어의 기본값과 정규화한 채로 견줍니다. 이름 왼쪽의 선, 접힌 묶음의 수. 사람이 만들거나 고른 것(`KEPT_TYPES`·`KEPT_NAMES`: 글, 경로, 획, 사진, 도형의 종류 …)은 표시도 되돌리기도 없습니다. **새 속성 타입이나 `text` 값은 `RESET_*`·`KEPT_*` 중 하나에 적어야** `test/reset.test.ts`가 통과합니다.
- **되돌리기**: `resetStepValues`. 값 하나(`keys`), 묶음과 "값을 처음으로"(`within`: 되돌려서 다시 보이게 된 바뀐 값까지). 기본값을 적으므로 액션과 동기화에도 전해지고, 늘 Undo 하나입니다. "값을 처음으로"는 자기 값만(`ownValues`)이고 배치·혼합·영역·마스크·스타일은 그대로입니다.
- **되돌린 뒤의 초점과 ⌘Z**: 줄의 되돌리기는 초점을 그 값으로 옮깁니다(`focusAfterEdit`). 그 칸에 글을 치기 전에는 Undo·Redo 키가 사진의 것입니다(`undoesItself`).
- **상자의 처음**: 종류마다 `BOX_STARTS`. 상자가 곧 만든 그림의 자리인 것(`bitmap`, `path`, `video` …), 프레임 안의 사진, 고급 개체, 원근·워프를 준 상자는 회전만 되돌립니다.
- **줄의 폭**: 되돌리기 자리를 뺀 폭이 304 px 이상이면 이름 옆에 컨트롤, 그 아래는 숫자·스위치·색만 이름 옆이고 나머지는 이름 아래, 240 px이 안 되면(폭 280의 기둥) 숫자가 이름 아래의 슬라이더 옆으로 갑니다(컨테이너 쿼리). 칸 안의 값은 잘리지 않습니다: 숫자 넷의 상자·영역은 늘 이름 아래, 색은 이름과 한 줄에 안 들어가면 이름 아래로 내려가고 "없음"은 hex 다음 줄로 갑니다.
- **에이전트**: `set_values`의 `reset`(이름의 목록이나 `"all"`)이 같은 함수입니다. 돌릴 수 없는 이름은 까닭을 말하고 거절합니다.
- **숫자 칸**(`NumberInput`): 바뀐 숫자만 넣습니다. 보이는 값이 반올림한 것이어도 지나가거나 Enter만 누르면 레이어는 그대로입니다.
- 줄(`SettingRow`)은 자기 값이 바뀔 때만 다시 그립니다. 모든 종류의 패널은 `test-e2e/settings-panels*.spec.ts`가 두 언어로 데스크톱·태블릿·폰에서 열어 봅니다. 모델은 모두 대역(`stubEveryModel`)이라, 모델을 쓰는 새 레이어는 거기에 더합니다.

## 그리지 못한 레이어(E-12)

레이어가 그려지지 않으면(모델을 못 받음, 그림이 없음) 엔진은 그 레이어 없이 그림을 넘깁니다. 그 사실은 어디서도 숨기지 않습니다(`entities/photo/lib/not-drawn.ts`).

- 워커: 한 레이어(판)의 단계는 함께 그리므로 실패도 단계마다 자기 id와 까닭으로 모읍니다(`Work.failed`, `StepReport.failed`: 그 레이어의 지금까지 모두). 계산 하나의 실패 목록은 픽셀이 나온 뒤 출력보다 먼저 `undrawn`으로 오고(`failuresOf`), 창은 `PhotoResults.undrawn`에 둡니다.
- 찾기: `notDrawn(사진 id들)`(그 사진이 보여 주는 사진까지), 화면은 `useNotDrawn(photoId)`. 따로 그리는 렌더(`renderSteps`·`renderStepsFiles`·`renderDocument`·`renderDocumentFiles`)는 `missing` 콜백으로 알립니다.
- 말하기: 파일을 만드는 함수는 `notDrawnSaid(…)`를 `smaller`에 합쳐(`allSaid`) 돌려줍니다. 사람은 toast로, 에이전트는 결과의 `note`·`smaller`로 받습니다. 파일에 들어간 다른 사진(워터마크, 책·슬라이드쇼의 `backdrop`)의 것도 말하고, 여러 장이면 사진 이름도 말합니다(`exportedFile`의 `several`). **파일을 만드는 새 길은 이것을 꼭 합칩니다.**
- 화면: 레이어 목록의 표시(까닭 모두와 Try again; 폰은 한 줄의 레이어 단추에 표시가 붙고, 누르면 나오는 레이어 시트에서 그 레이어를 고르면 까닭), Export 패널의 안내(저장 전). 프로젝트 파일은 레이어를 그대로 담으므로 말하지 않습니다.
- 다시 하기: `retryNotDrawn(photoId)`가 실패한 단계의 `StepJob.attempt`를 올려 워커가 기억한 실패 대신 새로 계산합니다. 네트워크가 돌아오면(`online`) 스스로 합니다.
- 계산 전체의 실패는 `PhotoResults.failed`이고, 파일을 만드는 쪽은 `computedPhoto(photoId)`로 읽어 옛 그림을 내지 않고 `PhotoNotMade`를 던집니다. 사람에게 할 말은 `failureSaid(error, …)`.
- 픽셀로 만들기(병합·래스터화·스탬프·복사)는 막습니다(`LayersNotDrawn`): 그리지 못한 레이어가 그대로 사라지지 않게. 그리기 전에 `mustDraw`가 마지막 계산의 실패와, 굽는 레이어가 보여 주는 다른 사진의 실패를 보고, 그린 뒤에는 워커가 그 굽기에서 못 그린 단계를 말합니다(`renderEngine.bake`의 `onFailed`, `gatherNotDrawn`: 에이전트의 초안에만 있는 단계, 숨긴 레이어까지). 추리지 않은 목록(`undrawnOf`)을 봅니다. 프리셋에 두는 로고도 같습니다. 이미지 추적은 그리기 전에만 봅니다(에이전트의 초안에만 있는 단계의 실패는 수락한 뒤에 말함). 한 번씩만 말하는 것은 말하는 쪽(`eachOnce`)의 일입니다.
- 까닭의 한국어: 엔진이 던지는 글은 `locale-ko/src/engine.ts`에 두고 `test-locale`이 빠진 것을 말합니다. 크기·개수를 넣어 만든 글만 영어로 남습니다.
