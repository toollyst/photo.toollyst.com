import type { Messages } from './messages';

// packages/editor: the photos (entities/photo) and opening, history, download, compare and layer edits.
export const editorPhoto: Messages = {
  // Where the editor runs, as the host says it (shared/host).
  'this browser': '이 브라우저',
  'This browser': '이 브라우저',
  'this tab': '이 탭',
  'This tab': '이 탭',
  'History uses this browser’s private file storage for this site (OPFS).':
    '기록은 이 브라우저가 이 사이트에 제공하는 비공개 파일 저장소(OPFS)를 사용합니다.',
  'It isn’t synced. Other browsers and devices won’t see it.':
    '동기화되지 않습니다. 다른 브라우저와 기기에서는 보이지 않습니다.',
  'Clearing site data or using a private window removes it.':
    '사이트 데이터를 지우거나 시크릿 창을 사용하면 삭제됩니다.',

  // entities/photo
  'This tool is not available.': '이 도구는 사용할 수 없습니다.',
  'The photo could not be processed.': '사진을 처리하지 못했습니다.',

  // features/open-photo
  'Drop to open': '놓아서 열기',
  'Open photo': '사진 열기',
  'Open a photo': '사진 열기',
  'Drop a photo here': '사진을 여기에 놓으세요',
  'or paste it with {key} · JPEG, PNG, WebP, HEIC':
    '또는 {key}로 붙여넣기 · JPEG, PNG, WebP, HEIC',
  'Choose photo': '사진 선택',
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
  'Create {size}': '{size} 만들기',
  'Couldn’t make the canvas': '캔버스를 만들지 못했습니다',
  'The width must be a whole number of pixels from 1 to {max}.':
    '너비는 1에서 {max} 사이의 정수 픽셀이어야 합니다.',
  'The height must be a whole number of pixels from 1 to {max}.':
    '높이는 1에서 {max} 사이의 정수 픽셀이어야 합니다.',
  'This device can’t draw a canvas.':
    '이 기기에서는 캔버스를 그릴 수 없습니다.',
  Social: '소셜',
  'Print · 300 dpi': '인쇄 · 300 dpi',
  // Also a blend mode's name in the engine: one Korean has to do for both.
  'Screen {{canvas-size}}': '화면',
  'Instagram post': 'Instagram 게시물',
  'Instagram story': 'Instagram 스토리',
  Square: '정사각형',
  'A4 print': 'A4 인쇄',
  'Instagram portrait': 'Instagram 세로',
  'Story / Reels': '스토리 / 릴스',
  'YouTube thumbnail': 'YouTube 썸네일',
  'X post': 'X 게시물',
  'Facebook post': 'Facebook 게시물',
  'US Letter': 'US 레터',
  'Postcard 6×4 in': '엽서 6×4 in',
  'Business card': '명함',
  'Phone wallpaper': '휴대폰 배경화면',
  'Open a photo first': '먼저 사진을 여세요',
  'Then drop {name} again to put its colors on the photo.':
    '그런 다음 {name} 파일을 다시 놓으면 그 색이 사진에 적용됩니다.',
  'Couldn’t read {name}': '{name} 파일을 읽지 못했습니다',
  'It is not a .cube file.': '.cube 파일이 아닙니다.',
  '1 file skipped': '파일 1개를 건너뛰었습니다',
  '{count} files skipped': '파일 {count}개를 건너뛰었습니다',
  'Open JPEG, PNG, WebP, HEIC, SVG or PSD files.':
    'JPEG, PNG, WebP, HEIC, SVG, PSD 파일을 여세요.',
  'Converting the HEIC photo…': 'HEIC 사진 변환 중…',
  'Converting {count} HEIC photos…': 'HEIC 사진 {count}장 변환 중…',
  'Opening the photo…': '사진 여는 중…',
  'Opening {count} photos…': '사진 {count}장 여는 중…',
  "Couldn't open {name}": '{name} 파일을 열지 못했습니다',
  'It was saved by a newer version of the app. Update the app to open it.':
    '더 새로운 버전의 앱에서 저장한 파일입니다. 앱을 업데이트한 뒤 여세요.',
  'It is not a project file, or it is damaged.':
    '프로젝트 파일이 아니거나 손상되었습니다.',
  // features/open-photo: SVG files come in as layers (engine readSvg says what it leaves out).
  'It is not an SVG file, or it is damaged.':
    'SVG 파일이 아니거나 손상되었습니다.',
  'Some of {name} did not come in': '{name}의 일부를 가져오지 못했습니다',
  'clip paths': '클리핑 패스',
  masks: '마스크',
  'filters (blurs, shadows)': '필터(흐림, 그림자)',
  'pattern fills': '패턴 채우기',
  'clip paths within clip paths (the inner one is kept)':
    '클리핑 패스 안의 클리핑 패스(안쪽 것만 남김)',
  'radial gradients off the middle (drawn from the middle)':
    '가운데를 벗어난 방사형 그라디언트(가운데에서 시작)',
  'gradients with more than 16 colors (some are left out)':
    '16가지 색이 넘는 그라디언트(일부 색은 빠짐)',
  'linked pictures (only pictures inside the file come in)':
    '링크된 그림(파일 안의 그림만 가져옴)',
  'SVG pictures inside the file': '파일 안의 SVG 그림',
  'skewed pictures': '기울인 그림',
  'skewed text': '기울인 글자',
  'text on a path': '패스 위의 글자',
  'mixed styles within one text (the first style is kept)':
    '한 글자 안의 여러 스타일(첫 스타일만 남김)',
  'other kinds of elements': '그 밖의 요소',
  'shapes past the first 400': '400개를 넘는 모양',
  // Photoshop files (.psd) come in as layers (engine-director psdLayers says what it leaves out).
  'It is not a Photoshop file, or it is damaged.':
    '포토샵 파일이 아니거나 손상되었습니다.',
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
  'vector mask shapes that intersect or exclude':
    '교차하거나 제외하는 벡터 마스크 모양',
  'blend modes this app doesn’t have (as Normal)':
    '이 앱에 없는 블렌드 모드(표준으로)',
  'clipping masks on what did not come in':
    '가져오지 못한 레이어에 걸린 클리핑 마스크',
  'adjustment layers': '조정 레이어',
  'layer styles of layers inside groups': '그룹 안 레이어의 레이어 스타일',
  'more than one shadow, stroke or color overlay of a kind':
    '같은 종류가 둘 이상인 그림자, 획, 색상 오버레이',
  'blend modes of layer styles (as Normal)':
    '레이어 스타일의 블렌드 모드(표준으로)',
  'inner glows from the center (from the edges)':
    '가운데에서 나오는 내부 광선(가장자리에서)',
  'gradient and pattern strokes (as a color)': '그라데이션·패턴 획(색으로)',
  'bevels, satin, and gradient and pattern overlays':
    '경사와 엠보스, 새틴, 그라데이션·패턴 오버레이',
  'smart objects (as pixels)': '고급 개체(픽셀로)',
  'more masks on one layer than it can keep':
    '한 레이어에 담을 수 있는 것보다 많은 마스크',
  'blend modes of groups inside groups': '그룹 안 그룹의 블렌드 모드',
  'masks of groups inside groups': '그룹 안 그룹의 마스크',
  'groups that pass blend modes through (blended within the group)':
    '블렌드 모드를 통과시키는 그룹(그룹 안에서 혼합)',
  // Project files (.toollyst).
  'Project saved': '프로젝트를 저장했습니다',
  'Couldn’t save the project': '프로젝트를 저장하지 못했습니다',
  'This HEIC photo couldn’t be converted. Check your connection, or try another photo.':
    '이 HEIC 사진을 변환하지 못했습니다. 연결 상태를 확인하거나 다른 사진으로 시도하세요.',
  'The file may be damaged. Try another photo.':
    '파일이 손상되었을 수 있습니다. 다른 사진으로 시도하세요.',
  'Opened at a smaller size': '더 작은 크기로 열었습니다',
  '{count} photos opened at a smaller size':
    '사진 {count}장을 더 작은 크기로 열었습니다',
  '{name} is {from}. {device} edits it at {to}, and saves it at that size.':
    '{name}의 크기는 {from}입니다. {device}에서는 {to} 크기로 편집하고 저장합니다.',
  'They are larger than {device} can edit, so they are edited and saved at the largest size it can.':
    '{device}에서 편집할 수 있는 크기보다 커서, 가능한 가장 큰 크기로 편집하고 저장합니다.',

  // features/photo-history
  'Nothing is uploaded. Your photos stay on this device.':
    '아무것도 업로드되지 않습니다. 사진은 이 기기에 남습니다.',
  'Saving to {device}': '{device}에 저장 중',
  'Deleting from {device}': '{device}에서 삭제 중',
  'Keep history in {device}?': '{device}에 기록을 보관할까요?',
  'Turn off history?': '기록을 끌까요?',
  '{done} of {total} photos': '사진 {total}장 중 {done}장',
  'Saved photos and their steps are deleted from {device}. The photo you have open stay until you close {window}.':
    '저장된 사진과 레이어가 {device}에서 삭제됩니다. 열려 있는 사진은 {window} 닫을 때까지 남습니다.',
  'Saved photos and their steps are deleted from {device}. The {count} photos you have open stay until you close {window}.':
    '저장된 사진과 레이어가 {device}에서 삭제됩니다. 열려 있는 사진 {count}장은 {window} 닫을 때까지 남습니다.',
  'Turn on history': '기록 켜기',
  'Delete and turn off': '삭제하고 끄기',
  '{device} can’t store files for websites, which happens in private windows and some older browsers. Photos stay in memory until you close {window}.':
    '{device}에서는 웹사이트의 파일을 저장할 수 없습니다. 시크릿 창이나 일부 오래된 브라우저에서 그렇습니다. 사진은 {window} 닫을 때까지 메모리에 남습니다.',
  'You can change this again once it finishes.':
    '완료된 후에 다시 바꿀 수 있습니다.',
  'The latest changes couldn’t be saved. {device} may be out of space. Select to try again.':
    '최근 변경 내용을 저장하지 못했습니다. {device}의 저장 공간이 부족할 수 있습니다. 선택하면 다시 시도합니다.',
  'Photos and their steps are saved in {device} only · {size} used. Nothing is uploaded. Select to turn off.':
    '사진과 레이어는 {device}에만 저장됩니다 · {size} 사용 중. 아무것도 업로드되지 않습니다. 선택하면 끕니다.',
  'Photos and their steps are saved in {device} only. Nothing is uploaded. Select to turn off.':
    '사진과 레이어는 {device}에만 저장됩니다. 아무것도 업로드되지 않습니다. 선택하면 끕니다.',
  'Photos and their layers stay in memory and disappear when you close {window}. Select to keep them in {device}. Nothing is uploaded.':
    '사진과 레이어는 메모리에만 있으며 {window} 닫으면 사라집니다. 선택하면 {device}에 보관합니다. 아무것도 업로드되지 않습니다.',
  'Saving {done}/{total}': '저장 중 {done}/{total}',
  'Deleting {done}/{total}': '삭제 중 {done}/{total}',
  'History on ·': '기록 켜짐 ·',
  'Saving…': '저장 중…',
  'Couldn’t save': '저장 실패',
  Saved: '저장됨',
  'History off · memory only': '기록 꺼짐 · 메모리에만',
  'History unavailable': '기록 사용 불가',
  'Couldn’t save to {device}': '{device}에 저장하지 못했습니다',
  '{device} may be out of space. Your photos are still open. Select “Couldn’t save” in the status bar to try again.':
    '{device}의 저장 공간이 부족할 수 있습니다. 사진은 그대로 열려 있습니다. 상태 표시줄에서 "저장 실패"를 선택하면 다시 시도합니다.',
  'History is on': '기록이 켜졌습니다',
  '1 photo is saved in {device}.': '사진 1장이 {device}에 저장되었습니다.',
  '{count} photos are saved in {device}.':
    '사진 {count}장이 {device}에 저장되었습니다.',
  'Couldn’t turn on history': '기록을 켜지 못했습니다',
  '{device} refused to store files. Your photos stay in memory.':
    '{device}에서 파일 저장이 거부되었습니다. 사진은 메모리에 남습니다.',
  'History is off': '기록이 꺼졌습니다',
  'Saved photos were deleted from {device}.':
    '저장된 사진이 {device}에서 삭제되었습니다.',
  'History was turned off in another tab': '다른 탭에서 기록을 껐습니다',
  'Photos open here stay until you close {window}.':
    '여기 열린 사진은 {window} 닫을 때까지 남습니다.',
  'History was turned on in another tab': '다른 탭에서 기록을 켰습니다',
  'Photos open here are saved in {device} too.':
    '여기 열린 사진도 {device}에 저장됩니다.',

  // features/download-image
  'Download all {count} photos (ZIP)': '사진 {count}장 모두 다운로드 (ZIP)',
  'Couldn’t download': '다운로드하지 못했습니다',
  'This layer isn’t ready yet. Try again in a moment.':
    '이 레이어가 아직 준비되지 않았습니다. 잠시 후 다시 시도하세요.',
  'Couldn’t make the ZIP': 'ZIP을 만들지 못했습니다',
  'Download the images one by one instead.':
    '대신 이미지를 하나씩 다운로드하세요.',
  'Download the photos one by one instead.':
    '대신 사진을 하나씩 다운로드하세요.',
  'Split images': '분할된 이미지',
  '{count} images, in order': '이미지 {count}장, 순서대로',
  'Download {name}': '{name} 다운로드',
  'Image {number}': '이미지 {number}',
  'Download all (ZIP)': '모두 다운로드 (ZIP)',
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
  'Layers copied to 1 photo': '레이어를 사진 1장에 복사했습니다',
  'Layers copied to {count} photos': '레이어를 사진 {count}장에 복사했습니다',
  'Layers that combine photos stay with this one.':
    '사진을 합치는 레이어는 이 사진에만 남습니다.',
  'Each photo can still be changed on its own.':
    '사진마다 따로 바꿀 수 있습니다.',
  Undo: '실행 취소',
  'Lock {name}': '{name} 잠금',
  'Unlock {name}': '{name} 잠금 해제',
  'Hide {name}': '{name} 숨기기',
  'Show {name}': '{name} 표시',
  'Remove {name}': '{name} 삭제',

  // features/add-layer: a picture put on the photo
  'Put a JPEG, PNG or WebP picture on the photo.':
    '사진에는 JPEG, PNG, WebP 그림을 넣을 수 있습니다.',
  Picture: '그림',

  // features/compare-view
  'Compare position': '비교 위치',
};
