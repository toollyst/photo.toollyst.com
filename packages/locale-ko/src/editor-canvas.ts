import type { Messages } from './messages';

// packages/editor-canvas: the Pro canvas and its tools.
export const editorCanvas: Messages = {
  // The panel and its shortcuts.
  Canvas: '캔버스',
  'Canvas tools (Pro)': '캔버스 도구 (Pro)',
  'Move and select': '이동 및 선택',
  'Text: click to place': '텍스트: 클릭하여 배치',
  'Brush / eraser': '브러시 / 지우개',
  'Pen: click for corners, drag for curves, Enter to end':
    '펜: 클릭은 모서리, 드래그는 곡선, Enter로 끝내기',
  'Rectangle, ellipse, line': '사각형, 타원, 선',
  'Back to Move': '이동 도구로 돌아가기',
  Rulers: '눈금자',

  // The tools down the side of the canvas.
  'Canvas tools': '캔버스 도구',
  'Brush: paint': '브러시: 칠하기',
  'Eraser: take paint away': '지우개: 페인트 지우기',
  'Pen: click for corners, drag for curves': '펜: 클릭은 모서리, 드래그는 곡선',
  'Rectangle: drag to draw': '사각형: 드래그하여 그리기',
  'Ellipse: drag to draw': '타원: 드래그하여 그리기',
  'Line: drag to draw': '선: 드래그하여 그리기',

  // The chosen tool's options.
  'Tool options': '도구 옵션',
  Color: '색',
  Size: '크기',
  Softness: '부드러움',
  'Line color': '선 색',
  'Color: a closed shape’s fill, an open line’s outline':
    '색: 닫힌 도형은 채우기, 열린 선은 윤곽선',
  Fill: '채우기',

  // What a press on the photo does, for screen readers.
  'Click to place text': '클릭하여 텍스트 배치',
  'Drag to draw a shape': '드래그하여 도형 그리기',
  'Drag to erase paint': '드래그하여 페인트 지우기',
  'Drag to paint': '드래그하여 칠하기',
  'Pen: 1 point. Click to add, drag for a curve, click the first point to close, Enter to end.':
    '펜: 점 1개. 클릭하면 점이 추가되고 드래그하면 곡선이 됩니다. 첫 점을 클릭하면 닫히고 Enter를 누르면 끝납니다.',
  'Pen: {count} points. Click to add, drag for a curve, click the first point to close, Enter to end.':
    '펜: 점 {count}개. 클릭하면 점이 추가되고 드래그하면 곡선이 됩니다. 첫 점을 클릭하면 닫히고 Enter를 누르면 끝납니다.',
  'Pen: click to start a path, drag for a curve':
    '펜: 클릭하여 패스 시작, 드래그하여 곡선',

  // Align.
  Left: '왼쪽',
  Center: '가운데',
  Right: '오른쪽',
  Top: '위쪽',
  Middle: '중간',
  Bottom: '아래쪽',
  'Space across': '가로로 분배',
  'Space down': '세로로 분배',
  'Align {count} items': '항목 {count}개 정렬',
  'Align to the canvas': '캔버스에 정렬',

  // What the canvas shows.
  Background: '배경',
  Output: '출력',
  Layer: '레이어',
  Path: '패스',
  Overlay: '오버레이',
  'Unavailable tool': '사용할 수 없는 도구',
  'Tool · {count} layers': '도구 · 레이어 {count}개',
  'Recipe · {count} layers': '레시피 · 레이어 {count}개',
  'hidden · shows what is under it': '숨김 · 아래 내용을 표시',
  '{shown} of {all} layers shown': '레이어 {all}개 중 {shown}개 표시',
  'Lossless preview': '무손실 미리보기',

  // The toolbar.
  'Hide rulers': '눈금자 숨기기',
  'Show rulers': '눈금자 표시',
  'Show the mask': '마스크 표시',
  'Edit the mask': '마스크 편집',
  'Edit the box': '상자 편집',
  'Edit points': '점 편집',
  'Show the result': '결과 표시',
  'Hide the box': '상자 숨기기',
  'Show the box': '상자 표시',
  'Edit the frame': '프레임 편집',
  'Compare is off while editing the frame':
    '프레임을 편집하는 동안에는 비교할 수 없습니다',
  'Nothing comes before the source': '배경 앞에는 비교할 것이 없습니다',
  'Stop comparing': '비교 끝내기',
  'Compare with {name}': '{name}까지의 결과와 비교',
  'Download PDF (1 page)': 'PDF 다운로드 (1페이지)',
  'Download PDF ({count} pages)': 'PDF 다운로드 ({count}페이지)',
  'Download {name}': '{name} 다운로드',
  'Download {count} images (ZIP)': '이미지 {count}개 다운로드 (ZIP)',
  'Download source': '원본 다운로드',
  'Download output': '출력 다운로드',
  'Download as SVG': 'SVG로 다운로드',

  // Handles on the photo, for screen readers.
  '{name} gradient': '{name} 그라데이션',
  '{name} mask': '{name} 마스크',
  '{name} mask frame': '{name} 마스크 프레임',
  '{name} box': '{name} 상자',
  '{name} frame': '{name} 프레임',

  // Notes over the photo.
  'Nothing to erase here': '여기에는 지울 것이 없습니다',
  'Select a Paint layer first. The eraser takes away its paint.':
    '먼저 페인트 레이어를 선택하세요. 지우개는 그 레이어의 페인트를 지웁니다.',
  Recalculating: '다시 계산 중',
  'Hidden · showing what is under it': '숨김 · 아래 내용을 표시 중',
  'Showing the input · drag the frame':
    '입력을 표시 중 · 프레임을 드래그하세요',
  'Saves as a PDF · 1 page': 'PDF로 저장 · 1페이지',
  'Saves as a PDF · {count} pages': 'PDF로 저장 · {count}페이지',
  'Saves as {count} images': '이미지 {count}개로 저장',

  // Zoom and pan.
  'Hand: drag to move around': '손: 드래그하여 이동',
  'Zoom: click to zoom in, ⌥-click out': '돋보기: 클릭은 확대, ⌥-클릭은 축소',
  'Zoom in / out': '확대 / 축소',
  'Fit on screen / 100%': '화면에 맞추기 / 100%',
  'Zoom at the pointer (or pinch)': '포인터 위치에서 확대·축소 (또는 핀치)',
  'Move around a zoomed photo': '확대한 사진 안에서 이동',
  'On empty canvas: pick what the box touches':
    '빈 캔버스에서: 상자에 닿는 것을 모두 선택',
  Zoom: '확대/축소',
  'Zoom in': '확대',
  'Zoom out': '축소',
  'Zoom level: {level}': '확대 비율: {level}',
  'Fit on screen': '화면에 맞추기',
  'Actual size (100%)': '실제 크기 (100%)',
};
