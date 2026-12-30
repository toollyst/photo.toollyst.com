import type { Messages } from './messages';

// packages/editor-beginner: the Beginner editor.
export const editorBeginner: Messages = {
  // widgets/dock
  Select: '선택',
  'Hand tool': '손 도구',
  Add: '추가',
  Redo: '다시 실행',

  // features/view-zoom
  Zoom: '확대/축소',
  'Zoom out': '축소',
  'Zoom in': '확대',
  'Fit on screen': '화면에 맞추기',
  '{level}, fit on screen': '{level}, 화면에 맞추기',
  'Zoom, {level}': '확대/축소, {level}',

  // widgets/layer-stack
  'This layer couldn’t be drawn': '이 레이어를 그리지 못했습니다',
  'Off in black & white': '흑백이라 걸리지 않음',
  '{layer} couldn’t be drawn: see why':
    '{layer} 레이어를 그리지 못했습니다: 이유 보기',
  'Layers. {layer} couldn’t be drawn':
    '레이어. {layer} 레이어를 그리지 못했습니다',
  Lock: '잠금',
  Unlock: '잠금 해제',
  Hide: '숨기기',
  'Bring forward': '앞으로 가져오기',
  'Send backward': '뒤로 보내기',

  // widgets/history
  'Height of the history': '기록 높이',
  Edits: '편집',
  'By {name}': '{name}의 편집',
  'By an AI': 'AI의 편집',
  'Before these edits': '이 편집들 전',
  'As opened': '연 때',
  '(undone)': '(되돌림)',
  '1 edit': '작업 1개',
  '{count} edits': '작업 {count}개',
  '1 edit left here: bring it back': '여기서 갈라진 작업 1개: 되살리기',
  '{count} edits left here: bring them back':
    '여기서 갈라진 작업 {count}개: 되살리기',
  'Left here': '여기서 갈라진 작업',
  'Bring back': '되살리기',
  'Take a snapshot': '스냅숏 찍기',
  'Name of the snapshot': '스냅숏 이름',
  'Snapshot deleted': '스냅숏을 지웠습니다',
  'As it is now': '지금 모습',
  'More about {name}': '{name} 더 보기',
  'More about the history': '기록 더 보기',
  'Clear the history': '기록 지우기',
  Snapshots: '스냅숏',
  'Compare with this': '이것과 비교',
  'Last edits': '최근 편집',
  'Older edits, in the history': '그전 편집은 기록에서',

  // features/compare
  Compare: '비교',
  Now: '지금',
  'Compare: hold to see before, press for both':
    '비교: 누르고 있으면 전, 누르면 함께',
  'Before, while held': '누르는 동안 전',
  'Without a value, while held': '누르는 동안 그 값 빼고',
  'Before and after, side by side': '전후 나란히',
  'In one, by a line': '선으로 나누기',
  'Side by side': '좌우 나란히',
  'Stop comparing': '비교 끝내기',
  'Compared with: {name}': '비교할 전: {name}',
  'Compared with how it was: {name}': '전과 비교하는 중: {name}',
  'Before: {name}': '전: {name}',
  'Without {name}': '{name} 뺀 그림',
  'Working it out…': '계산하는 중…',
  'Can’t be shown: the photo was bent since, so what is on it has no place there now.':
    '보여 줄 수 없습니다. 그 뒤에 사진을 휘어서 얹은 것을 놓을 자리가 없습니다.',
  'Can’t be shown: what fits the photo by looking at it would fit that one another way.':
    '보여 줄 수 없습니다. 사진을 보고 맞추는 단계가 그때 사진에는 다르게 맞춰집니다.',
  'Can’t be shown: what a model drew of it isn’t kept.':
    '보여 줄 수 없습니다. 모델이 그린 것이 남아 있지 않습니다.',
  'Can’t be shown: this device couldn’t draw it.':
    '보여 줄 수 없습니다. 이 기기에서 그리지 못했습니다.',
  'Can’t be shown: {layer} over it would have to be worked out again.':
    '보여 줄 수 없습니다. 위에 있는 {layer} 레이어를 다시 계산해야 합니다.',
  'A little soft: {layer} is on with {value}.':
    '조금 흐립니다. {layer}의 {value} 값이 켜져 있습니다.',
  'A little soft: {layer} has a mask.':
    '조금 흐립니다. {layer} 레이어에 마스크가 있습니다.',
  'A little soft: {layer} is over it.':
    '조금 흐립니다. 위에 {layer} 레이어가 있습니다.',

  // features/history-brush
  'Paint this back': '이때로 칠하기',
  'Paint back': '되살리기',
  'Painted from': '되살릴 때',
  'Painted from: {name}': '되살릴 때: {name}',
  'How the history brush works': '기록 브러시 쓰는 법',
  'Paint where the photo should be as it was. Erase takes that back.':
    '그때로 되돌릴 곳을 칠하세요. 지우기로 거둬들입니다.',
  'Paint where the photo should be as it was then. It goes on a layer of its own, so hiding that shows the photo as it is.':
    '그때로 되돌릴 곳을 칠하세요. 자기 레이어에 칠하므로 그 레이어를 숨기면 지금 사진이 보입니다.',
  'What a model drew as the photo was enlarged isn’t in what is painted.':
    '칠한 곳에는 사진을 키우며 모델이 그린 디테일이 없습니다.',

  // features/text-part
  Bricolage: '브리콜라주',
  Clean: '고딕',
  Tall: '장체',
  Hand: '손글씨',
  Plain: '기본',
  'Color {color}': '색 {color}',

  // features/shape-part
  Rounded: '둥근 사각형',
  Lavender: '라벤더',
  Clay: '클레이',
  Mint: '민트',
  Cream: '크림',

  // features/cut-out, features/crop-tool, features/erase-tool
  Square: '정사각형',
  'Keeps the subject, a person, an animal or a thing, and clears the background.':
    '사람, 동물, 물건 같은 피사체만 남기고 배경을 지웁니다.',
  'What Cut out does': '오려내기 설명',
  'How Erase works': '지우기 설명',
  'Cut out the subject': '피사체 오려내기',
  'Bring the background back': '배경 되돌리기',
  'Paint over what should go. The gap fills in from around it.':
    '지울 곳을 칠하세요. 빈 곳은 주변 모습으로 채워집니다.',
  'Start over': '다시 칠하기',

  // features/area-tools, what is selected of the photo
  'Draw on the photo': '사진 위에 그리기',
  'Enter puts a cross on the photo and draws with it. The arrow keys move it.':
    'Enter를 누르면 사진에 십자가 놓이고, 그 십자로 그립니다. 방향키로 옮깁니다.',
  'What the next shape does': '다음 모양이 할 일',
  'New selection': '새로 선택',
  'Add to the selection': '선택에 더하기',
  'Take from the selection': '선택에서 빼기',
  'Keep where they cross': '겹친 곳만 남기기',
  'Its shape': '모양 정하기',
  Ratio: '비율',
  'Width {{edge}}': '폭',
  'Contrast {{edge}}': '대비',
  'Smooth edge': '매끄러운 가장자리',
  'Discard points': '점 버리기',
  Options: '옵션',
  'Tool: {name}': '도구: {name}',
  'Selection {{title}}': '영역',
  'Selection · {shape}': '영역 · {shape}',
  Everything: '전체',
  '{name}, {width} × {height} pixels': '{name}, {width} × {height}픽셀',
  'What it was selected by is gone, so no line shows round it.':
    '고를 때 본 것이 없어져 경계가 보이지 않습니다.',
  'No pixel of the photo is in it by half or more, so no line shows round it.':
    '절반 넘게 고른 픽셀이 사진에 없어 경계가 보이지 않습니다.',
  'The model that finds it is not on this device ({size}), so no line shows round it.':
    '이것을 찾는 모델({size})이 이 기기에 없어 경계가 보이지 않습니다.',
  'Download and show it': '받아서 보이기',
  'It couldn’t be found on this device, so no line shows round it.':
    '이 기기에서 찾지 못해 경계가 보이지 않습니다.',

  // features/area-tools, what is found in the photo
  'Pick on the photo': '사진에서 고르기',
  'Enter puts a cross on the photo, and Enter again picks what is there. The arrow keys move it.':
    'Enter를 누르면 사진에 십자가 놓이고, 다시 누르면 그 자리의 것을 고릅니다. 방향키로 옮깁니다.',
  'Draw what to select': '그려서 고르기',
  'Find and select': '찾아서 고르기',
  'Find what you press': '눌러서 찾기',
  Object: '물체',
  Person: '사람',
  'Paint before you press': '미리 칠하기',
  Part: '부분',
  'How much of it': '얼마나 고를지',
  'It couldn’t be found on this device.': '이 기기에서 찾지 못했습니다.',
  'Person {number}': '사람 {number}',
  Everyone: '모두',
  'No person was found. Press them with Object, or drag a box round them.':
    '사람을 찾지 못했습니다. 물체 도구로 누르거나 상자로 두르세요.',
  'Parts of them': '사람의 부위',
  Tolerance: '허용 범위',
  'Reach of a ready color': '준비된 색의 허용 범위',
  'A range of light': '밝기 범위',
  Skin: '피부',
  'Only what is joined': '이어진 곳만',
  'Ready colors': '준비된 색',
  Darkest: '가장 어두운 곳',
  Lightest: '가장 밝은 곳',
  Nearest: '가까운 쪽',
  Farthest: '먼 쪽',
  'Whole person': '몸 전체',
  'Face skin': '얼굴 피부',
  'Body skin': '몸 피부',
  Hair: '머리카락',
  Clothes: '옷',
  Eyebrows: '눈썹',
  'Eye whites': '흰자',
  Irises: '눈동자',
  Lips: '입술',
  Teeth: '치아',
  'It couldn’t be downloaded. Check the connection and try again.':
    '받지 못했습니다. 연결을 확인하고 다시 해 보세요.',
  Downloading: '받는 중',
  'Waiting for the last search to finish…': '앞의 찾기가 끝나기를 기다리는 중…',
  'Reading the photo…': '사진을 읽는 중…',

  // features/add-items, widgets/add-sheet
  Shapes: '도형',
  Images: '이미지',
  'Rounded rectangle': '둥근 사각형',
  'From your files': '내 파일에서',
  'Another open photo': '열린 다른 사진',
  'Open another photo first': '먼저 다른 사진을 여세요',
  Paste: '붙여넣기',
  'Press ⌘V to paste a picture': '⌘V를 눌러 그림을 붙여넣으세요',
  'It goes on the photo as a layer.': '사진 위에 레이어로 들어갑니다.',
  'Click to add · drag onto the photo': '클릭해서 추가 · 사진 위로 끌어 놓기',
  'Click to add': '클릭해서 추가',
  Recent: '최근',
  Adjustments: '보정',
  Effects: '효과',
  Filters: '필터',
  'Color looks': '색감',
  'Light & clouds': '빛과 구름',
  'Kinds of filters': '필터 종류',
  Search: '검색',
  'Search what to add': '추가할 것 검색',
  'What to add': '추가할 것',
  'Open a RAW photo first': '먼저 RAW 사진을 여세요',
  Close: '닫기',

  // features/add-items: other words a layer is found by, commas between.
  'type, words, letters, caption': '글자, 문구, 글씨, 자막, 텍스트',
  'vector, figure': '벡터, 모양',
  'picture, photo': '그림, 사진',
  'remove background, person, subject': '배경 제거, 누끼, 인물, 피사체',
  'solid color, background color': '단색, 배경색',
  'fade, two colors': '그라데이션, 두 색',
  'texture, tile, wallpaper': '무늬, 질감, 타일',
  'draw, pen, pencil': '그리기, 붓, 펜, 연필',
  'border, outline, edge': '테두리, 액자, 가장자리',
  'new layer, blank layer': '새 레이어, 투명 레이어',
  'RAW, develop, DNG': 'RAW, 로우, 현상, DNG',
  'brightness, contrast, saturation, temperature, warmth':
    '밝기, 대비, 채도, 색온도, 따뜻하게',
  'highlights, shadows, whites, blacks':
    '하이라이트, 섀도, 그림자, 밝은 곳, 어두운 곳',
  'texture, clarity, dehaze, haze': '질감, 명료도, 디헤이즈, 안개 제거',
  'distortion, perspective, upright, straighten': '왜곡, 원근, 수직, 렌즈 보정',
  'fisheye, wide lens, straight lines': '어안, 광각 렌즈, 직선',
  'neutral, color cast, gray point': '중립, 색 끼임, 회색점, 흰색 균형',
  'light, stops, gamma': '빛, 스톱, 감마',
  'black point, white point, histogram': '검은 점, 흰 점, 히스토그램',
  'curves, tone curve, contrast curve': '곡선, 톤 곡선, 대비 곡선',
  'color lookup, cube, film look': '색상 검색, 룩업 테이블, 필름 느낌',
  'hue, saturation, colorize, vibrance': '색상, 채도, 색 입히기, 색조',
  'HSL, color by color, luminance': 'HSL, 색마다, 광도',
  'split toning, cinematic, color wheels':
    '색 보정, 명암별 색조, 영화 느낌, 컬러 그레이딩',
  'fewer colors, flat colors': '색 줄이기, 단순한 색',
  'even out, spread tones': '고르게, 톤 펼치기',
  'HDR, local contrast': 'HDR, 국소 대비',
  'two tones, ink, stamp': '흑백 두 톤, 도장, 판화',
  'tones to colors, color map': '톤을 색으로, 색 지도',
  'cyan red, magenta green, yellow blue':
    '시안 빨강, 마젠타 초록, 노랑 파랑, 색 균형',
  'warming filter, cooling filter, tint': '따뜻한 필터, 차가운 필터, 색 필터',
  'match colors, same mood, reference photo':
    '색 맞추기, 같은 분위기, 기준 사진',
  'channels, infrared': '채널, 적외선',
  'blend with itself, channel blend': '자신과 섞기, 채널 섞기',
  'primaries, camera colors': '원색, 카메라 색',
  'grayscale, monochrome, mono': '회색조, 모노, 단색',
  'one color, CMYK, ink colors': '색 하나, 선택 색상, CMYK, 잉크 색',
  'pick a color, change one color': '색 고르기, 한 색 바꾸기, 색 대체',
  'preset look, sepia, vintage': '느낌, 세피아, 빈티지',
  'two colors, two inks': '두 색, 이중톤',
  'soften, defocus': '블러, 뿌옇게',
  'depth of field, out of focus, bokeh, portrait, blurred background':
    '피사계 심도, 아웃포커스, 아웃포커싱, 보케, 인물 사진, 배경 흐리게',
  'tilt shift, miniature, depth of field': '틸트 시프트, 미니어처, 피사계 심도',
  'bokeh, out of focus, defocus': '보케, 아웃포커스, 초점 나간',
  'sharp in the middle, depth of field': '가운데만 선명하게, 피사계 심도',
  'pins, different blur by place': '핀, 자리마다 다르게',
  'movement, speed': '모션 블러, 움직임, 속도',
  'movement, along a line, car trail': '움직임, 선을 따라, 자동차 궤적',
  'radial blur, wheel, turning': '방사형, 바퀴, 돌아가는',
  'radial blur, rush': '방사형, 줌, 빨려 들어가는',
  'smooth skin, keep edges': '피부 매끈하게, 가장자리 유지',
  'keep edges': '가장자리 유지',
  'one color, mean color': '한 가지 색, 평균값',
  'ripple, twirl, spherize, pinch, wave':
    '잔물결, 돌리기, 구형화, 오목하게, 물결',
  'displacement map, wrap over folds': '변위 맵, 주름에 맞추기',
  'shift, wrap around, tile edges': '밀기, 이어 붙이기, 옮기기',
  'bend, lean': '휘기, 구부리기',
  'convolution, kernel, matrix': '합성곱, 커널, 행렬',
  'emboss, find edges, wind, oil paint': '엠보스, 윤곽 찾기, 바람, 유화',
  'filter code, turbulence': '필터 코드, 난류',
  'artistic, watercolor, stained glass, poster edges':
    '예술 효과, 수채화, 스테인드글라스, 포스터 가장자리',
  'pencil, drawing, line art': '연필, 드로잉, 선화',
  'mosaic, pixels, pixel art, censor': '모자이크, 픽셀, 도트, 가리기',
  'dots, newspaper, comic, pop art': '망점, 신문, 만화, 팝아트',
  'RGB split, broken screen, VHS': '색 어긋남, 깨진 화면, VHS',
  'reflection, symmetry, flip': '거울, 반사, 대칭',
  'remove specks, dust and scratches': '티 제거, 먼지와 스크래치',
  'video lines, interlaced': '비디오 줄, 인터레이스',
  'TV colors, broadcast safe': 'TV 색, 방송용 색',
  'fog, smoke, noise clouds': '안개, 연기, 구름 무늬',
  'sun flare, light leak': '햇빛 번짐, 빛 번짐',
  'spotlight, light, lamp': '스포트라이트, 빛, 조명',
  'unsharp mask, crisp, detail': '언샵 마스크, 또렷하게, 디테일',
  'denoise, smooth noise, clean up': '노이즈 제거, 잡티, 매끄럽게',
  'denoise, high ISO, night, grain, clean up':
    '노이즈 제거, 고감도, 야간, 잡티, 매끄럽게',
  'edges, sharpen with overlay': '가장자리, 오버레이로 선명하게',
  'film grain, noise, add noise': '필름 입자, 노이즈, 노이즈 추가',
  'dark corners, darken edges': '어두운 모서리, 가장자리 어둡게',

  // widgets/export-sheet
  'This photo couldn’t be calculated': '사진을 계산하지 못했습니다',
  'A layer couldn’t be drawn and won’t be in the file':
    '그리지 못한 레이어 1개는 파일에서 빠집니다',
  '{count} layers couldn’t be drawn and won’t be in the file':
    '그리지 못한 레이어 {count}개는 파일에서 빠집니다',
  '{layer} of {photo}': '{photo}의 {layer}',
  'For sharing and posting.': '공유하고 올리기에 좋습니다.',
  'Sharp edges, keeps transparency.': '가장자리가 선명하고 투명함을 지킵니다.',
  'Smaller files for the web.': '웹용으로 더 작은 파일입니다.',
  'One page, ready to print.': '인쇄할 수 있는 한 쪽입니다.',
  'Opens in Photoshop with every layer.':
    '모든 레이어째 Photoshop에서 열립니다.',
  Project: '프로젝트',
  'A .toollyst file: open it here later and keep editing.':
    '.toollyst 파일: 나중에 여기서 열어 이어서 편집합니다.',
  'About {size}': '약 {size}',
  Copy: '복사',
  'Save…': '저장…',
  Copied: '복사했습니다',
  'Couldn’t copy the photo': '사진을 복사하지 못했습니다',
  'Save it instead.': '대신 저장하세요.',
  'Couldn’t export the photo': '사진을 내보내지 못했습니다',
  'Saved, not quite as asked': '저장했지만 요청과 조금 다릅니다',

  // widgets/beginner-stage
  'Recalculating…': '다시 계산하는 중…',
  '{done} of {total}': '{done}/{total}',

  // pages/beginner-editor
  Editor: '편집기',

  // shared/ui/more-menu
  More: '더 보기',
  'Align on the photo': '사진에 정렬',

  // features/crop-tool
  'Rotate left 90°': '왼쪽으로 90° 회전',
  Flip: '뒤집기',

  // Said elsewhere before too.
  Middle: '중간',
  Export: '내보내기',
  Show: '표시',
  Looks: '스타일',
  Story: '스토리',

  // Settings › Keys: the editor's keys.
  'Hand while held': '누르는 동안 손',
  'Move by 1 px (⇧ 10 px)': '1 px 옮기기(⇧ 10 px)',
  'Select the layer above': '위 레이어 선택',
  'Select the layer below': '아래 레이어 선택',
  Before: '이전',
  After: '이후',

  // features/image-size
  'Image size': '이미지 크기',
  'The size of the photo in pixels, and how it prints.':
    '사진의 픽셀 크기와 인쇄했을 때의 선명함입니다.',
  'Working out the photo’s size…': '사진의 크기를 재는 중…',
  'Keep the ratio': '비율 유지',
  'Original size': '원래 크기',
  '{times}×': '{times}배',
  Enlarging: '키우는 방법',
  'About enlarging': '키우는 방법 도움말',
  'AI detail draws in what a small photo lost, on this device. It can bend letters and lines, so standard is better for text, logos and drawings.':
    'AI로 세부 살리기는 작은 사진이 잃은 세부를 이 기기에서 그려 넣습니다. 글자와 선은 휠 수 있어 글자, 로고, 그림은 보통이 낫습니다.',
  'Standard {{enlarging}}': '보통',
  'AI detail': 'AI로 세부 살리기',
  'The bottom is a blank canvas, with no detail to bring back. Photos and text on it are drawn again at the new size.':
    '바탕이 빈 캔버스라 살릴 세부가 없습니다. 얹은 사진과 글자는 키운 크기로 다시 그려집니다.',
  'AI would need a picture larger than this device can edit on the way, so this is made the standard way.':
    'AI로 키우는 도중의 크기가 이 기기의 한계를 넘어 보통으로 키웁니다.',
  'At 4× the picture would be larger than this device can edit, so AI makes it 2× and the rest is standard.':
    '4배는 이 기기의 한계를 넘어 AI로 2배까지 키우고 나머지는 보통으로 키웁니다.',
  'AI makes it 4×, and the rest is standard.':
    'AI로 4배까지 키우고 나머지는 보통으로 키웁니다.',
  'The first time, its model downloads to this device: {size}.':
    '처음 한 번 이 기기에 모델을 받습니다: {size}.',
  'About printing': '인쇄 도움말',
  'dpi is how many pixels print in an inch: 300 is sharp in the hand, and less will do for what is seen from further away.':
    'dpi는 1인치에 찍히는 픽셀 수입니다. 손에 들고 보는 사진은 300이면 선명하고, 멀리서 보는 것은 더 낮아도 됩니다.',
  Paper: '종이',
  'None {{paper}}': '고르지 않음',
  'US Tabloid': 'US 타블로이드',
  'Paper width': '종이 너비',
  'Paper height': '종이 높이',
  'Good {{print}}': '좋음',
  'Fine {{print}}': '괜찮음',
  'Low {{print}}': '낮음',
  Good: '좋음',
  Fine: '괜찮음',
  '{dpi} dpi · {verdict}': '{dpi} dpi · {verdict}',
  '{times}× larger: {dpi} dpi': '{times}배로 키우면 {dpi} dpi',
  '{times}× larger is more than this device can edit. Printed to fill the paper: what goes past its edges is cut.':
    '{times}배는 이 기기의 한계를 넘습니다. 종이를 채워 인쇄하고, 넘치는 쪽은 잘립니다.',
  'Printed to fill the paper: what goes past its edges is cut.':
    '종이를 채워 인쇄하고, 넘치는 쪽은 잘립니다.',
  '{from} becomes {to}': '{from} → {to}',
  Apply: '적용',
  'Type a size of at least 1 pixel.': '1픽셀 이상의 크기를 넣으세요.',
  'This is larger than this device can edit. Make it smaller.':
    '이 기기의 한계보다 큽니다. 더 작게 정하세요.',
  'The photo isn’t this size yet': '아직 이 크기로 만들지 못했습니다',
  'The photo couldn’t be made this size': '이 크기로 만들지 못했습니다',

  // features/add-items: the product photo frame
  'Product photo frame': '상품 사진 틀',
  'whitespace, empty edges, clear edges, borders':
    '여백, 빈 가장자리, 투명한 가장자리, 테두리 자르기',
  'seam carving, narrower, wider, squeeze':
    '내용 인식 비율, 좁게, 넓게, 줄이기, 늘이기',
  'size, resize, upscale, enlarge, print, dpi, resolution':
    '크기, 업스케일, 확대, 키우기, 줄이기, 인쇄, 해상도, 픽셀',
  'center subject, product, marketplace, square, margin':
    '상품, 제품, 쇼핑몰, 정사각형, 여백, 가운데',
  'color a black and white photo, restore colors, old photo':
    '흑백 사진, 색 되살리기, 컬러 복원, 오래된 사진',

  // features/brush-tool
  'This layer is locked': '잠긴 레이어입니다',
  'This layer is hidden': '숨긴 레이어입니다',
  'Unlock it to paint on it.': '칠하려면 잠금을 푸세요.',
  'Show it to paint on it.': '칠하려면 레이어를 표시하세요.',
  'Brush color': '브러시 색',

  // the column: what is selected, its tools and values
  Properties: '속성',
  'Width of the properties': '속성의 폭',
  'Height of the layers': '레이어 칸의 높이',
  'Show the properties': '속성 보기',
  'Hide the properties': '속성 숨기기',
  '{count} selected': '{count}개 고름',
  'Photo tools': '사진 도구',
  'Light and color': '빛과 색',
  // features/lut-browser, features/profile-browser, shared/ui/lut-editor
  LUT: 'LUT',
  Profiles: '프로필',
  Starred: '즐겨찾기',
  'Last used': '최근에 쓴 것',
  'Added one by one': '따로 넣은 LUT',
  'No LUT': 'LUT 없음',
  'File not found': '파일 없음',
  'Reading…': '읽는 중…',
  'Find its file': '파일 찾기',
  'Take off the list': '목록에서 빼기',
  'Take all of these off the list': '이 묶음을 목록에서 빼기',
  'Find a LUT by its name or folder': '이름이나 폴더로 LUT 찾기',
  'Add files': '파일 넣기',
  'Add folder': '폴더 넣기',
  'Couldn’t read the LUTs kept on this device.':
    '이 기기에 둔 LUT를 읽지 못했습니다.',
  'Add .cube files, or a folder with them. They stay where they are, and each shows here on your photo.':
    '.cube 파일이나 폴더를 넣으세요. 파일은 있던 자리에 그대로 있고, 하나하나가 내 사진에 걸려 여기에 보입니다.',
  'The file of {name} isn’t where it was': '{name} 파일이 있던 자리에 없습니다',
  'Find it, or if its whole folder was moved, add that folder again.':
    '파일을 찾거나, 폴더째 옮겼으면 그 폴더를 다시 넣으세요.',
  'Pick another LUT': '다른 LUT 고르기',
  'Take the LUT off': 'LUT 빼기',
  'There is no photo under the layers, so a LUT goes on top of them all.':
    '바탕에 사진이 없어 맨 위에 얹습니다.',
  'Put a LUT on top': '맨 위에 얹기',
  'Pick a LUT': 'LUT 고르기',
  'It shows once pressed: {layer} over it has to be worked out again.':
    '누르면 보입니다. 위의 {layer} 레이어를 다시 계산해야 합니다.',

  // features/match-part
  Whole: '전체',
  'Take the colors of': '색을 가져올 사진',
  'The reference photo can’t be found. Pick it again, or another.':
    '기준 사진을 찾을 수 없습니다. 다시 고르거나 다른 사진을 고르세요.',
  'Take them from the whole reference': '기준 사진 전체에서 가져오기',
  'It takes the colors inside the frame on the reference.':
    '기준 사진의 틀 안에 있는 색을 가져옵니다.',
  'Measure the whole of this photo': '이 사진 전체에서 재기',
  'The frame on this photo is where its own colors are measured.':
    '이 사진 위의 틀은 이 사진의 색을 재는 곳입니다.',

  // features/develop: the photo's own values
  'Light {{group}}': '빛',
  'Profile amount': '프로필 양',
  'Auto white balance': '자동 화이트 밸런스',
  'Vignette details': '비네팅 자세히',
  'Grain details': '그레인 자세히',
  'Grain roughness': '그레인 거칠기',
  Sharpness: '선명도',
  Sharpening: '선명도 양',
  'Sharpening details': '선명도 자세히',
  'Noise details': '노이즈 자세히',
  'AI noise reduction strength': 'AI 노이즈 제거 세기',
  'View at 100%': '100%로 보기',
  'A little soft while you drag, sharp when you let go: {layer} is over it.':
    '끄는 동안 조금 흐리고, 놓으면 또렷해집니다: 위에 {layer} 레이어가 있습니다.',
  'A little soft while you drag, sharp when you let go: {layer} has a mask.':
    '끄는 동안 조금 흐리고, 놓으면 또렷해집니다: {layer} 레이어에 마스크가 있습니다.',
  'A little soft while you drag, sharp when you let go: {layer} is on with {value}.':
    '끄는 동안 조금 흐리고, 놓으면 또렷해집니다: {layer}의 {value} 값이 있습니다.',
  'Show the edges': '가장자리 보기',
  'It needs a model on this device: {size}, once.':
    '이 기기에 모델이 있어야 합니다. {size}이고 한 번만 받습니다.',
  'Set the exposure and white balance first, and you won’t wait again.':
    '노출과 색온도를 먼저 맞추면 다시 기다리지 않습니다.',
  'It looks at the whole photo, what is cropped off too, so it takes as long as without the crop.':
    '잘라 낸 바깥까지 사진 전체를 보므로 자르지 않은 사진만큼 걸립니다.',
  'AI noise reduction is over other changes here, so it runs again when the lens changes. Reset Noise and turn it on again to wait only once.':
    '이 사진의 AI 노이즈 제거는 다른 변경 위에 있어 렌즈를 바꾸면 다시 돕니다. 노이즈를 초기화하고 다시 켜면 한 번만 기다립니다.',
  'There is no photo under the layers to take noise out of.':
    '레이어 아래에 노이즈를 뺄 사진이 없습니다.',
  'This device has no GPU the model can use, so it takes long: over an hour for a large photo.':
    '이 기기에는 모델이 쓸 GPU가 없어 오래 걸립니다. 큰 사진은 한 시간이 넘습니다.',
  'How far it is': '진행',
  'under a minute left': '1분 안에 끝남',
  'about {count} min left': '약 {count}분 남음',
  'about {count} h left': '약 {count}시간 남음',
  'Vignette style': '비네팅 스타일',
  'Vignette size': '비네팅 크기',
  'Vignette softness': '비네팅 부드러움',
  'Vignette roundness': '비네팅 둥글기',
  'Vignette highlights': '비네팅 하이라이트',
  '{name} in {layer}': '{layer}의 {name}',
  'Hidden or locked: {layers}. The values stay as they are.':
    '숨기거나 잠근 레이어: {layers}. 값은 그대로입니다.',
  'Turn back on': '다시 켜기',
  'Reading the camera’s data…': '카메라 데이터 읽는 중…',
  'Exposure, temperature and tint wait for it.':
    '노출, 색온도, 틴트는 그때까지 움직일 수 없습니다.',
  Histogram: '히스토그램',
  'Lost shadows': '잘린 섀도',
  'Lost highlights': '잘린 하이라이트',
  '{name}: {percent}%': '{name}: {percent}%',
  // shared/ui: levels, curves
  'Auto levels': '자동 레벨',
  'Reset input levels': '입력 레벨 처음으로',
  'Reset output levels': '출력 레벨 처음으로',
  'What the curve shows': '커브에 보일 것',
  Ranges: '구간',
  'Curve of the ranges': '구간 커브',
  'Curve highlights': '커브 하이라이트',
  'Curve lights': '커브 밝은 톤',
  'Curve darks': '커브 어두운 톤',
  'Curve shadows': '커브 섀도',
  'Reset the ranges': '구간 처음으로',
  'Reset where the ranges part': '구간 경계 처음으로',
  // features/curve-pick-tool
  'Pick a tone on the photo': '사진에서 톤 찍기',
  'There is no photo under what you see': '보이는 것 밑에 사진이 없습니다',
  'This curve is on the empty canvas. Select what is on it and add Curves over it.':
    '이 커브는 빈 캔버스에 걸려 있습니다. 위에 얹은 것을 고르고 그 위에 커브를 추가하세요.',
  // color: the mixer, black & white, picked colors, grading
  'The color there couldn’t be read': '그곳의 색을 읽지 못했습니다',
  'Black & white mixer': '흑백 혼합',
  'Drag a color on the photo': '사진에서 색 끌기',
  'What dragging on the photo changes': '사진에서 끌면 바뀌는 것',
  'Color of the mixer': '혼합할 색',
  '{name}, changed': '{name}, 바뀜',
  'Show where it reaches': '걸리는 곳 보기',
  'There is hardly any color there': '색이 거의 없는 곳입니다',
  'Press on a color of the photo.': '사진에서 색이 있는 곳을 누르세요.',
  'The profile is black and white, so there is no color.':
    '프로필이 흑백이라 색이 없습니다.',
  'Pick another profile, on the line of Light.':
    '빛의 이름 줄에서 다른 프로필을 고르세요.',
  'Use the Standard profile': '표준 프로필로 바꾸기',
  'The photo is in black and white: there is no color to change here.':
    '사진이 흑백이라 여기서 바꿀 색이 없습니다.',
  'The photo’s color is of the empty canvas. Select what is on it and add Color mixer over it.':
    '사진의 색은 빈 캔버스에 걸려 있습니다. 위에 얹은 것을 고르고 그 위에 색 혼합을 추가하세요.',
  'The photo’s color is of the empty canvas. Select what is on it and add Point color over it.':
    '사진의 색은 빈 캔버스에 걸려 있습니다. 위에 얹은 것을 고르고 그 위에 포인트 색상을 추가하세요.',
  'Pick a color on the photo': '사진에서 색 찍기',
  'Pick another color on the photo': '사진에서 색 더 찍기',
  'Pick this color again on the photo': '사진에서 이 색 다시 찍기',
  'Picked colors': '찍은 색',
  'Picked color {number}': '찍은 색 {number}',
  'Picked color {number}, off': '찍은 색 {number}, 꺼짐',
  'Hide this color': '이 색 끄기',
  'Show this color': '이 색 켜기',
  'Remove this color': '이 색 지우기',
  'What is graded': '색을 줄 곳',
  'Color wheel': '색상환',
  'Midtones color': '중간 톤 색',
  'Global color': '전체 색',
  'Hue {hue}°, saturation {saturation}': '색상 {hue}°, 채도 {saturation}',
  'These two don’t change Global.': '전체 색에는 듣지 않습니다',
  // features/white-balance-tool
  'Pick what should be gray': '회색이어야 할 곳 고르기',
  'Nothing here': '비어 있음',
  'What is on it': '안에 든 것',
  'Paint on it': '여기에 칠하기',
  'Open photos': '열린 사진',
  'Open photos, {at}': '열린 사진, {at}',
  'Hide the open photos': '열린 사진 숨기기',
  'Close {name}': '{name} 닫기',
  '{count} open photos': '열린 사진 {count}장',
  'All features': '모든 기능',
  Values: '값',
  Features: '기능',
  'Match the other photo’s exposure': '다른 사진의 노출 맞추기',
  'Match exposure on {count} photos': '다른 사진 {count}장의 노출 맞추기',
  'Back {{panel}}': '뒤로',

  // features/area-tools: the edge of what is selected
  'Refine selection': '선택 다듬기',
  Refine: '다듬기',
  'Soften edge': '가장자리 부드럽게',
  'Move edge': '가장자리 옮기기',
  'Even out': '매끄럽게',
  'Clear specks': '얼룩',
  'Its line': '경계',
  'The rest covered': '겹쳐',
  'The mask': '흑백',
  'On white': '흰 바탕',
  'On black': '검은 바탕',
  'View of the edge': '가장자리 보기',
  'View: {name}': '보기: {name}',
  'Next view of the edge': '다음 가장자리 보기',
  'Before refining, while held': '누르는 동안 다듬기 전',
  'Edge before, while held': '누르는 동안 전의 가장자리',
  'What the brush does': '붓이 하는 일',
  'Quick selection': '빠른 선택',
  'Spread to edges': '가장자리까지 번짐',
  'How the brush selects': '붓이 고르는 방법',
  'Rub over a thing: all of it is taken, up to its edges. Rub on for what is missing, and hold ⌥ to take away.':
    '물건 위를 문지르면 가장자리까지 통째로 골라집니다. 빠진 곳은 더 문지르고, ⌥를 누르면 뺍니다.',
  'A smaller brush sees smaller things. Off, only what you paint is selected.':
    '붓이 작을수록 작은 것을 봅니다. 끄면 칠한 곳만 골라집니다.',
  'When you drag': '끌면',
  'Box {{object}}': '상자',
  'Paint {{object}}': '칠하기',
  'Find the edge again': '다시 찾기',
  'Put the first edge back': '되돌리기',
  'Finding the edge under strokes: {found} of {count}':
    '칠한 자리에서 가장자리 찾는 중: {count}개 중 {found}개',
  'Refining by itself': '자동으로 다듬기',
  'Looks as far round the edge as it can be off, by how it was selected, and clears specks. Rub along the edge for what it missed, and where the inside shows through, rub with Put the first edge back.':
    '고른 방법에 따라 가장자리가 어긋날 수 있는 만큼 둘레를 보고, 얼룩을 지웁니다. 더 살리려면 가장자리를 따라 문지르고, 안쪽까지 비치면 그 자리를 되돌리기로 문지르세요.',
  'Clear refining': '다듬은 것 지우기',
  'Color fringe': '색 번짐',
  'A selection has no colors, so this goes in where it is sent.':
    '선택에는 색이 없어 내놓을 때 들어갑니다.',
  'It shows on white and on black.': '흰·검은 바탕에서 보입니다.',
  Use: '할 일',
  'Use the selection': '선택으로 할 일',
  'Where it goes': '내놓는 곳',
  'As mask': '마스크로',
  'As new layer': '새 레이어로',
  'Fringe only': '번짐만 빼기',
  'Select a layer to make this its mask.': '마스크로 내려면 레이어를 고르세요.',
  'Paint on the photo': '사진에 칠하기',
  'Select something first. {{area}}': '먼저 고르세요',
  'Draw it': '그려서 고르기',
  'Its edge as refined leaves nothing selected. Change a value back, or undo.':
    '다듬은 가장자리로는 고른 곳이 남지 않습니다. 값을 되돌리거나 실행을 취소하세요.',
  'Keep its shape': '비율 유지',
  'From the left': '왼쪽에서',
  'From the top': '위에서',
  // The perspective crop, and the shapes a photo is cropped to.
  '{ratio}, worked out from the lens it was taken with.':
    '{ratio}. 찍은 렌즈로 셈한 비율입니다.',
  '{ratio}, worked out from the corners.':
    '{ratio}. 네 모서리로 셈한 비율입니다.',
  'About {ratio}. This is a guess: the photo doesn’t say its lens. Pick the paper if you know it.':
    '약 {ratio}. 사진에 렌즈 정보가 없어 어림한 값입니다. 종이를 안다면 고르세요.',
  'How the perspective crop works': '원근 자르기 사용법',
  'Put the corners on a page, a sign or a painting seen from the side. It comes out as seen face on.':
    '비스듬히 찍은 종이, 간판, 그림의 네 모서리에 맞추세요. 정면에서 본 모양으로 펴집니다.',
  'Right edge': '오른쪽 가장자리',
  'Left edge': '왼쪽 가장자리',
  'The edges would cross. Keep the corners in their order.':
    '가장자리가 엇갈립니다. 네 모서리의 차례를 지키세요.',
  'The corners would be in one line. Keep them apart.':
    '모서리가 한 줄에 모입니다. 서로 떨어뜨리세요.',
  '{name}. Arrow keys move it.': '{name}. 방향키로 옮깁니다.',
  'Width of the shape': '비율의 가로',
  'Height of the shape': '비율의 세로',
  'Turn the shape on its side': '가로·세로 바꾸기',
  // The crop's tool: leveling, more shapes, what to compose by.
  'Start over {{crop}}': '처음으로',
  'Auto level': '자동 수평',
  'Draw a line that should be level': '수평이나 수직이 될 선 긋기',
  'No clear horizon was found': '뚜렷한 수평선을 찾지 못했습니다',
  'The photo is as it was. Draw a line along something level instead.':
    '사진은 그대로입니다. 수평이어야 할 것을 따라 선을 그으세요.',
  'The photo is level already': '이미 수평입니다',
  'More shapes and guides': '다른 비율과 안내선',
  'More shapes': '다른 비율',
  'Empty corners': '빈 모서리',
  'Cut off': '잘라 내기',
  Keep: '넓히기',
  'Fill in': '채우기',
  'Composition guide': '구도 안내선',
  'Next guide, or mask cover': '다음 안내선, 마스크 덮개',
  'Turn guide, or cover color': '안내선 방향, 덮개의 색',
  'Turn the guide': '안내선 방향 바꾸기',
  '{name}, press again to turn it': '{name}, 다시 누르면 방향이 바뀝니다',
  'No guide': '안내선 없음',
  Thirds: '삼등분',
  Diagonals: '대각선',
  Triangles: '삼각형',
  'Golden ratio': '황금 비율',
  'Golden spiral': '황금 나선',
  // The photo's lens and its perspective, and the lines drawn for them.
  'Lens details': '렌즈 자세히',
  'Perspective details': '원근 자세히',
  'Choose the lens': '렌즈 고르기',
  'Name of the lens': '렌즈 이름',
  'Maker, focal length…': '제조사, 초점 거리…',
  Lenses: '렌즈 목록',
  'Looking for lenses…': '렌즈를 찾는 중…',
  'No lens has that name.': '그런 이름의 렌즈가 없습니다.',
  'Type a part of its name.': '이름의 일부를 입력하세요.',
  'The lenses of phones are seldom listed.':
    '스마트폰의 렌즈는 거의 들어 있지 않습니다.',
  'Lens data: {source}, {license}': '렌즈 데이터: {source}, {license}',
  'Change…': '바꾸기…',
  'The camera may have straightened this photo already.':
    '카메라가 이미 폈을 수 있습니다.',
  'Straightens the photo as far as leaves enough of it':
    '사진을 너무 잃지 않는 데까지 반듯하게 펴기',
  'Turns the photo so its horizon is level': '수평선이 수평이 되게 돌리기',
  'Stands the photo’s walls upright': '사진 속 벽을 수직으로 세우기',
  'Stands its walls up and lays the one you face level, all the way':
    '벽을 세우고 마주 본 벽의 가로까지 끝까지 맞추기',
  'Turn off': '끄기',
  'The photo is straightened.': '사진을 반듯하게 폈습니다.',
  'Straightened the way it was before, which no slider shows. Press a button above for sliders you can move.':
    '예전 방식으로 맞춘 것이라 슬라이더에 보이지 않습니다. 위의 단추를 누르면 움직일 수 있는 값으로 바뀝니다.',
  'Draw lines': '선 긋기',
  'Draw up to four lines along walls or the horizon. They come out upright or level.':
    '벽이나 수평선을 따라 선을 네 개까지 그으세요. 수직이나 수평으로 펴집니다.',
  'Line {number}': '선 {number}',
  'Perspective lines': '원근 선',
  'Wide angle lines': '광각 보정 선',
  'Draw along what the lens bent, on the picture it took: a horizon, a wall.':
    '렌즈가 휜 수평선이나 벽을 따라, 찍힌 그림 위에 그으세요.',
  'What a line becomes': '선이 될 모양',
  'Straight line': '곧은 선',
  'Level line': '수평 선',
  'Upright line': '수직 선',
  'Four lines at most': '선은 네 개까지',
  'Move one of them, or take one away first.': '하나를 옮기거나 먼저 지우세요.',
  'Add a line': '선 추가',
  Lines: '선',
  '{name}, its start. Arrow keys move it, Delete removes the line.':
    '{name}, 시작점. 방향키로 옮기고 Delete로 선을 지웁니다.',
  '{name}, its end. Arrow keys move it, Delete removes the line.':
    '{name}, 끝점. 방향키로 옮기고 Delete로 선을 지웁니다.',

  // features/blur
  Focus: '초점',
  Movement: '움직임',
  'Even {{blur}}': '고르게',
  'Smooth, edges kept': '매끈하게',
  'Zoom {{blur}}': '확대',
  'Path {{blur}}': '패스',
  'Pick focus': '초점 찍기',
  'Paint focus': '초점 칠하기',
  'Place pins': '핀 놓기',
  'Fit the subject': '피사체에 맞추기',
  'Show depth': '깊이 보기',
  'In focus': '또렷한 범위',
  'What is in focus': '또렷한 범위',
  'Nearest in focus': '또렷한 가까운 끝',
  'Farthest in focus': '또렷한 먼 끝',
  Widen: '넓히기',
  'What Widen does': '넓히기 설명',
  'A press on the photo then keeps what was in focus and adds what is there. Holding ⇧ does it once.':
    '켜고 사진을 누르면 또렷하던 것은 그대로 두고 누른 곳까지 또렷해집니다. ⇧를 누른 채 누르면 한 번만 그렇게 됩니다.',
  'Pin blur': '핀의 흐림',
  'Remove pin {number}': '핀 {number} 지우기',
  'Make it round': '둥글게',
  'Make it a corner': '모서리로',
  'Remove point': '점 지우기',
  'Press what should be in focus, or drag a box round it.':
    '또렷해야 할 곳을 누르거나 둘레에 상자를 그리세요.',
  'Press where the photo stays sharp to put a pin there.':
    '또렷하게 남을 곳을 눌러 핀을 놓으세요.',
  'Drag along the way something moves to draw a line.':
    '움직이는 쪽을 따라 끌어 선을 그으세요.',
  'Press where the line ends.': '선이 끝나는 곳을 누르세요.',
  'Arrow keys move the cross, Enter presses there.':
    '방향키로 십자를 옮기고 Enter로 누릅니다.',
  'Sharp or blurry brush': '또렷하게·흐리게 브러시',
  'Paint what should be sharp, or blurry. ⌥ paints the other way.':
    '또렷하거나 흐려야 할 곳을 칠하세요. ⌥를 누르면 반대로 칠합니다.',
  'What it paints': '칠할 것',
  'Sharp {{blur}}': '또렷하게',
  Blurry: '흐리게',
  'What painting it does': '초점 칠하기 설명',
  'Where the depth is wrong, paint what should be sharp or blurry. It stays as the focus changes. ⌥ paints the other way.':
    '깊이가 틀린 곳을 또렷하거나 흐리게 칠합니다. 초점을 바꿔도 칠한 곳은 남습니다. ⌥를 누르면 반대로 칠합니다.',
  'Clear what is painted': '칠한 것 지우기',
  // What is done with a selection, and on what.
  'Do with the selection': '선택으로 할 일',
  'Adjust only here': '이 부분만 보정',
  'More {{short}}': '더',
  'Makes it the mask of ‘{name}’': '‘{name}’의 마스크로 만듭니다',
  'What it works on:': '대상:',
  'What it works on': '대상',
  'Drawing what is selected…': '고른 곳을 그리는 중…',
  'Select a layer to erase from it': '지우려면 레이어를 고르세요',
  'Photo · what is erased is filled by the model': '사진 · 지우면 모델로 채움',
  'Photo · what is erased is filled from around': '사진 · 지우면 둘레로 채움',
  'To erase, select a layer; adjusting: ‘{over}’ and below':
    '지우려면 레이어를 고르세요, 보정은 ‘{over}’부터 아래',
  'Adjusting: ‘{over}’ and below': '보정은 ‘{over}’부터 아래',
  'Erasing, background: photo; adjusting: ‘{over}’ and below':
    '지우기·배경은 사진, 보정은 ‘{over}’부터 아래',
  'Erasing: photo; adjusting: ‘{over}’ and below':
    '지우기는 사진, 보정은 ‘{over}’부터 아래',
  'Erasing, adjusting: ‘{over}’ and below; background: photo':
    '지우기·보정은 ‘{over}’부터 아래, 배경은 사진',
  'Erasing, adjusting: ‘{over}’ and below': '지우기·보정은 ‘{over}’부터 아래',
  '‘{name}’ · erasing hides, adjusting reaches below':
    '‘{name}’ · 지우면 가려짐, 보정은 그 아래까지',
  '‘{name}’, adjusting reaches below': '‘{name}’, 보정은 그 아래까지',
  '‘{name}’ · erasing hides, adjusting: ‘{over}’ and below':
    '‘{name}’ · 지우면 가려짐, 보정은 ‘{over}’부터 아래',
  '‘{name}’, adjusting: ‘{over}’ and below':
    '‘{name}’, 보정은 ‘{over}’부터 아래',
  'Erasing: ‘{name}’; adjusting, background: photo':
    '지우기는 ‘{name}’, 보정·배경은 사진',
  'Erasing: ‘{name}’; the rest: photo': '지우기는 ‘{name}’, 나머지는 사진',
  'Erasing: ‘{name}’; adjusting reaches below; background: photo':
    '지우기는 ‘{name}’, 보정은 그 아래까지, 배경은 사진',
  'Erasing: ‘{name}’; adjusting reaches below':
    '지우기는 ‘{name}’, 보정은 그 아래까지',
  'Erasing: ‘{name}’; adjusting: ‘{over}’ and below; background: photo':
    '지우기는 ‘{name}’, 보정은 ‘{over}’부터 아래, 배경은 사진',
  'Erasing: ‘{name}’; adjusting: ‘{over}’ and below':
    '지우기는 ‘{name}’, 보정은 ‘{over}’부터 아래',
  'By where the selection is': '고른 자리에 따라 정합니다',
  'Erasing and adjusting change the photo alone, under all that is laid on it.':
    '지우기와 보정이 사진만 바꿉니다. 얹은 것은 그대로입니다.',
  'Erasing and Remove background: this layer alone. Adjusting: it and what is under it.':
    '지우기·배경 지우기는 이 레이어만, 보정은 이 레이어와 그 아래를 바꿉니다.',
  'What fills what is erased of the photo': '사진에서 지운 자리를 채우는 것',
  'Move or copy': '옮기기·베끼기',
  'Moves it in the photo, and fills where it was from around it.':
    '사진 안에서 옮기고, 있던 자리는 둘레로 메웁니다.',
  'Cover {{patch}}': '덮기',
  Move: '옮기기',
  'Copy {{patch}}': '베끼기',
  'Where it was is filled from the rest of it. Move less, or copy it.':
    '있던 자리는 나머지로 메웁니다. 더 적게 옮기거나 베끼세요.',
  'Fill past the edge': '가장자리 너머 채우기',
  'What is moved': '옮기는 것',
  'Drag it again, or size and turn it by its box.':
    '다시 끌거나, 상자로 크기와 각도를 바꾸세요.',
  'Drag it to where it should be.': '있어야 할 곳으로 끄세요.',
  'Go round what should be moved, or select it first.':
    '옮길 것을 두르거나 먼저 고르세요.',
  'What you go round, or selected, goes where you drag it, and where it was is filled from around it; a copy leaves it there too.':
    '두르거나 고른 것이 끈 곳으로 가고, 있던 자리는 둘레로 메웁니다. 베끼면 있던 것도 남습니다.',
  'From around': '둘레로',
  'Fill from around': '둘레로 채우기',
  'Filled what is selected.': '고른 곳을 채웠습니다.',
  'Fills the photo, under all that is laid on it.':
    '얹은 것 아래에서 사진을 채웁니다.',
  'Fills the picture that shows, ‘{name}’ with it.':
    '‘{name}’까지 보이는 그림을 채웁니다.',
  'On a new layer, over all there is.': '맨 위의 새 레이어에 넣습니다.',
  'Reach past the edge': '여유',
  'As wide as each brush': '붓에 맞춤',
  'Width {{stroke}}': '굵기',
  'Where the line goes': '선의 자리',
  'Drew a line along the selection’s edge.':
    '선택 가장자리를 따라 선을 그렸습니다.',
  'Cropped to what is selected.': '고른 곳에 맞춰 잘랐습니다.',
  'What was selected is erased, and filled from around it.':
    '고른 것을 지우고 채웠습니다.',
  'What was selected of the layer is hidden.':
    '레이어에서 고른 부분을 가렸습니다.',
  'All but what is selected is hidden.': '고른 것만 남겼습니다.',
  'Added a layer that changes only what is selected.':
    '고른 곳만 바꾸는 레이어를 더했습니다.',
  'Only the selection': '고른 곳에만',
  'The whole photo': '사진 전체에',
  'Whole photo': '사진 전체',
  'What is added changes': '더한 것이 바꾸는 곳',
  '‘{name}’ and what is under it': '‘{name}’부터 아래',
  // The mask tool (S-24).
  'Show {{mask}}': '보이기',
  'Hide {{mask}}': '가리기',
  'Add {{mask}}': '더하기',
  'Subtract {{mask}}': '빼기',
  'Intersect {{mask}}': '겹치기',
  'Strength {{brush}}': '세기',
  'Strength {{cover}}': '진하기',
  '{key} swaps them.': '{key}로 둘을 바꿉니다.',
  'Brush: softness, strength': '브러시: 부드러움, 세기',
  'Radial gradient': '방사형 그라데이션',
  'Refined edge': '다듬기',
  'Shape of {name}': '{name}의 모양',
  'Shape of a layer': '레이어의 모양',
  'Selected part': '고른 부분',
  'All but {name}': '{name} 빼고 모두',
  'This has no mask to paint on': '마스크를 가질 수 없는 레이어입니다',
  'How it is combined': '합치는 방식',
  'How {name} is combined': '{name} 합치는 방식',
  'Turn {name} on': '{name} 켜기',
  'Turn {name} off': '{name} 끄기',
  'Take {name} out': '{name} 지우기',
  'Parts of the mask': '마스크의 부분',
  'There is no mask yet. Paint on the photo, or add a part.':
    '아직 마스크가 없습니다. 사진 위를 칠하거나 부분을 더하세요.',
  'What it is looked for in': '찾는 곳',
  'In this picture': '이 그림에서',
  'In the photo under it': '아래 사진에서',
  'Add a part': '부분 더하기',
  'Current selection': '지금 선택',
  'Refine this edge again': '이 가장자리 다시 다듬기',
  'What it is found by': '찾는 값',
  'Find it again in the photo as it is now': '지금 사진에서 다시 찾기',
  'Color of the cover: {name}': '덮개 색: {name}',
  'Color of the cover': '덮개 색',
  'All of the mask': '마스크 전체',
  Cover: '덮개',
  'The mask alone': '마스크만 보기',
  'To selection': '선택으로',
  'Turn the mask on': '마스크 켜기',
  'Turn the mask off': '마스크 끄기',
  'Remove the mask': '마스크 지우기',
  'This layer shows by how light another one is. Turn that off to give it a mask of its own.':
    '이 레이어는 다른 레이어의 밝기로 보입니다. 그것을 끄면 마스크를 둘 수 있습니다.',
  'Parts and values': '부분과 값',
  'Part of the mask': '마스크의 부분',
  'Add to the mask': '마스크에 더하기',
  'Take from the mask': '마스크에서 빼기',
  'Touch up what was cut out': '누끼 손보기',
  'Add a mask': '마스크 추가',
  'Mask of {name}': '{name}의 마스크',
  'Mask of {name}, off': '{name}의 마스크, 꺼짐',
  // A layer for the one under it only (S-24).
  'Only on “{name}”': '‘{name}’에만',
  'Only inside “{name}”': '‘{name}’ 모양 안에만',
  'What it goes by': '따르는 것',
  'By its shape': '모양으로',
  'By its brightness': '밝기로',
  'The layer under it is a correction, not a thing.':
    '바로 아래 레이어가 보정입니다.',
  'The layer under it holds several things.':
    '바로 아래 레이어에 여러 개가 있습니다.',
  'The layer under it passes through to what is under that.':
    '바로 아래 레이어가 그 아래까지 통과합니다.',
  'The layer under it is bent or placed as one picture.':
    '바로 아래 레이어가 한 장으로 휘거나 놓여 있습니다.',
  'The layer is locked.': '레이어가 잠겨 있습니다.',
  'It has a mask of its own. Remove that to go by brightness.':
    '자기 마스크가 있습니다. 지우면 밝기로 바꿀 수 있습니다.',
  // The retouching tools (S-30).
  'Retouching tools': '리터치 도구',
  Heal: '복구',
  'Dodge and burn': '닷지·번',
  'Take back': '되살리기',
  'Photo · under its adjustments': '사진 · 보정 아래',
  'Only that picture': '그 그림에만',
  'Over “{name}”': '‘{name}’ 위에',
  'Over that layer': '그 레이어 위에',
  'Over all that shows': '보이는 것 모두 위에',
  'The picture selected, or else the photo': '고른 그림, 없으면 사진',
  'Under all its adjustments: they can be changed after, and what is laid on it isn’t copied.':
    '모든 보정 아래입니다. 나중에 보정을 바꿔도 되고, 얹은 것은 베껴지지 않습니다.',
  'That picture alone: moved, it takes this with it.':
    '그 그림만 고칩니다. 그림을 옮기면 고친 것도 함께 갑니다.',
  'Reads the photo as it shows, with all that is on it. Change something under it, and it is drawn and filled again.':
    '얹은 것까지 보이는 그대로 읽습니다. 아래의 것을 바꾸면 다시 그리고 다시 채웁니다.',
  'The layer it would go on is locked.': '들어갈 레이어가 잠겨 있습니다.',
  'The layer it would go on is hidden.': '들어갈 레이어가 숨어 있습니다.',
  'A picture that is bent can’t be painted on yet.':
    '휜 그림에는 아직 칠할 수 없습니다.',
  'Only inside the selection': '선택 안에만',
  'Nothing is painted': '칠하지 않았습니다',
  'That is outside what is selected. Turn off “Only inside the selection” to paint there.':
    '선택 밖입니다. 거기에 칠하려면 ‘선택 안에만’을 끄세요.',
  'What is selected couldn’t be drawn. Try again.':
    '선택을 그리지 못했습니다. 다시 해 보세요.',
  'What is erased is filled from the rest of it. Erase less at once.':
    '지운 곳은 나머지에서 채웁니다. 한 번에 덜 지우세요.',
  'Nothing to take back there': '거기에는 되살릴 것이 없습니다',
  'This takes back what the same tool painted.':
    '같은 도구로 칠한 것만 되살립니다.',
  'Say where to copy from first': '가져올 곳을 먼저 정하세요',
  'Hold ⌥ and click there, or press “Set source” and then the place.':
    '⌥를 누른 채 그곳을 클릭하거나, ‘원본 정하기’를 누르고 그곳을 누르세요.',
  'Nothing round it fits': '둘레에 맞는 곳이 없습니다',
  'No place near it can be copied there. Erase fills it instead.':
    '가까이에 가져올 곳이 없습니다. 지우기로 채워 보세요.',
  'Put it by hand: drag its mark, or hold ⌥ and click before you paint.':
    '손으로 정하세요. 표시를 끌거나, 칠하기 전에 ⌥를 누른 채 클릭합니다.',
  'Copy from another place': '다른 곳에서 가져오기',
  'Set source': '원본 정하기',
  'Places to copy from': '원본 목록',
  'Source {n}': '원본 {n}',
  'Source {n}, on “{name}”': '원본 {n}, ‘{name}’의 것',
  'Remove this source': '이 원본 빼기',
  'Source size': '원본 크기',
  'Source angle': '원본 각도',
  'Flip the source': '원본 뒤집기',
  'What these change': '아래 값이 바꾸는 것',
  'Next strokes': '다음 획',
  'This stroke': '이 획',
  'Along a plane': '면을 따라',
  'Put the four corners on a wall or a floor. What is copied from farther along it comes in smaller.':
    '네 모서리를 벽이나 바닥에 맞추세요. 멀리 있는 것을 가까이, 가까이 있는 것을 멀리 가져오면 그만큼 커지고 작아집니다.',
  'movable corner': '옮길 수 있는 모서리',
  'Enter puts a cross on the photo and paints with it. The arrow keys move it.':
    'Enter를 누르면 사진에 십자가 놓이고, 다시 누르면 그 자리를 칠합니다. 방향키로 옮깁니다.',
  'By itself': '저절로',
  'What shows of where it copies from': '가져올 곳의 표시',
  'Goes along with the brush': '붓과 함께 움직이기',
  'Show it in the brush': '붓 안에 비쳐 보기',
  'Mark earlier strokes': '앞의 획 표시',
  'Stroke {n}': '획 {n}',
  Flow: '흐름',
  'Pen pressure': '펜 압력',
  'Less color': '색 빼기',
  'More color': '색 더하기',
  'Which tones': '어느 톤',
  'How it works': '쓰는 법',
  'What it copies is outside the picture now.':
    '원본이 지금 그림 밖에 있습니다.',
  'Something large is better erased.': '큰 것은 지우기가 낫습니다.',
  'Erase it instead': '지우기로 바꾸기',
  'Click a spot: it is covered from a place round it that fits, its color met.':
    '얼룩을 클릭하면 둘레에서 맞는 곳을 가져와 색을 맞춰 덮습니다.',
  'Drag the mark to copy from somewhere else, or press R for the next place.':
    '표시를 끌면 다른 곳에서 가져오고, R을 누르면 다음으로 맞는 곳에서 가져옵니다.',
  'Hold ⌥ and click where to copy from, then paint.':
    '⌥를 누른 채 가져올 곳을 클릭한 다음 칠하세요.',
  'What is painted is the same as there, its color too.':
    '그곳을 색까지 그대로 옮깁니다.',
  'Paint over the same place again and it builds up.':
    '같은 곳을 다시 칠하면 쌓입니다.',
  'Hold ⌥ for the opposite.': '⌥를 누른 동안은 반대로 합니다.',
  'Paint a wire from end to end: with its middle alone gone, it is drawn on.':
    '전선은 끝에서 끝까지 칠하세요. 가운데만 지우면 이어서 다시 그려집니다.',
  'A layer over the fill keeps what is painted under it: move the fill below it in the list.':
    '채운 레이어 위에 얹은 것이 있으면 그 아래에 칠해집니다. 목록에서 채운 레이어를 아래로 내리면 됩니다.',
  'Gather, then erase': '모아서 지우기',
  'Show spots': '얼룩 보기',
  'Show what is erased': '지운 자리',
  'Move or change it on the photo': '사진에서 옮기고 고치기',
  'What going round does': '두르면',
  'Drag inside it, or its mark, to take it from somewhere else.':
    '안이나 표시를 끌면 다른 곳에서 가져옵니다.',
  'Drag what you went round to where it looks right.':
    '두른 곳을 깨끗한 곳으로 끄세요.',
  'Go round what should be covered.': '덮을 곳을 두르세요.',
  'What you go round is covered with the picture from where you drag it, its light and color met.':
    '두른 곳을, 끌어 놓은 곳의 그림으로 덮고 둘레의 빛과 색에 맞춥니다.',
  '⇧ adds to what you went round, ⌥ takes away.':
    '⇧를 누르면 두른 곳에 더하고 ⌥를 누르면 뺍니다.',
  'Go round': '두르기',
  'It couldn’t be laid there.': '거기에는 놓을 수 없습니다.',
  Sensitivity: '민감도',
  New: '새로',

  // features/reshape-tools
  'Reshaping tools': '모양 바꾸는 도구',
  'Nothing is moved': '움직인 것이 없습니다',
  Push: '밀기',
  'Put back': '되돌리기',
  'Smooth out': '매끈하게',
  'Pinch {{liquify}}': '오므리기',
  Swell: '부풀리기',
  'Push aside': '옆으로 밀기',
  Freeze: '지키기',
  'What is frozen': '지키는 곳',
  'Swap frozen': '지키는 곳 뒤집기',
  'Thaw all': '모두 풀기',
  'Show what is frozen': '지키는 곳 보기',
  'Take all of it back': '모두 되돌리기',
  'Drag the photo with the brush. Hold ⌥ to put it back.':
    '붓으로 사진을 끌어 옮깁니다. ⌥를 누르고 있으면 되돌립니다.',
  'Freeze what should stay straight behind it, a door or a wall, and then push.':
    '문이나 벽처럼 곧아야 할 곳을 먼저 지키고 나서 미세요.',
  'Twirl, Pinch and Swell go on for as long as you press.':
    '돌리기, 오므리기, 부풀리기는 누르고 있는 동안 이어집니다.',
  'The layer it would go on is locked or hidden.':
    '올릴 레이어가 잠겨 있거나 숨겨져 있습니다.',
  'Nothing to straighten': '세울 것이 없습니다',
  'No side of a plane leans a little: one far off stays as it is.':
    '조금 기운 변이 없습니다. 많이 기운 변은 그대로 둡니다.',
  'Puppet pins': '핀',
  'Reshape a face': '얼굴 다듬기',
  'Reshape a body': '몸 다듬기',
  'Go on with the face': '이 얼굴 이어서 다듬기',
  'Go on with the body': '이 몸 이어서 다듬기',
  'No face was found': '얼굴을 찾지 못했습니다',
  'One turned far away, covered or very small isn’t seen. Liquify moves anything by hand.':
    '많이 돌아가 있거나, 가려졌거나, 아주 작은 얼굴은 보지 못합니다. 유동화로는 무엇이든 손으로 밀 수 있습니다.',
  'No body was found': '몸을 찾지 못했습니다',
  'Liquify moves anything by hand.':
    '유동화로는 무엇이든 손으로 밀 수 있습니다.',
  'Drag the points on the face, or set it here. Up to about 30 looks natural.':
    '얼굴 위의 점을 끌거나 여기서 값을 정하세요. 30 정도까지가 자연스럽습니다.',
  'Only this person moves: what is behind them stays as it is.':
    '이 사람만 움직이고, 뒤의 배경은 그대로입니다.',
  'Drag the points on the body, or set it here. Up to about 30 looks natural.':
    '몸 위의 점을 끌거나 여기서 값을 정하세요. 30 정도까지가 자연스럽습니다.',
  'Only this person moves; longer legs stretch what is beside them too.':
    '이 사람만 움직입니다. 다리를 길게 하면 곁에 있는 것도 함께 늘어납니다.',
  'Looking…': '찾는 중…',
  'No face was found. One turned far away, covered or very small isn’t seen.':
    '얼굴을 찾지 못했습니다. 많이 돌아가 있거나, 가려졌거나, 아주 작은 얼굴은 보지 못합니다.',
  'No body was found.': '몸을 찾지 못했습니다.',
  'Find again': '다시 찾기',
  'Part of the face': '얼굴의 부위',
  'Which eye': '어느 눈',
  'One face': '얼굴 하나',
  'Which face': '어느 얼굴',
  'Face {number}': '얼굴 {number}',
  'One body': '몸 하나',
  'Which body': '어느 몸',
  'Body {number}': '몸 {number}',
  'They couldn’t be told apart from the background here: what is beside them moves too.':
    '여기서는 사람과 배경을 가르지 못해 곁에 있는 것도 함께 움직입니다.',
  '{names}. Arrow keys change it.': '{names}. 방향키로 바꿉니다.',
  'Perspective planes': '평면',
  'Go on with the brush': '붓으로 이어서 하기',
  'Move its pins': '핀 옮기기',
  'Move its planes': '평면 옮기기',
  'Press to put pins where the picture bends and where it should stay, then drag one of them.':
    '굽힐 곳과 그대로 둘 곳을 눌러 핀을 꽂은 뒤, 핀 하나를 끄세요.',
  'The ring round a pin turns what is under it.':
    '핀 둘레의 고리를 돌리면 그 자리가 돕니다.',
  'Pin angle': '핀 각도',
  'Take this pin out': '이 핀 빼기',
  'Turn this pin. [ and ] turn it.': '이 핀 돌리기. [ 와 ] 키로도 돌립니다.',
  'Pin {number}. Arrow keys move it, [ and ] turn it, Delete takes it out.':
    '핀 {number}. 방향키로 옮기고 [ 와 ] 로 돌리고 Delete로 뺍니다.',
  pin: '핀',
  'Pin {number}. Arrow keys move it, Delete takes it out.':
    '핀 {number}. 방향키로 옮기고 Delete로 뺍니다.',
  'Press the shape to put pins where it bends and where it stays, then drag one. It stays a shape.':
    '모양에서 굽힐 곳과 그대로 둘 곳을 눌러 핀을 꽂은 뒤, 핀 하나를 끄세요. 모양은 그대로 모양입니다.',
  'Brush over the shape: its outline goes along, and is one still.':
    '모양 위로 붓을 끌면 윤곽이 따라갑니다. 그대로 고칠 수 있는 윤곽입니다.',
  'Brush over the shape': '모양 위에 붓질하기',
  'Enter puts the brush there, the arrow keys move it.':
    'Enter로 그 자리에 붓을 대고, 방향키로 옮깁니다.',
  'chart, table, data, columns, pie, statistics':
    '차트, 도표, 표, 데이터, 막대, 원, 통계',
  'Graph data': '그래프의 표',
  'Rows and series': '줄과 계열',
  'Add a row above': '위에 줄 넣기',
  'Add a row below': '아래에 줄 넣기',
  'Move the row up': '줄을 위로',
  'Move the row down': '줄을 아래로',
  'Delete the row': '줄 지우기',
  'Add a series before': '앞에 계열 넣기',
  'Add a series after': '뒤에 계열 넣기',
  'Move the series left': '계열을 왼쪽으로',
  'Move the series right': '계열을 오른쪽으로',
  'Delete the series': '계열 지우기',
  'Turn rows into series': '줄과 계열 바꾸기',
  'Open large': '크게 열기',
  'Copy cells in a spreadsheet and paste them here. A table with names, pasted at the top left, takes the place of all of it.':
    '스프레드시트에서 칸을 복사해 여기에 붙여넣으세요. 이름이 있는 표를 왼쪽 위에 붙여넣으면 전체가 바뀝니다.',
  'Name of a new series': '새 계열의 이름',
  'Name of series {number}': '계열 {number}의 이름',
  'Name of a new row': '새 줄의 이름',
  'Name of row {number}': '줄 {number}의 이름',
  'Row {row}, series {series}': '줄 {row}, 계열 {series}',
  'Color of series {number}': '계열 {number}의 색',
  'Measure on the photo': '사진에서 재기',
  'Enter puts a cross on the photo and the arrows move it. Enter at one place and at another measures between them.':
    'Enter로 사진에 십자를 놓고 방향키로 옮깁니다. 한 곳과 다른 곳에서 Enter를 누르면 그 사이를 잽니다.',
  'Drag from one place to the other. Hold ⇧ for level, upright or 45°.':
    '한 곳에서 다른 곳으로 끄세요. ⇧를 누르면 가로, 세로, 45°입니다.',
  'Drag from the corner along one side, then press on the other.':
    '꼭짓점에서 한 변을 따라 끈 뒤, 다른 변 위를 누르세요.',
  'Drag from the middle out to the edge.': '가운데에서 가장자리로 끄세요.',
  'True length': '실제 길이',
  'Type how long it is in truth, a door 210 cm high, and everything measured at this scale is right.':
    '실제로 얼마인지 적으세요(높이 210 cm인 문처럼). 이 축척으로 잰 것이 모두 맞게 바뀝니다.',
  'What is measured': '재는 것',
  'Measure another': '하나 더 재기',
  Scallop: '조개 무늬',
  'Perspective grid': '원근 격자',
  'Drag the grid’s round corners onto the corners of the walls, then drag a layer onto a wall: it goes along it, and stays a layer.':
    '격자의 둥근 점을 벽의 모서리에 맞춘 뒤, 레이어를 벽으로 끄세요. 벽을 따라 움직이고, 그대로 고칠 수 있는 레이어입니다.',
  'Vanishing points': '소실점',
  '1 point': '1개',
  '2 points': '2개',
  '3 points': '3개',
  'Cell size': '칸 크기',
  'Lay the layer on': '레이어를 놓을 곳',
  'Left wall': '왼쪽 벽',
  'Right wall': '오른쪽 벽',
  'Front wall': '앞 벽',
  'Side wall': '옆 벽',
  Floor: '바닥',
  'Take it off the wall': '벽에서 떼기',
  'Reset the grid': '격자 처음으로',
  'Where the walls meet, at the floor': '두 벽이 만나는 곳, 바닥 쪽',
  'Where the walls meet, at the top': '두 벽이 만나는 곳, 위쪽',
  'Left wall’s end, at the floor': '왼쪽 벽의 끝, 바닥 쪽',
  'Left wall’s end, at the top': '왼쪽 벽의 끝, 위쪽',
  'Right wall’s end, at the floor': '오른쪽 벽의 끝, 바닥 쪽',
  'Right wall’s end, at the top': '오른쪽 벽의 끝, 위쪽',
  'Lay layers on the walls': '레이어를 벽에 놓기',
  'The arrow keys move the selected layer along its wall, with ⇧ ten times as far.':
    '방향키로 고른 레이어를 벽을 따라 옮깁니다. ⇧와 함께면 열 배입니다.',
  Spikes: '가시',
  Wrinkle: '구김',
  'Lay a plane along each wall: drag from corner to corner, then put its corners on the wall’s. Two that meet share a side.':
    '벽마다 평면을 놓습니다. 모서리에서 모서리로 끈 뒤 네 점을 벽의 모서리에 맞추세요. 맞닿은 두 평면은 변을 함께 씁니다.',
  'Then move the corners: each wall turns as if seen from elsewhere.':
    '그다음 모서리를 옮기면 다른 곳에서 본 것처럼 벽이 돌아갑니다.',
  'Lay planes': '평면 놓기',
  'Move corners': '모서리 옮기기',
  'Stand upright {{planes}}': '세로로 세우기',
  'Lay level {{planes}}': '가로로 눕히기',
  'Both {{planes}}': '둘 다',
  Both: '둘 다',
  'Stand upright': '세로로 세우기',
  'Lay level': '가로로 눕히기',
  'What a drag does': '끌면 하는 일',
  'Take this plane out': '이 평면 빼기',
  'Plane {plane}, corner {corner}. Arrow keys move it, Delete takes the plane out.':
    '평면 {plane}, 모서리 {corner}. 방향키로 옮기고 Delete로 평면을 뺍니다.',

  // features/bend-tools
  'Warp style': '휘는 모양',
  'Pick a shape and how much, or drag the picture and the points on it.':
    '모양과 정도를 고르거나, 그림과 그 위의 점을 끄세요.',
  'Which way it bends': '휘는 쪽',
  'Along its width': '너비를 따라',
  'Along its height': '높이를 따라',
  'Points by hand': '점을 직접',
  'Points across': '가로 점 수',
  'Points down': '세로 점 수',
  'Take the warp off': '휘기 빼기',
  'Drag its corners onto a wall, a page or a screen.':
    '모서리를 벽이나 종이, 화면의 모서리에 맞춰 끄세요.',
  'Take the perspective off': '원근 빼기',
  'Drag the picture, or a point of its mesh.': '그림이나 격자의 점을 끄세요.',
  'Point {number}. Arrow keys move it.': '점 {number}. 방향키로 옮깁니다.',
  'That eye is fixed already': '이미 고친 눈입니다',
  'Press its ring to take it off.': '테두리를 누르면 지울 수 있습니다.',
  'Press each eye instead.': '눈을 하나씩 눌러 주세요.',
  'Press it again.': '다시 눌러 주세요.',
  'No shine was found there': '그곳에서 빛나는 눈을 찾지 못했습니다',
  'Drag a circle over the whole pupil.':
    '눈동자 전체를 덮게 원을 끌어 그리세요.',
  'No red was found there': '그곳에서 붉은 눈을 찾지 못했습니다',
  'Drag a circle over the whole pupil, or choose Pet for an animal.':
    '눈동자 전체를 덮게 원을 끌어 그리거나, 동물이면 동물을 고르세요.',
  'That couldn’t be looked at': '그곳을 살펴보지 못했습니다',
  'Eye {number}. Delete takes it off.':
    '눈 {number}. Delete를 누르면 지웁니다.',
  Pet: '동물',
  'Whose eyes': '누구의 눈',
  'The layers changed meanwhile': '그사이 레이어가 바뀌었습니다',
  'All faces': '모든 얼굴',
  'Fix the eyes of every face': '모든 얼굴의 눈 고치기',
  'One eye fixed': '눈 1개를 고쳤습니다',
  '{count} eyes fixed': '눈 {count}개를 고쳤습니다',
  'Press a pupil that shines.': '빛나는 눈동자를 누르세요.',
  'Press on or beside a pupil: what a flash left in it is found and turned dark. Drag to put a circle round one that isn’t found.':
    '눈동자나 그 옆을 누르면 플래시가 남긴 빛을 찾아 어둡게 합니다. 못 찾으면 끌어서 원으로 두르세요.',
  'Press its ring and Delete to take one off.':
    '테두리를 누르고 Delete를 누르면 하나를 지웁니다.',
  'Take off this eye': '이 눈 지우기',
  'Go on with the eyes': '눈 이어서 고치기',
  'Pupil size': '눈동자 크기',
  Darken: '어둡게',
  'Add catchlight': '눈동자 반사광 추가',
  'Red eye': '적목 현상',

  // features/path-tools
  Filled: '채우기',
  'One handle': '손잡이 하나만',
  Corner: '모서리',
  'Cut there': '여기서 끊기',
  'Join the ends': '끝 잇기',
  'Put on one level': '가로로 나란히',
  'Put one above another': '세로로 나란히',
  'Delete points': '점 지우기',
  'Point before': '앞의 점',
  'Next point': '다음 점',
  'Pick several': '여럿 고르기',
  '{count} picked': '{count}개 고름',
  'Press a point, or drag round several':
    '점을 누르거나, 여러 점을 둘러 끌어 고르세요',
  'The points picked': '고른 점',
  'Draw a path on the photo': '사진에 패스 그리기',
  'Enter puts a cross on the photo, and Enter again puts a point there. The arrow keys move it. Enter twice in one place ends the line.':
    'Enter를 누르면 사진에 십자가 놓이고, 다시 누르면 그곳에 점을 찍습니다. 방향키로 옮깁니다. 같은 자리에서 두 번 누르면 선이 끝납니다.',
  'The path’s points': '패스의 점',
  'The comma and period keys go from point to point. The arrow keys move a point, Enter makes it a corner or smooth, Delete takes it away.':
    '쉼표와 마침표 키로 점 사이를 오갑니다. 방향키로 점을 옮기고, Enter로 모서리와 곡선을 바꾸고, Delete로 지웁니다.',
  'Point {number} of {count}': '점 {number}/{count}',

  // features/hand-paths
  'No two ends there': '이을 끝이 없습니다',
  'Rub from the end of one line to another.':
    '한 선의 끝에서 다른 선의 끝까지 문지르세요.',
  'What you drew waits': '그린 것이 기다리고 있습니다',
  'What you draw becomes a smooth line whose points can be moved.':
    '그은 선이 매끄러운 패스가 됩니다. 점을 옮겨 고칠 수 있습니다.',
  'Into a shape': '도형으로',
  'A rough box, circle, triangle or line becomes a true one. Anything else stays the line you drew.':
    '대충 그린 네모, 원, 삼각형, 선이 반듯해집니다. 그 밖의 것은 그은 선 그대로 남습니다.',
  'Filled stroke': '채운 획',
  'What you paint becomes a filled shape, one with those of the same color it touches.':
    '칠한 획이 채운 모양이 되고, 닿은 같은 색과 하나가 됩니다.',
  'Along an edge': '가장자리 따라',
  'Draw near an edge in the photo, and the line lies on it.':
    '사진 속 가장자리 가까이 그으면 선이 그 위에 붙습니다.',
  'Takes a piece out of filled shapes, and cuts lines.':
    '채운 모양은 파내고, 선은 끊습니다.',
  'Rub over a line to smooth it there.':
    '선 위를 문지르면 그곳이 매끄러워집니다.',
  'Rub over the gap between two ends to join them.':
    '두 끝 사이를 문지르면 이어집니다.',
  'This tool is for a hand. The Pen (P) draws with the keyboard too.':
    '손으로 그리는 도구입니다. 키보드로는 펜(P)으로 그릴 수 있습니다.',
  Smoothness: '매끄러움',
  'Edge reach': '찾는 폭',
  'Join what it touches': '닿은 것과 합치기',
  'On what is selected alone.': '고른 것에만 합니다.',
  'On every shape and line that shows.': '보이는 모든 모양과 선에 합니다.',
  'It works on what is selected alone': '고른 것에만 합니다',
  'What you rubbed over is another layer.': '문지른 곳은 다른 레이어입니다.',
  'Do it there': '거기에 하기',

  // Shapes put together and cut, lines and grids (S-52).
  'Add together': '모두 더하기',
  'Cut out the front': '앞 모양 빼기',
  'Only the overlap': '겹친 곳만',
  'Without the overlap': '겹친 곳 빼기',
  'Cut out the back': '뒤 모양 빼기',
  'Into pieces': '조각으로',
  'Hide what is covered': '가린 곳 지우기',
  'Join the same colors': '같은 색끼리 합치기',
  'Crop to the front': '앞 모양으로 자르기',
  'Only the edges': '테두리만',
  'Space between': '사이 간격',
  'Guides at the edges': '가장자리에 안내선',
  'Lines and grids': '선과 격자',
  'Drag from one end to the other.': '한쪽 끝에서 다른 끝까지 끌어 그립니다.',
  'Drag from the middle out.': '가운데에서 바깥으로 끌어 그립니다.',
  'Drag a box. Hold ⇧ for a square, ⌥ from its middle.':
    '상자를 끌어 그립니다. ⇧를 누르면 정사각형, ⌥를 누르면 가운데부터입니다.',
  'Round grid': '둥근 격자',
  'Drag a box. Hold ⇧ for a circle, ⌥ from its middle.':
    '상자를 끌어 그립니다. ⇧를 누르면 원, ⌥를 누르면 가운데부터입니다.',
  'Draw lines on the photo': '사진에 선 그리기',
  'Enter puts a cross on the photo and the arrows move it. Enter at one place and at another is a drag between them.':
    'Enter를 누르면 사진에 십자가 놓이고 방향키로 옮깁니다. 두 곳에서 Enter를 누르면 그 사이를 끈 것과 같습니다.',
  'Arc line': '호',
  'How bent': '휜 정도',
  'Closed, as a slice': '닫힌 조각으로',
  'Bend the other way': '반대로 휘기',
  'Quarter turns': '4분의 1바퀴 수',
  Tightness: '촘촘함',
  Clockwise: '시계 방향',
  'Lines across': '가로선',
  'Lines down': '세로선',
  'Closer at the top': '위로 모으기',
  'Closer at the left': '왼쪽으로 모으기',
  Rings: '고리',
  Spokes: '살',
  'Closer in the middle': '가운데로 모으기',
  'What a drag draws': '끌어서 그릴 것',
  'The line cut nothing': '선이 자른 것이 없습니다',
  'Draw it right across a filled shape.':
    '채운 모양을 끝까지 가로질러 그으세요.',
  'Select a layer first': '먼저 레이어를 고르세요',
  'Then draw round the part of it to show in front.':
    '그런 다음 앞에 보일 부분을 둘러 그리세요.',
  'Join parts': '조각 합치기',
  'Drag across the parts that overlapping shapes make, and they become one. Hold ⌥ to take away.':
    '겹친 모양이 만든 조각들을 끌어 지나가면 하나가 됩니다. ⌥를 누르면 빼기입니다.',
  'Take away': '빼기',
  'Press a part, or drag across several, and they go. Hold ⌥ to join.':
    '조각을 누르거나 여럿을 끌어 지나가면 없어집니다. ⌥를 누르면 합치기입니다.',
  Cut: '자르기',
  'Draw a line across shapes, and each comes apart along it. Hold ⇧ for a straight cut.':
    '모양을 가로질러 그으면 그 선에서 갈라집니다. ⇧를 누르면 곧게 자릅니다.',
  'Select a layer, then draw round the part of it to show in front of everything. That is how two rings are linked.':
    '레이어를 고르고 맨 앞에 보일 부분을 둘러 그리세요. 두 고리를 엮을 때 씁니다.',
  'Build with the shapes on the photo': '사진 위의 모양으로 만들기',
  'The layer selected comes in front.': '고른 레이어가 앞으로 나옵니다.',
  'On the {count} shapes selected.': '고른 모양 {count}개에 합니다.',
  'On every shape that shows.': '보이는 모든 모양에 합니다.',
  'Select a shape or a path first.': '먼저 도형이나 패스를 고르세요.',
  'Pull away from the line to make it wider there, push to it to make it thinner. It fades out as far off as it reaches. A press on the line puts a place there.':
    '선에서 바깥으로 끌면 그 자리가 굵어지고 안으로 밀면 가늘어지고, 닿는 거리까지 서서히 이어집니다. 선을 누르면 그 자리에 점이 생깁니다.',
  Reaches: '닿는 거리',
  'Width here': '이 자리 굵기',
  'Along the line': '선 위의 자리',
  'Remove place': '자리 지우기',
  'Make even': '고르게',
  'Change the line’s width on the photo': '사진 위에서 선 굵기 바꾸기',
  'Enter puts a cross on the photo and the arrows move it; Enter again puts a place on the line. Then the arrows make it wider or move it, and Delete takes it away.':
    'Enter를 누르면 사진에 십자가 나오고 방향키로 옮깁니다. 다시 Enter를 누르면 선에 점이 생깁니다. 그다음 방향키로 굵기와 자리를 바꾸고 Delete로 지웁니다.',
  'May stray': '벗어나는 정도',
  'Corners from': '모서리 기준',
  'It can’t be drawn with fewer points.': '점을 더 줄일 수 없습니다.',
  '{before} points → {after}': '점 {before}개 → {after}개',
  'A turn sharper than this stays a corner.':
    '이보다 날카롭게 꺾인 곳은 모서리로 남습니다.',
  'Flat ends': '평평한 끝',
  'Round ends': '둥근 끝',
  'Square ends': '네모난 끝',
  'Sharp corners': '뾰족한 모서리',
  'Beveled corners': '깎인 모서리',
  'Over the edge': '가장자리 가운데',
  'Inside the edge': '가장자리 안쪽',
  'Outside the edge': '가장자리 바깥쪽',
  'Swap the ends': '양 끝 맞바꾸기',
  'A line whose width changes is solid, and over the edge.':
    '굵기가 변하는 선은 실선이고 가장자리 가운데에 놓입니다.',
  'Pick a color from the photo': '사진에서 색 고르기',

  // shared/ui/fill-part, gradient-bar, features/gradient-tool
  'No fill': '채우기 없음',
  'One color': '한 가지 색',
  'Freeform gradient': '자유형 그라데이션',
  'Fill color': '채우기 색',
  'The gradient’s colors': '그라데이션의 색',
  'Color {number} at {at}%': '색 {number}, {at}% 자리',
  'Turn the colors round': '색 순서 뒤집기',
  'Gradient on the photo': '사진 위 그라데이션',
  'Drag the gradient on the photo': '사진 위에서 그라데이션 끌기',
  'Comma and period go from color to color, the arrow keys move the one picked, and Delete takes it away.':
    '쉼표와 마침표로 색을 옮겨 다니고, 화살표 키로 고른 색을 움직이고, Delete로 지웁니다.',
  'Put the gradient’s colors on the photo': '사진 위에 그라데이션의 색 놓기',
  'Drag the mesh on the photo': '사진 위에서 메시 끌기',
  'Comma and period go from point to point, and the arrow keys move the one picked.':
    '쉼표와 마침표로 점을 옮겨 다니고, 화살표 키로 고른 점을 움직입니다.',
  'Press the shape to put a color there, drag one to move it, and drag its ring for how far it spreads.':
    '모양을 누르면 그 자리에 색이 놓입니다. 색을 끌면 움직이고, 둘레의 원을 끌면 퍼지는 정도가 바뀝니다.',
  'Remove color': '색 지우기',
  'Drag a point to bend the colors round it. A press on the mesh adds lines there, and ⇧ picks several points.':
    '점을 끌면 둘레의 색이 휩니다. 메시를 누르면 그 자리에 선이 더해지고, ⇧를 누른 채 여러 점을 고릅니다.',
  'Drag the ends of the line, or draw it anew over the photo. A press on it adds a color.':
    '선의 양 끝을 끌거나 사진 위에 새로 그으세요. 선을 누르면 색이 더해집니다.',
  'Select a shape, a path or a gradient first.':
    '먼저 도형이나 패스, 그라데이션을 고르세요.',
  Even: '균일',
  'Light in the middle': '가운데를 밝게',
  'Light at the edge': '가장자리를 밝게',
  'Where it is lighter': '밝은 곳',
  'How light': '밝은 정도',

  // features/look-part, shared/ui/order-list
  'Add fill': '채우기 추가',
  'Add outline': '윤곽선 추가',
  'More fills and outlines': '채우기와 윤곽선 더하기',
  'Its own fill and outline': '원래 채우기와 윤곽선',
  'Drag to move, or ↑ and ↓': '끌거나 ↑, ↓로 옮기기',
  'Another try': '다르게 다시',
  Ridges: '마루 수',
  Inward: '안으로 둥글게',
  'Cut straight': '곧게 깎기',
  'Flip left to right': '좌우로 뒤집기',
  'Flip top to bottom': '위아래로 뒤집기',
  'Top left, across': '왼쪽 위, 가로',
  'Top left, down': '왼쪽 위, 세로',
  'Top right, across': '오른쪽 위, 가로',
  'Top right, down': '오른쪽 위, 세로',
  'Bottom right, across': '오른쪽 아래, 가로',
  'Bottom right, down': '오른쪽 아래, 세로',
  'Bottom left, across': '왼쪽 아래, 가로',
  'Bottom left, down': '왼쪽 아래, 세로',
  'Uneven spacing': '고르지 않은 간격',
  'Past the edge': '가장자리 넘침',
  'Uneven edge': '고르지 않은 가장자리',
  'Round turns': '둥근 꺾임',
  Wider: '더 넓게',
  Taller: '더 높게',

  // features/look-part: the styles
  Styles: '스타일',
  'Style {number}': '스타일 {number}',
  'Keep this look': '이 모양새 저장',
  'Make it like this layer': '이 레이어처럼 바꾸기',
  'Let go of it': '따라가지 않기',

  // features/swatches-screen
  Group: '묶음',
  'New swatch': '새 견본',
  'What it is on follows it': '쓴 곳이 따라 바뀜',
  'From a file': '파일에서 가져오기',
  'Save as a file': '파일로 저장',
  'Colors that go together': '어울리는 색',
  'Color to go with': '기준 색',
  'How they go together': '어울리는 방식',
  'Keep {color}': '{color} 저장',
  'Keep as a group': '묶음으로 저장',
  Analogous: '비슷한 색',
  Monochromatic: '한 가지 색상',
  Triad: '세 갈래',
  Complementary: '반대 색',
  'Split complementary': '갈라진 반대 색',
  'Square harmony': '네 갈래',
  Compound: '섞은 조화',
  Shades: '어두운 색',

  // features/recolor-screen
  'What is recolored': '색을 바꿀 곳',
  'Selected layer': '고른 레이어',
  'All layers': '모든 레이어',
  'Colors used': '쓰인 색',
  '{color} becomes': '{color}을 바꿀 색',
  'Back to {color}': '{color}로 되돌리기',
  'There is no color of its own here.': '여기에는 바꿀 색이 없습니다.',
  'Show all {count}': '{count}개 모두 보기',
  'All of them together': '모두 함께',
  'As they were': '처음 색으로',

  // features/linked-copy
  'Original: {name}': '원본: {name}',
  'Its original is gone.': '원본이 없습니다.',
  'Colors of this copy': '이 사본의 색',
  'Outline color': '윤곽선 색',
  'Follow the original again: {name}': '다시 원본을 따르기: {name}',
  'Keep the corners as it is sized': '크기를 바꿔도 모서리 그대로',

  // features/repeat-part
  'Drag the middle of the circle on the photo.':
    '사진 위에서 원의 가운데를 끄세요.',
  'Drag the next copy on the photo: every one goes as far.':
    '사진 위에서 옆 사본을 끄세요. 모두 같은 간격이 됩니다.',
  'Drag the line on the photo, or an end of it to turn it.':
    '사진 위에서 선을 끌거나, 끝을 끌어 돌리세요.',

  // features/symbol-sprayer
  'Spray copies': '사본 뿌리기',
  Spray: '뿌리기',
  'Drag to lay copies along the way.': '끌어 지나간 길에 사본을 놓습니다.',
  'Drag to push the copies along.': '끌어서 사본을 밉니다.',
  Gather: '모으기',
  'Drag to pull the copies together. With ⌥ they spread.':
    '끌어서 사본을 모읍니다. ⌥를 누르면 흩어집니다.',
  Turn: '돌리기',
  'Drag to make the copies larger. With ⌥ smaller.':
    '끌어서 사본을 키웁니다. ⌥를 누르면 줄입니다.',
  'Drag to turn the copies the way the hand goes.':
    '끄는 쪽으로 사본을 돌립니다.',
  'Drag to tint the copies. With ⌥ the tint goes.':
    '끌어서 사본을 물들입니다. ⌥를 누르면 빠집니다.',
  'Drag to make the copies see-through. With ⌥ they come back.':
    '끌어서 사본을 옅게 합니다. ⌥를 누르면 돌아옵니다.',
  'Drag over copies to take them away.': '사본 위를 끌어 지웁니다.',
  'Spray copies on the photo': '사진 위에 사본 뿌리기',
  'Enter puts a cross on the photo and sprays there. The arrow keys move it.':
    'Enter를 누르면 사진에 십자가 놓이고 그 자리에 뿌립니다. 화살표 키로 십자를 옮깁니다.',
  'Select a layer first: what is on it is sprayed.':
    '먼저 레이어를 고르세요. 그 레이어에 있는 것을 뿌립니다.',
  'Spray copies first, then change them.': '먼저 뿌린 다음 바꾸세요.',
  'Sprays “{name}”: change it and every copy changes.':
    '“{name}”을(를) 뿌립니다. 원본을 고치면 사본이 모두 바뀝니다.',
  'What a stroke does': '획이 하는 일',
  'How many': '얼마나 많이',
  'Copy size': '사본 크기',
  'Sizes differ': '크기 차이',
  'Turns differ': '각도 차이',
  'Turn with the stroke': '획을 따라 돌리기',
  'Tint color': '물들일 색',
  'One copy.': '사본 1개',
  '{count} copies.': '사본 {count}개',

  // features/paint-bucket
  'Paint bucket': '페인트 통',
  Spaces: '칸',
  'Press a space the lines close off, or drag across several, and they are painted.':
    '선이 둘러싼 칸을 누르거나 여러 칸을 끌어 지나가면 칠해집니다.',
  'Hold ⌥ and press to pick up the color there.':
    '⌥를 누르고 누르면 그 자리의 색을 집습니다.',
  'Press a line, or drag across several, and each is painted from crossing to crossing. A width of 0 hides it.':
    '선을 누르거나 여러 선을 끌어 지나가면 만나는 곳 사이마다 칠해집니다. 굵기가 0이면 숨깁니다.',
  'Press a painted space, or drag across several, to empty them.':
    '칠한 칸을 누르거나 여러 칸을 끌어 지나가면 비웁니다.',
  'Paint color': '칠할 색',
  'Draw lines first, or select shapes and paths that cross.':
    '먼저 선을 그리거나, 서로 만나는 도형과 패스를 고르세요.',
  'Gaps closed': '메운 틈',
  'Medium {{gap}}': '보통',
  'One gap is closed, marked on the photo.':
    '틈 하나를 메우고 사진에 표시했습니다.',
  '{count} gaps are closed, marked on the photo.':
    '틈 {count}개를 메우고 사진에 표시했습니다.',
  'No gap is closed.': '메운 틈이 없습니다.',
  'Keep the lines as they are': '선은 그대로 두기',
  'The paint goes on a layer of its own under them.':
    '색은 선 아래의 새 레이어에 들어갑니다.',
  'The lines become part of the paint: moved, their spaces keep their colors.':
    '선이 칠의 일부가 됩니다. 선을 옮겨도 칸의 색이 남습니다.',
  'Paint the spaces between the lines on the photo':
    '사진 위에서 선 사이의 칸 칠하기',
  'Enter puts a cross on the photo and paints what it is on. The arrow keys move it.':
    'Enter를 누르면 사진에 십자가 놓이고 그 자리를 칠합니다. 화살표 키로 십자를 옮깁니다.',

  // features/patterns, shared/ui/pattern-picker
  'Editing {name}': '{name} 고치는 중',
  'Picture file…': '사진 파일…',
  'The pattern is kept': '패턴을 넣어 두었습니다',
  'It is with the patterns any shape can be filled with.':
    '모든 도형의 채우기에서 패턴으로 고를 수 있습니다.',

  // features/laid-together
  'On a line': '선 위에 놓기',
  Smoothly: '매끄럽게',
  'As many as it takes to look like one.': '하나로 이어져 보일 만큼 채웁니다.',
  'By number': '개수로',
  'So many between the two, evenly.': '둘 사이에 정한 수만큼 고르게 놓습니다.',
  'By distance': '간격으로',
  'One every so far along the way.': '가는 길을 따라 정한 간격마다 놓습니다.',
  'How many between': '사이의 개수',
  'What the picture is': '그림의 종류',
  'Ink drawing': '선화',
  'Flat colors with clean edges.': '가장자리가 또렷한 고른 색입니다.',
  'The ink alone, in black, on a layer over the paper.':
    '선만 검정으로 따서 종이 위의 레이어에 둡니다.',
  'Areas of flat color, like a poster.': '포스터처럼 고른 색으로 나눕니다.',
  'Looking at the picture…': '그림을 살펴보는 중…',
  'Leave out dots under': '이보다 작은 점 빼기',
  '{outlines} outlines, {points} points': '윤곽 {outlines}개, 점 {points}개',
  'Between them': '사이 개수',
  'One every': '간격마다',
  'The way between them': '사이를 잇는 길',
  Straight: '곧게',
  'Turned with the line': '선을 따라 돌리기',
  'Other way round': '방향 바꾸기',
  'Only the two': '둘만 남기기',
  'Into layers': '레이어로 나누기',
  'Standing on it': '선 위에 세우기',
  'Its middle on it': '가운데를 선에',
  'Hanging from it': '선에 매달기',
  'Starts at': '시작 자리',
  'How each is on the line': '선에 놓이는 모습',
  'Let go of the line': '선에서 놓아주기',

  // features/three-d
  'Not 3D': '3D 아님',
  'Flat, turned in space.': '납작한 채로 공간에서 돌립니다.',
  'Drawn out to a depth, like cut letters or a box.':
    '깊이만큼 뒤로 뽑습니다. 입체 글자나 상자가 됩니다.',
  'Turned round its left edge, like a vase of its outline.':
    '왼쪽 가장자리를 축으로 한 바퀴 돌립니다. 꽃병이나 병이 됩니다.',
  'Puffed up from its edge, like a balloon.':
    '가장자리에서부터 풍선처럼 부풀립니다.',
  'The text becomes shapes: its words can’t be changed after. Undo brings it back.':
    '글자가 모양이 되어 그 뒤로는 내용을 고칠 수 없습니다. 실행 취소하면 돌아옵니다.',
  'Pick what it becomes.': '무엇으로 만들지 고르세요.',
  'Seen from': '보는 방향',
  'Or drag it on the photo; the ring spins it.':
    '사진에서 끌어도 돌고, 고리를 끌면 제자리에서 돕니다.',
  'From the front': '앞에서',
  'A little aside': '살짝 비스듬히',
  'From the right': '오른쪽에서',
  'From above': '위에서',
  'From below': '아래에서',
  'Left corner': '왼쪽 모퉁이',
  'Right corner': '오른쪽 모퉁이',
  'Drag the spot to where the light comes from.':
    '빛이 오는 쪽으로 점을 끄세요.',
  'Where the light comes from. Arrow keys move it.':
    '빛이 오는 쪽. 방향키로 옮깁니다.',
  'Laid on it': '붙인 레이어',
  'On its front': '앞면에',
  'On a side': '옆면에',
  'Round it': '둘레에',
  'Pick a layer': '레이어 고르기',
  'Nothing else on the photo: add a picture or a text first.':
    '붙일 레이어가 없습니다. 그림이나 글자를 먼저 추가하세요.',
  'Take it off: {name}': '떼기: {name}',
  'Which side': '붙일 면',
  'Next side': '다음 면',
  'Drag to turn it. Arrow keys turn it too.':
    '끌어서 돌립니다. 방향키로도 돌립니다.',
  'Spin it': '제자리에서 돌리기',

  // text typed on the photo
  'Letters one by one': '글자 하나씩',
  'Press a letter of the text, then drag it, turn it or resize it.':
    '글자 하나를 누른 뒤 끌어서 옮기고, 돌리고, 크기를 바꿉니다.',
  'The letter “{letter}”': '글자 “{letter}”',
  Up: '위로',
  'Letters of the text': '텍스트의 글자',
  'Enter takes the first letter, Tab the next. The arrows move it, with Alt they turn it and change its size.':
    'Enter로 첫 글자를, Tab으로 다음 글자를 고릅니다. 방향키로 옮기고 Alt와 함께 누르면 돌리고 크기를 바꿉니다.',
  'Size of the letter': '글자 크기 바꾸기',
  'Turn the letter': '글자 돌리기',
  'Letter {letter}, turned {angle}°, {scale}%':
    '글자 {letter}, {angle}° 돌림, {scale}%',
  Slant: '기울기',
  'Optical size': '광학 크기',
  'Shape of the font': '글꼴의 모양',
  'Your own': '직접 정함',
  'Letters start at the stop': '탭 자리에서 글자 시작',
  'Letters stand around the stop': '탭 자리에 가운데 맞춤',
  'Letters end at the stop': '탭 자리에서 글자 끝',
  'Decimal points line up on the stop': '탭 자리에 소수점 맞춤',
  'Add a tab stop': '탭 자리 더하기',
  'Remove the tab stop': '탭 자리 지우기',
  'Where the stop is, % of the size': '탭 자리, 글자 크기의 %',
  'What fills the room before it': '탭 앞을 채우는 글자',
  'Fill: . – _': '채움: . – _',
  'Press a stop on the ruler to change it.':
    '눈금자의 탭 자리를 누르면 바꿀 수 있습니다.',
  'Press the ruler over the text to put a stop there.':
    '글자 위의 눈금자를 누르면 그곳에 탭 자리가 생깁니다.',
  'For what you type next': '다음에 쓰는 글자',
  'For all of the text': '텍스트 전체',
  'For the letter picked': '고른 글자',
  'For the {count} letters picked': '고른 글자 {count}개',
  Superscript: '위 첨자',
  Subscript: '아래 첨자',
  'Tab ruler': '탭 눈금자',
  'Move letters one by one': '글자 하나씩 움직이기',
  'Press to put a tab stop': '눌러서 탭 자리 놓기',
  'Tab stop at {at}%': '{at}%의 탭 자리',
  'Type on the photo': '사진 위에 글자 쓰기',
  'Enter types in the text selected, or in a new one in the middle.':
    'Enter를 누르면 고른 텍스트에, 없으면 가운데에 새로 씁니다.',
  'Text on the photo': '사진 위의 글자',
  'Escape ends typing.': 'Esc를 누르면 쓰기를 마칩니다.',

  // a text’s boxes, lines and shapes
  'Text on a line or in a shape': '선 위나 모양 안의 글',
  'Next text box': '다음 글 상자',
  'Draw the next text box': '다음 글 상자 그리기',
  'Enter puts one beside the last, as big.':
    'Enter를 누르면 마지막 상자 옆에 같은 크기로 놓습니다.',
  'Drag a box where the text goes on. A press puts one as big as the last; on a shape, the text goes on in it.':
    '글이 이어질 곳에 상자를 끌어 그립니다. 누르기만 하면 마지막 상자와 같은 크기로, 도형을 누르면 그 도형으로 이어집니다.',
  'Lines the text can go on': '글을 얹을 수 있는 선',
  'Shapes the text can go in': '글을 넣을 수 있는 모양',
  'Tab goes from one to the next, Enter puts the text there.':
    'Tab으로 다음 것으로 가고, Enter로 글을 놓습니다.',
  '{index} of {count}': '{count}개 중 {index}번째',
  'Keep the shape': '모양 남기기',
  'There is no line or shape on the photo yet. Draw one with the pen or add a shape.':
    '사진에 아직 선이나 도형이 없습니다. 펜으로 그리거나 도형을 더하세요.',
  'There is no closed shape on the photo yet. Add one first.':
    '사진에 아직 닫힌 모양이 없습니다. 먼저 하나를 더하세요.',
  'Press a line or a shape’s edge: the text runs along it from there.':
    '선이나 도형의 가장자리를 누르면 그곳부터 선을 따라 글이 놓입니다.',
  'Press a shape: the text’s lines break inside it.':
    '도형을 누르면 그 안에서 줄이 바뀝니다.',
  'Text box {index}': '글 상자 {index}',
  '{count} letters have no room: draw the next box for them':
    '글자 {count}개가 들어갈 자리가 없습니다. 다음 상자를 그립니다',
  'Where the text starts on the line': '선에서 글이 시작하는 곳',
  '{count} letters don’t fit on the line: make the text fit':
    '글자 {count}개가 선을 넘습니다. 맞춰 줄입니다',
  No: '안 함',
  'Around it': '둘레로',
  'Inside it': '안으로만',
  'Text around it': '글이 둘러 흐르게',
  'Room between': '띄울 거리',
  'In the middle': '가운데에',
  'At the bottom': '아래에',
  'Spread to fill': '고르게 채우기',
  'Turned with it': '선을 따라 돌림',
  Slanted: '기울임',
  'Kept level': '수평으로',
  'Standing upright': '똑바로',
  'To its middle': '가운데를 향함',
  '{count} letters have no room and don’t show.':
    '글자 {count}개가 들어갈 자리가 없어 보이지 않습니다.',
  'Make it fit': '맞춰 줄이기',
  'Go on in a next box': '다음 상자로 잇기',
  'One column': '한 단',
  '{count} columns': '{count}단',
  'Down the box': '상자 안의 높이',
  'Between columns': '단 사이',
  'In a shape': '모양 안에',
  'One box again': '한 상자로',
  'Off the line': '선에서 띄우기',
  'Take it off the line': '선에서 떼기',
  'Take it out of the shape': '모양에서 꺼내기',
  'How the letters stand': '글자가 서는 모양',
  'Other side': '반대쪽',
  'Change the line': '선 고치기',

  // the words of all the texts, and their styles
  'Find and check words': '글 찾기와 맞춤법',
  Find: '찾기',
  Spelling: '맞춤법',
  'Nothing found': '없음',
  'The one before': '앞의 것',
  'The next one': '다음 것',
  'Match case': '대소문자 구분',
  'Whole words': '온전한 낱말만',
  'Replace with': '바꿀 말',
  Replace: '바꾸기',
  'Replace all': '모두 바꾸기',
  'Language of the words': '글의 언어',
  'The dictionary couldn’t be loaded. Check the connection.':
    '사전을 불러오지 못했습니다. 연결을 확인하세요.',
  'Checking the words…': '낱말을 살펴보는 중…',
  'Said twice: take one away': '두 번 쓴 말: 하나 지우기',
  'What it might be': '고칠 말',
  'No word like it in the dictionary.': '사전에 비슷한 말이 없습니다.',
  'It is right here': '여기서는 맞음',
  'Add to my words': '내 사전에 넣기',
  'No wrong word found.': '틀린 낱말이 없습니다.',
  'Each word is looked up by itself: spaces and how a sentence goes aren’t checked.':
    '낱말을 하나씩 사전에서 찾습니다. 띄어쓰기와 문장의 흐름은 보지 않습니다.',
  'Pick another for one, and every text in it changes.':
    '글꼴을 다른 것으로 고르면 그 글꼴을 쓴 글이 모두 바뀝니다.',
  'In one text': '글 하나에서',
  'In {count} texts': '글 {count}개에서',
  'Words of the photo': '사진의 글',
  'Enter goes to the next one found, with Shift to the last.':
    'Enter를 누르면 다음 것으로, Shift와 함께 누르면 앞의 것으로 갑니다.',
  'For whole texts': '글 전체에',
  'For some letters': '일부 글자에',
  'Style of the text': '글의 스타일',
  'Name of the style': '스타일 이름',
  'Style: {name}': '스타일: {name}',
  'No style': '스타일 없음',
  'New style from this': '이 모양으로 새 스타일',
  'Rename the style': '스타일 이름 바꾸기',
  'Delete the style': '스타일 지우기',
  'Changed here: {settings}': '여기서 바뀐 것: {settings}',
  'other settings': '그 밖의 설정',
  'Change the style': '스타일을 이렇게 고치기',
  'Back to the style': '스타일대로 되돌리기',
  'CAPITAL LETTERS': '모두 대문자',
  'small letters': '모두 소문자',
  'Each Word Capital': '낱말마다 대문자',
  'First of a sentence': '문장의 첫 글자만 대문자',
  'Change the words': '글 고치기',
  'Change a font everywhere': '글꼴 한 번에 바꾸기',
  'Group layers': '레이어 묶기',
  'Ungroup layers': '묶음 풀기',
  'The picture may look different now': '그림이 달라졌을 수 있습니다',
  'The merged layers mixed with what is under them.':
    '병합한 레이어가 아래와 섞여 보이던 레이어입니다.',
  'Merge as it looked': '보이던 그대로 병합',
  'Same fill': '같은 칠',
  'Same line color': '같은 선 색',
  'Same line width': '같은 선 두께',
  'Same fill and line': '같은 칠과 선',
  'Same opacity': '같은 불투명도',
  'Same blend mode': '같은 블렌드 모드',
  'Same look': '같은 모양새',
  'Same style': '같은 스타일',
  'Same kind': '같은 종류',
  'Same shape, any size': '같은 모양(크기 무관)',
  'Copies of the same': '같은 것의 사본',
  'Same font': '같은 글꼴',
  'Same letter size': '같은 글자 크기',
  'Find layers': '레이어 찾기',
  'Color in the list': '목록의 색',
  'Select the same': '같은 것 모두 고르기',
  'Photo adjustments': '사진 보정',
  'Blend steps': '블렌드 단계',
  Pictures: '그림',
  Fills: '칠',
  Groups: '묶음',
  Locked: '잠김',
  'With a mask': '마스크 있음',
  'With effects': '효과 있음',
  Blended: '섞임',
  'Only inside': '안에 넣기',
  'As its mask': '마스크로',
  '{count} layers': '레이어 {count}개',
  'Pick all that are found': '찾은 것 모두 고르기',
  'Pick all {count} found': '찾은 {count}개 모두 고르기',
  'What to find': '찾을 것',
  'What it is': '종류',
  'How it stands': '상태',
  'Layers selected': '고른 레이어',
  Fold: '접기',
  'Pick all of them': '모두 고르기',
  'No layer is like that.': '그런 레이어가 없습니다.',
  'Values under the list': '목록 아래에 값 보기',
  'Only the list': '목록만 크게',
  'Blend and opacity: {now}': '블렌드와 불투명도: {now}',
  'Blend and opacity': '블렌드와 불투명도',
  '{count} letters have no room': '자리가 없는 글자 {count}자',
  '{count} in': '{count}단 안',
  'Fold {name}': '{name} 접기',
  Sideways: '가로로',
  'Up and down': '세로로',
  'With none, it is an empty frame to fill later.':
    '고르지 않으면 나중에 채울 빈 틀이 됩니다.',

  // features/layer-effects
  'Layer effects': '레이어 효과',
  'Add an effect': '효과 추가',
  'Effects menu': '효과 메뉴',
  'Copy effects': '효과 복사',
  'Paste effects': '효과 붙여넣기',
  'Remove all effects': '효과 모두 삭제',
  'Grow with the layer': '레이어와 함께 커지기',
  'Show the effects': '효과 보기',
  'Hide the effects': '효과 숨기기',
  'All effects': '모든 효과',
  'Effects of {name}': '{name}의 효과',
  'Where the {effect} goes': '{effect}의 방향과 거리',
  'Where the light comes from': '빛이 오는 쪽',
  'Its light turns another effect with it.':
    '빛을 돌리면 다른 효과 하나도 함께 돕니다.',
  'Its light turns {count} other effects with it.':
    '빛을 돌리면 다른 효과 {count}개도 함께 돕니다.',
  'More settings': '설정 더 보기',
  Choke: '경계 감소',
  Contour: '윤곽',
  Jitter: '지터',
  Technique: '기법',
  'How it is laid': '얹는 방법',
  'Only where it is so light': '밝기에 따라 보이기',
  'This layer': '이 레이어',
  'What is under it': '아래의 것',
  'Hidden below': '이보다 어두우면 숨김',
  'Whole from': '여기부터 다 보임',
  'Whole to': '여기까지 다 보임',
  'Hidden above': '이보다 밝으면 숨김',
  'Effects that use it: {count}': '이 빛을 쓰는 효과: {count}개',
  'No effect uses it yet.': '아직 이 빛을 쓰는 효과가 없습니다.',
  Altitude: '높이',

  // features/border-part
  'Even border': '고른 테두리',
  'Instant photo': '즉석 사진',
  'Rounded corners': '둥근 모서리',
  'Into a square': '정사각에 맞추기',

  // Layer comps
  'Keep as it is now': '지금 모습 저장',
  'Make it as the layers are now': '지금 모습으로 바꾸기',
  Note: '메모',
  'What shows': '보이는 것',
  'Where it is': '자리',
  'How it looks': '모습',
  'Only: {what}': '{what}만',
  'Brings nothing back': '되돌리는 것 없음',
  'No longer there: {names}': '지워진 레이어: {names}',
  'Export all…': '모두 내보내기…',
  'Keep how the layers are now, change them, and keep that too: each is a press away, and saved as a file of its own.':
    '지금 레이어의 모습을 저장하고, 바꾼 뒤 또 저장하세요. 누르면 그 모습이 되고, 각각 파일로 내보낼 수 있습니다.',

  // Saved selections
  'Saved selections': '저장한 선택',
  'Keep what is selected': '선택 저장',
  'Make it what is selected now': '지금 선택으로 바꾸기',
  'Add what is selected to it': '지금 선택을 더하기',
  'Select a part of the photo and keep it here, to select it again.':
    '사진의 한 부분을 선택하고 여기에 저장하면 언제든 다시 선택할 수 있습니다.',
  'No room for another selection': '선택을 더 저장할 수 없습니다',
  'Delete one that is kept, or save into it.':
    '저장한 선택을 하나 지우거나 그 안에 저장하세요.',
  'By the photo’s light': '사진의 빛으로 선택',
  'How light it is': '밝은 정도',
  'How red it is': '빨강 정도',
  'How green it is': '초록 정도',
  'How blue it is': '파랑 정도',
  'Mix two into one': '둘을 섞어 하나로',
  'What is selected': '지금 선택',
  'The first': '첫째',
  'The second': '둘째',
  Inverted: '반전',
  '{name}: the other way round': '{name} 반전',
  'How they are mixed': '섞는 방식',
  'Select it': '선택하기',
  'Keep it': '저장하기',

  // Many from a sheet
  'Many from a sheet': '표로 여러 장',
  'This design once for each row, a file each.':
    '표의 줄마다 이 디자인을 한 장씩 만듭니다.',
  'Copy cells from a spreadsheet and paste them here':
    '스프레드시트에서 칸을 복사해 여기에 붙여 넣으세요',
  'Its first row names the columns. A column called as a layer is goes to that layer: its words, its picture, or whether it shows.':
    '첫 줄은 열의 이름입니다. 레이어와 이름이 같은 열은 그 레이어의 글, 그림, 보임에 저절로 이어집니다.',
  'Open a sheet…': '표 파일 열기…',
  'Add its pictures…': '그림 넣기…',
  'A folder of them…': '그림 폴더…',
  '1 picture added': '그림 1장 넣음',
  '{count} pictures added': '그림 {count}장 넣음',
  'Files are called by': '파일 이름',
  'Their number': '번호',
  'Say which layer each column goes to, over the column.':
    '열 위에서 이을 레이어를 고르세요.',
  '1 row won’t come out as it says': '표대로 나오지 않는 줄 1개',
  '{count} rows won’t come out as they say': '표대로 나오지 않는 줄 {count}개',
  'Every row has what it says': '모든 줄이 표대로 나옵니다',
  'Looking at the rows…': '줄을 확인하는 중…',
  'Only these': '이 줄만',
  'Take the sheet off': '표 지우기',
  'Make 1 picture…': '1장 만들기…',
  'Make {count} pictures…': '{count}장 만들기…',
  'The sheet': '표',
  Row: '줄',
  'Look at row {number}': '{number}번째 줄 보기',
  'Where {column} goes': '{column} 열을 이을 곳',
  'No layer': '잇지 않음',
  '{layer}: shown or not': '{layer}: 보임',
  Empty: '비어 있음',
  'No picture is called so: add it, or open it':
    '그 이름의 그림이 없습니다. 그림을 넣거나 여세요',
  'Letters {percent}% as large as in the design':
    '글자가 디자인의 {percent}% 크기로 작아집니다',
  'Say yes or no': '예나 아니오로 쓰세요',
  'Its layer is gone': '레이어가 지워졌습니다',
  'Copy the cells and paste them here': '칸을 복사해 여기에 붙여 넣으세요',
  'Or save the workbook as CSV and open that.':
    '또는 CSV로 저장해 그 파일을 여세요.',
  'Nothing in it to use': '쓸 수 있는 파일이 없습니다',
  'Open a CSV or TSV sheet, and pictures it names.':
    'CSV나 TSV 표와, 표에 이름이 있는 그림을 여세요.',
  'No rows in that sheet': '표에 줄이 없습니다',
  'Its first row names the columns; each row under it is one picture.':
    '첫 줄은 열의 이름이고, 그 아래 줄마다 한 장입니다.',
  'Left edges evenly': '왼쪽 끝을 고르게',
  'Centers evenly': '가로 가운데를 고르게',
  'Right edges evenly': '오른쪽 끝을 고르게',
  'Top edges evenly': '위쪽 끝을 고르게',
  'Middles evenly': '세로 가운데를 고르게',
  'Bottom edges evenly': '아래쪽 끝을 고르게',
  'Space across': '가로 간격',
  'Space down': '세로 간격',
  'Even out across': '가로 간격 고르게',
  'Even out down': '세로 간격 고르게',
  'Each other': '서로',
  Artboard: '대지',
  'One of them': '하나',
  'Line up to': '맞출 기준',
  'The one outlined stays. Press another on the photo to change it.':
    '굵은 테두리는 움직이지 않습니다. 사진에서 다른 것을 누르면 바뀝니다.',
  'More ways to even out': '고르게 하는 다른 방법',
  'Where they are': '지금 자리',
  'The photo': '사진 전체',
  'The artboard': '대지 전체',
  'Laid out in': '늘어놓는 모양',
  'Laid out over': '늘어놓을 곳',
  'The first at': '첫 번째 각도',
  'Facing out': '바깥을 보게',
  'Move right': '오른쪽으로',
  'Each about its': '저마다의 기준점',
  'Each by a different amount': '저마다 다르게',
  'Other amounts': '다시 섞기',
  'Place and size': '자리와 크기',
  'Point the numbers are of': '숫자의 기준점',
  Eraser: '지우개',
  'Steady hand': '손떨림 보정',
  'No paint to take away': '지울 칠이 없습니다',
  'Pick a layer of paint first. This takes away what is painted on it.':
    '칠한 레이어를 먼저 고르세요. 거기에 칠한 것을 지웁니다.',
};
