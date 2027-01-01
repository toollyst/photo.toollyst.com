import type { Messages } from './messages';

/** Finding a command by its name (⌘K), and the other words each is found by. */
export const editorFinder: Messages = {
  'Find a command': '기능 찾기',
  'A tool, a value, what to do …': '도구, 값, 할 일',
  'What was found': '찾은 것',
  '{count} found': '{count}개 찾음',
  'What can be done': '할 수 있는 일',
  'What to add': '추가할 것',
  Action: '기능',
  Value: '값',
  App: '앱',
  'Select a picture on a layer first.': '레이어의 이미지를 먼저 고르세요.',
  'Select two or more layers first.': '레이어를 둘 이상 먼저 고르세요.',
  'Select two or more shapes first.': '도형을 둘 이상 먼저 고르세요.',
  'Select one layer alone first.': '레이어를 하나만 먼저 고르세요.',
  'Select three or more layers first.': '레이어를 셋 이상 먼저 고르세요.',
  'It is on top already.': '이미 맨 위에 있습니다.',
  'There is no layer under it.': '아래에 다른 레이어가 없습니다.',

  // What is in focus, and what a selection is made into.
  'How much is in focus': '초점의 폭',
  'Finding what is in focus…': '초점이 맞은 곳 찾는 중…',
  'Nothing in the photo is that sharp': '사진에 그만큼 또렷한 곳이 없습니다',
  'Take in more of it, or draw round it.':
    '폭을 넓히거나 둘레를 그려 선택하세요.',
  'A band along its edge': '가장자리 띠',
  'Like colors joined to it': '이어진 비슷한 색',
  'Like colors everywhere': '모든 비슷한 색',
  'Select a part of the photo first.': '사진의 영역을 먼저 선택하세요.',
  'Open another photo too.': '사진을 한 장 더 여세요.',
  'There is nothing here it works on.': '여기에는 이 기능을 쓸 것이 없습니다.',
  'Add a text first.': '글자를 먼저 추가하세요.',

  // Keys that came with it.
  'Actual pixels, 100%': '실제 픽셀, 100%',
  'Lost shadows and highlights': '잘린 어두운 곳과 밝은 곳',
  'Lost shadows and highlights are marked':
    '잘린 어두운 곳과 밝은 곳을 표시합니다',
  'Lost shadows and highlights are not marked': '잘린 곳을 표시하지 않습니다',
  'Next tool of its group': '같은 묶음의 다음 도구',
  'Black & white, on and off': '흑백 켜고 끄기',
  Reselect: '다시 선택',
  'Save project': '프로젝트 저장',
  'Save project as…': '프로젝트 다른 이름으로 저장…',

  // Locks, links and the values of several.
  'Lock a part': '일부만 잠그기',
  'Lock the place': '자리 잠그기',
  'Unlock the place': '자리 잠금 풀기',
  'Lock what is on it': '그려진 것 잠그기',
  'Unlock what is on it': '그려진 것 잠금 풀기',
  'Lock the clear parts': '빈 곳 잠그기',
  'Unlock the clear parts': '빈 곳 잠금 풀기',
  'Link layers': '서로 잇기',
  Unlink: '잇기 풀기',
  'Fit to pixels': '픽셀에 맞추기',
  'Reset transform': '변형 되돌리기',
  'Locked: {parts}': '잠김: {parts}',
  'its place': '자리',
  'what is on it': '그려진 것',
  'its clear parts': '빈 곳',
  Linked: '이어짐',
  'The place of this layer is locked': '이 레이어의 자리가 잠겨 있습니다',
  'What is on this layer is locked': '이 레이어에 그려진 것이 잠겨 있습니다',
  'The clear parts of this layer are locked':
    '이 레이어의 빈 곳이 잠겨 있습니다',
  'Unlock it in the layer’s menu to change it.':
    '바꾸려면 레이어 메뉴에서 잠금을 푸세요.',
  'Unlock it in the layer’s menu to move it.':
    '옮기려면 레이어 메뉴에서 잠금을 푸세요.',
  'Nothing can be taken off it. Paint on it, or unlock them.':
    '지울 수 없습니다. 덧칠하거나 잠금을 푸세요.',
  'Values of all of them': '모두의 값',
  'Not the same on all: {names}': '서로 다른 값: {names}',
  'Not the same on all: {names} and {count} more':
    '서로 다른 값: {names} 외 {count}개',
  '{name} · several': '{name} · 여러 가지',

  // Copying and pasting.
  'Cut to paste': '오려두기',
  'Copy a layer first.': '레이어를 먼저 복사하세요.',
  'There is room for it in a wider window.': '더 넓은 창에서 쓸 수 있습니다.',
  'There is nothing to undo.': '되돌릴 것이 없습니다.',
  'There is nothing to redo.': '다시 할 것이 없습니다.',
  'Copied the layer': '레이어를 복사했습니다',
  'Copied {count} layers': '레이어 {count}개를 복사했습니다',
  'Copied what is selected': '선택한 곳을 복사했습니다',
  'There is nothing on it to copy.': '복사할 것이 없습니다',
  'Copying what is selected…': '선택한 곳을 복사하는 중…',
  'Couldn’t paste it': '붙여넣지 못했습니다',
  'It can be pasted on its own photo only': '이 사진에만 붙여넣을 수 있습니다',
  'Paste the layer': '레이어 붙여넣기',
  'Paste {count} layers': '레이어 {count}개 붙여넣기',
  'Fill what is selected': '선택한 곳 채우기',

  // What people call the tools.
  'move tool, selection tool, pointer, arrow, free transform':
    '이동 도구, 선택 도구, 포인터, 화살표, 자유 변형',
  'pan, move the view': '화면 이동, 손바닥',
  'paint, draw, brush tool': '칠하기, 그리기, 붓',
  'paint back, bring back, undo brush': '작업 내역 브러시, 되돌려 칠하기',
  'bezier, path, vector, draw a line': '베지어, 패스, 벡터, 선 그리기',
  'direct selection, anchor points, handles, node':
    '직접 선택, 기준점, 고정점, 손잡이, 노드',
  'gradient tool, fade': '그라데이션, 서서히',
  'fill tool, bucket, live paint': '채우기 도구, 페인트통, 라이브 페인트',
  'colorize, focal point, hand coloring, tint a part':
    '색 입히기, 초점, 흑백 사진, 손으로 색칠',
  'shape tool, rectangle, ellipse, polygon, star, box, circle':
    '모양 도구, 사각형, 네모, 타원, 원, 다각형, 별, 상자',
  'line tool, arc, spiral, polar grid': '선 도구, 호, 나선, 원형 격자',
  'type tool, letters, title, words': '문자 도구, 텍스트, 제목, 글씨',
  'kerning, turn a letter': '커닝, 자간, 글자 돌리기',
  'replace text, spelling, typo': '바꾸기, 맞춤법, 오타',
  'length, size line, measure line': '길이, 치수선',
  'ruler tool, distance, angle': '눈금자 도구, 거리, 각도',
  'marquee, rectangular marquee, box': '선택 윤곽, 사각형 선택, 네모',
  'elliptical marquee, circle': '원형 선택 윤곽, 동그라미',
  'lasso tool, freehand selection': '올가미 도구, 손으로 선택',
  'polygonal lasso': '다각형 올가미',
  'quick selection brush, paint a selection': '빠른 선택 도구, 칠해서 선택',
  'person, face, hair, clothes': '인물, 얼굴, 머리카락, 옷',
  'object selection, SAM, thing': '개체 선택, 사물',
  'focus area, sharp, in focus': '초점 영역, 선명한 곳, 또렷한 곳',
  'border, grow, similar, modify selection, expand, contract':
    '테두리, 넓히기, 비슷한 색, 선택 수정, 확장, 축소',
  'magic wand, color range, similar colors':
    '자동 선택, 마술봉, 색상 범위, 비슷한 색',
  'near, far, distance': '가까운 곳, 먼 곳, 거리',
  'layer mask, quick mask, hide a part, reveal':
    '레이어 마스크, 퀵 마스크, 일부 가리기, 드러내기',
  'select and mask, feather, hair, fur, refine hair, soften edge':
    '선택 및 마스크, 페더, 머리카락, 털, 머리카락 다듬기, 가장자리 부드럽게',
  'resize selection, turn selection': '선택 크기, 선택 돌리기',
  'remove tool, object removal, spot healing, content-aware':
    '제거 도구, 물체 지우기, 스팟 복구, 내용 인식',
  'healing brush, blemish, spot removal, skin':
    '복구 브러시, 잡티, 얼룩 제거, 피부',
  'rubber stamp, copy a part': '도장, 복제 도장, 옮겨 칠하기',
  'lighten, darken, sponge': '밝게, 어둡게, 스펀지, 닷지, 번',
  'push, bloat, pucker, warp by hand': '픽셀 유동화, 밀기, 부풀리기, 오므리기',
  'face-aware liquify, eyes, smile, jaw': '얼굴 인식 유동화, 눈, 미소, 턱',
  'slim, legs, waist': '날씬하게, 다리, 허리',
  'puppet warp, bend': '퍼펫 뒤틀기, 구부리기',
  'perspective warp, building': '원근 뒤틀기, 건물',
  'trim, straighten, rotate, aspect ratio, cut, horizon':
    '똑바르게, 회전, 비율, 잘라내기, 수평',
  'scan, document, keystone': '스캔, 문서, 사다리꼴',
  'pages, frame, canvas': '대지, 쪽, 페이지, 캔버스',
  'export parts, assets, cut into files': '부분 내보내기, 에셋, 나눠 저장',
  'eyedropper, gray point, color cast': '스포이트, 회색점, 색조 띰',
  'camera profile, look, film': '카메라 프로파일, 룩, 필름',
  'cube, color lookup, film look': '큐브, 색상 검색, 필름 느낌',

  // And the photo's values.
  'tone, basic, brightness': '톤, 기본, 밝기',
  'brightness, lighter, darker, stops': '밝기, 밝게, 어둡게, 스톱',
  'hue, saturation, white balance': '색조, 채도, 화이트 밸런스',
  'tone curve, contrast curve': '곡선, 톤 곡선, 대비 곡선',
  'HSL, hue, luminance, one color': 'HSL, 색조, 광도, 한 가지 색만',
  'split toning, color wheels, cinematic':
    '색조 분할, 컬러 휠, 색상 등급, 영화 느낌',
  'sharpen, unsharp mask, detail': '선명하게, 언샵 마스크, 세부 묘사',
  'denoise, grain, luminance': '노이즈 제거, 잡음, 그레인, 광도',
  'distortion, chromatic aberration, fringe': '왜곡, 색 수차, 색 번짐',
  'upright, keystone, vertical lines': '업라이트, 사다리꼴, 수직선',
  'texture, clarity, dehaze, vignette, grain':
    '텍스처, 명료도, 디헤이즈, 비네팅, 그레인',

  // And what is done.
  'person, main subject, cut out': '인물, 주인공, 누끼',
  'enhance, automatic, fix': '자동 보정, 자동 톤, 개선',
  'move tool, patch, generative fill': '이동, 패치, 채우기, 복사',
  'remove, content-aware fill': '지우기, 제거, 내용 인식 채우기',
  'extend, border, margin': '늘리기, 테두리, 여백',
  'change colors, palette, recolor artwork':
    '색 바꾸기, 팔레트, 아트워크 색상 변경',
  'palette, brand colors, global colors': '팔레트, 브랜드 색, 전역 색상',
  'vectorize, picture to vector, SVG': '벡터로, 이미지 추적, SVG',
  'dpi, ppi, resolution, inch, millimeter': '해상도, 인치, 밀리미터, 단위',
  'macro, batch, automate, repeat': '매크로, 일괄 처리, 자동화, 반복',
  'shared, brand kit, assets': '공유, 브랜드 키트, 에셋',
  'spreadsheet, csv, excel, many cards': '표, 엑셀, 여러 장 만들기',
  'sync, apply to all, batch': '동기화, 모두에 적용, 일괄',
  'preset, filter, saved look': '사전 설정, 필터, 저장한 느낌',
  'CMYK, ICC, proof, ink, gamut': 'CMYK, ICC, 교정, 잉크, 색역',
  'printer, paper, contact sheet': '프린터, 용지, 밀착 인화',
  'soft proof, CMYK, ink, gamut warning': '소프트 교정, CMYK, 잉크, 색역 경고',
  'compare, original': '비교, 원본',
  'download, save as, JPEG, PNG, PDF, PSD':
    '저장, 다운로드, 다른 이름으로 저장, JPEG, PNG, PDF, PSD',
  'start, recent, library': '시작, 최근, 라이브러리',
  'Duplicate the photo': '사진 복제',
  'virtual copy, another version': '가상 사본, 다른 버전, 복사본',
  'keyboard, shortcuts, hotkeys': '키보드, 단축키',
  'AI models, download, storage': 'AI 모델, 다운로드, 저장 공간',
  'product, cup, mug, box, packaging, sign, shirt, print':
    '제품, 컵, 머그, 상자, 패키지, 간판, 셔츠, 인쇄, 시안',
  // What Photoshop, Illustrator and Lightroom call it, as their Korean menus do.
  'define brush preset': '브러시 사전 설정 정의',
  'type on a path, area type': '패스 상의 문자, 영역 문자',
  'adjustment brush, radial filter, graduated filter, linear gradient, radial gradient, masking, vector mask':
    '조정 브러시, 방사형 필터, 점진적 필터, 선형 그레이디언트, 방사형 그레이디언트, 마스킹, 벡터 마스크',
  'crop overlay, image rotation, rotate canvas':
    '자르기 오버레이, 이미지 회전, 캔버스 회전',
  'clone source': '복제 원본',
  'vanishing point': '소실점',
  'warp text, split warp, envelope distort':
    '텍스트 뒤틀기, 뒤틀기 분할, 둘러싸기 왜곡',
  'distort, perspective': '왜곡, 원근',
  'pathfinder, intertwine': '패스파인더, 서로 얽기',
  'convert point, add anchor point, delete anchor point':
    '기준점 변환, 기준점 추가, 기준점 삭제',
  'width tool, variable width profile': '폭 도구, 가변 폭 프로파일',
  'guided upright': '안내 직립',
  'replace color': '색상 대체',
  'convert to mockup': '목업으로 변환',
  'rotate view': '회전 보기',
  'flip canvas': '캔버스 뒤집기',
  'reset view': '보기 재설정',
  'screen mode, full screen, presentation mode':
    '화면 모드, 전체 화면, 프레젠테이션 모드',
  'lights out, lights dim': '조명 끄기, 조명 어둡게',
  'isolation mode, isolate layers, solo':
    '격리 모드, 레이어 격리, 솔로, 하나만',
  'outline, wireframe, GPU preview': '윤곽선 보기, 와이어프레임, GPU 미리보기',
  'color blindness, protanopia, proof setup': '색맹, 적색맹, 교정쇄 설정',
  'color blindness, deuteranopia, proof setup': '색맹, 녹색맹, 교정쇄 설정',
  'color blindness, tritanopia': '색맹, 청색맹',
  'pattern preview, seamless, tile': '패턴 미리보기, 이음매 없이, 타일',
  'center mark, cross hairs, video safe areas':
    '중심 표시, 십자선, 비디오 안전 영역',
  'layout image, loupe overlay, onion skin':
    '레이아웃 이미지, 확대경 오버레이, 겹쳐 보기',
  'place scale marker, scale marker': '비율 마커 놓기, 축척 표시',
  'pixel preview': '픽셀 미리보기',
  'trim view': '트림 보기, 재단 보기',
  'print size, actual size': '인쇄 크기, 실제 크기',
  'new view, save view': '새 보기, 보기 저장',
  'make pixel perfect, snap to pixel': '픽셀에 맞게 만들기, 픽셀에 물리기',
  'secondary display': '보조 디스플레이',
  'reference view, new window, arrange documents, tile':
    '참조 보기, 새 창, 문서 정돈, 바둑판식 배열',
  'adobe color, adobe standard': '어도비 색상, 어도비 표준',
  'shadows/highlights, brightness/contrast': '어두운 영역/밝은 영역, 명도/대비',
  'hue/saturation, vibrance': '색조/채도, 활기',
  'lens profile, lens corrections, remove defringe':
    '렌즈 프로파일, 렌즈 교정, 언저리 제거',
  'smart sharpen, unsharp mask': '고급 선명 효과, 언샵 마스크',
  'enhance, reduce noise': '향상, 노이즈 감소',
  'auto tone, auto contrast, auto color': '자동 톤, 자동 대비, 자동 색상',
  'flatten image, merge visible, merge shapes':
    '배경으로 이미지 병합, 보이는 레이어 병합, 모양 병합',
  'merge visible, flatten image, copy merged':
    '보이는 레이어 병합, 배경으로 이미지 병합, 병합하여 복사',
  'rasterize type, rasterize smart object': '문자 래스터화, 고급 개체 래스터화',
  'create clipping mask, make clipping mask':
    '클리핑 마스크 만들기, 클리핑 마스크 제작',
  'layer via copy, layer via cut, float': '복사한 레이어, 오린 레이어, 띄우기',
  'smart object, convert to smart object, symbol, place linked':
    '고급 개체, 고급 개체로 변환, 심볼, 연결 가져오기',
  'relink, replace contents, edit contents':
    '다시 연결, 내용 바꾸기, 내용 편집',
  'define pattern': '패턴 정의',
  'define custom shape': '사용자 정의 모양 정의',
  'create outlines, convert to shape, create work path':
    '윤곽선 만들기, 모양으로 변환, 작업 패스 만들기',
  'warp text': '텍스트 뒤틀기',
  'envelope distort, make with top object':
    '둘러싸기 왜곡, 최상위 오브젝트로 만들기',
  intertwine: '서로 얽기',
  'stray points, delete all empty layers': '남은 점, 빈 레이어 모두 삭제',
  'global edit, similar layers, same appearance':
    '전역 편집, 유사 레이어, 같은 모양',
  'graphic styles, styles panel': '그래픽 스타일, 스타일 패널',
  'layer style, drop shadow, inner shadow, outer glow, inner glow, bevel and emboss, satin, stroke, color overlay, gradient overlay, blending options':
    '레이어 스타일, 드롭 섀도, 그림자 효과, 내부 그림자, 외부 광선, 내부 광선, 경사와 엠보스, 새틴, 획, 색상 오버레이, 그레이디언트 오버레이, 혼합 옵션',
  'defringe, matting': '언저리 제거, 매트',
  'new guide, new guide layout': '새 안내선, 새 안내선 레이아웃',
  'document setup': '문서 설정',
  'calculations, load selection, alpha channels':
    '연산, 선택 영역 불러오기, 알파 채널',
  'super resolution, generative upscale':
    '초고해상도, 슈퍼 해상도, 생성형 업스케일',
  'file info, metadata, copyright, IPTC': '파일 정보, 메타데이터, 저작권, IPTC',
  'keywords, keywording': '키워드, 키워드 지정',
  'snapshots, artboard states': '스냅숏, 대지 상태',
  'refine photos, reject, pick, flag': '사진 다듬기, 제외, 채택, 플래그',
  'data merge, variables, data sets': '데이터 병합, 변수, 데이터 세트',
  'web module': '웹 모듈',
  'flip horizontal, flip vertical, reflect':
    '가로로 뒤집기, 세로로 뒤집기, 반사',
  'focus area': '초점 영역',
  inverse: '반전',
  'expand, contract, similar, grow':
    '확대, 축소, 유사 영역 선택, 선택 영역 확장',
  'edit colors, recolor': '색상 편집, 색상 변경',
  'desaturate, grayscale, black and white': '채도 감소, 회색 음영, 흑백',
  'watermark, export presets, export with previous':
    '워터마크, 내보내기 사전 설정, 이전 설정으로 내보내기',
  'copy settings': '설정 복사',
  'sync settings, paste settings, synchronize':
    '설정 동기화, 설정 붙여넣기, 동기화',
  'HDR, panorama, photomerge, focus stack, image stack':
    'HDR, 파노라마, 포토머지, 초점 쌓기, 이미지 스택',
  'before/after, quick compare': '전/후, 빠른 비교',
  'soft proofing, proof colors, proof setup':
    '소프트 교정, 저해상도 인쇄 색상, 저해상도 인쇄 설정',
  'show clipping, vectorscope, histogram':
    '클리핑 표시, 벡터스코프, 히스토그램',
  'new group, group from layers': '새 그룹, 레이어에서 그룹 만들기',
  'lock all layers': '레이어 모두 잠그기',
  'import photos, place embedded': '사진 가져오기, 포함 가져오기',
  'save for web, quick export, export for screens':
    '웹용으로 저장, 빠른 내보내기, 화면에 맞게 내보내기',
  'duplicate image, create virtual copy': '이미지 복제, 가상 사본 만들기',
  'collections, keywords, catalog, folders, bridge':
    '컬렉션, 키워드, 카탈로그, 폴더, 브리지',
  preferences: '환경 설정',
  'preferences, catalog settings': '환경 설정, 카탈로그 설정',
  'preferences, about, check for updates': '환경 설정, 정보, 업데이트 확인',
  'Copying what shows…': '보이는 그대로 복사하는 중…',
  'Copied all that shows': '보이는 그대로 복사했습니다',
  'Pasting in what is selected…': '선택에 맞춰 붙이는 중…',
  'Round the selection': '선택 밖',
  'In the selection': '선택 안',
  'CSS can’t draw it': 'CSS로 쓸 수 없습니다',
  'Shapes, paths and texts can be copied as CSS.':
    '도형, 경로, 글자를 CSS로 복사할 수 있습니다.',
  'Couldn’t copy it': '복사하지 못했습니다',
  'Copied as CSS': 'CSS로 복사했습니다',
  'Copied as SVG': 'SVG로 복사했습니다',
  locked: '잠겨 있음',
  'another layer uses it': '다른 레이어가 씀',
  'a layer comp shows it': '레이어 구성에서 보임',
  'Removed {count} empty layers': '빈 레이어 {count}개를 지웠습니다',
  'Removed {count} hidden layers': '숨긴 레이어 {count}개를 지웠습니다',
  'There is no empty layer': '빈 레이어가 없습니다',
  'There is no hidden layer to remove': '지울 숨긴 레이어가 없습니다',
  'Left: {layers}': '남긴 것: {layers}',
  'Making the effects pixels…': '효과를 굳히는 중…',
  'Making the masks pixels…': '마스크를 굳히는 중…',
  'Putting the effects on layers…': '효과를 레이어로 떼는 중…',
  'Removed 1 empty layer': '빈 레이어 1개를 지웠습니다',
  'Removed 1 hidden layer': '숨긴 레이어 1개를 지웠습니다',
  '1 layer': '레이어 1개',
};
