import type { Messages } from './messages';

// packages/editor: the photos (entities/photo) and opening, download, compare and layer edits.
export const editorPhoto: Messages = {
  // Where the editor runs, as the host says it (shared/host).
  'this browser': '이 브라우저',
  'This browser': '이 브라우저',
  'this tab': '이 탭',

  // entities/photo
  '“{photo}” could not be calculated, so nothing was saved: {why}':
    '“{photo}” 사진을 계산하지 못해 저장하지 않았습니다: {why}',
  '“{layer}” couldn’t be drawn, so the pixels would be without it: {why}':
    '“{layer}” 레이어를 그리지 못해 픽셀에서 빠지게 됩니다: {why}',
  '“{layer}” of {photo} couldn’t be drawn, so the pixels would be without it: {why}':
    '{photo}의 “{layer}” 레이어를 그리지 못해 픽셀에서 빠지게 됩니다: {why}',
  'This tool is not available.': '이 도구는 사용할 수 없습니다.',
  'The photo could not be processed.': '사진을 처리하지 못했습니다.',

  // features/open-photo
  'Drop to open': '놓아서 열기',
  'Open a photo': '사진 열기',
  'New canvas': '새 캔버스',
  'A blank canvas to compose on with text, shapes and images.':
    '텍스트, 도형, 이미지를 올려 구성하는 빈 캔버스입니다.',
  Size: '크기',
  'Width (px)': '너비 (px)',
  'Height (px)': '높이 (px)',
  Background: '배경',
  White: '흰색',
  'Black {{color}}': '검정',
  Transparent: '투명',
  Color: '색',
  Cancel: '취소',
  'Couldn’t make the canvas': '캔버스를 만들지 못했습니다',
  'The width must be a whole number of pixels from 1 to {max}.':
    '너비는 1에서 {max} 사이의 정수 픽셀이어야 합니다.',
  'The height must be a whole number of pixels from 1 to {max}.':
    '높이는 1에서 {max} 사이의 정수 픽셀이어야 합니다.',
  'This device can’t draw a canvas.':
    '이 기기에서는 캔버스를 그릴 수 없습니다.',
  // Also a blend mode's name in the engine: one Korean has to do for both.
  'Screen {{canvas-size}}': '화면',
  'Instagram post': 'Instagram 게시물',
  'Instagram story': 'Instagram 스토리',
  Square: '정사각형',
  'A4 print': 'A4 인쇄',
  'YouTube thumbnail': 'YouTube 썸네일',
  'US Letter': 'US 레터',
  'Open a photo first': '먼저 사진을 여세요',
  'Then drop {name} again to add its swatches to the photo.':
    '그런 다음 {name} 파일을 다시 놓으면 그 견본 색이 사진에 추가됩니다.',
  'No colors were found in it.': '파일에서 색을 찾지 못했습니다.',
  'The photo has these swatches already': '사진에 이 견본 색이 이미 있습니다',
  '1 swatch added': '견본 색 1개를 추가했습니다',
  '{count} swatches added': '견본 색 {count}개를 추가했습니다',
  'Couldn’t read {name}': '{name} 파일을 읽지 못했습니다',
  'It is not a .cube file.': '.cube 파일이 아닙니다.',
  '1 file skipped': '파일 1개를 건너뛰었습니다',
  '{count} files skipped': '파일 {count}개를 건너뛰었습니다',
  'Open JPEG, PNG, WebP, AVIF, HEIC, TIFF, OpenEXR, camera RAW, SVG, PSD, PDF, video or audio files.':
    'JPEG, PNG, WebP, AVIF, HEIC, TIFF, OpenEXR, 카메라 RAW, SVG, PSD, PDF, 비디오, 오디오 파일을 여세요.',
  '{name} is silent here': '{name} — 소리가 나지 않습니다',
  '{device} can’t play its sound ({codec}).':
    '{device}에서 이 소리({codec})를 재생할 수 없습니다.',
  '{device} can’t play {codec}. Save it as H.264 (MP4) and try again.':
    '{device}에서 재생할 수 없는 형식입니다({codec}). H.264(MP4)로 저장한 뒤 다시 시도하세요.',
  '{device} can’t play {codec}. Save it as MP3 or WAV and try again.':
    '{device}에서 재생할 수 없는 형식입니다({codec}). MP3나 WAV로 저장한 뒤 다시 시도하세요.',
  '{device} can’t play this video. Try an MP4 or WebM file.':
    '{device}는 이 비디오를 재생할 수 없습니다. MP4나 WebM 파일로 해 보세요.',
  Audio: '오디오',
  'Then drop {name} again to put its sound on the video.':
    '그런 다음 {name} 파일을 다시 놓으면 그 소리가 비디오에 들어갑니다.',
  '{device} can’t play this sound. Try an MP3, M4A or WAV file.':
    '{device}는 이 소리를 재생할 수 없습니다. MP3, M4A, WAV 파일로 해 보세요.',
  '{device} can’t make videos.': '{device}는 비디오를 만들 수 없습니다.',
  '{device} can’t make videos of this size.':
    '{device}는 이 크기의 비디오를 만들 수 없습니다.',
  '{device} can’t make the video’s sound.':
    '{device}는 비디오의 소리를 만들 수 없습니다.',
  'Then drop {name} again to set its text in that font.':
    '그런 다음 {name} 파일을 다시 놓으면 그 글꼴로 글자를 쓸 수 있습니다.',
  'Added the font {name}': '{name} 글꼴을 더했습니다',
  'This photo’s text can use the font now.':
    '이제 이 사진의 글자에 이 글꼴을 쓸 수 있습니다.',
  'This file isn’t a font this app can draw. Try a TTF, OTF or WOFF file.':
    '이 앱이 그릴 수 있는 글꼴 파일이 아닙니다. TTF, OTF, WOFF 파일로 해 보세요.',
  'It is not a PDF file, it is locked, or it is damaged. The first PDF needs a connection.':
    'PDF 파일이 아니거나, 잠겨 있거나, 손상되었습니다. 처음 여는 PDF는 인터넷 연결이 필요합니다.',
  'Save it in Illustrator with Create PDF Compatible File on. The first one needs a connection.':
    'Illustrator에서 PDF 호환 파일 만들기를 켜고 저장하세요. 처음 열 때는 인터넷 연결이 필요합니다.',
  'Developing the RAW photo…': 'RAW 사진 현상 중…',
  'Developing {count} RAW photos…': 'RAW 사진 {count}장 현상 중…',
  'Converting the HEIC photo…': 'HEIC 사진 변환 중…',
  'Converting {count} HEIC photos…': 'HEIC 사진 {count}장 변환 중…',
  'Opening the photo…': '사진 여는 중…',
  'Exporting the photo…': '사진 내보내는 중…',
  'Exporting {count} photos…': '사진 {count}장 내보내는 중…',
  '1 file exported': '파일 1개를 내보냈습니다',
  '{count} files exported': '파일 {count}개를 내보냈습니다',
  'A file is as large as {device} makes one for now, {most} px a side: smaller than asked.':
    '파일 하나는 지금 {device}에서 만들 수 있는 가장 큰 크기(한 변 {most} px)라 요청보다 작습니다.',
  '{count} files are as large as {device} makes one for now, {most} px a side: smaller than asked.':
    '파일 {count}개는 지금 {device}에서 만들 수 있는 가장 큰 크기(한 변 {most} px)라 요청보다 작습니다.',
  // shared/lib/smaller
  '“{layer}” couldn’t be drawn and isn’t in it: {why}':
    '“{layer}” 레이어를 그리지 못해 빠졌습니다: {why}',
  '“{layer}” of {photo} couldn’t be drawn and isn’t in it: {why}':
    '{photo}의 “{layer}” 레이어를 그리지 못해 빠졌습니다: {why}',
  '1 more layer couldn’t be drawn.': '그리지 못한 레이어가 1개 더 있습니다.',
  '{count} more layers couldn’t be drawn.':
    '그리지 못한 레이어가 {count}개 더 있습니다.',
  'A PDF/X page is at most {most} inches a side, so this {askedWidth} × {askedHeight} in page is drawn at {width} × {height} in. Its pixels are all there; a plain PDF keeps its size.':
    'PDF/X 쪽은 한 변이 최대 {most}인치라서 {askedWidth} × {askedHeight}인치 쪽을 {width} × {height}인치로 그렸습니다. 픽셀은 모두 그대로이고, 일반 PDF는 원래 크기를 지킵니다.',
  'The video is {width} × {height} px: {device} makes videos up to that size, not the {askedWidth} × {askedHeight} px asked.':
    '비디오는 {width} × {height} px입니다. {device}에서는 이 크기까지 만들 수 있어 요청한 {askedWidth} × {askedHeight} px보다 작습니다.',
  'The pages are at {ppi} ppi, not the {asked} ppi asked: a page is at most {most} px a side for now, so its paper size is kept.':
    '쪽은 요청한 {asked} ppi가 아니라 {ppi} ppi입니다. 지금은 쪽의 한 변이 최대 {most} px라서 종이 크기를 지켰습니다.',
  'The canvas is {width} × {height} px, as large as one is for now, not the {askedWidth} × {askedHeight} px asked.':
    '캔버스는 지금 만들 수 있는 가장 큰 {width} × {height} px입니다. 요청한 {askedWidth} × {askedHeight} px보다 작습니다.',
  'A 16-bit file holds 0–1 a sample, so light brighter than white and colors outside sRGB are cut to its edge. 32 bits keep them.':
    '16비트 파일은 샘플마다 0–1만 담아서 하양보다 밝은 빛과 sRGB 밖의 색은 끝에서 잘렸습니다. 32비트는 그대로 지킵니다.',
  'Couldn’t export the photos': '사진을 내보내지 못했습니다',
  'Saving the slices…': '분할 영역 저장 중…',
  'Couldn’t save the slices': '분할 영역을 저장하지 못했습니다',
  '1 file was left out: it is there already.':
    '파일 1개는 이미 있어서 뺐습니다.',
  '{count} files were left out: they are there already.':
    '파일 {count}개는 이미 있어서 뺐습니다.',
  'Export 1 file': '파일 1개 내보내기',
  'Making the book…': '책 만드는 중…',
  'Making before and after…': '전과 후를 만드는 중…',
  'Before and after saved': '전과 후를 저장했습니다',
  'Couldn’t make before and after': '전과 후를 만들지 못했습니다',
  'Check that the photos are open, then try again.':
    '사진이 열려 있는지 확인한 뒤 다시 시도하세요.',
  'Book saved: {count} pages': '책을 저장했습니다: {count}쪽',
  'Couldn’t make the book': '책을 만들지 못했습니다',
  'Making the web gallery…': '웹 갤러리 만드는 중…',
  'Web gallery saved: {count} photos':
    '웹 갤러리를 저장했습니다: 사진 {count}장',
  'Couldn’t make the web gallery': '웹 갤러리를 만들지 못했습니다',
  'Couldn’t use the printer profile': '프린터 프로필을 쓰지 못했습니다',
  'Then drop {name} again to see the photo as that printer prints it.':
    '그런 다음 {name}을(를) 다시 놓으면 그 프린터로 인쇄한 모습이 보입니다.',
  'Making the slideshow…': '슬라이드쇼 만드는 중…',
  'Slideshow saved': '슬라이드쇼를 저장했습니다',
  'Couldn’t make the slideshow': '슬라이드쇼를 만들지 못했습니다',
  'Check that the photos are open, or save it as a PDF, then try again.':
    '사진이 열려 있는지 확인하거나 PDF로 저장한 뒤 다시 시도하세요.',
  'Making the print…': '인쇄 파일 만드는 중…',
  '1 page printed to a file': '1쪽을 파일로 인쇄했습니다',
  '{count} pages printed to a file': '{count}쪽을 파일로 인쇄했습니다',
  'Couldn’t make the print': '인쇄 파일을 만들지 못했습니다',
  'Check that the photos are open and fit the page, then try again.':
    '사진이 열려 있고 쪽에 들어가는지 확인한 뒤 다시 시도하세요.',
  'Check that they are open, then try again.':
    '사진이 열려 있는지 확인한 뒤 다시 시도하세요.',
  'Opening {count} photos…': '사진 {count}장 여는 중…',
  "Couldn't open {name}": '{name} 파일을 열지 못했습니다',
  'It was saved by a newer version of the app. Update the app to open it.':
    '더 새로운 버전의 앱에서 저장한 파일입니다. 앱을 업데이트한 뒤 여세요.',
  "It was saved by an earlier version of the app, which this one doesn't read.":
    '이전 버전의 앱에서 저장한 파일이라 이 버전에서는 읽지 못합니다.',
  'There isn’t room on the disk to open this project.':
    '디스크에 이 프로젝트를 열 자리가 없습니다.',
  'It is not a project file, or it is damaged.':
    '프로젝트 파일이 아니거나 손상되었습니다.',
  // features/open-photo: SVG files come in as layers (engine readSvg says what it leaves out).
  'It is not an SVG file, or it is damaged.':
    'SVG 파일이 아니거나 손상되었습니다.',
  'Some of {name} did not come in': '{name}의 일부를 가져오지 못했습니다',
  '{name} opened smaller': '{name}을(를) 줄여서 열었습니다',
  'It is {width} × {height} px, and a canvas holds {most} px a side for now. Its vectors are all there, scaled to fit.':
    '크기가 {width} × {height} px인데, 지금 캔버스는 한 변 {most} px까지입니다. 벡터는 모두 그대로이고 맞게 줄였습니다.',
  'clip paths': '클리핑 패스',
  masks: '마스크',
  'filter effects other than blurs, shadows and color changes':
    '흐림·그림자·색 바꾸기가 아닌 필터 효과',
  'more than one shadow of a kind (the first is kept)':
    '같은 종류의 그림자 둘 이상(첫 그림자만 남김)',
  'pattern fills (their first color)': '패턴 채우기(첫 색으로)',
  'clip paths within clip paths (the inner one is kept)':
    '클리핑 패스 안의 클리핑 패스(안쪽 것만 남김)',
  'radial gradients off the middle (drawn from the middle)':
    '가운데를 벗어난 방사형 그라데이션(가운데에서 시작)',
  'linked pictures (only pictures inside the file come in)':
    '링크된 그림(파일 안의 그림만 가져옴)',
  'SVG pictures inside the file': '파일 안의 SVG 그림',
  'skewed pictures': '기울인 그림',
  'skewed text': '기울인 글자',
  'text on a path': '패스 위의 글자',
  'mixed styles within one text (the first style is kept)':
    '한 글자 안의 여러 스타일(첫 스타일만 남김)',
  'other kinds of elements': '그 밖의 요소',
  'the rest of a drawing that repeats itself too many times':
    '너무 많이 반복되는 그림의 나머지',
  // Photoshop files (.psd) come in as layers (doc psdLayers says what it leaves out).
  'It is not a Photoshop file.': '포토샵 파일이 아닙니다.',
  'It is damaged or cut short: neither its layers nor its picture can be read.':
    '파일이 손상되었거나 잘렸습니다. 레이어도 그림도 읽을 수 없습니다.',
  'the layers, which are damaged (as the picture they made)':
    '손상된 레이어들(레이어가 이루던 그림 하나로)',
  'Opening Photoshop files needs a connection the first time. Check your connection and try again.':
    '포토샵 파일을 처음 열 때는 인터넷 연결이 필요합니다. 연결 상태를 확인하고 다시 시도하세요.',
  'warped, vertical or path text (as pixels)':
    '뒤틀거나 세로로 쓰거나 패스 위에 쓴 글자(픽셀로)',
  'text with mixed styles (as pixels)': '여러 스타일이 섞인 글자(픽셀로)',
  'stretched, skewed or italic text (as pixels)':
    '늘이거나 기울이거나 이탤릭인 글자(픽셀로)',
  'text in fonts this app doesn’t have (as pixels)':
    '이 앱에 없는 글꼴의 글자(픽셀로)',
  'text styles this app doesn’t have (as pixels)':
    '이 앱에 없는 글자 스타일(픽셀로)',
  'the file’s other parts (only its first picture came in)':
    '파일의 다른 부분(첫 그림만 가져옴)',
  'vector mask shapes that intersect or exclude':
    '교차하거나 제외하는 벡터 마스크 모양',
  'blend modes this app doesn’t have (as Normal)':
    '이 앱에 없는 블렌드 모드(표준으로)',
  'clipping masks on what did not come in':
    '가져오지 못한 레이어에 걸린 클리핑 마스크',
  'color lookups other than .cube files': '.cube 파일이 아닌 색상 검색',
  'adjustment layers of kinds this app doesn’t have':
    '이 앱에 없는 종류의 조정 레이어',
  'shape gradients other than linear and radial (as linear)':
    '선형·방사형이 아닌 모양 그라데이션(선형으로)',
  'see-through shape gradients (solid)': '투명한 모양 그라데이션(불투명하게)',
  'shape outlines in a gradient or pattern (as a color)':
    '그라데이션이나 패턴인 모양 윤곽선(색으로)',
  'see-through shape outlines (as solid)': '투명한 모양 윤곽선(불투명하게)',
  'shape outlines’ own blend modes (as Normal)':
    '모양 윤곽선만의 블렌드 모드(표준으로)',
  'dash patterns longer than three dashes': '선이 셋보다 많은 점선 패턴',
  'more than one shadow, stroke or color overlay of a kind':
    '같은 종류가 둘 이상인 그림자, 획, 색상 오버레이',
  'blend modes of layer styles (as Normal)':
    '레이어 스타일의 블렌드 모드(표준으로)',
  'contours of their own (as Linear)': '직접 만든 윤곽(선형으로)',
  'pattern strokes (as a color)': '패턴 획(색으로)',
  'noise gradient strokes (as a color)': '노이즈 그라데이션 획(색으로)',
  'pattern overlays': '패턴 오버레이',
  'Blend If on more than one channel (the first)':
    '여러 채널의 혼합 조건(첫 채널만)',
  'see-through gradient overlays (solid)':
    '투명한 그라데이션 오버레이(불투명하게)',
  'stroke embosses (as an inner bevel)': '획 엠보스(내부 경사로)',
  'warped smart objects (as pixels)': '뒤틀린 고급 개체(픽셀로)',
  'smart filters this app doesn’t have (as pixels)':
    '이 앱에 없는 고급 필터(픽셀로)',
  'smart objects linked to files outside (as pixels)':
    '바깥 파일에 연결된 고급 개체(픽셀로)',
  'smart objects holding vector art (as pixels)':
    '벡터 아트를 담은 고급 개체(픽셀로)',
  'more masks on one layer than it can keep':
    '한 레이어에 담을 수 있는 것보다 많은 마스크',
  // Project files (.toollyst).
  'Project saved': '프로젝트를 저장했습니다',
  'Project saved without some pixels': '일부 픽셀 없이 프로젝트를 저장했습니다',
  'What {names} drew from wasn’t open or found, so they draw nothing in it.':
    '{names}이(가) 읽는 사진이나 파일이 열려 있지 않거나 없어서 프로젝트에서는 비어 보입니다.',
  'Couldn’t save the project': '프로젝트를 저장하지 못했습니다',
  'This HEIC photo couldn’t be converted. Check your connection, or try another photo.':
    '이 HEIC 사진을 변환하지 못했습니다. 연결 상태를 확인하거나 다른 사진으로 시도하세요.',
  'This RAW photo couldn’t be developed. Check your connection, or open it in the app for Mac.':
    '이 RAW 사진을 현상하지 못했습니다. 연결 상태를 확인하거나 Mac 앱에서 여세요.',
  'The file may be damaged. Try another photo.':
    '파일이 손상되었을 수 있습니다. 다른 사진으로 시도하세요.',
  'Opened at a smaller size': '더 작은 크기로 열었습니다',
  '{count} photos opened at a smaller size':
    '사진 {count}장을 더 작은 크기로 열었습니다',
  '{name} is {from}. {device} edits it at {to}, and saves it at that size.':
    '{name}의 크기는 {from}입니다. {device}에서는 {to} 크기로 편집하고 저장합니다.',
  'They are larger than {device} can edit, so they are edited and saved at the largest size it can.':
    '{device}에서 편집할 수 있는 크기보다 커서, 가능한 가장 큰 크기로 편집하고 저장합니다.',

  // features/download-image
  'Couldn’t download': '다운로드하지 못했습니다',
  'Couldn’t make the ZIP': 'ZIP을 만들지 못했습니다',
  'Download the photos one by one instead.':
    '대신 사진을 하나씩 다운로드하세요.',
  Share: '공유',
  'Preparing {count} photos…': '사진 {count}장 준비 중…',
  '1 file saved as a ZIP': '파일 1개를 ZIP으로 저장했습니다',
  '{count} files saved as a ZIP': '파일 {count}개를 ZIP으로 저장했습니다',
  Original: '원본',
  'Full size': '원본 크기',
  Small: '작게',
  'For chats': '채팅용',

  // features/edit-steps
  'Use these layers on all photos': '이 레이어를 모든 사진에 사용',
  Undo: '실행 취소',
  'Remove {name}': '{name} 삭제',

  // features/add-layer: a picture put on the photo
  'Put a JPEG, PNG or WebP picture on the photo.':
    '사진에는 JPEG, PNG, WebP 그림을 넣을 수 있습니다.',
  Picture: '그림',

  // features/compare-view
  'Compare position': '비교 위치',
  '{name}, before': '{name}, 전',

  // features/canvas-handles
  'The layer you were moving was removed': '옮기던 레이어가 삭제되었습니다',
  // The photo moved under what is on it.
  'What is on the photo may have moved': '얹은 것의 자리가 달라질 수 있습니다',
  'This moves the photo under them. To keep things in place, undo, do this first, then add the rest.':
    '얹은 것 아래의 사진이 옮겨집니다. 자리를 지키려면 실행을 취소하고, 이것을 먼저 한 뒤 나머지를 얹으세요.',
  'The photo went back under them. Undo puts it as it was.':
    '얹은 것 아래의 사진이 전의 자리로 돌아갔습니다. 실행을 취소하면 그대로입니다.',
  'The photo moved under them. Undo puts it back.':
    '얹은 것 아래의 사진이 옮겨졌습니다. 실행을 취소하면 돌아옵니다.',
  'Its frame doesn’t lean with the photo: {names}':
    '사진과 함께 기울지 않는 영역: {names}',
  'Its middle is on the same place, its sides stay level. See that it still covers what it should.':
    '가운데는 같은 곳이고 변은 수평 그대로입니다. 덮을 곳을 덮고 있는지 보세요.',
  // What is done with a selection.
  'That is more than half of the photo': '사진의 절반이 넘습니다',
  'Nothing was erased': '지우지 않았습니다',
  'The model that fills the gap isn’t on this device yet. Take Erase to get it.':
    '빈자리를 채우는 모델이 아직 이 기기에 없습니다. 지우기를 쥐면 받을 수 있습니다.',
  'What is erased is filled from the rest of it. Remove the background, or fill it with a color.':
    '지운 자리는 남은 사진으로 채웁니다. 배경을 지우거나 색으로 채우세요.',
  'This layer shows by how light another one is, so a part of it can’t be hidden.':
    '다른 레이어의 밝기로 가려진 레이어라 일부만 가릴 수 없습니다.',
  'The layer it is on is locked or hidden.':
    '그 레이어가 잠겨 있거나 숨겨져 있습니다.',
  'Erasing what is selected…': '고른 것 지우는 중…',
  'A model fills where things were. It downloads once, {size}. The photo stays on this device.':
    '모델이 지운 자리를 채웁니다. 한 번만 받습니다({size}). 사진은 이 기기를 떠나지 않습니다.',
  'Ready to erase': '이제 지울 수 있습니다',
  'The layer it is on is locked. Unlock it first.':
    '그 레이어가 잠겨 있습니다. 먼저 잠금을 푸세요.',
  'The layer it is on is hidden. Show it first.':
    '그 레이어가 숨겨져 있습니다. 먼저 보이게 하세요.',
  'There is no photo here. Select a layer first.':
    '여기에는 사진이 없습니다. 레이어를 고르세요.',
  'A part of this layer can’t be hidden.':
    '이 레이어는 일부만 가릴 수 없습니다.',
  'It is being erased already': '이미 지우는 중입니다',
  'Filling what is selected…': '고른 곳 채우는 중…',
  'Removing the background…': '배경 지우는 중…',
  'Cropping…': '자르는 중…',
  'All of the picture is selected already.':
    '사진 전체를 골라서 자를 것이 없습니다.',
  'This layer is locked. Unlock it first.':
    '레이어가 잠겨 있습니다. 먼저 잠금을 푸세요.',
  'The mask couldn’t be drawn.': '마스크를 그리지 못했습니다.',
  // What is said of a photo asked to straighten itself.
  'Nothing in the photo is long enough to go by, so it is as it was. Draw lines along its walls, or level it with Auto level in the crop.':
    '기준으로 삼을 줄이 없어 그대로 두었습니다. 벽이 있으면 벽을 따라 선을 긋고, 기울기만 맞추려면 자르기의 자동 수평을 쓰세요.',
  'These values can’t stand all of its walls up, so the photo is as it was. Draw lines to choose which to stand up.':
    '이 사진의 벽은 이 값들로 다 세울 수 없어 그대로 두었습니다. 선을 그어 세울 벽을 고르세요.',
  'Something done after the lens moves the photo, so its lines can’t be placed. Hide the wide angle correction, trim or frame first.':
    '렌즈 뒤에서 사진을 옮기는 것이 있어 선의 자리를 알 수 없습니다. 광각 보정, 여백 잘라 내기, 상품 틀을 먼저 숨기세요.',
  'The photo is straight already.': '이미 곧습니다.',
  'No face was found, so the photo is as it was. Drag Edge stretch until what is near the edges looks right.':
    '얼굴을 찾지 못해 그대로 두었습니다. 가장자리가 자연스러워 보일 때까지 가장자리 펴기를 끄세요.',
  'No face is stretched, so the photo is as it was.':
    '늘어난 얼굴이 없어 그대로 두었습니다.',
  'A face in a corner stays a little stretched, as the lines are kept straight. Set Keeps to Round faces for it.':
    '선을 곧게 지켜서 모서리의 얼굴은 조금 늘어나 있습니다. 지킬 것을 둥근 얼굴로 바꾸면 펴집니다.',
  'Faces couldn’t be looked for. Drag Edge stretch by hand.':
    '얼굴을 찾지 못했습니다. 가장자리 펴기를 직접 끄세요.',
  'The file doesn’t say how wide its lens is, so it was taken for 24 mm. Drag Edge stretch if faces look too thin or too wide.':
    '파일에 렌즈의 넓이가 없어 24 mm로 보았습니다. 얼굴이 홀쭉하거나 넓어 보이면 가장자리 펴기를 끄세요.',
  'Only its walls were stood up. What lies level is as it was.':
    '벽만 세웠습니다. 가로는 맞추지 않았습니다.',
  'Its walls are stood up only part of the way: more would cut too much away, or the sliders end.':
    '벽을 한도까지만 세웠습니다. 더 세우면 사진이 너무 잘리거나 슬라이더의 끝을 넘습니다.',
  'No clear horizon was found, so the photo is as it was. Draw a line along something level instead.':
    '뚜렷한 수평선을 찾지 못해 그대로 두었습니다. 수평이어야 할 것을 따라 선을 그으세요.',
  'The photo is level already.': '이미 수평입니다.',
  // Photos made into files with settings
  'Export with settings…': '설정으로 내보내기…',
  'More settings…': '더 많은 설정…',
  'Making the file…': '파일 만드는 중…',
  'The file as it will be, made just now.': '지금 만들어 본 실제 파일입니다.',
  'Export 1 photo': '사진 1장 내보내기',
  'Export {count} photos': '사진 {count}장 내보내기',
  'Export {count} files': '파일 {count}개 내보내기',
  'Photo before': '이전 사진',
  'Photo after': '다음 사진',
  'the first of {count} files': '파일 {count}개 중 첫째',
  'Its two pictures don’t lie one on the other: it was bent, or cut by what it shows.':
    '두 그림이 겹치지 않습니다. 사진이 휘었거나, 보이는 것에 맞춰 잘렸습니다.',
  'One a page': '한 쪽에 한 장',
  'To the edges': '끝까지 가득',
  'In turn': '번갈아',
  'Many small': '작게 여러 장',
  'Dark squares': '어두운 네모',
  'Light, as they are': '밝게, 원래 비율로',
  'Beside each other': '나란히',
  'One over the other': '위아래로',
  'One picture, parted': '한 장을 갈라서',
  'Making the pages…': '만드는 중…',
  'Couldn’t make it': '만들지 못했습니다',
  '{name} is saved': '{name} 저장함',
  '1 file is in {folder}': '{folder} 폴더에 파일 1개',
  '{count} files are in {folder}': '{folder} 폴더에 파일 {count}개',
  'Getting the pages ready…': '인쇄할 쪽 만드는 중…',
  'Couldn’t print': '인쇄하지 못했습니다',
  'The gallery as it will be': '만들어질 갤러리',
  'Its own pages: press a photo, or the arrow keys.':
    '진짜 페이지입니다. 사진을 누르거나 방향키로 넘겨 보세요.',
  'On a phone': '휴대폰에서',
  'On a computer': '컴퓨터에서',
  'Fill the place': '칸을 채우기',
  'Under each photo': '사진 아래',
  'Words under each photo': '사진 아래에 쓸 글',
  Letters: '글자',
  'All on a page': '한 쪽에 모두',
  Package: '크기별 묶음',
  Marks: '표시',
  'My own': '직접',
  Lying: '가로로',
  Between: '사이',
  'Each photo': '사진마다',
  'Turn it if larger': '돌려서 크게',
  'One photo a page': '쪽마다 한 사진',
  Margins: '여백',
  'Line round photos': '사진 테두리',
  'Page numbers': '쪽 번호',
  'Where to cut': '자를 곳',
  'On every page': '모든 쪽에',
  'Words on every page': '모든 쪽에 쓸 글',
  'For paper': '종이에 맞추기',
  '7 × 7 in': '7 × 7인치',
  '8 × 10 in': '8 × 10인치',
  '10 × 8 in': '10 × 8인치',
  '13 × 11 in': '13 × 11인치',
  '12 × 12 in': '12 × 12인치',
  'Across two': '두 쪽에 걸쳐',
  One: '한 장',
  'Two in a row': '두 장 나란히',
  'Two, stacked': '두 장 위아래',
  Three: '세 장',
  Four: '네 장',
  Six: '여섯 장',
  'A photo behind': '뒤에 깔 사진',
  Which: '어느 사진',
  'Page {number}': '{number}쪽',
  'The cover': '표지',
  'Its photos': '사진 배치',
  'As the rest': '나머지처럼',
  'Words on this page': '이 쪽에 쓸 글',
  'More where bound': '묶는 쪽 더하기',
  'Bleed, cut off': '재단 여백',
  'Words this far in': '안전선',
  'Begin with a cover': '표지로 시작',
  'Its title': '제목',
  'Every page': '모든 쪽',
  'Cover in its own file': '표지는 따로 저장',
  'Wide, 1080p': '가로, 1080p',
  'Wide, 4K': '가로, 4K',
  'Upright, 4:5': '세로, 4:5',
  'Upright, 9:16': '세로, 9:16',
  Time: '시간',
  'Into the next': '다음으로 넘어감',
  Music: '음악',
  'No music': '음악 빼기',
  Loudness: '음량',
  'As long as the music': '음악 길이에 맞추기',
  'Pick music…': '음악 고르기…',
  'Words on each photo': '사진마다 쓸 글',
  'Remove these words': '이 글 지우기',
  'A title first': '처음에 제목',
  'The title first': '처음 제목',
  'A title last': '끝에 제목',
  'The title last': '끝 제목',
  'Frames a second': '초당 프레임',
  Squares: '네모',
  'As they are': '원래 비율',
  'Sans serif': '고딕',
  'What it is about': '설명',
  'Its language': '언어',
  'A link to save it': '저장 링크',
  Thumbnails: '작은 사진',
  Typeface: '글꼴',
  'Thumbnail’s': '작은 사진의 긴 변',
  'The two': '두 그림',
  'Where parted': '가르는 곳',
  'A word on each': '이름표',
  'On the one before': '전 그림에',
  'On the one after': '후 그림에',
  'Make it smaller': '작게 줄이기',
  '{name}, photo {n}': '{name}, {n}번째 사진',
  'Drag it onto another, or Alt with an arrow':
    '다른 사진 위로 끌거나 Alt와 방향키',
  'Pages for a printer, or to keep as a file.':
    '프린터로 보내거나 파일로 저장할 쪽입니다.',
  'Pages to be bound: a PDF any printer of books takes.':
    '인쇄소에 낼 수 있는 책을 PDF로 만듭니다.',
  'One photo after another, with music, as a video.':
    '사진을 차례로, 음악과 함께 비디오로 만듭니다.',
  'A site of the photos that opens anywhere.':
    '어디서나 열리는 사진 사이트를 만듭니다.',
  'Each photo as it came and as it is, in one picture.':
    '처음 사진과 지금 사진을 한 장에 담습니다.',
  'Save as a file…': '파일로 저장…',
  'Save the book…': '책 저장…',
  'Save the slideshow…': '슬라이드쇼 저장…',
  'Save the gallery…': '갤러리 저장…',
  'Save the pictures…': '그림 저장…',
  'Slide {number}': '슬라이드 {number}',
  '1 page': '1쪽',
  '{count} pages': '{count}쪽',
  'Words may be cut off: {pages}': '글이 잘릴 수 있음: {pages}',
  '{pages} · the coarsest photo is {ppi} ppi, and may look soft':
    '{pages} · 가장 거친 사진이 {ppi} ppi라 흐려 보일 수 있음',
  'This music couldn’t be read': '음악 파일을 읽지 못했습니다',
  'Print, book, slideshow': '인쇄·책·슬라이드쇼',
  'Print, book, slideshow…': '인쇄·책·슬라이드쇼…',
  'What they are made into': '만들 것',
  'Print…': '인쇄…',
  'No photo fits the page as set: make the margins smaller.':
    '이대로는 사진이 들어갈 자리가 없습니다. 여백을 줄여 보세요.',
  'Page before': '앞 쪽',
  'Page after': '다음 쪽',
  Pause: '멈춤',
  Play: '재생',
  Moment: '재생 위치',
  'On the whole screen': '화면 가득',
  'Couldn’t save the template': '틀을 저장하지 못했습니다',
  'There is a template by that name already.': '같은 이름의 틀이 있습니다.',
  'Make it as it is now': '지금 설정으로 바꾸기',
  Templates: '틀',
  'Template name': '틀 이름',
  'Keep as a template…': '틀로 저장…',
  '1 large with stroke': '크게 한 장, 테두리',
  '2×2 cells': '2×2',
  'Contact sheet': '콘택트 시트',
  '4×5 contact sheet': '콘택트 시트 4×5',
  'Fine art mat': '미술관 매트',
  Triptych: '세 폭',
  'Picture package': '크기별 여러 장',
  'Caption and rating': '설명과 별점',
  Simple: '단순하게',
  Widescreen: '가로 가득',
  'As last time': '지난번처럼',
  'Export with {name}': '{name}: 함께 내보내기',
  'One of the app’s own has this name.': '앱에 있는 사전 설정의 이름입니다.',
  'Save the changes': '바꾼 것 저장',
  changed: '바뀜',
  'Where to': '둘 곳',
  Downloads: '다운로드',
  'Not picked yet': '아직 고르지 않음',
  'Pick a folder…': '폴더 고르기…',
  'If one is there': '같은 이름이 있으면',
  'Give a new name': '새 이름으로',
  'Replace it': '바꾸기',
  'Leave it, skip': '건너뛰기',
  '1 file by these names is there already.':
    '같은 이름의 파일이 이미 1개 있습니다.',
  '{count} files by these names are there already.':
    '같은 이름의 파일이 이미 {count}개 있습니다.',
  'To the downloads: one file, or several in a ZIP.':
    '다운로드로 받습니다. 여럿이면 ZIP 하나입니다.',
  'You choose where to send them once they are ready.':
    '다 만들어지면 어디로 보낼지 고릅니다.',
  File: '파일',
  'One PDF': 'PDF 하나로',
  'Keep under a size': '용량 한도',
  'At most': '최대',
  'Bits a channel': '채널당 비트',
  'As the photo': '사진대로',
  'Color space': '색 공간',
  'Files of a photo': '사진마다 파일',
  'One file': '하나',
  'Cut in a grid': '격자로 나누기',
  'Own scales': '직접 정한 배율',
  'Columns × rows': '열 × 행',
  'Size by': '크기 기준',
  'As it is': '그대로',
  'Long side': '긴 변',
  'Short side': '짧은 변',
  'Within a box': '상자 안',
  Megapixels: '메가픽셀',
  Percent: '퍼센트',
  'Pixels on it': '픽셀 수',
  'Make smaller ones larger': '작은 사진 키우기',
  'Sharpen for': '볼 곳',
  'Matte paper': '무광 용지',
  'Glossy paper': '유광 용지',
  'File names': '파일 이름',
  Number: '번호',
  'Numbers from': '시작 번호',
  Watermark: '워터마크',
  'Watermark text': '워터마크 글',
  'Another picture…': '다른 그림…',
  'From the edge': '가장자리',
  'This picture couldn’t be read': '그림을 읽지 못했습니다',
  'Information in the file': '파일에 넣을 정보',
  Include: '넣을 것',
  'Who made it': '만든 사람',
  'What I wrote': '내가 쓴 것',
  'That and the camera': '카메라까지',
  'Where it was taken': '찍은 곳',
  'Exporting…': '내보내는 중…',
  '1 file is ready': '파일 1개가 준비됐습니다',
  '{count} files are ready': '파일 {count}개가 준비됐습니다',
  'In {folder}.': '{folder}에 있습니다.',
  '1 photo was left out: its file is there already.':
    '파일이 이미 있어 사진 1장은 건너뛰었습니다.',
  '{count} photos were left out: their files are there already.':
    '파일이 이미 있어 사진 {count}장은 건너뛰었습니다.',
  'A photo': '사진',
  '{name}: {why}': '{name}: {why}',
  '1 photo wasn’t exported': '사진 1장을 내보내지 못했습니다',
  '{count} photos weren’t exported': '사진 {count}장을 내보내지 못했습니다',
  'Couldn’t go on exporting': '내보내기를 이어 가지 못했습니다',
  'Its file isn’t where it was, or the disk isn’t connected.':
    '파일이 있던 곳에 없거나 디스크가 연결되지 않았습니다.',
  'It makes a video, an animation or a PDF: open it first.':
    '비디오, 애니메이션, PDF를 만드는 사진입니다. 먼저 여세요.',
  // Actions: edits recorded, played on many
  'Record an action': '액션 기록',
  'Recording · 1 step': '기록 중 · 1단계',
  'Recording · {count} steps': '기록 중 · {count}단계',
  Finish: '마치기',
  'No edit was recorded': '기록된 편집이 없습니다',
  'Keep as an action from here…': '여기부터 액션으로…',
  'Play an action…': '액션 하기…',
  'Couldn’t save the action': '액션을 저장하지 못했습니다',
  'Action {count}': '액션 {count}',
  'Action name': '액션 이름',
  '1 step': '1단계',
  'No actions yet. In the editor, choose Record an action in the photo’s menu, or keep the edits you have made from its history.':
    '아직 액션이 없습니다. 편집기에서 사진 메뉴의 “액션 기록”을 고르거나, 이미 한 편집을 기록에서 액션으로 두세요.',
  'To play one, select photos on Home and choose Play an action.':
    '홈에서 사진을 고르고 “액션 하기”를 누르면 그 사진들에 합니다.',
  'Play on 1 photo': '사진 1장에 하기',
  'Play on {count} photos': '사진 {count}장에 하기',
  'Playing {name}…': '{name} 하는 중…',
  'Played on 1 photo': '사진 1장에 했습니다',
  'Played on {count} photos': '사진 {count}장에 했습니다',
  'Move up': '위로',
  'Move down': '아래로',
  'Look again in each photo': '사진마다 다시 찾기',
  'Worked out from each photo': '사진마다 자동으로',
  'Made level in each photo': '사진마다 수평 맞추기',
  'Straightened in each photo': '사진마다 곧게 세우기',
  'Fitted to the faces in each photo': '사진마다 얼굴에 맞추기',
  'By the lens of each photo': '사진마다 그 렌즈로',
  'Made of each photo’s own pixels': '사진마다 그 픽셀로',
  'Of the first photo’s pixels: never played':
    '처음 사진의 픽셀이라 다른 사진에는 하지 않습니다',
  'Needs a step that is off, gone or after it':
    '필요한 단계가 꺼졌거나 없거나 뒤에 있습니다',
  '1 step passed by': '1단계 건너뜀',
  '{count} steps passed by': '{count}단계 건너뜀',
  '{step}: it is of the pixels of the photo it was recorded on.':
    '{step}: 기록한 사진의 픽셀이라 하지 않았습니다.',
  '{step}: what it changes isn’t in {count} of the photos.':
    '{step}: {count}장에는 바꿀 것이 없었습니다.',
  '{step}: nothing to go by was found in {count} of the photos.':
    '{step}: {count}장에서는 기준으로 삼을 것을 찾지 못했습니다.',
  '{count} more steps were passed by.': '그 밖에 {count}단계를 건너뛰었습니다.',
  // One photo's edits put on many
  'Copy edits': '편집 복사',
  'Paste edits': '편집 붙여넣기',
  'Paste edits…': '편집 붙여넣기…',
  'Paste its edits on the others…': '이 편집을 나머지 사진에…',
  'Change all open photos together': '열린 사진 모두 함께 바꾸기',
  'What changes together': '함께 바뀌는 것',
  'Changes go to all {count} photos': '사진 {count}장을 함께 바꾸는 중',
  'The crop, retouching and layers stay each photo’s own.':
    '자르기, 리터치, 레이어는 사진마다 그대로입니다.',
  'Profile and black & white': '프로필과 흑백',
  'Texture, clarity, saturation': '텍스처, 부분 대비, 채도',
  'Sharpening and noise': '선명도와 노이즈',
  'Local adjustments': '부분 보정',
  Retouching: '리터치',
  'Crop and straighten': '자르기와 수평',
  'Size and canvas': '크기와 캔버스',
  'Export settings': '내보내기 설정',
  'What is on an area of its own pixels stays with the copied photo.':
    '복사한 사진의 픽셀로 고른 영역에 한 것은 그 사진에 남습니다.',
  'What was done to faces stays with the copied photo.':
    '얼굴에 한 것은 복사한 사진에 남습니다.',
  'What takes from another photo stays with the copied photo.':
    '다른 사진에서 가져온 것은 복사한 사진에 남습니다.',
  'There are no edits to copy': '복사할 편집이 없습니다',
  'The photo couldn’t be read': '사진을 읽지 못했습니다',
  'Edits copied: {name}': '편집을 복사했습니다: {name}',
  'The disk is full.': '디스크가 가득 찼습니다.',
  'The folder is not there any more.': '폴더가 이제 그 자리에 없습니다.',
  'The system doesn’t let files be written there.':
    '그곳에는 파일을 쓸 수 없습니다.',
  'The file couldn’t be written.': '파일을 쓰지 못했습니다.',
  'The AVIF encoder could not be loaded. Check your connection and try again.':
    'AVIF 인코더를 불러오지 못했습니다. 인터넷 연결을 확인한 뒤 다시 해 보세요.',
  'Couldn’t save the preset': '사전 설정을 저장하지 못했습니다',
  'There is a preset by that name already.':
    '같은 이름의 사전 설정이 있습니다.',
  'A preset keeps none of these parts.':
    '고른 것 가운데 사전 설정으로 둘 수 있는 것이 없습니다.',
  '{name} is deleted': '{name}: 지웠습니다',
  'Preset name': '사전 설정 이름',
  'Keep as a preset…': '사전 설정으로 두기…',
  'Pasting edits…': '편집을 붙여넣는 중…',
  '1 photo couldn’t be read': '사진 1장을 읽지 못했습니다',
  '{count} photos couldn’t be read': '사진 {count}장을 읽지 못했습니다',
  'They are as they were. Their files may have moved, or the disk isn’t connected.':
    '그대로 두었습니다. 파일을 옮겼거나 디스크가 연결되지 않았을 수 있습니다.',
  'No photo changed': '바뀐 사진이 없습니다',
  'Edits pasted on 1 photo': '사진 1장에 편집을 붙여넣었습니다',
  'Edits pasted on {count} photos': '사진 {count}장에 편집을 붙여넣었습니다',
  '1 photo is as it was': '사진 1장을 되돌렸습니다',
  '{count} photos are as they were': '사진 {count}장을 되돌렸습니다',
  '1 was changed since, and stays.': '그 뒤에 바뀐 1장은 그대로 둡니다.',
  '{count} were changed since, and stay.':
    '그 뒤에 바뀐 {count}장은 그대로 둡니다.',
  '{name}: hold to see it before': '{name}: 누르고 있으면 붙이기 전',
  'Couldn’t be read': '읽지 못함',
  '{shown} of the {count} photos, as they will be. Hold one to see it before.':
    '{count}장 가운데 {shown}장에 붙인 모습입니다. 누르고 있으면 전이 보입니다.',
  'The photos as they will be. Hold one to see it before.':
    '사진에 붙인 모습입니다. 누르고 있으면 전이 보입니다.',
  'Nothing to paste yet. Choose Copy edits on a photo you have edited, then paste them here.':
    '아직 붙여넣을 것이 없습니다. 편집한 사진에서 “편집 복사”를 고른 다음 여기에 붙여넣으세요.',
  'Copied edits': '복사한 편집',
  'What goes': '붙여넣을 것',
  'Same brightness in each photo': '밝기를 사진마다 맞추기',
  'Each photo’s exposure is set by how bright it comes out, not by the same number.':
    '노출의 숫자가 아니라 사진이 나오는 밝기를 같게 맞춥니다.',
  'Paste on 1 photo': '1장에 붙여넣기',
  'Paste on {count} photos': '{count}장에 붙여넣기',
  'More for {name}': '{name} 더 보기',
  'Saturation and brightness': '채도와 밝기',
  'Saturation {saturation}, brightness {brightness}':
    '채도 {saturation}, 밝기 {brightness}',
  'Pick from the photo': '사진에서 찍기',
  'How the color is written': '색을 적는 방식',
  'No color': '색 없음',
  'The photo’s colors': '사진의 색',
  Swatches: '견본',
  'Keep this color': '이 색을 견본으로',
  'Picked lately': '최근 색',
  'Change the swatches': '견본 고치기',
  'It is not a library file.': '라이브러리 파일이 아닙니다.',
  'The photo is not open.': '사진이 열려 있지 않습니다.',
  'There is nothing on it to keep.': '둘 것이 없습니다.',
  'It is drawn from another layer. Keep that one with it, or make it pixels first.':
    '다른 레이어를 보고 그려집니다. 그 레이어도 함께 두거나, 먼저 픽셀로 만드세요.',
  '1 item came into the library': '라이브러리에 1개가 들어왔습니다',
  '{count} items came into the library':
    '라이브러리에 {count}개가 들어왔습니다',
  'The library has all of it already': '라이브러리에 이미 모두 있습니다',
  'Add has them, under Library.': '추가의 라이브러리에 있습니다.',
  'No sky was found in this photo.': '이 사진에서 하늘을 찾지 못했습니다.',
  'Few colors (PNG-8)': '적은 색 (PNG-8)',
  'Change a little': '조금씩 바꾸기',
  Presence: '질감',
  '{name}: much less': '{name}: 많이 줄이기',
  '{name}: a little less': '{name}: 조금 줄이기',
  '{name}: a little more': '{name}: 조금 늘리기',
  '{name}: much more': '{name}: 많이 늘리기',
  '{changed} of {total} changed. Hidden, locked or at its end, a value stays.':
    '{total}장 가운데 {changed}장이 바뀌었습니다. 숨기거나 잠근 값과 끝에 닿은 값은 그대로입니다.',
  '1 photo changed a little': '사진 1장을 조금 바꿈',
  '{count} photos changed a little': '사진 {count}장을 조금씩 바꿈',
  'No other photo was open before this one': '이 사진 전에 연 사진이 없습니다',
  '{name} has no edits to paste': '{name}에는 붙일 편집이 없습니다',
  'Your exported folders couldn’t be read':
    '내보낸 폴더의 목록을 읽지 못했습니다',
  'The folder is gone, or may not be written in.':
    '폴더가 없거나 쓸 수 없습니다.',
  '1 of {total} photos was edited since it was exported.':
    '사진 {total}장 가운데 1장을 내보낸 뒤에 고쳤습니다.',
  '{count} of {total} photos were edited since they were exported.':
    '사진 {total}장 가운데 {count}장을 내보낸 뒤에 고쳤습니다.',
  'Its {count} photos are as they are here.':
    '사진 {count}장이 모두 지금 모습 그대로입니다.',
  'These files were changed in the folder by something else. Write over them?':
    '폴더에서 다른 곳이 바꾼 파일입니다. 덮어쓸까요?',
  'Files changed in the folder': '폴더에서 바뀐 파일',
  'Write over them': '덮어쓰기',
  'Leave them': '그대로 두기',
  'Keep up no more': '그만 맞추기',
  'Show the folder': '폴더 보기',
  'Export all again': '모두 다시 내보내기',
  'Export 1 photo again': '1장 다시 내보내기',
  'Export {count} photos again': '{count}장 다시 내보내기',
  'Keep up with this folder: photos edited later can be exported to it again at a press.':
    '이 폴더를 계속 맞추기: 나중에 고친 사진만 한 번에 다시 내보낼 수 있습니다.',
  'The folder can’t be kept up with': '폴더를 계속 맞출 수 없습니다',
  'This DICOM file has no picture.': '이 DICOM 파일에는 그림이 없습니다.',
  'This DICOM file is broken.': 'DICOM 파일이 깨졌습니다.',
  'This JPEG XL file is not whole.': 'JPEG XL 파일이 끝까지 있지 않습니다.',
  'This Targa file ends too early.': 'Targa 파일이 중간에 끊겼습니다.',
  'This is not a picture file that is read here.':
    '읽을 수 있는 그림 파일이 아닙니다.',
  'This picture can’t be decoded.': '이 그림을 풀 수 없습니다.',
  'Your watched folders couldn’t be read': '지켜보는 폴더를 읽지 못했습니다',
  'The preset {name} is gone': '{name} 프리셋이 없습니다',
  'Photos of {folder} come in without it.':
    '{folder}의 사진은 프리셋 없이 들어옵니다.',
  '1 photo came in from {folder}': '{folder}에서 사진 1장이 들어왔습니다',
  '{count} photos came in from {folder}':
    '{folder}에서 사진 {count}장이 들어왔습니다',
  'The list of small copies couldn’t be read':
    '작은 사본 목록을 읽지 못했습니다',
  '{name} is on its small copy': '{name}을(를) 작은 사본으로 열었습니다',
  'Its file isn’t here now, so it shows {side} px a side. Your edits go on the photo itself once it is back.':
    '지금은 원본 파일이 없어 긴 변 {side}px로 보입니다. 원본이 돌아오면 편집이 원본에 그대로 들어갑니다.',
  '{name} is here again': '{name} 원본이 돌아왔습니다',
  'Your edits go on the photo itself.': '편집이 원본에 그대로 들어갑니다.',
  'Use the photo': '원본으로 열기',
  'It is made from the small copy, {side} px a side: the photo’s own file isn’t here. Export it again once it is.':
    '원본 파일이 없어 긴 변 {side}px인 작은 사본으로 만들었습니다. 원본이 있을 때 다시 내보내세요.',
  'Making small copies…': '작은 사본을 만드는 중…',
  '1 photo is kept small too': '사진 1장의 작은 사본을 두었습니다',
  '{count} photos are kept small too':
    '사진 {count}장의 작은 사본을 두었습니다',
  'You can edit them while their files are away.':
    '원본 파일이 없을 때도 고칠 수 있습니다.',
  'The small copies couldn’t be kept': '작은 사본을 두지 못했습니다',
  'The photos couldn’t be brought in': '사진을 들여오지 못했습니다',
  'Looking for photos…': '사진 찾는 중…',
  'Looking at the file…': '파일 보는 중…',
  'Bringing photos in…': '사진 들여오는 중…',
  'Each place they were is looked at.': '사진이 있던 자리를 하나씩 봅니다.',
  'Export the library': '라이브러리 내보내기',
  'Export as a library': '라이브러리로 내보내기',
  '1 photo with its edits, stars, keywords, collections and history, in one file to bring in on another computer.':
    '사진 1장의 편집, 별, 키워드, 모음, 기록을 파일 하나에 담아 다른 컴퓨터에서 들여옵니다.',
  '{count} photos with their edits, stars, keywords, collections and history, in one file to bring in on another computer.':
    '사진 {count}장의 편집, 별, 키워드, 모음, 기록을 파일 하나에 담아 다른 컴퓨터에서 들여옵니다.',
  'The photos themselves too': '사진 파일도 함께',
  '{size}, in a folder beside the file.': '{size}, 파일 옆의 폴더에 둡니다.',
  'In a folder beside the file.': '파일 옆의 폴더에 둡니다.',
  'The photos themselves don’t go in it. Take them along as they are, and find them there once.':
    '사진 파일은 담기지 않습니다. 따로 옮긴 뒤 거기서 한 번만 찾아 주세요.',
  'Who is in them': '사진 속 사람',
  'The names you gave and the faces they are known by.':
    '지어 준 이름과 알아보는 데 쓰는 얼굴입니다.',
  'Choose a folder…': '폴더 고르기…',
  'Exporting the library…': '라이브러리 내보내는 중…',
  '1 photo is in the library’s file': '사진 1장을 라이브러리 파일에 담았습니다',
  '{count} photos are in the library’s file':
    '사진 {count}장을 라이브러리 파일에 담았습니다',
  '{name} isn’t where it was, so the photo itself stayed.':
    '{name}이(가) 있던 자리에 없어 사진 파일은 담지 못했습니다.',
  '{count} aren’t where they were, so the photos themselves stayed.':
    '{count}장이 있던 자리에 없어 사진 파일은 담지 못했습니다.',
  'Couldn’t export the library': '라이브러리를 내보내지 못했습니다',
  'Keep both': '둘 다 두기',
  'The one edited last, and the other beside it as a copy.':
    '나중에 고친 것을 쓰고, 다른 것은 사본으로 둡니다.',
  'The one edited last': '나중에 고친 것',
  'The one here': '여기 있는 것',
  'Bring in 1 photo': '사진 1장 들여오기',
  'Bring in {count} photos': '사진 {count}장 들여오기',
  'All are new here.': '모두 여기 없던 사진입니다.',
  '{fresh} new here, {known} here already.':
    '{fresh}장은 새 사진, {known}장은 이미 있습니다.',
  '1 was edited both here and there. Keep:':
    '1장을 양쪽에서 고쳤습니다. 둘 것:',
  '{count} were edited both here and there. Keep:':
    '{count}장을 양쪽에서 고쳤습니다. 둘 것:',
  'Bring in': '들여오기',
  '1 photo came in.': '사진 1장이 들어왔습니다.',
  '{count} photos came in.': '사진 {count}장이 들어왔습니다.',
  '1 here is now as it was there.':
    '여기 있던 1장이 그쪽 편집대로 바뀌었습니다.',
  '{count} here are now as they were there.':
    '여기 있던 {count}장이 그쪽 편집대로 바뀌었습니다.',
  '1 is kept as a copy too.': '1장은 사본으로도 두었습니다.',
  '{count} are kept as copies too.': '{count}장은 사본으로도 두었습니다.',
  '1 stayed as it is.': '1장은 그대로입니다.',
  '{count} stayed as they are.': '{count}장은 그대로입니다.',
  '1 photo isn’t where it was': '사진 1장이 제자리에 없습니다',
  '{count} photos aren’t where they were': '사진 {count}장이 제자리에 없습니다',
  'The library is here': '라이브러리를 들여왔습니다',
  'Every photo is where it was': '모든 사진이 제자리에 있습니다',
  'This browser can’t find photos in a folder again.':
    '이 브라우저는 폴더의 사진을 다시 찾지 못합니다.',
  '1 was found.': '1장을 찾았습니다.',
  '{count} were found.': '{count}장을 찾았습니다.',
  'None of them was in that folder.': '그 폴더에는 찾는 사진이 없었습니다.',
  'Pick the folder they are in, or the disk: each is found by its name and size.':
    '사진이 든 폴더나 디스크를 고르세요. 이름과 크기로 하나씩 찾습니다.',
  'Look in a folder…': '폴더에서 찾기…',
  'It is not a library of photos.': '사진 라이브러리 파일이 아닙니다.',
  'The file is damaged.': '파일이 손상되었습니다.',
  'Recent is turned off on this device: turn it on to import.':
    '이 기기에서 최근이 꺼져 있습니다. 들여오려면 켜세요.',
  'Mixed fonts': '섞은 글꼴',
  'It isn’t a lens profile with a lens in it.':
    '렌즈가 든 렌즈 프로필이 아닙니다.',
  'Lens added: {name}': '렌즈를 추가했습니다: {name}',
  '{count} lenses added': '렌즈 {count}개를 추가했습니다',
  'A photo taken with it finds it by itself.':
    '그 렌즈로 찍은 사진은 스스로 찾습니다.',
  'This device could not keep it: it is here until the app is closed.':
    '이 기기에 저장하지 못했습니다. 앱을 닫을 때까지만 쓸 수 있습니다.',
  'Across sheets': '여러 장에 나눠',
  'Put together, wide': '붙인 뒤 너비',
  Overlap: '겹치는 폭',
  'Turn the paper to use fewer': '용지를 돌려 적게 쓰기',
  'Cut a piece': '조각 내기',
  'Where the piece begins': '조각이 시작하는 곳',
  'Where the piece ends': '조각이 끝나는 곳',
  'Nothing was done to this photo yet.': '이 사진에 아직 한 일이 없습니다.',
  '1 edit isn’t in it: what a model drew for it isn’t kept any more.':
    '편집 1개는 빠졌습니다. 모델이 그린 것이 남아 있지 않습니다.',
  '{count} edits aren’t in it: what a model drew for them isn’t kept any more.':
    '편집 {count}개는 빠졌습니다. 모델이 그린 것이 남아 있지 않습니다.',
  'Making the video…': '영상을 만드는 중…',
  'Couldn’t make the video': '영상을 만들지 못했습니다',
  'The video is saved': '영상을 저장했습니다',
  'Video of the work': '작업 과정 영상',
  '{count} edits, about {each} a second.': '편집 {count}개, 1초에 약 {each}개.',
  '{count} edits, about {each} seconds each.':
    '편집 {count}개, 하나에 약 {each}초.',
  Length: '길이',
  Shows: '보이는 것',
  Quality: '품질',
  '1080p': '1080p',
  '4K': '4K',
  'All of the photo': '사진 전체',
  'Closer to each edit': '고치는 곳으로',
  'Save the video': '영상 저장',
  'Part of that photo is as white as it gets, so how bright it was there isn’t known. Take it a stop darker.':
    '그 사진의 일부가 완전히 하얗게 날아가 원래 밝기를 알 수 없습니다. 한 스톱 어둡게 찍으세요.',
  'That photo is too dark to tell. Take it brighter.':
    '그 사진은 너무 어두워 잴 수 없습니다. 더 밝게 찍으세요.',
  'There is something in that photo. Take one of plain white paper, evenly lit and out of focus.':
    '그 사진에 무언가 찍혀 있습니다. 빛이 고른 흰 종이를 초점을 흐리게 해서 찍으세요.',
  'That photo has another shape, so it isn’t the same camera’s whole picture.':
    '그 사진은 비율이 달라 같은 카메라로 찍은 전체 사진이 아닙니다.',
  'That photo isn’t open any more.': '그 사진은 이제 열려 있지 않습니다.',
  'Not evened': '고르게 하지 못했습니다',
  'Turned the way each photo lies': '사진마다 놓인 방향에 맞춤',
  'Finding dust…': '먼지 찾는 중…',
  'No dust stands out': '눈에 띄는 먼지가 없습니다',
  'Looked for in each photo': '사진마다 다시 찾음',
};
