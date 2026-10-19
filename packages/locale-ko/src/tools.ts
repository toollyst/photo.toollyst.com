import type { Messages } from './messages';

// packages/engine-tools: tool names and descriptions, their fields and summaries, recipes, ready-made layers and samples.
//
// Four slider ends of the recipes are English words another file says with
// another meaning ("Light" the theme, "Dark" the theme, "Clear" the button,
// "Solid" the outline style). They are here in the `slider-end` context, for
// whoever shows a slider's ends to ask with: t(end, undefined, 'slider-end').
export const tools: Messages = {
  // Edit
  'Remove Background': '배경 제거',

  // Adjust
  'Reduce Noise': '노이즈 줄이기',

  // Effects

  // Compress
  'Same as original': '원본과 같게',

  // Crop, social media sizes, passport photo
  'Drag the frame on the photo.': '사진 위의 프레임을 끌어 조절하세요.',
  Size: '크기',
  // The same names alone, in the summary.
  Fit: '맞춤',
  'Crop to fill': '잘라서 채우기',
  'Fit with padding': '여백 두고 맞춤',

  // Borders and frames
  'Corner color': '모서리 색',
  'Padding color': '여백 색',
  Caption: '캡션',

  // Light and color
  Gray: '회색',
  Vivid: '비비드',
  'Vivid {{slider-end}}': '생생하게',
  Warmth: '따뜻함',
  Cooler: '차갑게',
  Warmer: '따뜻하게',
  Adjust: '보정',
  Hue: '색상',
  Saturation: '채도',
  Luminance: '광도',
  Red: '빨강',
  Orange: '주황',
  Yellow: '노랑',
  Green: '초록',
  Aqua: '청록',
  Blue: '파랑',
  Purple: '보라',
  Magenta: '마젠타',
  Strength: '강도',
  Contrast: '대비',
  Sharpen: '선명하게',

  // Looks
  Style: '스타일',
  Noir: '누아르',
  Sepia: '세피아',
  Vintage: '빈티지',
  Faded: '페이드',
  'Black & white': '흑백',
  'Color strength': '색 강도',
  Grain: '그레인',
  Sunset: '노을',
  Custom: '직접 지정',

  // Blur and other effects
  Blur: '블러',
  'Top left': '왼쪽 위',
  'Top right': '오른쪽 위',
  'Bottom left': '왼쪽 아래',
  'Bottom right': '오른쪽 아래',
  Color: '색',
  Variation: '변형',
  Noise: '노이즈',
  Label: '라벨',

  // Text
  Date: '날짜',

  // Combine & split
  'Side by side': '좌우 나란히',
  Stacked: '위아래로',
  'Three across': '가로 3장',
  'One big, two small': '1장 크게, 2장 작게',
  'One wide, three below': '1장 넓게, 아래 3장',
  Photos: '사진',
  Direction: '방향',
  Logo: '로고',
  Position: '위치',

  // Convert
  Background: '배경',
  Transparent: '투명',

  'No change': '변경 없음',
  '{count} more': '외 {count}개',
  '{count} changes': '변경 {count}개',
  'Original format': '원본 형식',

  'No LUT yet': 'LUT 없음',
  Circle: '원형',
  Collage: '콜라주',
  '{count} photos': '사진 {count}장',
  'Linear gradient': '선형 그라데이션',
  Letter: '레터',
  left: '왼쪽',
  right: '오른쪽',
  top: '위쪽',
  bottom: '아래쪽',
  quad: '네 방향',
  Filter: '필터',
  Film: '필름',
  'Golden hour': '골든 아워',
  Warm: '웜',
  Cool: '쿨',
  Chrome: '크롬',
  Invert: '반전',
  'Pencil sketch': '연필 스케치',
  Curve: '커브',

  // A changed slider by its name: "shadows +40", "red sat +50".
  brightness: '밝기',
  contrast: '대비',
  highlights: '하이라이트',
  shadows: '섀도',
  saturation: '채도',
  tint: '틴트',
  red: '빨강',
  orange: '주황',
  yellow: '노랑',
  green: '초록',
  aqua: '청록',
  blue: '파랑',
  purple: '보라',
  magenta: '마젠타',
  hue: '색상',

  // Manual layers
  'no {label}': '{label} 없음',
  '{kind} mask': '{kind} 마스크',
  '1 stroke': '획 1개',
  '1 artboard': '아트보드 1개',
  '{count} artboards': '아트보드 {count}개',
  '{count} strokes': '획 {count}개',
  'Placed image': '놓은 이미지',
  'Kept as pixels': '픽셀로 둠',
  'Open an image too': '이미지도 여세요',
  'No text yet': '텍스트 없음',
  'No area yet': '영역 없음',
  'Filled from around': '주변으로 채움',

  Layer: '레이어',
  Paint: '페인트',
  Text: '텍스트',
  Image: '이미지',
  Path: '패스',
  Shape: '도형',
  'Color fill': '색 채우기',
  Gradient: '그라데이션',
  'Brightness & color': '밝기 및 색',
  'Highlights & shadows': '하이라이트 및 섀도',
  Levels: '레벨',
  Curves: '커브',
  'Hue & saturation': '색상 및 채도',
  'Color mixer': '색 혼합',
  Duotone: '듀오톤',
  Vignette: '비네팅',
  'Text & image': '텍스트 및 이미지',
  'Empty layer': '빈 레이어',
  Rectangle: '사각형',
  Ellipse: '타원',
  Line: '선',
  Polygon: '다각형',
  Star: '별',
  Arrow: '화살표',
  'Speech bubble': '말풍선',
  Fill: '채우기',
  Adjustment: '보정',
  Effect: '효과',

  Quote: '인용문',

  Quality: '품질',
  'Light {{slider-end}}': '약하게',
  'Dark {{slider-end}}': '어둡게',
  'Clear {{slider-end}}': '투명하게',
  'Solid {{slider-end}}': '불투명하게',
  'Longest side': '긴 변',
  None: '없음',
  Brightness: '밝기',
  Glow: '빛',
  Edges: '가장자리',
  Softness: '부드러움',
  'Background color': '배경 색',
  Darken: '어둡게',
  Title: '제목',
  Bubble: '말풍선',

  // Texts to add in one click (textPresets) and the looks' categories.
  'Big title': '큰 제목',
  Subtitle: '부제목',
  Body: '본문',
  Handwritten: '손글씨',
  'Outline title': '윤곽 제목',

  // Base features that are not a tool (features.ts) and their groups.
  'Image trace': '이미지 추적',
  'Stamp visible': '보이는 것 합치기',
  Warp: '뒤틀기',
  Skew: '기울이기',
  'Merge down': '아래와 병합',
  'Combine shapes': '모양 합치기',
  Retouch: '리터치',
  Distort: '왜곡',
  Stylize: '스타일화',
  Median: '중간값',
  'High pass': '하이 패스',
  'Lens correction': '렌즈 교정',
  Clouds: '구름',
  'Lens flare': '렌즈 플레어',
  'Lighting effects': '조명 효과',
  'Merge photos': '사진 합치기',
  Panorama: '파노라마',
  'Perspective crop': '원근 자르기',
  'Content-aware scale': '내용 인식 비율',
  'Red eye': '적목 현상',
  'Puppet warp': '퍼펫 뒤틀기',
  '1 pin': '핀 1개',
  '{count} pins': '핀 {count}개',
};
