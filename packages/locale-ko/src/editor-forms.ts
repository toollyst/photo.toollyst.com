import type { Messages } from './messages';

// packages/editor: the tool forms, the handles on the canvas and Add layer.
export const editorForms: Messages = {
  // features/step-form: the controls
  'About {name}': '{name} 도움말',
  'Custom ({value})': '사용자 지정 ({value})',
  '{name} hex': '{name} HEX 값',
  None: '없음',
  '{name} left': '{name} 왼쪽',
  '{name} top': '{name} 위쪽',
  '{name} width': '{name} 너비',
  '{name} height': '{name} 높이',
  '{name} rotation': '{name} 회전',
  '{name} start left': '{name} 시작점 왼쪽',
  '{name} start top': '{name} 시작점 위쪽',
  '{name} end left': '{name} 끝점 왼쪽',
  '{name} end top': '{name} 끝점 위쪽',
  'Reset {name}': '{name} 초기화',
  'Reset {name} {{setting}}': '{name} 처음으로',
  'Reset {name} settings': '{name} 설정 처음으로',
  'Reset rotation': '회전을 처음으로',
  'Reset values': '값을 처음으로',
  Changed: '바뀜',
  '{count} changed': '{count}개 바뀜',
  'Nothing painted yet': '아직 칠한 곳 없음',
  '1 stroke': '획 1개',
  '{count} strokes': '획 {count}개',
  '1 copy': '사본 1개',
  '1 color': '색 1개',
  '{count} colors': '색 {count}개',
  '1 box': '상자 1개',
  '{count} boxes': '상자 {count}개',
  '{count} copies': '사본 {count}개',
  'Clear {name}': '{name} 지우기',
  Clear: '지우기',
  'One part, worked out from the picture under it.':
    '부분 하나, 아래 사진에서 다시 구합니다.',
  '{count} parts, worked out from the picture under it.':
    '부분 {count}개, 아래 사진에서 다시 구합니다.',
  'The Mockup tool moves it.': '목업 도구로 옮깁니다.',
  'Found on this device and kept with the layer.':
    '이 기기에서 찾아 레이어에 함께 저장했습니다.',
  'No face found yet.': '아직 찾은 얼굴이 없습니다.',
  'Move, resize or turn them on the canvas.':
    '캔버스에서 옮기고, 크기를 바꾸고, 돌리세요.',
  '1 point · edit them on the canvas': '점 1개 · 캔버스에서 편집',
  '{count} points · edit them on the canvas': '점 {count}개 · 캔버스에서 편집',
  // An outline's live effects and its envelope's mesh
  Roughen: '거칠게 하기',
  'Zig zag': '지그재그',
  'Pucker & bloat': '오목과 볼록',
  Tweak: '흔들기',
  'Free distort': '자유 왜곡',
  Scribble: '낙서',
  'Convert to shape': '모양으로 변환',
  '{columns} × {rows} points': '점 {columns} × {rows}개',
  '1 face painted': '칠한 면 1개',
  '{count} faces painted': '칠한 면 {count}개',
  '1 edge stroked': '선을 그은 가장자리 1개',
  '{count} edges stroked': '선을 그은 가장자리 {count}개',
  '1 point in {parts} parts · edit them on the canvas':
    '점 1개, 부분 {parts}개 · 캔버스에서 편집',
  '{count} points in {parts} parts · edit them on the canvas':
    '점 {count}개, 부분 {parts}개 · 캔버스에서 편집',

  // features/step-form: the form
  Content: '내용',
  Adjustment: '보정',
  Settings: '설정',
  Placement: '배치',
  Area: '영역',
  Mask: '마스크',
  Blend: '블렌드',
  Style: '스타일',
  'Drag the frame on the photo.': '사진 위의 프레임을 끌어 조절하세요.',
  'Nothing to adjust. It applies as it is.':
    '조절할 것이 없습니다. 그대로 적용됩니다.',

  // features/step-form: LUT
  'Couldn’t read {name}': '{name} 파일을 읽지 못했습니다',
  'It is not a .cube file.': '.cube 파일이 아닙니다.',
  'Unnamed LUT': '이름 없는 LUT',
  'No LUT loaded yet': '아직 불러온 LUT가 없습니다',
  'Remove the {name}': '{name} 삭제',
  'Load a .cube file': '.cube 파일 불러오기',
  'Load another .cube file': '다른 .cube 파일 불러오기',

  // features/step-form: photos
  'This photo': '이 사진',
  'Closed photo': '닫힌 사진',
  'Remove photo {number}': '사진 {number} 삭제',
  'Remove {name}': '{name} 삭제',
  'Add a photo': '사진 추가',
  'Open more photos to combine them. Drop them anywhere on this page.':
    '합칠 사진을 더 여세요. 이 페이지 아무 곳에나 놓으면 됩니다.',
  'Open the picture next to this photo to place it. Drop it anywhere on this page.':
    '배치할 그림을 이 사진과 함께 여세요. 이 페이지 아무 곳에나 놓으면 됩니다.',

  // features/step-form: a gradient's colors
  'Color {number}': '색 {number}',
  'Place of color {number}': '색 {number} 위치',
  'Remove color {number}': '색 {number} 삭제',
  'Add color': '색 추가',

  // features/step-form: the curve
  Red: '빨강',
  Green: '초록',
  Blue: '파랑',
  '{name} channel': '{name} 채널',
  'Reset the {channel} curve': '{channel} 커브 초기화',
  '{channel} curve': '{channel} 커브',
  'movable point': '이동 가능한 점',
  '{channel} curve point {index} of {count}: in {in}, out {out}':
    '{channel} 커브 점 {index}/{count}: 입력 {in}, 출력 {out}',
  'No point picked': '고른 점 없음',
  Input: '입력',
  Output: '출력',
  'Point input': '점 입력',
  'Point output': '점 출력',

  // features/step-form: the searchable list
  'Search {name}s': '{name} 검색',
  'Nothing by that name.': '그런 이름이 없습니다.',

  // features/canvas-handles
  'movable frame': '이동 가능한 프레임',
  'movable box': '이동 가능한 상자',
  '{label}. Arrow keys move it, Alt with arrow keys resizes it.':
    '{label}. 방향키로 이동하고, Alt+방향키로 크기를 조절합니다.',
  '{label}. Arrow keys move it, Alt with arrow keys resizes it, [ and ] turn it.':
    '{label}. 방향키로 이동하고, Alt+방향키로 크기를 조절하고, [ 와 ] 로 회전합니다.',
  '{label} middle, moves both points. Arrow keys move it.':
    '{label} 가운데, 두 점을 함께 옮깁니다. 방향키로 이동합니다.',
  '{label} full effect point. Arrow keys move it.':
    '{label} 효과가 모두 적용되는 점. 방향키로 이동합니다.',
  '{label} faded out point. Arrow keys move it.':
    '{label} 효과가 사라지는 점. 방향키로 이동합니다.',
  '{label}: {x}% across, {y}% down. Arrow keys move it.':
    '{label}: 가로 {x}%, 세로 {y}%. 방향키로 이동합니다.',
  '{label}: {x}% across, {y}% down, {blur}% blurred. Arrow keys move it, Delete removes it.':
    '{label}: 가로 {x}%, 세로 {y}%, 흐림 {blur}%. 방향키로 이동하고 Delete로 지웁니다.',
  '{label} {number}': '{label} {number}',
  '{name}: blur': '{name}: 흐림',
  '{name}: center': '{name}: 가운데',
  '{name}: room across': '{name}: 가로 간격',
  '{name}: room down': '{name}: 세로 간격',
  '{name}: turn': '{name}: 회전',
  '{name}: sharp to': '{name}: 선명한 끝',
  '{name}: sharp across': '{name}: 선명한 너비',
  '{name}: sharp down': '{name}: 선명한 높이',
  '{name}: all blurred from': '{name}: 모두 흐려지는 곳',
  '{name}: way and distance': '{name}: 방향과 거리',
  '{name}: how far': '{name}: 정도',
  '{length}% at {angle}°': '{angle}° 쪽으로 {length}%',
  'brush mask': '브러시 마스크',
  '{label}. Paint where the layer shows; Erase takes it back.':
    '{label}. 레이어가 보일 곳을 칠하고, 지우기로 되돌립니다.',
  '{smaller} and {larger} change the brush size.':
    '{smaller}와 {larger}로 브러시 크기를 바꿉니다.',
  '{key} swaps paint and erase.': '{key}로 칠하기와 지우기를 전환합니다.',
  Brush: '브러시',
  Paint: '페인트',
  'Paint ({key} swaps)': '페인트 ({key}로 전환)',
  Erase: '지우기',
  'Erase ({key} swaps)': '지우기 ({key}로 전환)',
  'Brush size': '브러시 크기',
  'Brush size ({smaller} and {larger})': '브러시 크기 ({smaller}와 {larger})',
  'Smaller brush': '브러시 작게',
  'Larger brush': '브러시 크게',
  'Paint or erase, turn a crop': '칠하기·지우기, 자르기 방향',
  '{label} points': '{label} 점',
  'curve handle': '곡선 핸들',
  'anchor point': '기준점',
  '{label}, point {number}, incoming curve handle. Arrow keys move it.':
    '{label}, 점 {number}, 들어오는 곡선 핸들. 방향키로 이동합니다.',
  '{label}, point {number}, outgoing curve handle. Arrow keys move it.':
    '{label}, 점 {number}, 나가는 곡선 핸들. 방향키로 이동합니다.',
  '{label}, point {number}, smooth. Drag to move, ⌥-click to switch corner and smooth, Delete to remove.':
    '{label}, 점 {number}, 매끄러운 점. 끌어서 이동하고, ⌥-클릭으로 모서리와 매끄러운 점을 전환하고, Delete로 삭제합니다.',
  '{label}, point {number}, corner. Drag to move, ⌥-click to switch corner and smooth, Delete to remove.':
    '{label}, 점 {number}, 모서리 점. 끌어서 이동하고, ⌥-클릭으로 모서리와 매끄러운 점을 전환하고, Delete로 삭제합니다.',

  // features/add-layer
  'Add layer': '레이어 추가',
  'Ready-made': '준비된 레이어',
  Text: '텍스트',
  Rectangle: '사각형',
  Ellipse: '타원',
  Line: '선',
  Path: '패스',
  Behind: '뒤에',
  Hidden: '숨김',
  Underline: '밑줄',
  Strikethrough: '취소선',
  'Faux italic': '가짜 기울임꼴',
  'Superscript or subscript': '위·아래 첨자',
  'Character rotation': '문자 회전',
  'Touch Type move': '문자 손질 이동',
  'No break': '분리 안 함',
  Ligatures: '합자',
  Figures: '숫자',
  Alternates: '대체 글자',
  Hyphenate: '하이픈 넣기',
  Justification: '균등 배치',
  'Alternate glyph': '대체 글리프',
  Indents: '들여쓰기',
  'Space before': '단락 앞 공백',
  'Space after': '단락 뒤 공백',
  Composer: '컴포저',
  'Roman hanging punctuation': '문장 부호 내어 걸기',

  // the font picker
  Impact: 'Impact',
  'Fonts found': '찾은 글꼴',
  'In this photo': '이 사진에 쓴 글꼴',
  'Good to start with': '먼저 써 볼 글꼴',
  'Google Fonts': 'Google Fonts',
  'My files': '내 파일',
  Handwriting: '손글씨',
  Monospace: '고정폭',
  Japanese: '일본어',
  'Chinese (Simplified)': '중국어(간체)',
  'Chinese (Traditional)': '중국어(번체)',
  Latin: '라틴',
  'Latin, more letters': '라틴 확장',
  Vietnamese: '베트남어',
  Cyrillic: '키릴',
  Greek: '그리스어',
  Hebrew: '히브리어',
  Arabic: '아랍어',
  Thai: '태국어',
  Devanagari: '데바나가리',
  'Remove the star': '별표 지우기',
  'Search fonts': '글꼴 찾기',
  'Fonts from': '글꼴이 있는 곳',
  'Kind of font': '글꼴 종류',
  'Any kind': '모든 종류',
  'Letters it has': '글꼴에 있는 글자',
  'Any letters': '모든 글자',
  'This app couldn’t read the fonts on this device.':
    '이 기기의 글꼴을 읽지 못했습니다.',
  'Add a TTF, OTF or WOFF file to set text in it.':
    'TTF, OTF, WOFF 파일을 더하면 그 글꼴로 글자를 쓸 수 있습니다.',
  'Fonts you star are here.': '별표한 글꼴이 여기에 모입니다.',
  'No font by that name.': '그 이름의 글꼴이 없습니다.',
  'The rest of Google’s fonts need a connection.':
    '나머지 Google 글꼴은 인터넷에 연결해야 나옵니다.',
  'Add a font file…': '글꼴 파일 더하기…',
  'Font file': '글꼴 파일',
  Several: '여러 값',
  'Harder brush': '브러시 또렷하게',
  'Softer brush': '브러시 부드럽게',
  'Bristles that bend are a round tip here.':
    '휘는 강모는 둥근 팁으로 바꿨습니다.',
  'A texture that isn’t in the file is left out.':
    '파일에 없는 질감은 빠졌습니다.',
  'Smudging is told by its own brush here: it paints instead.':
    '문지르기는 문지르기 브러시로 합니다. 이 브러시는 칠합니다.',
  'How many dabs there are doesn’t vary.': '찍는 개수는 달라지지 않습니다.',
  'A wheel or a turning pen changes nothing here.':
    '휠과 도는 펜은 아무것도 바꾸지 않습니다.',
  'Reading brushes…': '브러시를 읽는 중…',
  'It has no brushes that can be read.': '읽을 수 있는 브러시가 없습니다.',
  '1 brush added': '브러시 1개를 넣었습니다',
  '{count} brushes added': '브러시 {count}개를 넣었습니다',
  'They are among your brushes, for every photo.':
    '내 브러시에 있습니다. 어느 사진에서나 쓸 수 있습니다.',
  'The brushes couldn’t be kept': '브러시를 저장하지 못했습니다',
};
