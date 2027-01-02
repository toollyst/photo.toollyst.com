import type { Messages } from './messages';

// packages/engine: layer names, setting labels, hints and options.
export const engine: Messages = {
  // tool/define.ts: the tool categories
  Edit: '편집',
  Adjust: '보정',
  Effects: '효과',
  Text: '텍스트',
  Convert: '변환',
  Info: '정보',

  // tool/layer-tool.ts: a manual layer's line in the Layers window
  '{label} layer': '{label} 레이어',

  // Words many layers share
  Color: '색',
  Size: '크기',
  Width: '너비',
  Height: '높이',
  Background: '배경',
  Fill: '채우기',
  Shape: '도형',
  Rectangle: '사각형',
  Ellipse: '타원',
  Gradient: '그라데이션',
  Contrast: '대비',
  Saturation: '채도',
  Hue: '색상',
  Shadows: '섀도',
  Highlights: '하이라이트',
  Strength: '강도',
  Amount: '양',
  Seed: '시드',
  Fit: '맞춤',
  Stretch: '늘이기',
  Margin: '여백',
  Angle: '각도',
  Placement: '배치',
  None: '없음',
  Quality: '품질',
  Image: '이미지',
  Left: '왼쪽',
  Center: '가운데',
  Right: '오른쪽',
  'Aspect ratio': '가로세로 비율',
  'Corner radius': '모서리 둥글기',
  'Rounds the picture’s corners, as a share of its shorter side. A bent picture keeps its own.':
    '그림의 모서리를 짧은 변에 견준 비율로 둥글립니다. 휘어 놓은 그림은 그대로입니다.',
  'Fill the box': '상자 채우기',
  'A share of the shorter side of the image.':
    '이미지 짧은 변에 대한 비율입니다.',
  'Drag it on the photo. The corners resize it, the round handle turns it.':
    '사진 위에서 끌어 옮기세요. 모서리로 크기를 바꾸고, 둥근 핸들로 회전합니다.',

  // layers/define.ts: what every pixel layer has
  Opacity: '불투명도',
  'How strongly this layer shows over what is under it.':
    '이 레이어가 아래 그림 위에 얼마나 진하게 보이는지 정합니다.',
  'Blend mode': '블렌드 모드',
  Normal: '표준',
  Multiply: '곱하기',
  Screen: '스크린',
  Overlay: '오버레이',
  Darken: '어둡게',
  Lighten: '밝게',
  'Color dodge': '색상 닷지',
  'Color burn': '색상 번',
  'Hard light': '하드 라이트',
  'Soft light': '소프트 라이트',
  Difference: '차이',
  Exclusion: '제외',
  Luminosity: '광도',
  Dissolve: '디졸브',
  'Linear burn': '선형 번',
  'Darker color': '어두운 색상',
  'Linear dodge (add)': '선형 닷지(추가)',
  'Lighter color': '밝은 색상',
  'Vivid light': '선명한 라이트',
  'Linear light': '선형 라이트',
  'Pin light': '핀 라이트',
  'Hard mix': '하드 혼합',
  Subtract: '빼기',
  Divide: '나누기',

  // layers/mask.ts
  Mask: '마스크',
  'Shows this layer only on part of the photo.':
    '이 레이어를 사진의 일부에만 표시합니다.',
  'Linear gradient': '선형 그라데이션',
  Subject: '피사체',
  Brush: '브러시',
  'Mask frame': '마스크 프레임',
  'Drag the frame on the photo.': '사진 위의 프레임을 끌어 조절하세요.',
  'Full effect at the first point, fading to none at the second. Drag the points on the photo.':
    '첫 번째 점에서는 효과가 모두 적용되고, 두 번째 점으로 갈수록 사라집니다. 사진 위의 점을 끌어 옮기세요.',
  'Brush strokes': '브러시 획',
  'Paint on the photo where this layer shows. Erase takes strokes back.':
    '이 레이어가 보일 곳을 사진 위에 칠하세요. 지우기로 칠한 획을 되돌립니다.',
  Clipping: '클리핑',
  Vector: '벡터',
  Pixel: '픽셀',
  'Clipped by': '클리핑 기준',
  'The stepId or layer id of the layer whose shape this one shows through.':
    '이 레이어가 비쳐 보일 모양을 가진 레이어의 id입니다.',
  'Mask path': '마스크 패스',
  'Where this layer shows, in 0–1 units of the whole picture (not of a box).':
    '이 레이어가 보일 곳입니다. 상자가 아닌 사진 전체를 0–1로 잰 좌표입니다.',
  'Mask pixels': '마스크 픽셀',
  'Mask pixels’ bounds': '마스크 픽셀의 범위',
  'Mask area': '마스크 영역',
  'Shapes, gradients, brush strokes, color and tone ranges and the subject, added, taken away or intersected; worked out again from the picture under the layer.':
    '도형, 그라데이션, 브러시 획, 색과 톤 범위, 피사체를 더하고 빼고 교차합니다. 레이어 아래 사진에서 다시 구합니다.',
  'Mask soft edge': '마스크 페더',
  'Mask density': '마스크 농도',
  'At 0 % what it hides shows.': '0%면 가려진 곳이 모두 보입니다.',
  'Invert mask': '마스크 반전',
  'Mask switched off': '마스크 끔',
  'Mask stays as its layer moves': '레이어를 옮겨도 마스크는 제자리',
  'Mask by brightness': '밝기로 마스크',
  'Shows this layer where the clipping layer is light, as an opacity mask: white shows it, black hides it.':
    '클리핑 레이어가 밝은 곳에 이 레이어를 보입니다(불투명 마스크): 흰색은 보이고 검은색은 가립니다.',

  // layers/style.ts: layer styles
  'Drop shadow': '드롭 섀도',
  'A shadow under what is on this layer.':
    '이 레이어 위의 것 아래에 그림자를 드리웁니다.',
  'Shadow color': '그림자 색',
  'Shadow opacity': '그림자 불투명도',
  'Shadow angle': '그림자 각도',
  'Use global light': '전체 조명 사용',
  'Along the mask’s soft edge, takes the colors from those fully inside: no halo of the old background.':
    '마스크의 부드러운 가장자리에서 완전히 안쪽의 색을 가져옵니다. 예전 배경의 테두리가 남지 않습니다.',
  'Its light comes from where every layer’s does: changing one changes them all.':
    '빛이 모든 레이어와 같은 곳에서 옵니다. 하나를 바꾸면 모두 바뀝니다.',
  'Where the light comes from: 120° is the top left, so the shadow falls down and to the right.':
    '빛이 오는 방향입니다. 120°는 왼쪽 위라서 그림자가 오른쪽 아래로 집니다.',
  'Shadow distance': '그림자 거리',
  'How far it is set off, as % of the picture’s shorter side.':
    '떨어진 거리이며, 그림의 짧은 변에 대한 %입니다.',
  'Shadow size': '그림자 크기',
  'How far it fades out, as % of the picture’s shorter side.':
    '흐려지며 퍼지는 거리이며, 그림의 짧은 변에 대한 %입니다.',
  'Shadow spread': '그림자 스프레드',
  'How much of the size is solid before it fades.':
    '흐려지기 전에 진하게 채워지는 부분이 크기에서 차지하는 비율입니다.',
  'Outer glow': '외부 광선',
  'A soft light around what is on this layer.':
    '이 레이어 위의 것 둘레에 부드러운 빛을 더합니다.',
  'Outer glow color': '외부 광선 색',
  'Outer glow opacity': '외부 광선 불투명도',
  'Outer glow size': '외부 광선 크기',
  'Outer glow spread': '외부 광선 스프레드',
  'Inner shadow': '내부 그림자',
  'A shadow inside the edges, as if cut into the picture.':
    '가장자리 안쪽에 그림자를 넣어 파인 것처럼 보이게 합니다.',
  'Inner shadow color': '내부 그림자 색',
  'Inner shadow opacity': '내부 그림자 불투명도',
  'Inner shadow angle': '내부 그림자 각도',
  'Inner shadow distance': '내부 그림자 거리',
  'Inner shadow size': '내부 그림자 크기',
  'Inner glow': '내부 광선',
  'A soft light inside the edges.': '가장자리 안쪽에 부드러운 빛을 더합니다.',
  'Inner glow color': '내부 광선 색',
  'Inner glow opacity': '내부 광선 불투명도',
  'Inner glow size': '내부 광선 크기',
  Stroke: '획',
  'A line along the edges of what is on this layer.':
    '이 레이어 위의 것 가장자리를 따라 선을 그립니다.',
  'Stroke color': '획 색',
  'Stroke width': '획 두께',
  'Stroke position': '획 위치',
  'Stroke opacity': '획 불투명도',
  'Color overlay': '색상 오버레이',
  'Paints what is on this layer one color.':
    '이 레이어 위의 것을 한 가지 색으로 칠합니다.',
  'Overlay color': '오버레이 색',
  'Overlay opacity': '오버레이 불투명도',
  'Overlay blend': '오버레이 블렌드',
  'Hide the drop shadow': '드롭 섀도 숨기기',
  'Hide the outer glow': '외부 광선 숨기기',
  'Hide the inner shadow': '내부 그림자 숨기기',
  'Hide the inner glow': '내부 광선 숨기기',
  'Hide the stroke': '획 숨기기',
  'Hide the color overlay': '색상 오버레이 숨기기',
  'Hide the gradient overlay': '그라데이션 오버레이 숨기기',
  'Hide the pattern overlay': '패턴 오버레이 숨기기',
  'Hide the satin': '새틴 숨기기',
  'Hide the bevel & emboss': '경사와 엠보스 숨기기',
  'Hide all effects': '효과 모두 숨기기',
  'Its effects are kept and not drawn.': '효과를 그대로 두고 그리지 않습니다.',
  'Effects grow with the layer': '레이어와 함께 커지기',
  'Made larger or smaller, the layer takes the lengths of its effects with it.':
    '레이어를 키우거나 줄이면 효과의 길이도 같은 비율로 바뀝니다.',
  'More effects': '더한 효과',
  'More drop shadows, inner shadows, strokes, color and gradient overlays than one of each, under the layer’s own of that kind, the upper first.':
    '하나보다 많은 드롭 섀도, 내부 그림자, 획, 색상·그라데이션 오버레이입니다. 같은 종류의 첫 번째 아래에 위의 것부터 놓입니다.',

  // layers/region.ts
  'Apply to': '적용 범위',
  Everywhere: '전체',
  Inside: '안쪽',
  Outside: '바깥쪽',
  Frame: '프레임',
  'Soft edge': '페더',

  // layers/options.ts
  Free: '자유',
  'Same as original': '원본과 같게',

  // crop
  Crop: '자르기',
  'Keeps an area of the image. A fixed ratio shrinks the area to fit.':
    '이미지의 한 영역만 남깁니다. 비율을 고정하면 영역이 그 비율에 맞게 줄어듭니다.',
  Area: '영역',
  'Any ratio written as width:height works, e.g. 1080:566.':
    '1080:566처럼 너비:높이로 쓴 비율이면 무엇이든 됩니다.',

  // transform
  'Rotate and flip': '회전 및 뒤집기',
  'Turns the image in quarter turns, mirrors it or straightens it.':
    '이미지를 90°씩 돌리거나, 뒤집거나, 수평을 맞춥니다.',
  Rotate: '회전',
  'Flip horizontally': '좌우 뒤집기',
  'Flip vertically': '상하 뒤집기',
  Straighten: '수평 맞추기',
  Edges: '가장자리',
  'Straightening leaves empty corners. Crop them off, grow the canvas, or grow it and fill them from the picture.':
    '수평을 맞추면 모서리가 비게 됩니다. 잘라 내거나, 캔버스를 넓히거나, 넓힌 뒤 사진에서 채우세요.',
  'Crop to fill': '잘라서 채우기',
  'Expand canvas': '캔버스 확장',
  'Corner color': '모서리 색',

  // resize
  Resize: '크기 조절',
  'Changes the image size in pixels.': '이미지 크기를 픽셀 단위로 바꿉니다.',
  'Resize by': '조절 기준',
  Percentage: '퍼센트',
  'Longest side': '긴 변',
  'Fit inside a box': '상자 안에 맞춤',
  'Exact size': '정확한 크기',
  Scale: '배율',
  'What happens when the photo has a different shape from the size.':
    '사진의 비율이 지정한 크기와 다를 때 맞추는 방법입니다.',
  'Fill and crop': '채우고 자르기',
  'Fit with padding': '여백 두고 맞춤',
  'Padding color': '여백 색',
  'Allow enlarging': '확대 허용',
  'When off, photos smaller than the size are left as they are.':
    '끄면 지정한 크기보다 작은 사진은 그대로 둡니다.',
  Resampling: '리샘플링',
  Smooth: '부드럽게',
  Balanced: '균형',
  Fast: '빠르게',
  Pixelated: '픽셀 그대로',
  'How the new pixels are made. Automatic is Preserve Details when enlarging and Bicubic Sharper when reducing, as Photoshop’s Image Size does.':
    '새 픽셀을 만드는 방법입니다. 자동은 포토샵의 이미지 크기처럼 키울 때 세부 유지, 줄일 때 쌍입방 선명하게입니다.',
  'Preserve Details (enlargement)': '세부 유지(확대)',
  'Bicubic Smoother (enlargement)': '쌍입방 부드럽게(확대)',
  'Bicubic Sharper (reduction)': '쌍입방 선명하게(축소)',
  'Bicubic (smooth gradients)': '쌍입방(부드러운 그라데이션)',
  Bilinear: '쌍선형',
  'Nearest Neighbor (hard edges)': '최단 입점(선명한 가장자리)',
  'Reduce Noise': '노이즈 줄이기',
  'Preserve Details: less of the edges’ contrast, where an enlargement would make noise grow.':
    '세부 유지: 확대가 노이즈를 키우는 곳에서 가장자리 대비를 덜 살립니다.',

  // border
  Border: '테두리',
  'Adds space around the image, pads it to a ratio and rounds the corners.':
    '이미지 둘레에 여백을 더하고, 비율에 맞게 여백을 채우고, 모서리를 둥글게 합니다.',
  Even: '균일',
  'Pad to a ratio': '비율에 맞춰 여백',
  'Extra at the bottom': '아래쪽 추가 여백',
  'More space below the photo, like a Polaroid.':
    '폴라로이드처럼 사진 아래에 여백을 더 둡니다.',
  'A share of the shorter side. 50% makes a circle or a pill.':
    '짧은 변에 대한 비율입니다. 50%면 원이나 알약 모양이 됩니다.',

  // framing
  'Center subject': '피사체 가운데에',
  'Finds the main subject with an AI model that runs on the device, then makes the image a ratio around it, centred with the same margin on every side. Space past the photo is filled with a color.':
    '기기에서 실행되는 AI 모델로 주요 피사체를 찾은 뒤, 그 둘레로 이미지를 고른 비율로 만들어 사방 같은 여백으로 가운데에 놓습니다. 사진 바깥의 빈 곳은 색으로 채웁니다.',
  'Space between the subject and the edges, a share of the shorter side. 7.5% makes the subject 85% of the image.':
    '피사체와 가장자리 사이의 거리로, 짧은 변에 대한 비율입니다. 7.5%면 피사체가 이미지의 85%를 채웁니다.',
  'On the bottom margin suits shoes and bottles: they stand on the same line in every photo.':
    '아래 여백 위는 신발이나 병에 잘 맞습니다. 모든 사진에서 같은 선 위에 섭니다.',
  Centered: '가운데',
  'On the bottom margin': '아래 여백 위',
  'Fills the space past the edges of the photo.':
    '사진 가장자리 바깥의 빈 곳을 채웁니다.',

  // collage
  Collage: '콜라주',
  'Lays this photo out with other open photos in a grid, a strip or a mosaic.':
    '이 사진을 열려 있는 다른 사진과 함께 격자, 스트립, 모자이크로 배치합니다.',
  Layout: '레이아웃',
  'Joined side by side': '옆으로 이어 붙이기',
  'Joined top to bottom': '아래로 이어 붙이기',
  'Side by side': '좌우 나란히',
  Stacked: '위아래로',
  'Three across': '가로 3장',
  '2 × 2 grid': '2 × 2 격자',
  '3 × 2 grid': '3 × 2 격자',
  '3 × 3 grid': '3 × 3 격자',
  'One big, two small': '1장 크게, 2장 작게',
  'One wide, three below': '1장 넓게, 아래 3장',
  'Photo strip of 4': '4컷 스트립',
  'Photo strip of 3': '3컷 스트립',
  'Two photo strips': '스트립 2줄',
  'Other photos': '다른 사진',
  'This photo takes the first spot. Pick open photos for the rest.':
    '이 사진이 첫 자리에 들어갑니다. 나머지 자리는 열려 있는 사진에서 고르세요.',
  'Cell shape': '칸 모양',
  'Like this photo': '이 사진과 같게',
  'Fill cells': '칸 채우기',
  'Show whole photos': '사진 전체 표시',
  Gap: '간격',
  'Space between photos, as a share of the width.':
    '사진 사이의 간격이며, 너비에 대한 비율입니다.',
  'Outer margin': '바깥 여백',

  // board
  Layer: '레이어',
  'A layer to put text, shapes, images and effects on. Its opacity, blend mode, mask and style (shadows, glows, stroke, color overlay) apply to everything on it, and its effects touch only its own content.':
    '텍스트, 도형, 이미지, 효과를 올려놓는 레이어입니다. 불투명도, 블렌드 모드, 마스크, 스타일(그림자, 광선, 획, 색상 오버레이)은 레이어 위의 모든 것에 적용되고, 효과는 이 레이어의 내용에만 적용됩니다.',

  // adjust
  'Light and color corrections.': '빛과 색을 보정합니다.',
  Profile: '프로필',
  'A starting look under every other setting, as Lightroom’s profiles. Standard leaves the photo as it is.':
    '라이트룸의 프로필처럼 다른 모든 설정 아래에 깔리는 기본 모습입니다. 표준은 사진을 그대로 둡니다.',
  Portraits: '인물',
  Landscapes: '풍경',
  Neutral: '뉴트럴',
  'How much of the profile: 100 as made, 0 none, 200 twice as much.':
    '프로필을 얼마나 쓸지 정합니다. 100은 그대로, 0은 없음, 200은 두 배입니다.',
  Exposure: '노출',
  'Brightens or darkens like more or less light.':
    '빛이 많거나 적은 것처럼 밝게 또는 어둡게 합니다.',
  Brightness: '밝기',
  Vibrance: '생동감',
  'Boosts muted colors more than strong ones.':
    '강한 색보다 흐린 색을 더 살립니다.',
  Temperature: '색온도',
  'Cooler (blue) or warmer (yellow).':
    '더 차갑게(파랑) 또는 더 따뜻하게(노랑) 합니다.',
  Tint: '틴트',
  'Greener or more magenta.': '초록 또는 마젠타 쪽으로 옮깁니다.',

  // tone
  Tone: '톤',
  'Brightens or darkens the dark and bright parts of a photo separately: Photoshop’s Shadows/Highlights, with how wide a range of tones each moves and how large an area it judges by.':
    '사진의 어두운 부분과 밝은 부분을 따로 밝게 하거나 어둡게 합니다. 포토샵의 어두운 영역/밝은 영역처럼, 각각 옮기는 톤의 폭과 판단하는 영역의 크기를 정합니다.',
  'Shadows tone': '섀도 톤 폭',
  'How far up from black Shadows reaches: low moves only the darkest areas.':
    '섀도가 검정에서 얼마나 위까지 닿는지입니다. 낮으면 가장 어두운 곳만 옮깁니다.',
  'Highlights tone': '하이라이트 톤 폭',
  'How far down from white Highlights reaches: low moves only the brightest areas.':
    '하이라이트가 흰색에서 얼마나 아래까지 닿는지입니다. 낮으면 가장 밝은 곳만 옮깁니다.',
  'How large an area counts as dark or bright, as a share of the long side: small keeps to fine detail, large to whole regions.':
    '어둡거나 밝다고 보는 영역의 크기(긴 변에 대한 비율)입니다. 작으면 잔세부를, 크면 넓은 영역을 따릅니다.',
  'Brings back detail in bright areas like skies (left), or brightens them (right).':
    '하늘처럼 밝은 부분의 디테일을 되살리거나(왼쪽) 더 밝게 합니다(오른쪽).',
  'Lifts detail out of dark areas (right), or deepens them (left).':
    '어두운 부분의 디테일을 살리거나(오른쪽) 더 짙게 합니다(왼쪽).',
  Whites: '화이트',
  'Sets how bright the brightest parts get.':
    '가장 밝은 부분이 얼마나 밝아질지 정합니다.',
  Blacks: '블랙',
  'Sets how dark the darkest parts get.':
    '가장 어두운 부분이 얼마나 어두워질지 정합니다.',

  // levels
  Levels: '레벨',
  'Sets the black and white points. Auto finds them from the photo, which fixes flat or hazy shots.':
    '블랙 포인트와 화이트 포인트를 정합니다. 자동은 사진에서 찾아 주어, 밋밋하거나 뿌연 사진을 바로잡습니다.',
  Automatic: '자동',
  'Fix color cast': '색 치우침 보정',
  'Balances red, green and blue separately, which removes yellow or blue tints.':
    '빨강, 초록, 파랑을 따로 맞춰 노랗거나 푸른 색조를 없앱니다.',
  Clip: '클리핑',
  'Share of the darkest and brightest pixels allowed to turn pure black or white.':
    '완전한 검정이나 흰색이 되어도 되는 가장 어두운 픽셀과 가장 밝은 픽셀의 비율입니다.',
  'Black point': '블랙 포인트',
  'White point': '화이트 포인트',
  Midtones: '중간 톤',
  'Above 1 brightens the middle tones, below 1 darkens them.':
    '1보다 크면 중간 톤이 밝아지고, 1보다 작으면 어두워집니다.',
  'Output black': '출력 검정',
  'Stop at the points': '포인트에서 멈추기',
  'Tones past the black and white points become them, as in Photoshop’s 8 and 16 bits. Off, what is past them is kept, and a later layer can bring it back.':
    '블랙·화이트 포인트를 지난 톤은 포토샵의 8·16비트처럼 그 포인트가 됩니다. 끄면 지난 톤도 남아, 뒤의 레이어가 되살릴 수 있습니다.',
  'Red black point': '빨강 블랙 포인트',
  'Red white point': '빨강 화이트 포인트',
  'Red midtones': '빨강 중간 톤',
  'Red output black': '빨강 출력 검정',
  'Red output white': '빨강 출력 흰색',
  'Green black point': '초록 블랙 포인트',
  'Green white point': '초록 화이트 포인트',
  'Green midtones': '초록 중간 톤',
  'Green output black': '초록 출력 검정',
  'Green output white': '초록 출력 흰색',
  'Blue black point': '파랑 블랙 포인트',
  'Blue white point': '파랑 화이트 포인트',
  'Blue midtones': '파랑 중간 톤',
  'Blue output black': '파랑 출력 검정',
  'Blue output white': '파랑 출력 흰색',
  'Lifts the darkest tone to this level, which fades the shadows.':
    '가장 어두운 톤을 이 값까지 올려 그림자를 옅게 합니다.',
  'Output white': '출력 흰색',
  'Lowers the brightest tone to this level, which dims the highlights.':
    '가장 밝은 톤을 이 값까지 내려 하이라이트를 어둡게 합니다.',

  // curve
  Curves: '커브',
  'Remaps tones along a curve: an S shape adds contrast, raising the black end fades it, and a single channel tints the shadows or highlights. Lightroom’s parametric sliders move four ranges of tones first.':
    '커브를 따라 톤을 바꿉니다. S자 모양은 대비를 더하고, 검정 쪽 끝을 올리면 바랜 느낌이 나며, 채널 하나만 바꾸면 섀도나 하이라이트에 색이 돕니다. 라이트룸의 영역 슬라이더가 먼저 톤의 네 범위를 옮깁니다.',
  'Lifts or lowers the brightest tones.': '가장 밝은 톤을 올리거나 내립니다.',
  'Lifts or lowers the light middle tones.':
    '밝은 중간 톤을 올리거나 내립니다.',
  'Lifts or lowers the dark middle tones.':
    '어두운 중간 톤을 올리거나 내립니다.',
  'Lifts or lowers the darkest tones.': '가장 어두운 톤을 올리거나 내립니다.',
  Lights: '밝은 톤',
  Darks: '어두운 톤',
  'Shadows split': '섀도 경계',
  'Where the shadows end and the darks begin.':
    '섀도가 끝나고 어두운 톤이 시작되는 곳입니다.',
  'Midtones split': '중간 톤 경계',
  'Where the darks end and the lights begin.':
    '어두운 톤이 끝나고 밝은 톤이 시작되는 곳입니다.',
  'Highlights split': '하이라이트 경계',
  'Where the lights end and the highlights begin.':
    '밝은 톤이 끝나고 하이라이트가 시작되는 곳입니다.',
  Curve: '커브',
  'Drag a point to bend the curve. Press on the line to add a point; drag one off the box, or press Delete, to remove it. The two ends stay.':
    '점을 끌어 커브를 구부리세요. 선을 누르면 점이 추가되고, 점을 상자 밖으로 끌거나 Delete를 누르면 삭제됩니다. 양 끝 점은 남습니다.',

  // lut
  'Recolors the photo through a color lookup table from a .cube file, the format video and photo apps export looks in.':
    '.cube 파일의 색 조회 테이블로 사진의 색을 바꿉니다. 영상·사진 앱이 색감을 내보낼 때 쓰는 형식입니다.',
  'LUT file': 'LUT 파일',
  'A .cube file, 3D or 1D, kept as it is: its own points (up to 256 a side) and colors, nothing rounded.':
    '3D 또는 1D .cube 파일을 그대로 둡니다. 파일의 점(한 변 256점까지)과 색을 반올림하지 않습니다.',

  // balance
  'White balance': '화이트 밸런스',
  'Makes a part that should be white or grey neutral, which takes the color cast off the whole photo.':
    '흰색이나 회색이어야 할 부분을 중립색으로 만들어, 사진 전체의 색 치우침을 걷어 냅니다.',
  'Neutral area': '중립 영역',
  'Drag the frame onto something that should be white or grey, like a white background or a wall. The lightest part inside it turns neutral, so the frame can be loose.':
    '흰 배경이나 벽처럼 흰색이나 회색이어야 할 곳으로 프레임을 끌어다 놓으세요. 프레임 안에서 가장 밝은 부분이 중립색이 되므로 프레임을 넉넉하게 잡아도 됩니다.',

  // match
  'Match color': '색감 맞추기',
  'Gives this photo the colors and light of another open photo, so a set of photos looks alike.':
    '열려 있는 다른 사진의 색과 빛을 이 사진에 입혀, 여러 장의 사진이 같은 느낌이 되게 합니다.',
  Reference: '기준 사진',
  'The photo whose colors this one takes. Open it next to this photo, then pick it here.':
    '이 사진이 색을 따라갈 사진입니다. 이 사진과 함께 연 뒤 여기서 고르세요.',
  "How much of the reference's color this photo takes.":
    '기준 사진의 색을 얼마나 가져올지 정합니다.',
  "How much of the reference's brightness and contrast this photo takes.":
    '기준 사진의 밝기와 대비를 얼마나 가져올지 정합니다.',
  'Reference area': '기준 영역',
  "Only the colors inside this part of the reference count, like its sky or a face's skin.":
    '기준 사진에서 이 부분의 색만 셉니다. 하늘이나 얼굴 피부처럼요.',
  'Measured area': '잴 영역',
  'Only the colors inside this frame count for this photo; the whole photo still changes with them.':
    '이 사진에서는 프레임 안의 색만 셉니다. 바뀌는 것은 사진 전체입니다.',
  Neutralize: '색조 중화',
  'Takes the color cast off, with or without a reference.':
    '기준 사진이 있든 없든 색이 한쪽으로 치우친 것을 없앱니다.',
  'Keep whites and blacks': '흰색과 검은색 유지',
  "White backgrounds and deep shadows stay as they are and don't count, so a product on white keeps its white.":
    '흰 배경과 깊은 그림자는 그대로 두고 계산에도 넣지 않아서, 흰 배경의 제품 사진은 배경이 흰색으로 남습니다.',

  // hue
  'Turns every color around the color wheel, or tints the whole photo one color.':
    '모든 색을 색상환을 따라 돌리거나, 사진 전체를 한 가지 색으로 물들입니다.',
  Mode: '모드',
  'Shift hue': '색상 이동',
  Colorize: '색 입히기',
  'A position on the color wheel: 0 is red, 120 green, 240 blue.':
    '색상환에서의 위치입니다. 0은 빨강, 120은 초록, 240은 파랑입니다.',
  'Color strength': '색 강도',
  Lightness: '명도',

  // mixer
  'Color mixer': '색 혼합',
  'Changes the hue, saturation and brightness of one color at a time, like only the blues of a sky.':
    '하늘의 파란색만 바꾸듯이, 한 번에 한 가지 색의 색상, 채도, 밝기를 바꿉니다.',
  Red: '빨강',
  Orange: '주황',
  Yellow: '노랑',
  Green: '초록',
  Aqua: '청록',
  Blue: '파랑',
  Purple: '보라',
  Magenta: '마젠타',
  'Red hue': '빨강 색상',
  'Red saturation': '빨강 채도',
  'Red luminance': '빨강 광도',
  'Orange hue': '주황 색상',
  'Orange saturation': '주황 채도',
  'Orange luminance': '주황 광도',
  'Yellow hue': '노랑 색상',
  'Yellow saturation': '노랑 채도',
  'Yellow luminance': '노랑 광도',
  'Green hue': '초록 색상',
  'Green saturation': '초록 채도',
  'Green luminance': '초록 광도',
  'Aqua hue': '청록 색상',
  'Aqua saturation': '청록 채도',
  'Aqua luminance': '청록 광도',
  'Blue hue': '파랑 색상',
  'Blue saturation': '파랑 채도',
  'Blue luminance': '파랑 광도',
  'Purple hue': '보라 색상',
  'Purple saturation': '보라 채도',
  'Purple luminance': '보라 광도',
  'Magenta hue': '마젠타 색상',
  'Magenta saturation': '마젠타 채도',
  'Magenta luminance': '마젠타 광도',
  'Turns this color toward its neighbours.':
    '이 색을 이웃한 색 쪽으로 돌립니다.',
  'Makes this color stronger or grayer.':
    '이 색을 더 진하게 또는 더 회색에 가깝게 합니다.',
  'Makes this color brighter or darker.':
    '이 색을 더 밝게 또는 더 어둡게 합니다.',

  // filter
  Filter: '필터',
  'A ready-made color look, mixed in by strength.':
    '미리 만든 색감을 강도만큼 입힙니다.',
  Look: '색감',
  'Black & white': '흑백',
  Noir: '누아르',
  Sepia: '세피아',
  Vintage: '빈티지',
  Film: '필름',
  Faded: '페이드',
  'Golden hour': '골든 아워',
  Warm: '웜',
  Cool: '쿨',
  Vivid: '비비드',
  Chrome: '크롬',
  Invert: '반전',

  // duotone
  Duotone: '듀오톤',
  'Maps the dark parts to one color and the light parts to another.':
    '어두운 부분은 한 색으로, 밝은 부분은 다른 색으로 바꿉니다.',

  // gradient
  'Paints a gradient over the image, mixed in with a blend mode: color washes, light leaks, sky tints.':
    '이미지 위에 그라데이션을 칠하고 블렌드 모드로 섞습니다. 색 입히기, 빛샘, 하늘 색조에 씁니다.',
  Linear: '선형',
  Radial: '방사형',
  'Start color': '시작 색',
  'End color': '끝 색',
  Direction: '방향',
  'Center across': '가로 중심',
  'Center down': '세로 중심',
  Reach: '범위',
  'How far the gradient spreads before it reaches the end color.':
    '끝 색에 닿기까지 그라데이션이 퍼지는 거리입니다.',
  Mix: '혼합',
  'How the gradient mixes with the photo. Screen lightens, multiply darkens.':
    '그라데이션이 사진과 섞이는 방식입니다. 스크린은 밝게, 곱하기는 어둡게 합니다.',

  // fill
  'Color fill': '색 채우기',
  'Covers the image with one color. Lower its opacity or pick a blend mode to tint the photo.':
    '이미지를 한 가지 색으로 덮습니다. 불투명도를 낮추거나 블렌드 모드를 골라 사진에 색을 입히세요.',

  // blur
  Blur: '흐림',
  'Softens the image, everywhere or only inside or outside a frame: an even blur, or Photoshop’s motion, spin, zoom, surface, smart, average, lens (also by the picture’s depth), tilt-shift, iris, field and path blurs.':
    '이미지를 흐리게 합니다. 전체나 틀의 안·밖만, 고르게 흐리거나 포토샵의 동작·회전·확대·표면·고급·평균·렌즈(사진의 깊이로도)·틸트-시프트·조리개·필드·패스 흐림으로.',
  Smart: '고급',
  Average: '평균',
  'Pixels this much brighter or darker than one are left out of its blur, so edges stay.':
    '픽셀마다 이만큼 더 밝거나 어두운 픽셀은 흐림에서 빼므로 가장자리가 남습니다.',
  Low: '낮음',
  Middle: '중간',
  High: '높음',
  'Edge only': '가장자리만',
  'Overlay edge': '가장자리 오버레이',
  'The blur, its edges alone in white on black, or its edges in white on the picture.':
    '흐림, 검정 위 흰색 가장자리만, 또는 사진 위 흰색 가장자리입니다.',
  Field: '필드',
  'Places on the picture, each with its blur in % of the strength; between them the blur passes smoothly.':
    '그림 위의 자리마다 흐림(강도에 대한 %)을 정합니다. 그 사이는 흐림이 부드럽게 이어집니다.',
  'Motion path': '모션 패스',
  'Lines the motion follows, in 0–1 units of the whole picture.':
    '움직임이 따라가는 선입니다. 그림 전체에 대한 0–1 단위입니다.',
  'Smear both ways along the path, not only behind.':
    '패스를 따라 뒤로만이 아니라 양쪽으로 번지게 합니다.',
  'Tilt-shift': '틸트-시프트',
  Iris: '조리개',
  'Sharp zone': '선명한 영역',
  'Half the sharp band’s height, or the sharp zone’s radius: a share of the shorter side.':
    '선명한 띠 높이의 절반, 또는 선명한 영역의 반지름입니다. 짧은 변에 대한 비율입니다.',
  Transition: '전환',
  'How far past the sharp zone the blur takes to reach its strength.':
    '선명한 영역을 지나 흐림이 최대가 될 때까지의 거리입니다.',
  'Width to height': '가로세로 비율',
  'The sharp zone’s shape: over 100 % wider, under it taller.':
    '선명한 영역의 모양입니다. 100 %보다 크면 넓고, 작으면 높습니다.',
  Gaussian: '가우시안',
  Motion: '동작',
  Spin: '회전',
  Surface: '표면',
  Lens: '렌즈',
  'By depth': '깊이로',
  'Painted sharp or blurry': '칠한 또렷함과 흐림',
  'Where the depth is wrong: black strokes stay sharp, white ones take all of the blur, over what the depth says.':
    '깊이가 틀린 곳입니다. 검은 획은 또렷하게 남고, 흰 획은 세기만큼 모두 흐려집니다. 깊이보다 먼저입니다.',
  'Focal depth': '초점 깊이',
  'The depth that stays sharp, as the depth model sees the picture: 0 its nearest, 100 its farthest.':
    '선명하게 남을 깊이입니다. 깊이 모델이 본 사진에서 0이 가장 가깝고 100이 가장 멉니다.',
  'Sharp depth': '선명한 깊이',
  'How much depth either side of the focal depth stays sharp.':
    '초점 깊이의 앞뒤로 얼마만큼의 깊이가 선명하게 남는지입니다.',
  'Depth transition': '깊이 전환',
  'How much more depth the blur takes to reach its strength.':
    '흐림이 세기에 닿기까지 더 걸리는 깊이입니다.',
  'Blurring by depth…': '깊이로 흐리는 중…',
  'Finding the colors…': '색을 찾는 중…',
  'Tracing the shapes…': '모양을 추적하는 중…',
  'Blurring between the pins…': '핀 사이를 흐리는 중…',
  Distance: '거리',
  'The direction things moved in; a sharp band’s or zone’s turn.':
    '움직인 방향, 또는 선명한 띠나 영역의 기울기입니다.',
  'How far things moved, a share of the shorter side.':
    '움직인 거리입니다. 짧은 변에 대한 비율입니다.',
  'How far it turned while the shutter was open.':
    '셔터가 열린 동안 돈 각도입니다.',
  'How much it zoomed while the shutter was open.':
    '셔터가 열린 동안 확대된 정도입니다.',
  'Edge threshold': '가장자리 한계값',
  'Differences under this are smoothed; bigger ones are edges and stay.':
    '이보다 작은 차이는 고르게 하고, 큰 차이는 가장자리로 남깁니다.',
  'Iris shape': '조리개 모양',
  'The aperture out-of-focus light takes the shape of: round, or its blades’ straight sides.':
    '초점 밖의 빛이 띠는 조리개의 모양입니다. 둥글거나, 날의 곧은 변입니다.',
  Pentagon: '오각형',
  Hexagon: '육각형',
  Heptagon: '칠각형',
  Octagon: '팔각형',
  'Blade curvature': '날 곡률',
  'How far the blades bow out toward a circle.':
    '날이 원 쪽으로 휘는 정도입니다.',
  'Iris rotation': '조리개 회전',
  Bokeh: '보케',
  'How the light spreads inside it: even, a bright rim (soap bubble), hollow (ring), or squeezed toward the edges as a lens’s barrel cuts it (cat’s eye).':
    '그 안에 빛이 퍼지는 모양입니다. 고르게, 밝은 테두리(비눗방울), 가운데가 빈(고리), 또는 렌즈 경통에 잘려 가장자리로 갈수록 눌린(고양이 눈) 모양입니다.',
  'Soap bubble': '비눗방울',
  'Cat’s eye': '고양이 눈',
  'Highlight brightness': '하이라이트 밝기',
  'How much bright spots bloom into bokeh.':
    '밝은 점이 보케로 번지는 정도입니다.',
  'Highlight level': '하이라이트 기준',
  'How bright a spot must be to bloom.': '번지려면 이만큼 밝아야 합니다.',

  // upscale
  Upscale: '업스케일',
  'Makes the image 2 or 4 times larger with an AI model that runs on the device, drawing real detail instead of blur.':
    '기기에서 실행되는 AI 모델로 이미지를 2배나 4배로 키웁니다. 흐릿하게 늘리지 않고 실제 디테일을 그립니다.',
  '2× keeps the most natural texture. 4× for very small photos.':
    '2×가 질감을 가장 자연스럽게 지킵니다. 아주 작은 사진에는 4×를 쓰세요.',
  'Loading the upscaler…': '업스케일 모델 불러오는 중…',
  'Upscaling…': '업스케일하는 중…',
  'Upscaling… a quarter done': '업스케일하는 중… 4분의 1 완료',
  'Upscaling… half done': '업스케일하는 중… 절반 완료',
  'Upscaling… almost done': '업스케일하는 중… 거의 완료',
  'Couldn’t load the upscaler. Check your connection and try again.':
    '업스케일 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',

  // cutout
  Cutout: '배경 제거',
  'Finds the main subject with an AI model that runs on the device, then clears, recolors or blurs the background.':
    '기기에서 실행되는 AI 모델로 주요 피사체를 찾은 뒤, 배경을 지우거나 색을 바꾸거나 흐리게 합니다.',
  'What is kept': '남길 곳',
  'A selection to keep, all else taken away; left out, a model finds the main subject.':
    '남길 선택 영역입니다. 나머지는 없어집니다. 비워 두면 모델이 주 피사체를 찾습니다.',
  'Along the kept part’s soft edge, takes the colors from those fully inside: no halo of the old background.':
    '남긴 곳의 부드러운 가장자리 색을 완전히 안쪽의 색에서 가져옵니다. 옛 배경의 테두리가 남지 않습니다.',
  Transparent: '투명',
  Blurred: '블러',
  'Background color': '배경 색',
  'Blur strength': '흐림 강도',
  'Edge sharpness': '가장자리 선명도',
  'Refine edge': '가장자리 다듬기',
  'The subject’s pixels this near its edge take the colors of those farther in, so no trace of the old background rims it.':
    '피사체의 가장자리에서 이만큼 안의 픽셀이 더 안쪽 픽셀의 색을 받아, 예전 배경의 흔적이 테두리에 남지 않습니다.',
  'Snaps the model’s edge to the photo’s own edges, looking this far round each pixel. A share of the shorter side; small is best.':
    '모델이 찾은 가장자리를 사진의 실제 경계에 맞춥니다. 픽셀마다 이만큼 둘레를 봅니다. 짧은 변에 대한 비율이며 작을수록 좋습니다.',
  'Low keeps soft edges such as hair. High cuts cleanly.':
    '낮추면 머리카락 같은 부드러운 가장자리가 남고, 높이면 깔끔하게 잘립니다.',
  'A soft shadow under the subject, so it stands on the background instead of floating.':
    '피사체 아래에 부드러운 그림자를 넣어, 떠 있지 않고 배경 위에 선 것처럼 보이게 합니다.',
  'Shadow width': '그림자 너비',
  'A share of the subject’s width.': '피사체 너비에 대한 비율입니다.',
  'Shadow softness': '그림자 부드러움',
  'Loading the background remover…': '배경 제거 모델 불러오는 중…',
  'Finding the subject…': '피사체 찾는 중…',
  'Couldn’t load the background remover. Check your connection and try again.':
    '배경 제거 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',
  // Select Sky, People, Objects and Depth Range
  'Loading the sky model…': '하늘 모델 불러오는 중…',
  'Finding the sky…': '하늘 찾는 중…',
  'Couldn’t load the sky model. Check your connection and try again.':
    '하늘 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',
  'Finding people…': '사람 찾는 중…',
  'Couldn’t load the people model. Check your connection and try again.':
    '사람 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',
  'Loading the object model…': '물체 모델 불러오는 중…',
  'Looking at the photo…': '사진 살펴보는 중…',
  'Finding the object…': '물체 찾는 중…',
  'Couldn’t load the object model. Check your connection and try again.':
    '물체 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',
  'Loading the depth model…': '깊이 모델 불러오는 중…',
  'Loading the text model…': '글자 모델 불러오는 중…',
  'Finding depth…': '깊이 찾는 중…',
  'Couldn’t load the depth model. Check your connection and try again.':
    '깊이 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',
  'Couldn’t load the text model. Check your connection and try again.':
    '글자 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',

  // retouching: clone, heal, inpaint, dodge
  Sample: '샘플',
  'On a layer: copy from what shows, or from that layer alone.':
    '레이어 위에서는 보이는 그림 전체에서, 또는 그 레이어에서만 가져옵니다.',
  'Current and below': '현재 및 아래',
  'Current layer': '현재 레이어',
  'Clone stamp': '복제 도장',
  'Copies pixels from one part of the photo onto another with soft brush strokes, e.g. to cover a blemish or double an object.':
    '사진의 한 곳에서 다른 곳으로 부드러운 브러시 획으로 픽셀을 복사합니다. 잡티를 가리거나 물체를 하나 더 만들 때 씁니다.',
  'Each stroke copies from the point it was sampled at, keeping the same offset.':
    '획마다 샘플을 찍은 곳에서 같은 간격을 유지하며 복사합니다.',
  'Open eyes': '뜬 눈',
  'Pixels put there': '놓은 픽셀',
  'Where they lie': '놓인 자리',
  'Healing brush': '복구 브러시',
  'Brush over blemishes and spots: texture comes from a source, or from nearby, and takes on the color around the stroke so the fix doesn’t show.':
    '잡티와 얼룩 위를 칠하세요. 질감은 원본 위치나 주변에서 가져오고, 색은 획 둘레에 맞춰 고친 자리가 드러나지 않습니다.',
  'A stroke with a source copies its texture from there. Without one it finds a source nearby (spot healing).':
    '원본 위치가 있는 획은 그곳의 질감을 복사합니다. 없으면 주변에서 찾습니다(스팟 복구).',
  'Content-aware fill': '내용 인식 채우기',
  'Removes what is in the masked area, filling it from the picture around it. Set the area with the mask: a rectangle, an ellipse or brush strokes.':
    '마스크 영역의 내용을 지우고 둘레의 그림으로 채웁니다. 영역은 마스크로 정합니다: 사각형, 타원, 브러시 획.',
  'Fill with': '채우는 방식',
  'The model draws what was behind it, large areas too; it is downloaded once. Texture repeats what is around it. Smooth runs the wall, the paper or the sky round it on, at once. Another photo shows what it has there: a shot of the same scene. Less a reflection, what shows soft over it in a glass is taken off.':
    '모델은 뒤에 있던 것을 그립니다. 넓은 곳도 되고 한 번만 받습니다. 질감은 둘레를 반복하고, 매끄럽게는 둘레의 벽이나 종이나 하늘을 바로 이어 메웁니다. 다른 사진은 같은 장면을 찍은 사진의 그 자리를 보여 줍니다. 반사를 덜면 유리에 흐리게 비친 것을 걷어 냅니다.',
  'Smooth from its edges': '매끄럽게',
  'Texture around it': '둘레 질감',
  'Remove model': '지우기 모델',
  'Loading the remove model…': '지우기 모델 불러오는 중…',
  'Removing…': '지우는 중…',
  'Couldn’t load the remove model. Check your connection and try again.':
    '지우기 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',
  'Long things in pieces': '긴 것은 나누어',
  'The model fills a long thin thing, a wire, piece by piece, each at nearly the photo’s own size.':
    '전선처럼 길고 가는 것은 모델이 토막마다 사진의 원래 크기에 가깝게 채웁니다.',
  'Texture from around': '둘레의 결',
  'How much of the photo’s own stone, leaves or grain round it goes over what the model drew, which is soft up close. 0 is the drawing alone.':
    '모델이 그린 것은 가까이 보면 흐립니다. 그 위에 둘레의 돌, 잎, 입자를 얼마나 얹을지 정합니다. 0이면 모델이 그린 그대로입니다.',
  'Look around': '참고 범위',
  'How far around the area the texture fill takes texture from, in times its size. The model picks its own.':
    '질감 채우기가 질감을 가져오는 범위이며, 영역 크기의 배수입니다. 모델은 범위를 스스로 정합니다.',
  'Another number gives another fill.': '숫자를 바꾸면 다르게 채웁니다.',
  // matting
  Matting: '매팅',
  'Cleans a cutout’s soft edge of what it was cut from: Defringe gives the pixels near its clear edge the colors of those farther in; Remove Black Matte and Remove White Matte take out the black or white it was mixed with.':
    '오려 낸 것의 부드러운 가장자리에서 원래 배경을 걷어 냅니다: 가장자리 제거는 투명한 가장자리 근처 픽셀에 안쪽 픽셀의 색을 주고, 검정 매트 제거·흰색 매트 제거는 섞인 검정이나 흰색을 뺍니다.',
  Defringe: '가장자리 제거',
  'Remove black matte': '검정 매트 제거',
  'Remove white matte': '흰색 매트 제거',
  'How far in from the clear edge the colors are replaced.':
    '투명한 가장자리에서 안쪽으로 얼마나 색을 바꿀지입니다.',
  'Sampling area': '샘플링 영역',
  'Where the texture fill takes texture from: all around the area, only where you paint, or around it but not where you paint. The model picks its own.':
    '질감 채우기가 질감을 가져오는 곳입니다: 영역 둘레 전체, 칠한 곳만, 칠한 곳을 뺀 둘레. 모델은 스스로 정합니다.',
  'All around': '둘레 전체',
  'Only where painted': '칠한 곳만',
  'Not where painted': '칠한 곳 빼고',
  'Sampling strokes': '샘플링 획',
  'Paint on the photo where the fill takes texture from, or where it must not.':
    '사진 위에 질감을 가져올 곳이나 가져오지 않을 곳을 칠하세요.',
  'Filling the area…': '영역 채우는 중…',
  // patch
  Patch: '패치',
  'Patches the masked area with the picture from elsewhere, or moves or copies what is in it, matched to where it lands.':
    '마스크 영역을 다른 곳의 그림으로 덮거나, 그 안의 것을 옮기거나 복사하고 놓인 자리에 맞춥니다.',
  Do: '할 일',
  'Patch from elsewhere': '다른 곳으로 덮기',
  'Move it': '옮기기',
  'Copy it': '복사하기',
  'Patch: how far right the picture comes from. Move or copy: how far right it goes. Left below 0; a share of the shorter side.':
    '덮기: 그림을 가져올 곳이 오른쪽으로 얼마나 떨어졌는지. 옮기기·복사하기: 오른쪽으로 얼마나 보낼지. 0보다 작으면 왼쪽이며, 짧은 변에 대한 비율입니다.',
  'How far down, up below 0; a share of the shorter side.':
    '아래로 얼마나인지이며, 0보다 작으면 위입니다. 짧은 변에 대한 비율입니다.',
  'Patch with': '덮는 방식',
  'Match color and light': '색과 밝기 맞춤',
  'Copy as it is': '그대로 복사',
  'How large it lands, of what it was. Below 0 it is mirrored left to right.':
    '놓일 때의 크기이며 원래 크기에 대한 비율입니다. 0보다 작으면 좌우로 뒤집힙니다.',
  'Below 0 it is mirrored top to bottom.': '0보다 작으면 위아래로 뒤집힙니다.',
  Turned: '돌린 각도',
  'Clockwise, about its middle.': '가운데를 축으로 시계 방향입니다.',
  'Match light': '빛 맞추기',
  'How far its color and light go to those round where it lands.':
    '색과 밝기를 놓인 자리의 둘레에 얼마나 맞출지입니다.',
  'Fill where it was': '있던 자리 채우기',
  'Margin where it was': '있던 자리 여유',
  'How much more round where it was is filled: its last edge and shadow.':
    '있던 자리를 둘레로 얼마나 더 채울지입니다: 남은 가장자리와 그림자까지 지웁니다.',
  'Color and light': '색과 빛',
  'Where it was': '있던 자리',
  'Along a plane': '면을 따라',
  'All of what is moved': '옮긴 것 전체',
  'What that was made of': '옮긴 것 전체의 바탕',
  'Filling where it was…': '있던 자리 채우는 중…',
  'The area to move is too large. Move at most half the picture.':
    '옮길 영역이 너무 큽니다. 그림의 절반까지만 옮기세요.',
  // noise reduction
  'Reduce noise': '노이즈 줄이기',
  'Takes out the grain of low-light and high-ISO photos and the blocks of heavy JPEG compression with an AI model that runs on the device, keeping detail.':
    '어두운 곳·높은 ISO에서 생긴 노이즈와 강한 JPEG 압축의 깍두기를 기기에서 실행되는 AI 모델로 걷어 내고 디테일은 지킵니다.',
  'Lower keeps some of the original grain, so skin and fabric look natural.':
    '낮추면 원래의 노이즈가 조금 남아 피부와 옷감이 자연스러워 보입니다.',
  'AI noise reduction': 'AI 노이즈 제거',
  'Loading the noise reduction model…': '노이즈 제거 모델 불러오는 중…',
  'Reducing noise…': '노이즈 제거 중…',
  'The noise reduction was lost. Try again.':
    '노이즈 제거한 것을 잃었습니다. 다시 시도하세요.',
  'Couldn’t load the noise reduction model. Check your connection and try again.':
    '노이즈 제거 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',
  // colorize
  'Brings color to a black-and-white photo with an AI model that runs on the device, keeping its light and detail; focal points color parts by hand.':
    '기기에서 실행되는 AI 모델로 흑백 사진에 색을 입히고 밝기와 디테일은 지킵니다. 초점은 원하는 곳을 손으로 칠합니다.',
  'Auto color image': '자동 색상',
  'The model picks the colors. Off, the photo keeps its own and only the focal points color it.':
    '모델이 색을 고릅니다. 끄면 사진의 원래 색이 남고 초점만 색을 입힙니다.',
  'Focal points': '초점',
  'Colors you put at places: each colors what is near it and of a like tone, as far as its spread (a share of the shorter side).':
    '원하는 자리에 놓는 색입니다. 근처에서 비슷한 밝기인 곳을 퍼짐(짧은 변에 대한 비율)만큼 칠합니다.',
  'Less is grayer; more, twice as colorful.':
    '낮추면 회색에 가깝고, 높이면 두 배까지 선명해집니다.',
  'Cyan / Red': '시안 / 빨강',
  'Moves the colors toward cyan or red.': '색을 시안이나 빨강 쪽으로 옮깁니다.',
  'Magenta / Green': '마젠타 / 초록',
  'Moves the colors toward magenta or green.':
    '색을 마젠타나 초록 쪽으로 옮깁니다.',
  'Yellow / Blue': '노랑 / 파랑',
  'Moves the colors toward yellow or blue.':
    '색을 노랑이나 파랑 쪽으로 옮깁니다.',
  'Color artifact reduction': '색 얼룩 줄이기',
  'Smooths the model’s colors so stray blotches go.':
    '모델이 고른 색을 부드럽게 해 군데군데 생긴 얼룩을 없앱니다.',
  'Loading the colorize model…': '색 입히기 모델 불러오는 중…',
  'Coloring…': '색 입히는 중…',
  'Couldn’t load the colorize model. Check your connection and try again.':
    '색 입히기 모델을 불러오지 못했습니다. 연결 상태를 확인하고 다시 시도하세요.',
  'This colorize model is not supported.':
    '지원하지 않는 색 입히기 모델입니다.',
  'Dodge & burn': '닷지 및 번',
  'Lightens (dodge) or darkens (burn) where you brush, or takes color out or adds it (sponge). Strokes build up.':
    '칠한 곳을 밝게(닷지) 또는 어둡게(번) 하거나, 색을 빼거나 더합니다(스펀지). 획이 겹치면 더 강해집니다.',
  'Dodge: lighten': '닷지: 밝게',
  'Burn: darken': '번: 어둡게',
  'Sponge: less color': '스펀지: 색 빼기',
  'Sponge: more color': '스펀지: 색 더하기',
  Range: '범위',
  'The tones changed most. The others change less.':
    '가장 많이 바뀌는 톤입니다. 나머지 톤은 덜 바뀝니다.',
  'Where to lighten, darken or change color. Overlapping strokes build up.':
    '밝게, 어둡게, 또는 색을 바꿀 곳입니다. 겹친 획은 더 강해집니다.',

  // sharpen
  Sharpen: '선명하게',
  'Crisper edges and detail: an unsharp mask, or Photoshop’s Smart Sharpen removing a lens or motion blur, with Reduce Noise, shadow and highlight fades and Lightroom’s Detail and Masking.':
    '가장자리와 디테일을 더 또렷하게 합니다. 언샤프 마스크, 또는 렌즈·동작 흐림을 없애는 포토샵의 고급 선명 효과이고, 노이즈 줄이기, 어두운 영역·밝은 영역 페이드, 라이트룸의 세부와 마스킹이 있습니다.',
  'Blur to remove': '없앨 흐림',
  'The blur to undo: Gaussian is an unsharp mask; Lens and Motion undo that blur’s own shape.':
    '되돌릴 흐림입니다. 가우시안은 언샤프 마스크이고, 렌즈와 동작은 그 흐림의 모양 그대로 되돌립니다.',
  'Gaussian blur': '가우시안 흐림',
  'Lens blur': '렌즈 흐림',
  'Motion blur': '동작 흐림',
  'The direction the picture moved in.': '사진이 움직인 방향입니다.',
  'Keeps the sharpening from bringing up grain.':
    '선명하게 하며 입자가 도드라지지 않게 합니다.',
  'Shadows fade': '어두운 영역 페이드',
  'How much less the shadows are sharpened.':
    '어두운 영역을 얼마나 덜 선명하게 할지입니다.',
  'Shadows tonal width': '어두운 영역 색조 폭',
  'How far up from black counts as shadow.':
    '검정에서 어디까지를 어두운 영역으로 볼지입니다.',
  'Highlights fade': '밝은 영역 페이드',
  'How much less the highlights are sharpened.':
    '밝은 영역을 얼마나 덜 선명하게 할지입니다.',
  'Highlights tonal width': '밝은 영역 색조 폭',
  'How far down from white counts as highlight.':
    '흰색에서 어디까지를 밝은 영역으로 볼지입니다.',
  'Removing the blur…': '흐림을 없애는 중…',
  'At 100 edges overshoot freely, as an unsharp mask; lower holds back halos and sharpens fine texture.':
    '100이면 언샤프 마스크처럼 가장자리가 마음껏 넘칩니다. 낮추면 후광을 누르고 고운 질감을 선명하게 합니다.',
  Masking: '마스킹',
  'At 0 everything is sharpened; higher keeps it to strong edges, leaving smooth areas alone.':
    '0이면 모두 선명하게 합니다. 높이면 강한 가장자리만 하고 매끈한 곳은 그대로 둡니다.',
  'Noise reduction': '노이즈 감소',
  'Lightroom’s Noise Reduction by hand: smooths grainy brightness and blotchy color while keeping edges, no model needed.':
    '라이트룸의 노이즈 감소를 손으로: 가장자리는 지키며 밝기의 입자와 얼룩진 색을 고르게 합니다. 모델이 필요 없습니다.',
  'How much grain in brightness goes.': '밝기의 입자를 얼마나 걷어 낼지입니다.',
  'Luminance detail': '광도 세부',
  'Higher keeps finer detail; lower smooths more.':
    '높이면 더 고운 디테일을 지키고, 낮추면 더 매끈해집니다.',
  'Luminance contrast': '광도 대비',
  'Gives back some of the local contrast smoothing takes.':
    '매끈하게 하며 잃은 국소 대비를 조금 되돌립니다.',
  'How much color speckle goes.': '색 얼룩을 얼마나 걷어 낼지입니다.',
  'Color detail': '색상 세부',
  'Higher keeps color to the picture’s edges.':
    '높이면 색이 그림의 가장자리를 벗어나지 않습니다.',
  'Color smoothness': '색상 매끄러움',
  'Evens out larger blotches of color too.': '더 큰 색 얼룩도 고르게 합니다.',
  'Remove JPEG artifact': 'JPEG 흔적 제거',
  'Evens out the steps a JPEG’s 8 × 8 blocks leave in smooth parts, keeping real edges.':
    'JPEG의 8 × 8 블록이 매끈한 곳에 남긴 계단을 고르게 하고, 진짜 가장자리는 남깁니다.',
  Radius: '반경',
  'Small values sharpen fine detail; larger ones add punch. For Lens and Motion, the blur’s own size.':
    '작은 값은 미세한 디테일을 선명하게 하고, 큰 값은 힘을 더합니다. 렌즈와 동작은 그 흐림의 크기입니다.',
  Threshold: '한계값',
  'Leaves smooth areas such as skin and sky alone.':
    '피부나 하늘 같은 매끈한 부분은 그대로 둡니다.',

  // pixelate
  Pixelate: '픽셀화',
  'Photoshop’s Pixelate filters: big square pixels (Mosaic), flat cells (Crystallize), dots (Pointillize), dots or lines of pure color (Mezzotint), clumps of like color (Facet), four offset copies (Fragment).':
    '포토샵의 픽셀화 필터입니다. 큰 정사각형 픽셀(모자이크), 평평한 조각(수정화), 점(점묘화), 순색의 점이나 선(메조틴트), 비슷한 색 덩어리(단면화), 어긋난 네 벌(분열)을 만듭니다.',
  Mosaic: '모자이크',
  Crystallize: '수정화',
  Pointillize: '점묘화',
  Mezzotint: '메조틴트',
  Facet: '단면화',
  Fragment: '분열',
  'Between the dots.': '점 사이의 색입니다.',
  Type: '유형',
  Lines: '선',
  'Pixel size': '픽셀 크기',
  'A share of the longer side of the image.': '이미지 긴 변에 대한 비율입니다.',
  'Colors per channel': '채널당 색 수',
  '0 keeps every color. 2–8 gives a retro, poster look.':
    '0이면 모든 색을 유지합니다. 2–8이면 레트로 포스터 느낌이 납니다.',

  // halftone
  Halftone: '하프톤',
  'Redraws the image as printed dots, bigger where it is darker.':
    '이미지를 인쇄 망점으로 다시 그립니다. 어두울수록 점이 커집니다.',
  'Dot spacing': '점 간격',
  'Screen angle': '망점 각도',
  Ink: '잉크',
  Paper: '종이',

  // sketch
  'Pencil sketch': '연필 스케치',
  'Turns the photo into a pencil drawing from its edges and shading.':
    '사진의 윤곽과 음영으로 연필 그림을 만듭니다.',
  'Line width': '선 굵기',
  'Small values give fine lines, larger ones soft, broad shading.':
    '작은 값은 가는 선을, 큰 값은 부드럽고 넓은 음영을 만듭니다.',
  Darkness: '진하기',
  'Keep colors': '색 유지',
  'Colored pencil instead of graphite.': '흑연 대신 색연필로 그립니다.',

  // glitch
  Glitch: '글리치',
  'Digital damage: color channels pulled apart, torn horizontal slices and scan lines.':
    '디지털 손상 효과입니다. 색 채널이 어긋나고, 가로 조각이 찢기고, 주사선이 생깁니다.',
  'Color split': '색 분리',
  'How far red and blue slide apart, as a share of the width.':
    '빨강과 파랑이 벌어지는 거리이며, 너비에 대한 비율입니다.',
  'Torn slices': '찢긴 조각',
  'Tear distance': '찢김 거리',
  'Scan lines': '주사선',

  // mirror
  Mirror: '미러',
  'Reflects one half of the image onto the other for a symmetrical picture, or one quarter into all four.':
    '이미지의 한쪽 절반을 반대쪽에 비춰 대칭 그림을 만들거나, 4분의 1을 네 곳 모두에 비춥니다.',
  Reflect: '반사',
  'Left onto right': '왼쪽을 오른쪽에',
  'Right onto left': '오른쪽을 왼쪽에',
  'Top onto bottom': '위쪽을 아래쪽에',
  'Bottom onto top': '아래쪽을 위쪽에',
  'Top left into all four': '왼쪽 위를 네 곳에',

  // grain
  Grain: '그레인',
  'Decontaminate colors': '색 번짐 제거',
  'The picture under it with the colors along its mask’s soft edge taken from those the mask fully shows: what the mask keeps loses the old background’s color at its edge, for a new one to go in.':
    '아래 그림의 마스크 가장자리가 부드러운 곳의 색을 마스크가 다 보이는 곳의 색으로 바꿉니다: 마스크가 남기는 것의 가장자리에서 예전 배경의 색이 빠져 새 배경이 들어갈 수 있습니다.',
  'Light wrap': '라이트 랩',
  'On a layer over a new background: the background’s light spills over the edge of what is on the layer, as it does round anything lit from behind, so a cut-out sits in the scene.':
    '새 배경 위의 레이어에서, 뒤에서 빛을 받은 물체처럼 배경의 빛이 레이어 내용의 가장자리로 번져 오려 낸 것이 장면에 녹아듭니다.',
  'How far in from the edge the light reaches, % of the photo’s shorter side.':
    '빛이 가장자리에서 안쪽으로 닿는 거리(사진 짧은 변의 %).',
  'How soft the background’s light is, % of the photo’s shorter side.':
    '배경 빛의 부드러움(사진 짧은 변의 %).',
  'Screen adds the light; Normal lays the background’s colors over the edge.':
    '스크린은 빛을 더하고, 표준은 배경의 색을 가장자리에 얹습니다.',
  Harmonize: '조화',
  'On a layer over a new background: gives what is on the layer the background’s colors and light, so a cut-out looks as if it was taken there.':
    '새 배경 위의 레이어에서, 레이어에 있는 것에 배경의 색과 빛을 입혀 오려 낸 것이 그 자리에서 찍은 것처럼 보이게 합니다.',
  'How far its colors and light move to the background’s.':
    '색과 빛을 배경 쪽으로 얼마나 옮길지입니다.',
  'Darker or lighter.': '더 어둡게 하거나 더 밝게 합니다.',
  'Match grain': '그레인 맞추기',
  'Match focus': '초점 맞추기',
  'On a layer over a new background: measures how blurred the edges of the background round it are and how sharp what is on the layer is, and blurs it, outline too, by the difference, so a cut-out sits at the background’s focus.':
    '새 배경 위의 레이어에서, 둘레 배경의 가장자리가 얼마나 흐린지와 레이어 내용이 얼마나 선명한지를 재서 그 차이만큼 윤곽까지 흐립니다. 오려 낸 것이 배경의 초점에 맞습니다.',
  'Cast shadow': '드리운 그림자',
  Length: '길이',
  Fade: '옅어짐',
  'On a layer over a new background: what is on the layer casts its shadow on the ground from its lowest point, the way the light falls, softer and fainter the further it reaches.':
    '새 배경 위의 레이어에서, 레이어 내용이 가장 낮은 곳부터 빛이 비추는 쪽으로 땅에 그림자를 드리웁니다. 멀리 갈수록 흐리고 옅어집니다.',
  'Which way the shadow falls on the picture: 90 straight away (up), 45 away to the right, −90 toward you (down).':
    '그림자가 그림에서 떨어지는 방향. 90은 곧장 멀리(위), 45는 오른쪽 멀리, −90은 앞쪽(아래).',
  'How long the shadow is, % of the height of what casts it.':
    '그림자의 길이(드리우는 것의 높이에 대한 %).',
  'How blurred its far end is, % of the photo’s shorter side; it is sharp where it starts.':
    '먼 끝의 흐림(사진 짧은 변의 %). 시작하는 곳은 선명합니다.',
  'How dark the shadow is where it starts.': '시작하는 곳의 그림자 어둡기.',
  'How much fainter the shadow is at its far end.':
    '먼 끝에서 그림자가 옅어지는 정도.',
  'On a layer over a new background: measures the fine grain of both and makes what is on the layer as grainy as the background, adding grain where it is cleaner and smoothing where it is noisier.':
    '새 배경 위의 레이어에서, 둘의 고운 그레인을 재서 레이어 내용을 배경만큼 거칠게 만듭니다. 더 깨끗하면 그레인을 더하고, 더 거칠면 부드럽게 합니다.',
  'Film-like noise. The same seed always gives the same grain.':
    '필름 같은 노이즈입니다. 시드가 같으면 늘 같은 그레인이 나옵니다.',
  '0 is even grain; higher clumps it unevenly, like real film.':
    '0은 고른 그레인이고, 높이면 실제 필름처럼 고르지 않게 뭉칩니다.',
  'Grain size': '그레인 크기',
  'Colored grain': '컬러 그레인',
  'Off is gray grain, like black and white film.':
    '끄면 흑백 필름 같은 회색 그레인입니다.',

  // vignette
  Vignette: '비네팅',
  'Darkens (or lightens) the edges to draw the eye to the middle: mixed with black or white, or moved in stops as Lightroom’s highlight or color priority.':
    '가장자리를 어둡게(또는 밝게) 해서 시선을 가운데로 모읍니다. 검정이나 흰색을 섞거나, 라이트룸의 하이라이트·색상 우선처럼 스톱으로 옮깁니다.',
  'Paint overlay mixes in black or white. Highlight priority darkens by stops, bringing back blown highlights. Color priority keeps colors as they are.':
    '페인트 오버레이는 검정이나 흰색을 섞습니다. 하이라이트 우선은 스톱으로 어둡게 해서 날아간 하이라이트를 되살립니다. 색상 우선은 색을 그대로 지킵니다.',
  'Paint overlay': '페인트 오버레이',
  'Highlight priority': '하이라이트 우선',
  'Color priority': '색상 우선',
  'Keeps bright spots bright where the edges darken.':
    '가장자리가 어두워지는 곳에서도 밝은 부분은 밝게 둡니다.',
  'Below 0 lightens the edges instead.': '0보다 작으면 가장자리를 밝게 합니다.',
  'How much of the middle stays untouched.':
    '가운데가 얼마나 그대로 남는지 정합니다.',
  Softness: '부드러움',
  Roundness: '둥글기',
  '0 follows the shape of the photo, 100 is a circle.':
    '0은 사진 모양을 따르고, 100은 원입니다.',

  // image
  'Places another open photo, like a logo or a sticker, anywhere on this one.':
    '로고나 스티커처럼 열려 있는 다른 사진을 이 사진 위 원하는 곳에 놓습니다.',
  'Open it next to this photo, then pick it here.':
    '이 사진과 함께 연 다음 여기에서 고르세요.',
  'Whole image': '이미지 전체',

  // bitmap
  Pixels: '픽셀',
  'Pixels kept as they are, made by merging or rasterizing layers. Move, resize or turn them like an image.':
    '레이어를 병합하거나 래스터화해서 만든 픽셀을 그대로 둡니다. 이미지처럼 옮기고, 크기를 바꾸고, 돌리세요.',

  // liquify
  Liquify: '유동화',
  'Pushes, swells, pinches or twirls the picture under it with brush strokes. Restore strokes bring it back.':
    '브러시 획으로 아래 그림을 밀고, 부풀리고, 오므리고, 돌립니다. 복원 획은 원래대로 되돌립니다.',
  'Each stroke pushes, swells, pinches, twirls or restores the picture.':
    '획마다 그림을 밀거나, 부풀리거나, 오므리거나, 돌리거나, 되돌립니다.',
  'How much': '얼마나',
  'How much of what the strokes do is done.': '획이 한 일을 얼마나 할지입니다.',
  'Hold the edges': '가장자리 붙들기',
  'What is at the picture’s edges stays on them, so nothing is drawn out there.':
    '그림의 가장자리에 있는 것은 그 자리에 남아, 늘어난 줄이 생기지 않습니다.',
  Crisp: '또렷하게',

  // body
  'Body shape': '몸매',
  'Reshapes one body: its shoulders, arms, waist, hips and thighs, and longer legs. The body is found on the device.':
    '몸 하나의 모양(어깨, 팔, 허리, 골반, 허벅지)을 바꾸고 다리를 길게 합니다. 몸은 이 기기에서 찾습니다.',
  'Body points': '몸 점',
  Shoulders: '어깨',
  'Below 0 makes the shoulders narrower.': '0보다 작으면 어깨가 좁아집니다.',
  Arms: '팔',
  'Below 0 makes the arms slimmer.': '0보다 작으면 팔이 가늘어집니다.',
  Waist: '허리',
  'Below 0 makes the waist slimmer.': '0보다 작으면 허리가 잘록해집니다.',
  Hips: '골반',
  'Below 0 makes the hips narrower.': '0보다 작으면 골반이 좁아집니다.',
  'Legs width': '다리 굵기',
  'Below 0 makes the thighs and calves slimmer.':
    '0보다 작으면 허벅지와 종아리가 가늘어집니다.',
  'Leg length': '다리 길이',
  'Above 0 makes the legs longer.': '0보다 크면 다리가 길어집니다.',
  'Keep the background': '배경 그대로',
  'Moves the person alone. Longer legs stretch what is beside them too.':
    '그 사람만 움직입니다. 다리를 길게 하면 곁에 있는 것도 함께 늘어납니다.',
  'The person': '사람',
  'Who moves, found on the device.':
    '움직이는 사람입니다. 이 기기에서 찾습니다.',
  // face
  'Moves the person alone. Where they get narrower, what is beside them goes on behind them.':
    '그 사람만 움직입니다. 좁아진 자리에는 바로 옆의 배경이 이어집니다.',
  Face: '얼굴',
  'Reshapes one face (its width, jawline, chin, forehead, head size, eyes, nose and mouth) and smooths its skin. The face is found on the device.':
    '얼굴 하나의 모양(얼굴 폭, 턱선, 턱, 이마, 머리 크기, 눈, 코, 입)을 바꾸고 피부를 매끈하게 합니다. 얼굴은 이 기기에서 찾습니다.',
  'Face points': '얼굴 점',
  'Face width': '얼굴 폭',
  'Below 0 makes the face slimmer.': '0보다 작으면 얼굴이 갸름해집니다.',
  Jawline: '턱선',
  'Below 0 softens the jaw toward a V shape.':
    '0보다 작으면 턱이 V자에 가깝게 부드러워집니다.',
  Chin: '턱',
  'Above 0 makes the chin longer.': '0보다 크면 턱이 길어집니다.',
  Forehead: '이마',
  'Above 0 makes the forehead taller.': '0보다 크면 이마가 넓어집니다.',
  'Head size': '머리 크기',
  'Below 0 makes the whole head smaller.':
    '0보다 작으면 머리 전체가 작아집니다.',
  'Eye size': '눈 크기',
  'Above 0 makes the eyes bigger.': '0보다 크면 눈이 커집니다.',
  'Eye height': '눈 높이',
  'Above 0 opens the eyes wider.': '0보다 크면 눈을 더 크게 뜹니다.',
  'Eye width': '눈 너비',
  'Above 0 makes the eyes longer.': '0보다 크면 눈이 옆으로 길어집니다.',
  'Eye tilt': '눈꼬리',
  'Above 0 lifts the outer corners.': '0보다 크면 눈꼬리가 올라갑니다.',
  'Each eye by itself': '두 눈 따로',
  'The eye settings then change the eye on the left, and the one on the right has its own.':
    '켜면 눈의 값은 왼쪽 눈만 바꾸고, 오른쪽 눈은 자기 값을 갖습니다.',
  'Right eye size': '오른쪽 눈 크기',
  'Above 0 makes that eye bigger.': '0보다 크면 그 눈이 커집니다.',
  'Right eye height': '오른쪽 눈 높이',
  'Above 0 opens that eye wider.': '0보다 크면 그 눈을 더 크게 뜹니다.',
  'Right eye width': '오른쪽 눈 너비',
  'Above 0 makes that eye longer.': '0보다 크면 그 눈이 옆으로 길어집니다.',
  'Right eye tilt': '오른쪽 눈꼬리',
  'Above 0 lifts its outer corner.': '0보다 크면 그 눈꼬리가 올라갑니다.',
  'Nose height': '코 길이',
  'Above 0 makes the nose longer.': '0보다 크면 코가 길어집니다.',
  'Nose width': '코 너비',
  'Below 0 makes the nose narrower.': '0보다 작으면 코가 좁아집니다.',
  'Upper lip': '윗입술',
  'Above 0 makes the upper lip fuller.': '0보다 크면 윗입술이 도톰해집니다.',
  'Lower lip': '아랫입술',
  'Above 0 makes the lower lip fuller.': '0보다 크면 아랫입술이 도톰해집니다.',
  'Mouth height': '입 높이',
  'Above 0 makes both lips fuller.': '0보다 크면 두 입술이 도톰해집니다.',
  'Eye distance': '눈 사이',
  'Above 0 sets the eyes farther apart.': '0보다 크면 두 눈 사이가 멀어집니다.',
  Smile: '미소',
  'Above 0 lifts the corners of the mouth.': '0보다 크면 입꼬리가 올라갑니다.',
  'Mouth width': '입 너비',
  'Above 0 makes the mouth wider.': '0보다 크면 입이 넓어집니다.',
  'Smooth skin': '피부 보정',
  'Evens out blemishes, redness and blotches on the skin, keeping its texture.':
    '피부의 잡티, 붉은기, 얼룩을 고르게 하고 피부결은 남깁니다.',
  'Skin texture': '피부결',
  'How much of the fine texture, like pores, stays when the skin is smoothed. Below 100 is softer.':
    '피부를 보정할 때 모공 같은 고운 결을 얼마나 남길지 정합니다. 100보다 작으면 더 부드러워집니다.',

  // path
  Path: '패스',
  'Draws a vector path, as a pen tool makes it: straight and curved lines, open or closed, filled and outlined.':
    '펜 도구로 만드는 벡터 패스를 그립니다. 직선과 곡선, 열린 패스와 닫힌 패스를 그리고, 채우기와 윤곽선을 넣습니다.',
  'Draw it with the pen (P), and edit its points on the canvas.':
    '펜(P)으로 그리고, 캔버스에서 점을 편집하세요.',
  'Fill type': '채우기 유형',
  'Gradient end': '그라데이션 끝 색',
  'Gradient colors': '그라데이션 중간 색',
  'Gradient type': '그라데이션 종류',
  'Solid runs through its colors; noise picks colors at random within ranges.':
    '색 지정은 정한 색을 차례로 지나고, 노이즈는 범위 안에서 색을 무작위로 고릅니다.',
  'Solid colors': '색 지정',
  'Smooth at 0; many sharp bands of color at 100.':
    '0이면 부드럽고, 100이면 선명한 색 띠가 많습니다.',
  'Color model': '색 모델',
  HSB: 'HSB',
  Lab: 'Lab',
  'Channel 1 from': '채널 1 시작',
  'Channel 1 to': '채널 1 끝',
  'Channel 2 from': '채널 2 시작',
  'Channel 2 to': '채널 2 끝',
  'Channel 3 from': '채널 3 시작',
  'Channel 3 to': '채널 3 끝',
  'Red, hue or lightness': '빨강, 색조 또는 밝기',
  'Green, saturation or a': '초록, 채도 또는 a',
  'Blue, brightness or b': '파랑, 명도 또는 b',
  'Restrict colors': '색 제한',
  'Keeps the colors from oversaturating.':
    '색이 지나치게 짙어지지 않게 합니다.',
  'Add transparency': '투명도 추가',
  Variation: '변형',
  'Another number picks other random colors (Randomize).':
    '다른 숫자를 넣으면 다른 무작위 색이 됩니다(무작위화).',
  'Colors between the fill and the gradient end, each at its place along the gradient.':
    '채우기 색과 그라데이션 끝 색 사이에 들어가는 색입니다. 색마다 그라데이션 위의 자리가 있습니다.',
  'Colors between the start and end colors, each at its place along the gradient.':
    '시작 색과 끝 색 사이에 들어가는 색입니다. 색마다 그라데이션 위의 자리가 있습니다.',
  'Gradient angle': '그라데이션 각도',
  Holes: '구멍',
  'Where a path crosses itself or one shape sits inside another: Even-odd leaves a hole, Fill all fills it.':
    '패스가 스스로 교차하거나 도형 안에 다른 도형이 있을 때, 짝홀은 구멍을 남기고 모두 채우기는 채웁니다.',
  'Even-odd': '짝홀',
  'Fill all': '모두 채우기',
  Outline: '윤곽선',
  'Width of the outline, as a share of the photo’s shorter side.':
    '윤곽선 굵기이며, 사진 짧은 변에 대한 비율입니다.',
  'Outline color': '윤곽선 색',
  'Outline style': '윤곽선 스타일',
  Solid: '실선',
  Dashed: '파선',
  Dotted: '점선',
  'Custom dashes': '직접 정한 파선',
  Dash: '선',
  'Dash 2': '선 2',
  'Gap 2': '간격 2',
  'Dash 3': '선 3',
  'Gap 3': '간격 3',
  'As a share of the photo’s shorter side. A dash of 0 with round ends is a dot.':
    '사진 짧은 변에 대한 비율입니다. 끝이 둥글면 길이 0인 선은 점이 됩니다.',
  Ends: '끝 모양',
  'How the outline ends, and each dash: flat at the end, round, or square past it.':
    '윤곽선과 파선 하나하나가 끝나는 모양입니다. 끝에서 평평하게, 둥글게, 끝을 넘어 네모나게 끝납니다.',
  Flat: '평평하게',
  Round: '둥글게',
  Corners: '모서리',
  Sharp: '뾰족하게',
  Beveled: '깎아서',
  'Corner limit': '모서리 한계',
  'How far a sharp corner may reach, in outline widths, before it is cut off.':
    '뾰족한 모서리가 깎이기 전까지 뻗을 수 있는 길이이며, 윤곽선 굵기의 배수입니다.',
  'Outline position': '윤곽선 위치',
  'Over the edge, inside it or outside it. Only on a closed outline.':
    '가장자리 위, 안쪽, 바깥쪽 중 하나입니다. 닫힌 윤곽선에만 적용됩니다.',
  'Start arrow': '시작 화살촉',
  'End arrow': '끝 화살촉',
  Triangle: '삼각형',
  'Open arrow': '열린 화살촉',
  Bar: '막대',
  Freeform: '자유형',
  'Gradient points': '그라데이션 점',
  'Blending the gradient…': '그라데이션을 섞는 중…',
  'A freeform gradient’s colors, each at a place in the box and reaching as far as its spread; between them they blend. None: the fill and the gradient end, corner to corner.':
    '자유형 그라데이션의 색입니다. 색마다 상자 안의 자리에 놓이고 퍼짐만큼 닿으며 사이에서 섞입니다. 없으면 채우기와 그라데이션 끝 색이 모서리에서 모서리로 갑니다.',
  'Gradient middle across': '그라데이션 가운데 가로',
  'Gradient middle down': '그라데이션 가운데 세로',
  'Where the gradient’s middle is, as a share of the box from its left or top.':
    '그라데이션 가운데의 자리입니다. 상자의 왼쪽이나 위에서의 비율입니다.',
  'Gradient size': '그라데이션 크기',
  'Gradient starts at': '그라데이션 시작 자리',
  'Where along its line the first color is: 0 is one side of the box.':
    '첫 색이 그라데이션 선의 어디에 있는지입니다. 0은 상자의 한쪽 끝입니다.',
  'Gradient ends at': '그라데이션 끝 자리',
  'Where along its line the last color is: 100 is the other side of the box.':
    '끝 색이 그라데이션 선의 어디에 있는지입니다. 100은 상자의 다른 쪽 끝입니다.',
  'Moved across': '가로로 옮김',
  'Moved down': '세로로 옮김',
  'How far the gradient’s middle is from the photo’s, as a share of its shorter side.':
    '그라데이션의 가운데가 사진의 가운데에서 떨어진 정도입니다. 짧은 변에 대한 비율입니다.',
  'How far it reaches: a radial one as a share of the ellipse touching the box’s sides, the others and a circle of half the box’s longer side.':
    '얼마나 멀리 가는지입니다. 방사형은 상자에 닿는 타원, 나머지와 원은 상자 긴 변의 절반에 대한 비율입니다.',
  'Focal point across': '초점 가로',
  'Focal point down': '초점 세로',
  'Where the first color is, as a share of the way from the middle to the edge; 0 is the middle.':
    '첫 색의 자리입니다. 가운데에서 가장자리까지의 비율이며 0이 가운데입니다.',
  'End arrow size': '끝 화살촉 크기',
  'The end’s own size; 0 is the same as the start’s.':
    '끝 화살촉의 크기입니다. 0이면 시작과 같습니다.',
  'Align dashes to corners': '모퉁이에 점선 맞추기',
  'Fits the dashes between corners and ends, a little longer or shorter, so a dash sits on every corner and both ends. Only on an outline over the edge.':
    '모퉁이와 끝 사이의 점선을 조금 늘이거나 줄여 모든 모퉁이와 양 끝에 선분이 오게 합니다. 가장자리 가운데에 놓인 윤곽선에만 됩니다.',
  'Arrow size': '화살촉 크기',
  'Width profile': '폭 프로필',
  'How the outline’s width changes along it, as a share of its width. Dashes and its position on the edge are left out when it changes.':
    '외곽선을 따라 폭이 어떻게 바뀌는지입니다(설정한 폭에 대한 비율). 폭이 바뀌면 점선과 가장자리 위치는 쓰지 않습니다.',
  Uniform: '균일',
  'Thin at both ends': '양 끝이 가늘게',
  'Thin at the start': '시작이 가늘게',
  'Thin at the end': '끝이 가늘게',
  'Thin in the middle': '가운데가 가늘게',
  'Width points': '폭 점',
  'Each a place along the outline (%) and its width there (% of the width). Between them the width eases from one to the next.':
    '각 점은 외곽선 위의 위치(%)와 그곳의 폭(설정한 폭의 %)입니다. 점 사이에서는 폭이 부드럽게 이어집니다.',
  'As a share of what suits the outline’s width.':
    '윤곽선 굵기에 맞는 크기에 대한 비율입니다.',

  // graph
  Graph: '그래프',
  'Draws a graph from a table of numbers, as Illustrator’s graph tools do: columns, stacked columns, bars, stacked bars, lines, areas, a scatter, pies or a radar, with a value axis, a legend and the numbers written on it.':
    '숫자 표로 그래프를 그립니다. 일러스트레이터의 그래프 도구처럼 세로 막대, 누적 세로 막대, 가로 막대, 누적 가로 막대, 선, 영역, 산포, 파이, 레이더 그래프를 값 축, 범례, 값과 함께 그립니다.',
  'Graph type': '그래프 종류',
  Column: '세로 막대',
  'Stacked column': '누적 세로 막대',
  'Stacked bar': '누적 가로 막대',
  Pie: '파이',
  Radar: '레이더',
  Data: '데이터',
  'A table, as a spreadsheet copies it (tabs, commas or semicolons): the first row names the series, the first column the categories. Quoted cells are names. A scatter takes two columns per series, x then y; a pie is drawn for each row.':
    '스프레드시트에서 복사한 표입니다(탭, 쉼표, 세미콜론으로 구분). 첫 행은 계열 이름, 첫 열은 항목 이름입니다. 따옴표로 감싼 칸은 이름으로 읽습니다. 산포 그래프는 계열마다 x, y 두 열을 쓰고, 파이는 행마다 하나씩 그립니다.',
  'Series colors': '계열 색',
  'Hex colors for the series in turn, e.g. #3b6fd4 #e8833a. Empty: the graph’s own colors.':
    '계열마다 차례로 쓸 16진수 색입니다(예: #3b6fd4 #e8833a). 비워 두면 그래프의 기본 색을 씁니다.',
  Legend: '범례',
  'Where the series are named. At the lines: each where its line or area ends, in its color.':
    '계열의 이름을 쓰는 자리입니다. 선 끝에: 선이나 영역이 끝나는 곳에 그 색으로 씁니다.',
  'At the lines': '선 끝에',
  'Thousands separator': '천 단위 쉼표',
  'Writes 1,200 for 1200.': '1200을 1,200으로 씁니다.',
  'Category names': '항목 이름',
  'Show values': '값 표시',
  'Writes each number at its column, point or wedge; a pie’s as a percentage.':
    '막대, 점, 조각마다 숫자를 씁니다. 파이는 백분율로 씁니다.',
  Prefix: '접두사',
  'Written before the numbers of the value axis and the values, e.g. $.':
    '값 축의 숫자와 값 앞에 씁니다(예: $).',
  Suffix: '접미사',
  'Written after the numbers of the value axis and the values, e.g. %.':
    '값 축의 숫자와 값 뒤에 씁니다(예: %).',
  'Calculate axis': '축 자동 계산',
  'Off: the value axis runs from Axis minimum to Axis maximum.':
    '끄면 값 축이 축 최솟값에서 축 최댓값까지입니다.',
  'Axis minimum': '축 최솟값',
  'Axis maximum': '축 최댓값',
  Divisions: '눈금 칸 수',
  'How many steps the value axis is marked in (about as many when calculated).':
    '값 축을 몇 칸으로 나눌지 정합니다. 자동 계산이면 그와 비슷한 칸 수가 됩니다.',
  'Grid lines': '격자선',
  'Column width': '막대 너비',
  'How much of its share of the cluster each column fills.':
    '각 막대가 묶음 안에서 자기 몫의 자리를 얼마나 채우는지 정합니다.',
  'Cluster width': '묶음 너비',
  'How much of a category’s room its columns fill together.':
    '한 항목의 막대들이 그 항목의 자리를 함께 얼마나 채우는지 정합니다.',
  'A share of the graph’s shorter side.': '그래프 짧은 변에 대한 비율입니다.',
  'Mark data points': '데이터 점 표시',
  'Connect data points': '데이터 점 연결',
  'Sort wedges': '조각 정렬',
  'Largest first': '큰 순서대로',
  'As the first pie': '첫 파이 순서대로',
  'Names in wedges': '조각 안 이름',
  'Writes the series’ names in the wedges, in place of a legend.':
    '범례 대신 조각 안에 계열 이름을 씁니다.',
  'Text size': '글자 크기',
  'Text color': '글자 색',
  'Grid color': '격자 색',

  // shape
  'Draws a shape over the photo: a rectangle, an ellipse, a line, a polygon, a star, an arrow or a speech bubble, filled with a color, a gradient or a pattern, with a solid, dashed or dotted outline, and arrowheads on a line.':
    '사진 위에 도형을 그립니다. 사각형, 타원, 선, 다각형, 별, 화살표, 말풍선을 색, 그라데이션, 패턴으로 채우고, 실선·파선·점선 윤곽선과 선 끝의 화살촉을 넣습니다.',
  Line: '선',
  Polygon: '다각형',
  Star: '별',
  Arrow: '화살표',
  'Speech bubble': '말풍선',
  Points: '꼭짓점',
  'Sides of a polygon, or points of a star.':
    '다각형의 변 수 또는 별의 꼭짓점 수입니다.',
  'Star depth': '별 깊이',
  'How far the star’s inner corners reach in, as a share of its size.':
    '별의 안쪽 꼭짓점이 들어가는 깊이이며, 크기에 대한 비율입니다.',
  'Round corners': '둥근 모서리',
  'Or pull the point in a corner on the photo. Press it first, or hold ⌥, for that one alone.':
    '사진 위에서 모서리 안쪽의 점을 끌어도 됩니다. 점을 먼저 누르거나 ⌥를 누른 채 끌면 그 모서리만 둥글어집니다.',
  'Every corner alike, or each rounded its own way.':
    '모든 모서리를 같게 하거나, 모서리마다 따로 둥글게 합니다.',
  'All alike': '모두 같게',
  'Each its own': '하나씩 따로',
  'Top left corner': '왼쪽 위 모서리',
  'Top right corner': '오른쪽 위 모서리',
  'Bottom right corner': '오른쪽 아래 모서리',
  'Bottom left corner': '왼쪽 아래 모서리',
  'Corner type': '모서리 모양',
  'Inverted round': '안쪽으로 둥글게',
  Chamfer: '모따기',
  'Pie start': '파이 시작',
  'Where the ellipse begins, counterclockwise from 3 o’clock.':
    '타원이 시작하는 곳이며, 3시 방향에서 시계 반대 방향으로 잽니다.',
  'Pie end': '파이 끝',
  'Where it ends; the same as the start draws the whole ellipse.':
    '타원이 끝나는 곳입니다. 시작과 같으면 타원 전체를 그립니다.',

  // paint
  Paint: '페인트',
  'Brush strokes painted on the photo, each in its own color and softness. The eraser takes paint away. With symmetry, each stroke is painted again mirrored or turned round a center.':
    '사진 위에 칠한 브러시 획입니다. 획마다 색과 부드러움이 따로 있고, 지우개로 지웁니다. 대칭을 켜면 획마다 뒤집거나 중심을 돌며 다시 칠합니다.',
  Strokes: '획',
  Symmetry: '대칭',
  'Photoshop’s paint symmetry: each stroke painted again across the axes or a curve, or round the center.':
    '포토샵의 칠하기 대칭입니다. 획마다 축이나 곡선 건너편, 또는 중심 둘레에 다시 칠합니다.',
  Wavy: '물결',
  'Curve size': '곡선 크기',
  'Parallel lines': '평행선',
  'The circle’s radius, the wave’s length, or the gap between the spiral’s turns or the parallel lines, in % of the shorter side.':
    '원의 반지름, 물결 한 번의 길이, 나선의 고리 사이나 평행선 사이 간격입니다. 짧은 변에 대한 %입니다.',
  'Dual axis': '두 축',
  Diagonal: '대각선',
  Mandala: '만다라',
  'Axis angle': '축 각도',
  'Degrees the axes are turned, clockwise.':
    '축을 시계 방향으로 돌린 각도입니다.',
  Segments: '조각 수',
  'How many times round the center.': '중심 둘레에 몇 번 칠할지입니다.',

  // text
  'Writes text on the image: captions, memes, watermarks and date stamps. Uses fonts the device already has.':
    '이미지에 텍스트를 씁니다. 캡션, 밈, 워터마크, 날짜 표시에 씁니다. 기기에 이미 있는 글꼴을 사용합니다.',
  Font: '글꼴',
  'Or any Google font, g:<its name>; an installed one, l:<its PostScript name>; a font file the photo holds, a:<its id>.':
    '또는 Google 글꼴 g:<이름>, 설치된 글꼴 l:<PostScript 이름>, 사진이 가진 글꼴 파일 a:<그 id>.',
  'The font list is not the file it should be.':
    '받은 글꼴 목록이 맞는 파일이 아닙니다.',
  'This device': '이 기기',
  Sans: '고딕',
  Serif: '명조',
  Display: '장식',
  Mono: '고정폭',
  Korean: '한글',
  Weight: '굵기',
  'A family without it draws its nearest.':
    '그 굵기가 없는 글꼴은 가장 가까운 굵기로 그립니다.',
  Thin: '씬',
  'Extra Light': '엑스트라 라이트',
  Regular: '보통',
  Medium: '미디엄',
  Semibold: '세미볼드',
  Bold: '굵게',
  'Extra Bold': '엑스트라 볼드',
  // Also the black of a new canvas (editor-photo): 블랙 reads right in both.
  Black: '블랙',
  Italic: '기울임꼴',
  "The font's own italics; slanted when it has none.":
    '글꼴의 기울임꼴입니다. 기울임꼴이 없는 글꼴은 기울여 그립니다.',
  'All caps': '대문자',
  Align: '정렬',
  'How the lines line up. Auto follows where the text sits.':
    '줄을 맞추는 방식입니다. 자동은 텍스트가 놓인 위치를 따릅니다.',
  Auto: '자동',
  'Line spacing': '줄 간격',
  'Distance between lines, per line of text.':
    '줄 사이의 거리입니다. 텍스트 한 줄의 높이가 1입니다.',
  'Letter spacing': '자간',
  'Room between letters, as a share of the font size.':
    '글자 사이의 간격이며, 글꼴 크기에 대한 비율입니다.',
  'Small caps': '작은 대문자',
  'Small capital letters: the font’s own where it has them, else made from its capitals.':
    '작은 대문자로 씁니다. 글꼴에 있으면 그 글자를, 없으면 대문자를 줄여서 씁니다.',
  'All small caps': '모두 작은 대문자',
  Ligatures: '합자',
  'Letters drawn as one where the font joins them, like fi and fl. Off and Discretionary need a Google font.':
    'fi, fl처럼 글꼴이 이어 그리는 글자를 한 글자로 씁니다. 끔과 임의 합자는 Google 글꼴에서만 됩니다.',
  Standard: '표준',
  Discretionary: '임의 합자',
  Figures: '숫자',
  'How digits are drawn, where the font has the forms: lining (cap height) or oldstyle (like lowercase), proportional or all the same width for tables. Needs a Google font.':
    '글꼴에 있으면 숫자의 모양을 고릅니다. 라이닝(대문자 높이)이나 올드스타일(소문자처럼), 비례 폭이나 표를 위한 같은 폭입니다. Google 글꼴에서만 됩니다.',
  Default: '기본값',
  Lining: '라이닝',
  Oldstyle: '올드스타일',
  'Tabular lining': '고정 폭 라이닝',
  'Tabular oldstyle': '고정 폭 올드스타일',
  Alternates: '대체 글자',
  'Other forms of letters the font has. Needs a Google font.':
    '글꼴에 있는 다른 모양의 글자를 씁니다. Google 글꼴에서만 됩니다.',
  'Variable font axes': '가변 글꼴 축',
  '"wght" 650, "wdth" 80': '"wght" 650, "wdth" 80',
  'A variable font’s axes, as "wght" 650, "wdth" 80: weight, width, slant, optical size or its own. Needs a font file or an installed font that varies.':
    '가변 글꼴의 축입니다. "wght" 650, "wdth" 80처럼 굵기, 너비, 기울기, 광학 크기나 그 글꼴의 축을 씁니다. 가변 글꼴 파일이나 설치된 가변 글꼴에서만 됩니다.',
  'Stylistic alternates': '스타일 대체',
  Swash: '스워시',
  'Stylistic set 1': '스타일 세트 1',
  'Stylistic set 2': '스타일 세트 2',
  'Stylistic set 3': '스타일 세트 3',
  'Stylistic set 4': '스타일 세트 4',
  'Stylistic set 5': '스타일 세트 5',
  'Vertical type: columns top to bottom, right to left, as in Korean, Chinese and Japanese books.':
    '세로 쓰기는 한국어·중국어·일본어 책처럼 위에서 아래로, 오른쪽에서 왼쪽으로 줄을 씁니다.',
  'Horizontal type': '가로 쓰기',
  'Vertical type': '세로 쓰기',
  'Upright Latin': '라틴 문자 세우기',
  Composer: '컴포저',
  'How lines break: Single-line fills each line in turn; Every-line weighs the whole paragraph’s breaks together, for even lines and fewer hyphens.':
    '줄을 나누는 방법입니다. 단일 행은 한 줄씩 채우고, 모든 행은 단락 전체의 줄바꿈을 함께 따져 줄 길이를 고르게 하고 하이픈을 줄입니다.',
  'Single-line': '단일 행',
  'Every-line': '모든 행',
  'Roman hanging punctuation': '문장 부호 내어 걸기',
  'Quotes, commas, periods, hyphens, dashes, colons and semicolons at a line’s edge hang past the margin, so the letters line up.':
    '줄 끝의 따옴표, 쉼표, 마침표, 하이픈, 대시, 콜론, 세미콜론을 여백 밖으로 내어 글자의 가장자리를 맞춥니다.',
  'Korean line breaks': '한글 줄바꿈',
  'Where Korean breaks into lines: between words, or at any letter, so the lines fill. No line starts with a closing mark or ends with an opening one either way.':
    '한글의 줄을 나누는 곳입니다. 낱말 사이에서만 나누거나, 줄이 차도록 글자마다 나눕니다. 어느 쪽이든 닫는 부호로 시작하거나 여는 부호로 끝나는 줄은 없습니다.',
  'Between words': '어절',
  'Any letter': '글자',
  'Full-width marks': '전각 문장 부호',
  'How wide 「」（）、。 are set: a full square, half where they meet each other, a space or a line’s end, or half everywhere.':
    '「」（）、。의 폭입니다. 한 칸으로 두거나, 다른 부호나 띄어쓰기나 줄 끝과 만나는 곳만 반 칸으로 하거나, 모두 반 칸으로 합니다.',
  'Full width': '한 칸',
  'Half where they meet': '만나면 반 칸',
  'All half': '반 칸',
  'Between Korean and Latin': '한글과 영문 사이',
  'Room added where Korean, Japanese or Chinese letters touch Latin letters or numbers, % of the size.':
    '한글, 한자, 가나와 영문, 숫자가 붙은 곳에 넣는 간격입니다. 글자 크기에 대한 %입니다.',
  Hyphenate: '하이픈 넣기',
  'Words break at the end of a line with a hyphen, where the language’s rules allow.':
    '줄 끝의 낱말을 그 언어의 규칙이 허락하는 곳에서 하이픈으로 나눕니다.',
  'Whose rules words break by.': '낱말을 나눌 때 따를 언어입니다.',
  'English: USA': '영어: 미국',
  'English: UK': '영어: 영국',
  German: '독일어',
  French: '프랑스어',
  Spanish: '스페인어',
  Italian: '이탈리아어',
  'Words longer than': '이보다 긴 낱말(글자)',
  'After first': '처음 글자 뒤',
  'Before last': '마지막 글자 앞',
  'Hyphen limit': '하이픈 한도',
  'The most lines in a row that end with a hyphen; 0 any.':
    '하이픈으로 끝나는 줄이 연달아 올 수 있는 수입니다. 0이면 제한 없음.',
  'Hyphenation zone': '하이픈 영역',
  'Lines not justified break a word only when more room than this is left at their end, as a share of the font size.':
    '양쪽 정렬이 아닌 줄은 끝에 이보다 많은 자리가 남을 때만 낱말을 나눕니다. 글자 크기에 대한 비율입니다.',
  'Hyphenate capitalized words': '대문자로 시작하는 낱말 나누기',
  'Word spacing, minimum': '단어 간격, 최소',
  'Word spacing': '단어 간격',
  'The room between words, as a share of a space. Justified lines take between the minimum and the maximum.':
    '낱말 사이 간격으로, 공백 한 칸에 대한 비율입니다. 양쪽 정렬한 줄은 최소와 최대 사이를 씁니다.',
  'Word spacing, maximum': '단어 간격, 최대',
  'Letter spacing, minimum': '글자 간격, 최소',
  'Letter spacing, justified': '글자 간격, 정렬',
  'Room added between letters, as a share of a space. Justified lines take between the minimum and the maximum.':
    '글자 사이에 더하는 간격으로, 공백 한 칸에 대한 비율입니다. 양쪽 정렬한 줄은 최소와 최대 사이를 씁니다.',
  'Letter spacing, maximum': '글자 간격, 최대',
  'Glyph scaling, minimum': '글리프 비율, 최소',
  'Glyph scaling': '글리프 비율',
  'How wide the letters are drawn. Justified lines take between the minimum and the maximum.':
    '글자를 그리는 폭입니다. 양쪽 정렬한 줄은 최소와 최대 사이를 씁니다.',
  'Glyph scaling, maximum': '글리프 비율, 최대',
  'Latin letters and digits stand upright in vertical text, rather than lie on their side.':
    '세로 쓰기에서 라틴 문자와 숫자를 옆으로 눕히지 않고 세워서 씁니다.',
  'Digits across': '가로 숫자',
  'Vertical text: a run of up to this many digits sits across its column in one em (tate-chu-yoko); 0 leaves them as they are.':
    '세로 쓰기에서 이 개수까지의 숫자를 한 글자 칸에 가로로 넣습니다(종중횡). 0이면 그대로 둡니다.',
  'The line the text runs along, in its box: put text on a path layer to set it. Empty sets the text in lines.':
    '상자 안에서 텍스트가 따라가는 선입니다. 텍스트를 패스 레이어 위에 올려 정합니다. 비어 있으면 줄로 씁니다.',
  'Area shape': '영역 모양',
  'The shape wrapped lines run inside, in its box: put text in a shape to set it. Empty runs them across the whole box.':
    '줄을 바꾼 텍스트가 안에서 흐르는 모양(상자 안)입니다. 텍스트를 모양에 넣어 정합니다. 비어 있으면 상자 전체에 흐릅니다.',
  'Threaded boxes': '이어지는 상자',
  'More boxes the text runs on into, in order, once its own is full.':
    '자기 상자가 차면 텍스트가 차례로 이어서 흐르는 다른 상자들입니다.',
  'Start on path': '패스 위 시작',
  'Where along the path the text begins.':
    '패스의 어디에서 텍스트가 시작하는지입니다.',
  'Path effect': '패스 효과',
  'How letters stand on the path: turned with it (Rainbow), slanted, level, upright, or pointing at its middle.':
    '글자가 패스 위에 서는 방식입니다. 패스를 따라 돌거나(무지개), 기울거나, 수평을 지키거나, 똑바로 서거나, 가운데를 향합니다.',
  Rainbow: '무지개',
  '3D ribbon': '3D 리본',
  'Stair step': '계단',
  Gravity: '중력',
  'Runs the text the other way, on the other side of the path.':
    '텍스트를 반대 방향으로, 패스의 반대편에 씁니다.',
  'Baseline shift': '기준선 이동',
  'Raises the letters off the path, or lowers them below zero, as a share of the font size.':
    '글자를 패스에서 띄웁니다. 0보다 작으면 내립니다. 글꼴 크기에 대한 비율입니다.',
  'Bends the text as a whole, as Photoshop’s Warp Text does. It stays text you can edit.':
    'Photoshop의 텍스트 뒤틀기처럼 텍스트 전체를 휩니다. 텍스트는 그대로 고칠 수 있습니다.',
  Arc: '부채꼴',
  'Arc lower': '아래 부채꼴',
  'Arc upper': '위 부채꼴',
  Arch: '아치',
  Bulge: '돌출',
  'Shell lower': '아래 조개',
  'Shell upper': '위 조개',
  Flag: '깃발',
  Fish: '물고기',
  Rise: '상승',
  Fisheye: '물고기 눈',
  Inflate: '부풀리기',
  Squeeze: '누르기',
  Twist: '비틀기',
  'Warp axis': '뒤틀기 방향',
  Horizontal: '수평',
  Bend: '구부리기',
  'Horizontal distortion': '가로 왜곡',
  'Above zero the right side grows, below zero the left.':
    '0보다 크면 오른쪽이, 작으면 왼쪽이 커집니다.',
  'Vertical distortion': '세로 왜곡',
  'Above zero the bottom grows, below zero the top.':
    '0보다 크면 아래쪽이, 작으면 위쪽이 커집니다.',
  Position: '위치',
  'Anywhere lets you drag the text on the photo, resize it and turn it.':
    '자유 배치를 고르면 사진 위에서 텍스트를 끌어 옮기고, 크기를 바꾸고, 회전할 수 있습니다.',
  'Top left': '왼쪽 위',
  Top: '위쪽',
  'Top right': '오른쪽 위',
  'Bottom left': '왼쪽 아래',
  Bottom: '아래쪽',
  'Bottom right': '오른쪽 아래',
  Anywhere: '자유 배치',
  Box: '상자',
  'Drag it on the photo. The corners resize the text, the round handle turns it.':
    '사진 위에서 끌어 옮기세요. 모서리로 텍스트 크기를 바꾸고, 둥근 핸들로 회전합니다.',
  'In the box': '상자 안에서',
  'Fill: the text grows to fill its box. Wrap: the text keeps its size and breaks into lines at the box’s width, like a paragraph.':
    '상자 채우기: 텍스트가 상자를 채울 만큼 커집니다. 줄바꿈: 텍스트 크기는 그대로이고, 문단처럼 상자 너비에서 줄이 바뀝니다.',
  'Wrap lines': '줄바꿈',
  'Space from the edge, as a share of the shorter side.':
    '가장자리에서 떨어진 거리이며, 짧은 변에 대한 비율입니다.',
  'Outline width': '윤곽선 굵기',
  Shadow: '그림자',
  'Box behind text': '텍스트 뒤 상자',
  'Repeat across the image': '이미지 전체에 반복',
  'Tiles the text, like a watermark.':
    '워터마크처럼 텍스트를 바둑판식으로 반복합니다.',
  Spacing: '간격',

  // split
  'Split into files': '파일로 나누기',
  'Cuts the result into a grid of separate images, e.g. carousel slides or a profile grid. The pixels pass through.':
    '결과를 격자로 잘라 따로따로 이미지로 만듭니다. 캐러셀 슬라이드나 프로필 그리드에 씁니다. 픽셀은 그대로 지나갑니다.',
  Columns: '열',
  Rows: '행',

  // raw
  'Camera RAW': '카메라 RAW',
  'Develops the photo again from its camera RAW data: exposure, highlights and white balance with the light the sensor saw, before any other setting.':
    '카메라 RAW 데이터에서 사진을 다시 현상합니다. 노출, 하이라이트, 화이트 밸런스를 센서가 받은 빛 그대로 다루고, 다른 모든 설정보다 먼저 겁니다.',
  'Camera data': '카메라 데이터',
  'Auto exposure': '자동 노출',
  'Brings the brightest ordinary light near white first.':
    '먼저 보통의 가장 밝은 빛을 흰색 가까이로 올립니다.',
  'In stops, from the camera’s data: down brings back what was too bright.':
    '스톱 단위, 카메라 데이터에서: 내리면 너무 밝던 곳이 되살아납니다.',
  'Down rolls bright light off from lower, keeping its detail; up lets it run brighter.':
    '내리면 밝은 빛을 더 아래에서부터 부드럽게 눌러 디테일을 지키고, 올리면 더 밝게 둡니다.',
  'Cooler (blue) or warmer (yellow) than the camera’s white balance.':
    '카메라의 화이트 밸런스보다 차갑게(파랑) 또는 따뜻하게(노랑).',
  'Green or magenta.': '초록 또는 마젠타.',
  'Developing the RAW…': 'RAW 현상 중…',

  // canvas
  'Canvas size': '캔버스 크기',
  'Makes the canvas larger or smaller without scaling the picture: the picture stays at the anchor, and new space takes a color or stays clear.':
    '그림의 크기는 그대로 두고 캔버스를 키우거나 줄입니다. 그림은 기준점에 머물고, 새로 생긴 공간은 색으로 채우거나 투명하게 둡니다.',
  Anchor: '기준점',
  'Where the picture stays as the canvas changes.':
    '캔버스가 바뀔 때 그림이 머무는 자리입니다.',
  'How far right of the anchor the picture is, in pixels.':
    '사진이 기준 위치에서 오른쪽으로 간 거리입니다(픽셀).',
  'How far under the anchor the picture is, in pixels.':
    '사진이 기준 위치에서 아래로 간 거리입니다(픽셀).',
  'New space': '새 공간',
  'What fills the canvas around the picture.':
    '그림 둘레의 캔버스를 채우는 색입니다.',

  // artboards
  Artboards: '아트보드',
  'Pages of a design on one canvas, as in Illustrator: named rectangles that save as an image each, a PDF page each or an SVG file each. The pixels pass through.':
    '일러스트레이터처럼 한 캔버스에 놓인 디자인의 페이지입니다. 이름 붙은 사각형마다 이미지 하나, PDF 한 쪽, SVG 파일 하나로 저장됩니다. 픽셀은 그대로 지나갑니다.',
  'Each page’s name, place and size, in pixels of the canvas.':
    '페이지마다 이름, 자리, 크기이며 단위는 캔버스의 픽셀입니다.',

  // pdf
  'Save as PDF': 'PDF로 저장',
  'Saves the result as a PDF, one photo per page, with other open photos as the pages after it. The pixels pass through.':
    '결과를 한 페이지에 사진 한 장씩 PDF로 저장하고, 열려 있는 다른 사진을 다음 페이지로 넣습니다. 픽셀은 그대로 지나갑니다.',
  'More pages': '추가 페이지',
  'This photo is page 1. Pick open photos for the pages after it.':
    '이 사진이 1페이지입니다. 다음 페이지에 넣을 사진을 열려 있는 사진에서 고르세요.',
  'Page size': '페이지 크기',
  'US Letter': 'US 레터',
  'US Legal': 'US 리걸',
  'Same as photo': '사진과 같게',
  Orientation: '방향',
  'Match each photo': '사진마다 맞춤',
  Portrait: '세로',
  Landscape: '가로',
  Small: '작게',
  Large: '크게',
  'Image quality': '이미지 품질',
  'Lower makes a smaller PDF.': '낮출수록 PDF가 작아집니다.',
  "Pixels an inch of a page the same as the photo: the document's resolution, filled in as it is.":
    '사진과 같은 크기 페이지의 인치당 픽셀입니다. 문서의 해상도가 그대로 들어갑니다.',

  // encode
  'Output format': '출력 형식',
  'Sets the file format and compression of the result. Pixels pass through.':
    '결과의 파일 형식과 압축을 정합니다. 픽셀은 그대로 지나갑니다.',
  Format: '형식',
  'Compress by': '압축 기준',
  'Target size': '목표 크기',
  'Lower is smaller. Around 80% is hard to tell apart from the original.':
    '낮출수록 파일이 작아집니다. 80% 안팎이면 원본과 구별하기 어렵습니다.',
  'The file ends up at or just under this size.':
    '파일이 이 크기와 같거나 조금 작게 만들어집니다.',
  'Shrink if needed': '필요하면 축소',
  'Reduces the pixel size when quality alone can’t reach the target.':
    '품질만으로 목표에 닿지 못하면 픽셀 크기를 줄입니다.',
  'JPEG has no transparency, so transparent areas get this color.':
    'JPEG에는 투명도가 없어서 투명한 부분은 이 색으로 채워집니다.',
  'PNG-8': 'PNG-8',
  'Bit depth': '비트 수',
  'Bits a color sample. Auto keeps the original’s. PNG holds 8 or 16, TIFF 8, 16 or 32 (floating point, nothing cut), OpenEXR 16 or 32 (floating point), the Photoshop file Export saves 8, 16 or 32 (its layers kept), other formats 8.':
    '색 샘플 하나의 비트 수입니다. 자동은 원본을 따릅니다. PNG는 8·16, TIFF는 8·16·32(부동소수점, 잘리지 않음), OpenEXR은 16·32(부동소수점), 내보내기의 Photoshop 파일은 8·16·32(레이어 그대로), 다른 형식은 8입니다.',
  '8 bits': '8비트',
  '16 bits': '16비트',
  '32 bits': '32비트',
  'Embedded profile': '포함할 프로파일',
  'The RGB space the numbers are in, its profile embedded in a JPEG, PNG or TIFF (none for sRGB); a 32-bit TIFF holds its linear light. Convert to profile puts the numbers in it; Export’s color space sets both.':
    '숫자가 속한 RGB 공간입니다. JPEG·PNG·TIFF에 그 프로파일을 넣습니다(sRGB는 넣지 않음). 32비트 TIFF는 그 공간의 선형 빛을 담습니다. 숫자는 프로파일로 변환이 바꾸고, 내보내기의 색 공간은 둘 다 정합니다.',
  Colors: '색 수',
  'At most 256 colors: smaller for flat art, logos and icons.':
    '최대 256색입니다. 단색 그림, 로고, 아이콘이 더 작아집니다.',
  'At most this many colors in the file.': '파일에 이만큼의 색까지만 씁니다.',
  'Mixes the colors in a fine pattern for shades the palette lacks.':
    '팔레트에 없는 색은 색을 촘촘한 무늬로 섞어 나타냅니다.',

  // What the render worker says when a layer fails (the Layers window).
  'This step failed.': '이 레이어를 처리하지 못했습니다.',
  'This photo is not open.': '이 사진은 열려 있지 않습니다.',
  'This step has not been calculated yet.':
    '이 레이어는 아직 계산되지 않았습니다.',
  'The photo engine stopped.': '사진 엔진이 멈췄습니다.',
  'Canvas is not available.': '캔버스를 사용할 수 없습니다.',
  'The gaps leave no room for photos.':
    '간격이 너무 커서 사진이 들어갈 자리가 없습니다.',
  'Pick the photo to take the channel from.': '채널을 가져올 사진을 고르세요.',
  'Pick the photo to displace by.': '변위에 쓸 사진을 고르세요.',
  'This layer has no pixels.': '이 레이어에는 픽셀이 없습니다.',
  'What was put here is missing.': '여기에 놓은 것이 없어졌습니다.',
  'This layer’s pixels are missing.': '이 레이어의 픽셀이 없어졌습니다.',
  'These pixels are gone.': '이 픽셀은 이제 없습니다.',
  'Lens blur by depth is not on the GPU yet.':
    '깊이에 따른 렌즈 흐림은 아직 GPU에서 되지 않습니다.',
  'This background remover is not supported.':
    '지원하지 않는 배경 제거 모델입니다.',
  'This upscaler is not supported.': '지원하지 않는 업스케일 모델입니다.',
  'This depth model is not supported.': '지원하지 않는 깊이 모델입니다.',
  'This object model is not supported.': '지원하지 않는 물체 모델입니다.',
  'This sky model is not supported.': '지원하지 않는 하늘 모델입니다.',
  'The area to fill is too large. Fill at most half the picture.':
    '채울 영역이 너무 큽니다. 그림의 절반까지만 채울 수 있습니다.',
  'This instance draws no layer.': '이 인스턴스가 그릴 레이어가 없습니다.',
  'The layer this is matched to is gone.': '기준 레이어가 없어졌습니다.',
  'The layer this instance draws is gone.':
    '이 인스턴스가 그리던 레이어가 없어졌습니다.',
  'This symbol set copies no layer.':
    '이 심볼 세트가 복사할 레이어가 없습니다.',
  'The lens database did not load.': '렌즈 데이터베이스를 불러오지 못했습니다.',
  'This LUT’s table is missing.': '이 LUT의 색 표가 없어졌습니다.',
  'This LUT’s table can’t be read.': '이 LUT의 색 표를 읽을 수 없습니다.',
  'The reference photo can’t be found.': '기준 사진을 찾을 수 없습니다.',
  'The photo these strokes were copied from can’t be found.':
    '이 획을 복사해 온 사진을 찾을 수 없습니다.',
  'A photo to merge is gone.': '합칠 사진이 없어졌습니다.',
  'These photos don’t overlap enough to stitch. Pick shots that share about a third of the scene.':
    '겹치는 부분이 적어 사진을 이어 붙일 수 없습니다. 장면이 3분의 1쯤 겹치는 사진을 고르세요.',
  'This pattern has no picture.': '이 패턴에 넣은 그림이 없습니다.',
  'This pattern’s picture is missing.': '이 패턴의 그림이 없어졌습니다.',
  'The four corners don’t make a shape to straighten.':
    '네 모서리가 바로잡을 수 있는 모양이 아닙니다.',
  'This Camera RAW layer has no camera data: it develops only a photo opened from a RAW file.':
    '이 카메라 RAW 레이어에는 카메라 데이터가 없습니다. RAW 파일로 연 사진만 현상할 수 있습니다.',
  'This RAW’s camera data is missing.':
    '이 RAW의 카메라 데이터가 없어졌습니다.',
  'This video has no frame yet.': '이 비디오에는 아직 프레임이 없습니다.',
  'A layer this mask’s area reads is missing.':
    '이 마스크의 영역이 읽는 레이어가 없어졌습니다.',
  'The layer this mask clips by is missing.':
    '이 마스크가 따르는 레이어가 없어졌습니다.',
  'This mask’s pixels are missing.': '이 마스크의 픽셀이 없어졌습니다.',
  'This mask’s area is missing.': '이 마스크의 영역이 없어졌습니다.',
  'The model stopped.': '모델이 멈췄습니다.',
  'Models are not available here.': '여기서는 모델을 쓸 수 없습니다.',
  'Saving the pixels stopped.': '픽셀 저장이 멈췄습니다.',
  'These photos show each other in a circle.':
    '사진들이 서로를 돌아가며 보여 주고 있습니다.',

  // color/icc-file.ts, color/press.ts: why a printer's profile can't be used
  'This is not an ICC profile.': 'ICC 프로필이 아닙니다.',
  'The printer’s profile is missing.': '프린터 프로필이 없습니다.',
  'The printer’s profile isn’t here yet.':
    '프린터 프로필을 아직 읽지 못했습니다.',
  'Device links and named color profiles are not supported.':
    '장치 링크 프로필과 이름 있는 색 프로필은 지원하지 않습니다.',
  'This profile has a curve it cannot read.':
    '이 프로필에는 읽을 수 없는 곡선이 있습니다.',
  'This profile is missing a primary.': '이 프로필에는 원색 값이 없습니다.',
  'This profile is missing a curve.': '이 프로필에는 곡선이 없습니다.',
  'This profile has nothing to convert colors with.':
    '이 프로필에는 색을 변환할 정보가 없습니다.',
  'A printer’s profile is RGB or CMYK.':
    '프린터 프로필은 RGB나 CMYK여야 합니다.',
  'An abstract profile is no printer’s.':
    '추상 프로필은 프린터 프로필이 아닙니다.',

  // core/color/lut.ts: why a .cube file could not be read
  'This is not a .cube file: no LUT size.':
    '.cube 파일이 아닙니다. LUT 크기가 없습니다.',
  'A table line is not three numbers.':
    '테이블의 한 줄이 숫자 세 개가 아닙니다.',
  'DOMAIN_MAX must be above DOMAIN_MIN.':
    'DOMAIN_MAX는 DOMAIN_MIN보다 커야 합니다.',
  Tool: '도구',
  Posterize: '포스터화',
  Equalize: '평활화',
  'Spreads the photo’s levels evenly from black to white, as Photoshop’s Equalize does: a dull, narrow picture opens up.':
    '포토샵의 평활화처럼 사진의 레벨을 검정부터 흰색까지 고르게 펼칩니다. 흐릿하고 좁은 사진이 트입니다.',
  'Photoshop’s Exposure adjustment, in linear light: stops of light, an offset that moves the shadows, and a gamma for the midtones.':
    '선형 빛에서 하는 포토샵의 노출 조정입니다. 빛의 스톱, 섀도를 옮기는 오프셋, 중간 톤의 감마.',
  'Stops: +1 doubles the light.': '스톱 단위입니다. +1이면 빛이 두 배입니다.',
  'Lifts or deepens the shadows, leaving the highlights nearly as they are.':
    '섀도를 올리거나 깊게 하고, 하이라이트는 거의 그대로 둡니다.',
  'Above 1 brightens the midtones, below 1 darkens them.':
    '1보다 크면 중간 톤을 밝게, 작으면 어둡게 합니다.',
  'HDR toning': 'HDR 토닝',
  'Photoshop’s HDR Toning on one photo: flattens the light of large areas and brings their detail out, for the look of a merged HDR.':
    '사진 한 장에 거는 포토샵의 HDR 토닝입니다. 넓은 영역의 빛을 평평하게 하고 세부를 끌어내 합친 HDR 같은 느낌을 냅니다.',
  'How large an area counts as one light, as a share of the short side.':
    '한 빛으로 보는 영역의 크기(짧은 변에 대한 비율)입니다.',
  'How closely the areas keep to edges: high leaves fewer halos.':
    '영역이 가장자리를 얼마나 따르는지입니다. 높으면 헤일로가 적습니다.',
  Gamma: '감마',
  'Under 1 flattens the light between bright and dark areas; over 1 deepens it.':
    '1보다 작으면 밝은 곳과 어두운 곳 사이의 빛을 평평하게, 크면 깊게 합니다.',
  'How much stronger the small detail comes back.':
    '작은 세부를 얼마나 더 강하게 되살리는지입니다.',
  'Lifts or deepens the dark areas.':
    '어두운 영역을 올리거나 더 어둡게 합니다.',
  'Brightens or pulls back the bright areas.':
    '밝은 영역을 더 밝게 하거나 낮춥니다.',
  'Leaves only a few levels of each color, for flat poster-like areas.':
    '색마다 몇 단계만 남겨 포스터처럼 평평한 면을 만듭니다.',
  'How many levels each color keeps, from black to full.':
    '색마다 검정부터 가장 진한 색까지 남길 단계 수입니다.',
  'Turns the photo pure black and white: white where it is at least as bright as the level, black elsewhere.':
    '사진을 순수한 흑과 백으로 바꿉니다. 단계보다 밝은 곳은 흰색, 나머지는 검정입니다.',
  Level: '단계',
  'Brighter than this becomes white.': '이보다 밝으면 흰색이 됩니다.',
  'Gradient map': '그라데이션 맵',
  'Colors the photo by brightness from a gradient: its darkest parts take the start color, its brightest the end color.':
    '밝기에 따라 그라데이션의 색을 입힙니다. 가장 어두운 곳은 시작 색, 가장 밝은 곳은 끝 색이 됩니다.',
  'Shadows color': '섀도 색',
  'Highlights color': '하이라이트 색',
  'Colors between the shadows and highlights colors, each at its place along the gradient.':
    '섀도 색과 하이라이트 색 사이의 색입니다. 각 색은 그라데이션 위 자기 자리에 놓입니다.',
  Reverse: '반전',
  'Dark parts take the end color, bright parts the start color.':
    '어두운 곳이 끝 색, 밝은 곳이 시작 색이 됩니다.',
  'Color balance': '색상 균형',
  'Moves the colors of the shadows, midtones and highlights each toward red or cyan, green or magenta, blue or yellow.':
    '섀도·중간 톤·하이라이트의 색을 각각 빨강이나 시안, 초록이나 마젠타, 파랑이나 노랑 쪽으로 옮깁니다.',
  'Preserve luminosity': '광도 유지',
  'Keeps each pixel as light as it was, so only the color changes.':
    '픽셀의 밝기를 그대로 두고 색만 바꿉니다.',
  'Photo filter': '포토 필터',
  'Puts a colored lens filter over the photo, like a warming or cooling filter on a camera.':
    '카메라의 웜·쿨 필터처럼 색 렌즈 필터를 사진에 씌웁니다.',
  'Warming filter (85)': '웜 필터 (85)',
  'Warming filter (LBA)': '웜 필터 (LBA)',
  'Warming filter (81)': '웜 필터 (81)',
  'Cooling filter (80)': '쿨 필터 (80)',
  'Cooling filter (LBB)': '쿨 필터 (LBB)',
  'Cooling filter (82)': '쿨 필터 (82)',
  Cyan: '시안',
  Violet: '바이올렛',
  'Deep red': '진한 빨강',
  'Deep blue': '진한 파랑',
  'Deep emerald': '진한 에메랄드',
  'Deep yellow': '진한 노랑',
  Underwater: '수중',
  'Custom color': '직접 고른 색',
  Density: '농도',
  'How strong the filter is.': '필터의 세기입니다.',
  'Keeps the photo as bright as it was; off, the filter darkens it like a real one.':
    '사진의 밝기를 그대로 둡니다. 끄면 실제 필터처럼 어두워집니다.',
  'Channel mixer': '채널 혼합',
  'Builds each color channel from a mix of the red, green and blue channels; in monochrome, one gray from a mix.':
    '각 색 채널을 빨강·초록·파랑 채널을 섞어 만듭니다. 흑백이면 섞은 값 하나로 회색을 만듭니다.',
  Monochrome: '흑백',
  'One gray from the red output’s mix.':
    '빨강 출력의 혼합으로 회색 하나를 만듭니다.',
  'In linear light': '선형 빛에서',
  'Mixes the light itself rather than the stored values, as SVG filters do; the constant is a share of full light.':
    '저장된 값이 아니라 빛 자체를 섞습니다(SVG 필터처럼). 상수는 최대 빛에 대한 몫입니다.',
  'Turns the photo gray, choosing how light each color becomes, with an optional tint.':
    '사진을 회색으로 바꾸고, 색마다 얼마나 밝아질지 고릅니다. 색조를 입힐 수도 있습니다.',
  Reds: '빨강 계열',
  Yellows: '노랑 계열',
  Greens: '초록 계열',
  Cyans: '시안 계열',
  Blues: '파랑 계열',
  Magentas: '마젠타 계열',
  'How light this color turns in the gray.':
    '이 색이 회색에서 얼마나 밝아지는지입니다.',
  'Tint hue': '색조 색상',
  'Tint saturation': '색조 채도',
  'Selective color': '선택 색상',
  'Brightness/Contrast': '명도/대비',
  'Photoshop’s Brightness/Contrast: lifts or lowers the middle tones and steepens or flattens them, black and white staying where they are; or its legacy way, which moves every tone alike.':
    '포토샵의 명도/대비입니다. 검정과 흰색은 그대로 두고 중간 톤을 올리거나 내리고, 대비를 키우거나 줄입니다. 이전 방식은 모든 톤을 똑같이 옮깁니다.',
  'Use legacy': '이전 방식 사용',
  'Adds the same to every tone and spreads them evenly, as before Photoshop CS3: the darkest and brightest can be lost.':
    '포토샵 CS3 이전처럼 모든 톤에 같은 값을 더하고 고르게 벌립니다. 가장 어둡거나 밝은 톤이 사라질 수 있습니다.',
  'Hue/Saturation': '색상/채도',
  'Photoshop’s Hue/Saturation: turns, strengthens and lightens all colors, and each of six ranges of hue on top, whose edges on the color wheel can be moved.':
    '포토샵의 색상/채도입니다. 모든 색의 색상·채도·명도를 바꾸고, 여섯 색 범위마다 따로 더 바꿉니다. 범위의 경계는 색상환에서 옮길 수 있습니다.',
  '100 takes every color as strong as it goes, −100 leaves gray.':
    '100이면 모든 색이 가장 진해지고, −100이면 회색이 됩니다.',
  'Reds hue': '빨강 계열 색상',
  'Reds saturation': '빨강 계열 채도',
  'Reds lightness': '빨강 계열 명도',
  'Reds start at': '빨강 계열 시작',
  'Reds full from': '빨강 계열 완전 적용 시작',
  'Reds full to': '빨강 계열 완전 적용 끝',
  'Reds end at': '빨강 계열 끝',
  'Yellows hue': '노랑 계열 색상',
  'Yellows saturation': '노랑 계열 채도',
  'Yellows lightness': '노랑 계열 명도',
  'Yellows start at': '노랑 계열 시작',
  'Yellows full from': '노랑 계열 완전 적용 시작',
  'Yellows full to': '노랑 계열 완전 적용 끝',
  'Yellows end at': '노랑 계열 끝',
  'Greens hue': '초록 계열 색상',
  'Greens saturation': '초록 계열 채도',
  'Greens lightness': '초록 계열 명도',
  'Greens start at': '초록 계열 시작',
  'Greens full from': '초록 계열 완전 적용 시작',
  'Greens full to': '초록 계열 완전 적용 끝',
  'Greens end at': '초록 계열 끝',
  'Cyans hue': '시안 계열 색상',
  'Cyans saturation': '시안 계열 채도',
  'Cyans lightness': '시안 계열 명도',
  'Cyans start at': '시안 계열 시작',
  'Cyans full from': '시안 계열 완전 적용 시작',
  'Cyans full to': '시안 계열 완전 적용 끝',
  'Cyans end at': '시안 계열 끝',
  'Blues hue': '파랑 계열 색상',
  'Blues saturation': '파랑 계열 채도',
  'Blues lightness': '파랑 계열 명도',
  'Blues start at': '파랑 계열 시작',
  'Blues full from': '파랑 계열 완전 적용 시작',
  'Blues full to': '파랑 계열 완전 적용 끝',
  'Blues end at': '파랑 계열 끝',
  'Magentas hue': '마젠타 계열 색상',
  'Magentas saturation': '마젠타 계열 채도',
  'Magentas lightness': '마젠타 계열 명도',
  'Magentas start at': '마젠타 계열 시작',
  'Magentas full from': '마젠타 계열 완전 적용 시작',
  'Magentas full to': '마젠타 계열 완전 적용 끝',
  'Magentas end at': '마젠타 계열 끝',
  'Point color': '포인트 색상',
  'Lightroom’s Point Color and Photoshop’s Replace Color: picks one color and shifts its hue, saturation and lightness, fading out over a range.':
    '라이트룸의 포인트 색상과 포토샵의 색상 대체입니다. 색 하나를 골라 그 색조·채도·밝기를 옮기고, 범위 밖으로 갈수록 서서히 줄어듭니다.',
  'Turns the picked color and those near it round the color wheel.':
    '고른 색과 그 가까운 색을 색상환에서 돌립니다.',
  'Saturation shift': '채도 이동',
  'Makes the picked color stronger, or takes it out at −100.':
    '고른 색을 진하게 하거나, −100이면 색을 뺍니다.',
  'Lightness shift': '밝기 이동',
  'Makes the picked color lighter or darker.':
    '고른 색을 밝게 하거나 어둡게 합니다.',
  'How far from the picked color the change reaches.':
    '고른 색에서 얼마나 먼 색까지 바꾸는지입니다.',
  'Adds or takes away cyan, magenta, yellow and black in one color of the photo at a time: its reds, its blues, its whites.':
    '사진의 한 색(빨강, 파랑, 흰색 등)마다 시안·마젠타·노랑·검정을 더하거나 뺍니다.',
  Method: '방법',
  'Relative changes each color by how much ink it already has; absolute by the full amount.':
    '상대는 이미 있는 잉크의 양에 비례해, 절대는 값 그대로 바꿉니다.',
  Relative: '상대',
  Absolute: '절대',
  'Shadows cyan – red': '섀도 시안–빨강',
  'Shadows magenta – green': '섀도 마젠타–초록',
  'Shadows yellow – blue': '섀도 노랑–파랑',
  'Midtones cyan – red': '중간 톤 시안–빨강',
  'Midtones magenta – green': '중간 톤 마젠타–초록',
  'Midtones yellow – blue': '중간 톤 노랑–파랑',
  'Highlights cyan – red': '하이라이트 시안–빨강',
  'Highlights magenta – green': '하이라이트 마젠타–초록',
  'Highlights yellow – blue': '하이라이트 노랑–파랑',
  'Red output from red': '빨강 출력 빨강에서',
  'Red output from green': '빨강 출력 초록에서',
  'Red output from blue': '빨강 출력 파랑에서',
  'Red output constant': '빨강 출력 상수',
  'Green output from red': '초록 출력 빨강에서',
  'Green output from green': '초록 출력 초록에서',
  'Green output from blue': '초록 출력 파랑에서',
  'Green output constant': '초록 출력 상수',
  'Blue output from red': '파랑 출력 빨강에서',
  'Blue output from green': '파랑 출력 초록에서',
  'Blue output from blue': '파랑 출력 파랑에서',
  'Blue output constant': '파랑 출력 상수',
  'Reds cyan': '빨강 계열 시안',
  'Reds magenta': '빨강 계열 마젠타',
  'Reds yellow': '빨강 계열 노랑',
  'Reds black': '빨강 계열 검정',
  'Yellows cyan': '노랑 계열 시안',
  'Yellows magenta': '노랑 계열 마젠타',
  'Yellows yellow': '노랑 계열 노랑',
  'Yellows black': '노랑 계열 검정',
  'Greens cyan': '초록 계열 시안',
  'Greens magenta': '초록 계열 마젠타',
  'Greens yellow': '초록 계열 노랑',
  'Greens black': '초록 계열 검정',
  'Cyans cyan': '시안 계열 시안',
  'Cyans magenta': '시안 계열 마젠타',
  'Cyans yellow': '시안 계열 노랑',
  'Cyans black': '시안 계열 검정',
  'Blues cyan': '파랑 계열 시안',
  'Blues magenta': '파랑 계열 마젠타',
  'Blues yellow': '파랑 계열 노랑',
  'Blues black': '파랑 계열 검정',
  'Magentas cyan': '마젠타 계열 시안',
  'Magentas magenta': '마젠타 계열 마젠타',
  'Magentas yellow': '마젠타 계열 노랑',
  'Magentas black': '마젠타 계열 검정',
  'Whites cyan': '흰색 계열 시안',
  'Whites magenta': '흰색 계열 마젠타',
  'Whites yellow': '흰색 계열 노랑',
  'Whites black': '흰색 계열 검정',
  'Neutrals cyan': '중간색 계열 시안',
  'Neutrals magenta': '중간색 계열 마젠타',
  'Neutrals yellow': '중간색 계열 노랑',
  'Neutrals black': '중간색 계열 검정',
  'Blacks cyan': '검정 계열 시안',
  'Blacks magenta': '검정 계열 마젠타',
  'Blacks yellow': '검정 계열 노랑',
  'Blacks black': '검정 계열 검정',
  Balance: '균형',
  Blending: '혼합',
  Clarity: '부분 대비',
  Dehaze: '안개 제거',
  Texture: '텍스처',
  'Texture & clarity': '텍스처·부분 대비',
  'Color grading': '컬러 그레이딩',
  'Brings out or softens detail: texture for the fine detail of skin and foliage, clarity for local contrast, dehaze for the haze of distance.':
    '디테일을 살리거나 부드럽게 합니다. 텍스처는 피부·나뭇잎의 고운 결, 부분 대비는 국소 대비, 안개 제거는 먼 곳의 뿌연 기운입니다.',
  'Gives more of the tones to the highlights (right) or the shadows (left).':
    '톤을 하이라이트 쪽(오른쪽)이나 섀도 쪽(왼쪽)으로 더 나눕니다.',
  'How far the shadows, midtones and highlights reach into each other.':
    '섀도·중간 톤·하이라이트가 서로 얼마나 겹치는지입니다.',
  'More (right) or less (left) of the middle-sized detail, like pores or leaves; less smooths skin.':
    '모공·나뭇잎 같은 중간 크기 디테일을 더하거나(오른쪽) 덜어 냅니다(왼쪽). 덜면 피부가 매끈해집니다.',
  'More punch in the midtones from local contrast (right), or a soft glow (left).':
    '국소 대비로 중간 톤을 또렷하게(오른쪽), 또는 부드럽게 빛나게(왼쪽) 합니다.',
  'Takes the haze of distance out (right), or adds mist (left).':
    '먼 곳의 뿌연 기운을 걷어 내거나(오른쪽) 안개를 더합니다(왼쪽).',
  'Tints the shadows, midtones and highlights each their own color, like teal shadows and warm highlights, and changes their brightness.':
    '섀도·중간 톤·하이라이트에 각자 색을 입히고(청록 섀도, 따뜻한 하이라이트처럼) 밝기를 바꿉니다.',
  'Shadows hue': '섀도 색상',
  'Shadows saturation': '섀도 채도',
  'Shadows luminance': '섀도 밝기',
  'Midtones hue': '중간 톤 색상',
  'Midtones saturation': '중간 톤 채도',
  'Midtones luminance': '중간 톤 밝기',
  'Highlights hue': '하이라이트 색상',
  'Highlights saturation': '하이라이트 채도',
  'Highlights luminance': '하이라이트 밝기',
  'Global hue': '전체 색상',
  'Global saturation': '전체 채도',
  'Global luminance': '전체 밝기',

  // filters
  Distort: '왜곡',
  'Bends the picture as Photoshop’s Distort filters do: spherize, pinch, twirl, wave, ripple, zigzag and polar coordinates.':
    '포토샵의 왜곡 필터처럼 그림을 휩니다: 구형화, 핀치, 돌리기, 파형, 잔물결, 지그재그, 극좌표.',
  // On the photo, where a layer's place is dragged.
  'Sharp band': '선명한 띠',
  Pin: '핀',
  'Center of the effect': '효과의 중심',
  'Where the light is': '빛이 있는 곳',
  'Where the light aims': '빛이 겨누는 곳',
  'Where the light comes from': '빛이 오는 쪽',
  'What the effect is centered on, a share of the photo.':
    '효과의 중심이 되는 자리이며, 사진에 대한 비율입니다.',
  Spherize: '구형화',
  Pinch: '핀치',
  Twirl: '돌리기',
  Wave: '파형',
  Ripple: '잔물결',
  Zigzag: '지그재그',
  'Rectangular to polar': '극좌표로',
  'Polar to rectangular': '직교 좌표로',
  'Above 0 swells (spherize) or squeezes in (pinch); below 0 the other way.':
    '0보다 크면 부풀리고(구형화) 오므립니다(핀치). 0보다 작으면 반대입니다.',
  'How far the middle turns; the edge stays.':
    '가운데가 도는 정도입니다. 가장자리는 그대로입니다.',
  Waves: '물결 수',
  'How many waves or ridges across the picture.':
    '그림을 가로지르는 물결이나 골의 수입니다.',
  'How far the waves move pixels, a share of the shorter side.':
    '물결이 픽셀을 옮기는 거리입니다. 짧은 변에 대한 비율입니다.',
  Stylize: '스타일화',
  'SVG filter': 'SVG 필터',
  'An SVG filter on what is below, or on the layer it is on: blur, offset, flood, composite, blend, merge, color matrix, transfer, morphology, convolution, turbulence, displacement, lighting and drop shadow, as Illustrator’s SVG Filters.':
    '아래의 것이나 놓인 레이어의 내용에 SVG 필터를 겁니다: 흐림·이동·칠·합성·블렌드·합치기·색 행렬·전달 함수·모폴로지·컨볼루션·난류·변위·조명·그림자, 일러스트레이터의 SVG 필터처럼.',
  'SVG filter markup: a <filter> with its primitives (feGaussianBlur, feTurbulence, feDisplacementMap, feDiffuseLighting …), or the primitives alone.':
    'SVG 필터 마크업: 프리미티브(feGaussianBlur, feTurbulence, feDisplacementMap, feDiffuseLighting …)를 담은 <filter>, 또는 프리미티브만.',
  Unit: '단위',
  'Pixels of the photo in one of the filter’s units: its blur, offsets, frequencies and lights grow with it.':
    '필터의 한 단위가 사진의 몇 픽셀인지: 흐림·이동·주파수·조명이 함께 커집니다.',
  'Origin X': '원점 X',
  'The filter’s user space at the photo’s left edge, in its units: where its lights and noise are.':
    '사진 왼쪽 가장자리에서의 필터 좌표(그 단위): 조명과 노이즈의 자리입니다.',
  'Origin Y': '원점 Y',
  'The filter’s user space at the photo’s top edge, in its units.':
    '사진 위쪽 가장자리에서의 필터 좌표(그 단위).',
  'Photoshop’s Stylize filters: emboss, find edges, solarize, oil paint, diffuse, wind, tiles, trace contour and extrude.':
    '포토샵의 스타일화 필터: 엠보스, 가장자리 찾기, 솔라리제이션, 유화, 확산, 바람, 타일, 윤곽선 추적, 돌출.',
  Extrude: '돌출',
  Blocks: '블록',
  Pyramids: '피라미드',
  'Each block’s side.': '블록 한 변의 길이입니다.',
  Depth: '깊이',
  'How high the highest block rises.': '가장 높은 블록이 솟는 높이입니다.',
  'Depth by': '깊이 기준',
  Random: '무작위',
  'Level-based': '밝기 기준',
  'Solid front faces': '단색 앞면',
  'Each block’s face in its one color, not its piece of the picture.':
    '블록의 앞면을 그 조각의 그림 대신 한 가지 색으로 칠합니다.',
  'Mask incomplete blocks': '불완전한 블록 마스크',
  'Blocks the edge cuts stay flat.': '가장자리에 잘린 블록은 솟지 않습니다.',
  Diffuse: '확산',
  Wind: '바람',
  Tiles: '타일',
  'Trace contour': '윤곽선 추적',
  'Darken only': '어둡게만',
  'Lighten only': '밝게만',
  Blast: '강풍',
  Stagger: '엇갈림',
  From: '방향',
  'How many across the shorter side.': '짧은 변을 몇 개로 나눌지입니다.',
  'How far each tile may move, as a share of its size.':
    '각 타일이 움직일 수 있는 거리입니다(타일 크기에 대한 비율).',
  'Maximum offset': '최대 오프셋',
  'Fill gaps with': '틈 채우기',
  'Inverse image': '반전 이미지',
  'Unaltered image': '원래 이미지',
  'The brightness each channel’s lines follow.':
    '각 채널의 선이 따라가는 밝기입니다.',
  Edge: '가장자리',
  Lower: '아래',
  Upper: '위',
  Emboss: '엠보스',
  'Find edges': '가장자리 찾기',
  Solarize: '솔라리제이션',
  'Oil paint': '유화',
  'Where the light comes from.': '빛이 오는 방향입니다.',
  'How deep the relief is.': '돋을새김의 깊이입니다.',
  'How wide the strokes are.': '붓질의 폭입니다.',
  'Frames, as Photoshop’s frame animation: each shows for its delay and hides, shows, moves or fades layers; saved as an animated GIF or PNG. The pixels pass through.':
    '포토샵의 프레임 애니메이션처럼 프레임마다 정한 시간 동안 보이며 레이어를 숨기거나 보이거나 옮기거나 흐리게 합니다. 애니메이션 GIF나 PNG로 저장합니다. 픽셀은 그대로 지나갑니다.',
  Frames: '프레임',
  'In order: how long each shows, and how its layers differ from the document.':
    '순서대로, 각 프레임이 보이는 시간과 레이어가 문서와 어떻게 다른지입니다.',
  Plays: '재생 횟수',
  'How many times it plays; 0 forever.':
    '몇 번 재생할지입니다. 0이면 계속 반복합니다.',
  GIF: 'GIF',
  'Animated PNG': '애니메이션 PNG',
  Dither: '디더링',
  'Mixes the GIF’s 256 colors in a fine pattern for smoother shades.':
    'GIF의 256색을 촘촘한 무늬로 섞어 색의 변화를 부드럽게 합니다.',
  'Video timeline': '비디오 타임라인',
  Video: '비디오',
  'A video clip, as Photoshop’s video layer: on the video timeline it plays from its in point at its speed; on the photo it shows that frame. Move, resize or turn it like an image.':
    '포토샵의 비디오 레이어처럼 비디오 클립입니다. 비디오 타임라인에서는 시작 지점부터 그 속도로 재생되고, 사진에서는 그 프레임을 보여 줍니다. 이미지처럼 옮기고 크기를 바꾸고 돌립니다.',
  'In point': '시작 지점',
  'Where in the video the clip starts.': '비디오에서 클립이 시작하는 곳입니다.',
  'Video length': '비디오 길이',
  'How long the whole video is.': '비디오 전체의 길이입니다.',
  Speed: '속도',
  'How fast the clip plays: 200 is twice as fast, 50 half.':
    '클립이 재생되는 빠르기입니다. 200이면 두 배, 50이면 절반입니다.',
  'How fast it plays: 200 is twice as fast, 50 half.':
    '재생되는 빠르기입니다. 200이면 두 배, 50이면 절반입니다.',
  'Keep the pitch': '음높이 유지',
  'Faster or slower, voices stay as high as they were.':
    '빠르거나 느려도 목소리의 높이가 그대로입니다.',
  'How loud its own sound plays in the video; 0 is silent.':
    '비디오에서 자기 소리가 나는 크기입니다. 0이면 소리가 없습니다.',
  Audio: '오디오',
  'A sound on the video timeline, as Photoshop’s audio track: it plays from its in point while its clip is on, as loud as its volume, fading as its clip fades. The picture passes through.':
    '포토샵의 오디오 트랙처럼 비디오 타임라인의 소리입니다. 클립이 켜져 있는 동안 시작 지점부터 볼륨만큼 재생되고, 클립이 페이드되면 같이 페이드됩니다. 그림은 그대로 지나갑니다.',
  'Where in the sound the clip starts.': '소리에서 클립이 시작하는 곳입니다.',
  'Sound length': '소리 길이',
  'How long the whole sound is.': '소리 전체의 길이입니다.',
  Volume: '볼륨',
  'A video, as Photoshop’s video timeline: each layer a clip that starts, ends, fades and moves, scales, turns or fades by its keyframes, the whole picture panned and zoomed; saved as an MP4 or an animated GIF. The pixels pass through.':
    '포토샵의 비디오 타임라인처럼 레이어마다 시작하고 끝나고 페이드되는 클립이 되어 키프레임대로 움직이고 크기가 바뀌고 돌고 흐려지며, 그림 전체를 패닝하고 확대합니다. MP4나 애니메이션 GIF로 저장합니다. 픽셀은 그대로 지나갑니다.',
  Tracks: '트랙',
  'Each layer’s clip and keyframes, and the view’s pan and zoom.':
    '레이어마다의 클립과 키프레임, 그리고 보기의 패닝과 확대입니다.',
  Duration: '길이',
  'Frame rate': '프레임 속도',
  '12 fps': '12 fps',
  '15 fps': '15 fps',
  '24 fps': '24 fps',
  '25 fps': '25 fps',
  '30 fps': '30 fps',
  '60 fps': '60 fps',
  'Fade color': '페이드 색',
  'What the view fades from and to.':
    '보기가 페이드되어 들어오고 나가는 색입니다.',
  'The video’s height; its width keeps the picture’s shape.':
    '비디오의 높이입니다. 너비는 그림의 비율을 따릅니다.',
  'Document size': '문서 크기',
  '2160p': '2160p',
  '1080p': '1080p',
  '720p': '720p',
  '480p': '480p',
  MP4: 'MP4',
  'Filter gallery': '필터 갤러리',
  'Photoshop’s Filter Gallery: painted, drawn, sketched, textured and distorted looks made from the picture’s light, edges and colors.':
    '포토샵의 필터 갤러리: 그림의 밝기, 가장자리, 색으로 칠하고 그리고 스케치하고 질감을 입히고 왜곡한 모습을 만듭니다.',
  Artistic: '예술 효과',
  Sketch: '스케치 효과',
  'Paper cutout': '오려내기',
  'Dry brush': '드라이 브러시',
  'Film grain': '필름 그레인',
  'Neon glow': '네온 광',
  'Palette knife': '팔레트 나이프',
  'Plastic wrap': '비닐랩',
  'Poster edges': '포스터 가장자리',
  Sponge: '스펀지',
  Watercolor: '수채화',
  'Accented edges': '강조된 가장자리',
  'Angled strokes': '각진 획',
  'Ink outlines': '잉크 윤곽선',
  Spatter: '뿌리기',
  'Sumi-e': '수묵화',
  'Bas relief': '저부조',
  Charcoal: '목탄',
  'Graphic pen': '그래픽 펜',
  'Halftone pattern': '하프톤 패턴',
  Photocopy: '복사',
  Reticulation: '망사 효과',
  'Rubber stamp': '도장',
  'Torn edges': '가장자리 찢기',
  Craquelure: '균열',
  'Mosaic tiles': '모자이크 타일',
  Patchwork: '패치워크',
  'Stained glass': '스테인드 글라스',
  Texturizer: '텍스처화',
  'Diffuse glow': '광선 확산',
  Glass: '유리',
  'Ocean ripple': '바다 물결',
  'Colored pencil': '색연필',
  Fresco: '프레스코',
  'Paint daubs': '페인트 바르기',
  'Rough pastels': '거친 파스텔',
  'Smudge stick': '문지르기 효과',
  Underpainting: '언더페인팅 효과',
  'Dark strokes': '어두운 선',
  'Sprayed strokes': '뿌린 선',
  'Chalk & charcoal': '분필과 목탄',
  'Conté crayon': '콘테 크레용',
  'Note paper': '메모지',
  Plaster: '석고',
  'Water paper': '물 종이',
  'Glowing edges': '가장자리 광선',
  'How big the brush, cells, tiles or ripples are.':
    '붓, 칸, 타일, 물결의 크기입니다.',
  'More levels, finer edges or a stronger relief, as the effect has it.':
    '효과에 따라 단계가 늘거나, 가장자리가 고와지거나, 돋을새김이 강해집니다.',
  'Where the light comes from, or which way the strokes run.':
    '빛이 오는 방향, 또는 획이 나가는 방향입니다.',
  'The color drawn with: the sketch’s, the glow’s or the lead between the glass.':
    '그리는 색입니다: 스케치의 선, 빛, 유리 사이의 납선.',
  'The color drawn on, or the glow’s.': '그리는 바탕의 색, 또는 빛의 색입니다.',
  Brick: '벽돌',
  Burlap: '삼베',
  Sandstone: '사암',
  Dot: '점',
  'Grain type': '그레인 종류',
  Speckle: '반점',
  Median: '중간값',
  'Photoshop’s Median, Dust & Scratches, Despeckle, Minimum and Maximum: each pixel from its neighbours, to clear specks or grow and shrink light parts.':
    '포토샵의 중간값, 먼지와 스크래치, 반점 제거, 최소값, 최대값: 픽셀마다 이웃에서 값을 정해 티를 지우거나 밝은 부분을 키우고 줄입니다.',
  'Dust & scratches': '먼지와 스크래치',
  Despeckle: '반점 제거',
  // deinterlace
  'De-interlace': '인터레이스 제거',
  'Photoshop’s De-Interlace: drops a video still’s odd or even lines, caught a moment after the others, and makes them again from the lines kept.':
    '포토샵의 인터레이스 제거: 비디오 정지 화면에서 다른 줄보다 조금 늦게 찍힌 홀수나 짝수 줄을 버리고 남은 줄로 다시 만듭니다.',
  Eliminate: '제거',
  'Odd lines': '홀수 줄',
  'Even lines': '짝수 줄',
  'Create new lines by': '새 줄 만들기',
  Duplication: '복제',
  Interpolation: '보간',
  // ntsc
  'NTSC colors': 'NTSC 색상',
  'Photoshop’s NTSC Colors: holds colors to what an NTSC broadcast carries, toning down colors too strong for television so they don’t bleed.':
    '포토샵의 NTSC 색상: 색을 NTSC 방송이 담을 수 있는 만큼으로 묶어, 텔레비전에 너무 강해 번지는 색을 누그러뜨립니다.',
  Minimum: '최소값',
  Maximum: '최대값',
  'How far round each pixel to look.': '픽셀마다 둘레를 볼 거리입니다.',
  'Only pixels this different from their neighbours change.':
    '이웃과 이만큼 다른 픽셀만 바뀝니다.',
  'High pass': '하이 패스',
  'Keeps only detail finer than the radius, on gray: set its blend to Overlay or Soft light to sharpen.':
    '반경보다 고운 디테일만 회색 위에 남깁니다. 블렌드를 오버레이나 소프트 라이트로 두면 선명해집니다.',
  'Detail finer than this stays.': '이보다 고운 디테일이 남습니다.',

  // lens correction
  'Lens correction': '렌즈 교정',
  'Undoes what a lens and a tilted camera did, as Lightroom’s Lens Corrections and Transform do: the lens’s profile, distortion, color fringes, vignetting, and lines made upright, by hand or measured from the photo.':
    '라이트룸의 렌즈 교정과 변환처럼 렌즈와 기울어진 카메라가 만든 것을 되돌립니다: 렌즈 프로필, 왜곡, 색 번짐, 비네팅, 그리고 손으로 또는 사진에서 재서 세운 선.',
  'Lens profile': '렌즈 프로필',
  'The lens as measured (lensfun’s database), found from what the photo’s file says: its distortion, color fringes and vignetting undone.':
    '사진 파일이 말하는 렌즈를 측정한 그대로(lensfun 데이터베이스) 찾아 그 왜곡, 색 번짐, 비네팅을 되돌립니다.',
  'Profile distortion': '프로필 왜곡',
  'How much of the profile’s distortion is undone; 100 is all of it.':
    '프로필의 왜곡을 얼마나 되돌릴지입니다. 100이면 모두입니다.',
  'Profile vignetting': '프로필 비네팅',
  'How much of the profile’s vignetting is undone; 100 is all of it.':
    '프로필의 비네팅을 얼마나 되돌릴지입니다. 100이면 모두입니다.',
  Upright: '수직 맞추기',
  'Auto, Horizon, Vertical and Full are found in the photo once and written as Rotate and the two perspectives below, this left off; Guided straightens along the Guides.':
    '자동·수평·수직·전체는 사진에서 한 번 찾아 아래의 회전과 두 원근 값으로 적고 이것은 꺼 둡니다. 안내는 안내선을 따라 폅니다.',
  Off: '끔',
  Horizon: '수평',
  Vertical: '수직',
  Full: '전체',
  Guided: '안내',
  'Illustrator’s Area Type Options: the box cut into this many columns, the lines flowing through them.':
    '일러스트레이터의 영역 문자 옵션: 상자를 이만큼의 열로 나누고 줄이 그 사이로 흐릅니다.',
  Gutter: '간격',
  'The room between columns and rows, as a share of the font size.':
    '열과 행 사이의 간격이며, 글꼴 크기에 대한 비율입니다.',
  'Inset spacing': '안쪽 여백',
  'How far in from the box’s edges the lines keep, as a share of the font size.':
    '줄이 상자 가장자리에서 안쪽으로 떨어지는 거리이며, 글꼴 크기에 대한 비율입니다.',
  'Text flow': '텍스트 흐름',
  'Down each column first, or across each row.':
    '열마다 아래로 먼저, 또는 행마다 옆으로 흐릅니다.',
  'By columns': '열 우선',
  'By rows': '행 우선',
  'Where the lines sit in each box: from the top, in the middle, at the bottom, or spread to fill it.':
    '각 상자에서 줄이 놓이는 곳입니다. 위에서부터, 가운데, 아래에 두거나 상자를 채우도록 벌립니다.',
  Justify: '균등 배치',
  'First baseline': '첫 기준선',
  'How far below each box’s top its first line sits: by the letters’ ascent, a capital’s or an x’s height, the leading, the em box, or a fixed distance.':
    '각 상자 위에서 첫 줄이 얼마나 아래에 놓이는지입니다. 글자의 어센트, 대문자나 x의 높이, 행간, 전각 상자, 또는 정한 거리로 정합니다.',
  Ascent: '어센트',
  'Cap height': '대문자 높이',
  Leading: '행간',
  'x height': 'x 높이',
  'Em box height': '전각 상자 높이',
  Fixed: '고정',
  Min: '최소',
  'The first baseline never nearer the top than this, as a share of the font size.':
    '첫 기준선이 위에서 이보다 가까워지지 않습니다. 글꼴 크기에 대한 비율입니다.',
  'Where a tab takes the letters after it, each a place (% of the font size from where lines start), left, center, right or decimal, and what fills the room before it: "300 left; 600 decimal; 900 right leader .". Past the last, a stop every three font sizes.':
    '탭이 그 뒤 글자를 보내는 곳입니다. 정지마다 자리(줄이 시작하는 곳에서 글꼴 크기의 %), left·center·right·decimal, 그 앞을 채울 글자: "300 left; 600 decimal; 900 right leader .". 마지막 정지 뒤로는 글꼴 크기 세 배마다 정지가 있습니다.',
  Guides: '안내선',
  'Up to four lines drawn along what should stand straight or lie level: each line from its first point to its last.':
    '똑바로 서거나 수평이어야 할 것을 따라 그린 선으로 넷까지입니다: 선마다 첫 점에서 끝 점까지.',
  Distortion: '왜곡',
  'Above 0 pulls in a bulging (barrel) lens; below 0 pushes out a pinched one.':
    '0보다 크면 볼록한(배럴) 왜곡을 당겨 넣고, 0보다 작으면 오목한 왜곡을 밀어냅니다.',
  'Edge stretch': '가장자리 펴기',
  'Takes back how a wide lens stretches what is near the edges, faces most of all: 50 is all that 24 mm does, 75 all of 16 mm (35 mm equivalent). The photo stays filled.':
    '넓은 렌즈가 가장자리를, 특히 얼굴을 늘린 것을 되돌립니다. 50이면 24 mm, 75면 16 mm(35 mm 환산)가 늘린 만큼입니다. 빈 곳은 생기지 않습니다.',
  Keeps: '지킬 것',
  'Straight lines keeps walls and floors straight and faces in the corners a little stretched; Round faces makes every face as it is and bends lines near the edges a little.':
    '곧은 선은 벽과 바닥을 곧게 두고 모서리의 얼굴은 조금 늘어난 채로 둡니다. 둥근 얼굴은 모든 얼굴을 제 모양으로 하고 가장자리의 선이 조금 휩니다.',
  'Round faces': '둥근 얼굴',
  'Vertical perspective': '세로 원근',
  'Below 0 widens the top, so buildings that lean back stand up.':
    '0보다 작으면 위가 넓어져 뒤로 기운 건물이 섭니다.',
  'Horizontal perspective': '가로 원근',
  'Above 0 widens the right side; below 0 the left.':
    '0보다 크면 오른쪽이, 작으면 왼쪽이 넓어집니다.',
  'Turns the photo clockwise.': '사진을 시계 방향으로 돌립니다.',
  Aspect: '종횡비',
  'Above 0 wider, below 0 taller.': '0보다 크면 넓게, 작으면 높게 합니다.',
  'Offset across': '가로 이동',
  'Offset down': '세로 이동',
  'Constrain crop': '자르기 제한',
  'Zooms in just enough that no empty edge shows.':
    '빈 가장자리가 보이지 않을 만큼만 확대합니다.',
  'Red/cyan fringe': '빨강/청록 번짐',
  'Moves the red against the green, to line up a red or cyan edge.':
    '빨강을 초록에 맞춰 옮겨 빨강이나 청록 가장자리를 맞춥니다.',
  'Blue/yellow fringe': '파랑/노랑 번짐',
  'Moves the blue against the green, to line up a blue or yellow edge.':
    '파랑을 초록에 맞춰 옮겨 파랑이나 노랑 가장자리를 맞춥니다.',
  'Purple fringe': '보라 번짐',
  'Takes the color off purple edges beside hard contrast.':
    '강한 대비 옆의 보라색 가장자리에서 색을 뺍니다.',
  'Green fringe': '초록 번짐',
  'Takes the color off green edges beside hard contrast.':
    '강한 대비 옆의 초록색 가장자리에서 색을 뺍니다.',
  'Lens vignetting': '렌즈 비네팅',
  'Above 0 lightens the corners the lens darkened.':
    '0보다 크면 렌즈가 어둡게 한 모서리를 밝힙니다.',
  Midpoint: '중간점',
  'How far out from the middle the correction starts.':
    '가운데에서 얼마나 떨어진 곳부터 교정할지입니다.',

  // render filters
  Clouds: '구름',
  'Soft clouds or fibers between two colors, as Photoshop’s Render filters draw them; set the blend to Difference for Difference Clouds.':
    '포토샵의 렌더 필터처럼 두 색 사이에 부드러운 구름이나 섬유를 그립니다. 블렌드를 차이로 두면 차이 구름입니다.',
  'Dark color': '어두운 색',
  'Light color': '밝은 색',
  'How big the biggest clouds are, a share of the shorter side.':
    '가장 큰 구름의 크기입니다. 짧은 변에 대한 비율입니다.',
  Detail: '디테일',
  'How many layers of finer clouds.': '더 고운 구름을 몇 겹 얹을지입니다.',
  Roughness: '거칠기',
  'Another number draws other clouds.': '다른 숫자면 다른 구름을 그립니다.',
  Fibers: '섬유',
  'Streaks down the picture, like woven threads, instead of round clouds.':
    '둥근 구름 대신 짠 실처럼 세로로 결을 그립니다.',
  'Lens flare': '렌즈 플레어',
  'The glare of a bright light in the lens, its ghosts strung across the picture, as Photoshop’s Lens Flare draws it.':
    '포토샵의 렌즈 플레어처럼 렌즈에 든 밝은 빛과 그 잔상을 그림을 가로질러 그립니다.',
  'Light across': '빛 가로',
  'Light down': '빛 세로',
  '50–300 mm zoom': '50–300 mm 줌',
  '35 mm prime': '35 mm 단렌즈',
  '105 mm prime': '105 mm 단렌즈',
  'Movie prime': '영화용 단렌즈',
  'Lighting effects': '조명 효과',
  'Lights the photo with a lamp, as Photoshop’s Lighting Effects do: a spot, a point or the sun, its color and strength, and the photo’s brightness raised into a surface it falls on.':
    '포토샵의 조명 효과처럼 사진을 조명으로 비춥니다: 스포트라이트, 점 조명이나 해, 그 색과 세기, 그리고 빛이 닿는 면으로 솟은 사진의 밝기.',
  Spot: '스포트라이트',
  Point: '점',
  Infinite: '무한',
  'Aim across': '겨냥 가로',
  'Aim down': '겨냥 세로',
  Spread: '퍼짐',
  'A spot’s cone, or how far a point light reaches.':
    '스포트라이트의 원뿔 폭, 또는 점 조명이 닿는 거리입니다.',
  Intensity: '세기',
  Ambience: '주변광',
  'Light everywhere, before the lamp: below 0 the rest goes darker.':
    '조명 전에 모든 곳에 드는 빛입니다. 0보다 작으면 나머지가 어두워집니다.',
  'How much the photo’s light parts stand up, so the lamp catches their sides.':
    '사진의 밝은 부분이 솟는 정도입니다. 조명이 그 옆면에 닿습니다.',

  // layer styles: gradient overlay, satin, bevel & emboss
  'Gradient overlay': '그라데이션 오버레이',
  'Paints what is on this layer with a gradient.':
    '이 레이어의 내용을 그라데이션으로 칠합니다.',
  'Gradient start': '그라데이션 시작',
  'Gradient style': '그라데이션 스타일',
  Reflected: '반사',
  Diamond: '다이아몬드',
  'Gradient scale': '그라데이션 비율',
  'Reverse gradient': '그라데이션 반전',
  'Gradient opacity': '그라데이션 불투명도',
  'Gradient blend': '그라데이션 블렌드',
  Satin: '새틴',
  'A soft sheen inside, as folded cloth has.':
    '접힌 천처럼 안쪽에 부드러운 윤기를 냅니다.',
  'Satin color': '새틴 색',
  'Satin opacity': '새틴 불투명도',
  'Satin blend': '새틴 블렌드',
  'Satin angle': '새틴 각도',
  'Satin distance': '새틴 거리',
  'Satin size': '새틴 크기',
  'Invert satin': '새틴 반전',
  'Bevel & emboss': '경사와 엠보스',
  'Raises what is on this layer, lit from one side.':
    '이 레이어의 내용을 한쪽에서 빛을 받아 솟게 합니다.',
  'Bevel style': '경사 스타일',
  'Inner bevel': '내부 경사',
  'Outer bevel': '외부 경사',
  'Pillow emboss': '쿠션 엠보스',
  'Bevel technique': '경사 기법',
  Chisel: '끌',
  'Bevel depth': '경사 깊이',
  'How steep the sides are.': '옆면이 가파른 정도입니다.',
  Sink: '눌림',
  'Pressed in instead of raised.': '솟지 않고 눌려 들어갑니다.',
  'Bevel size': '경사 크기',
  'Bevel soften': '경사 부드럽게',
  'Blurs the light and shade.': '빛과 그늘을 흐리게 합니다.',
  'Light angle': '빛 각도',
  'Light altitude': '빛 고도',
  'How high the light is: low lights rake across, 90° is straight above.':
    '빛의 높이입니다. 낮으면 옆으로 스치고, 90°는 바로 위입니다.',
  'Highlight color': '하이라이트 색',
  'Highlight opacity': '하이라이트 불투명도',
  'Shade color': '그늘 색',
  'Shade opacity': '그늘 불투명도',
  'Text wrap': '텍스트 감싸기',
  'Area text under this layer flows around it (Illustrator’s Text Wrap).':
    '이 레이어 아래의 영역 텍스트가 이것을 돌아 흐릅니다(일러스트레이터의 텍스트 감싸기).',
  'Wrap offset': '감싸기 간격',
  'How far the text keeps from it, as % of the photo’s shorter side.':
    '텍스트가 이것과 떨어지는 거리입니다. 사진의 짧은 변에 대한 %입니다.',
  'Wrap inside': '안쪽으로 감싸기',
  'The text flows inside it instead.': '텍스트가 대신 이것 안으로 흐릅니다.',
  'Wrapped around': '감싼 레이어',
  'The layers with Text wrap on, as the document finds them.':
    '텍스트 감싸기를 켠 레이어로, 문서가 찾습니다.',
  'Fill opacity': '칠 불투명도',
  'How much of what is on this layer shows, its effects left as they are (Photoshop’s Fill).':
    '이 레이어에 있는 것이 얼마나 보이는지입니다. 효과는 그대로 둡니다(포토샵의 칠).',
  'Shadow blend': '그림자 블렌드',
  'Shadow contour': '그림자 윤곽',
  'Layer knocks out shadow': '레이어가 그림자 가림',
  'No shadow shows through what is on this layer, when its Fill lets it.':
    '칠 불투명도가 낮아도 이 레이어에 있는 것 너머로 그림자가 보이지 않습니다.',
  'Outer glow blend': '외부 광선 블렌드',
  'Outer glow contour': '외부 광선 윤곽',
  'Inner shadow choke': '내부 그림자 경계 감소',
  'Inner shadow blend': '내부 그림자 블렌드',
  'Inner shadow contour': '내부 그림자 윤곽',
  'Inner glow source': '내부 광선 소스',
  'Edge glows in from the edges; Center glows out from the middle.':
    '가장자리는 가장자리에서 안으로, 중앙은 가운데에서 밖으로 빛납니다.',
  'Inner glow choke': '내부 광선 경계 감소',
  'Inner glow blend': '내부 광선 블렌드',
  'Inner glow contour': '내부 광선 윤곽',
  'Shadow noise': '그림자 노이즈',
  'Outer glow noise': '외부 광선 노이즈',
  'Inner shadow noise': '내부 그림자 노이즈',
  'Inner glow noise': '내부 광선 노이즈',
  'Specks of it left out, for a grainy look.':
    '군데군데 점을 빼서 거친 느낌을 냅니다.',
  'Outer glow technique': '외부 광선 기법',
  'Inner glow technique': '내부 광선 기법',
  'Softer fades it smoothly; Precise keeps to the edges, corners and all, for neon and hard light.':
    '더 부드럽게는 매끈하게 흐려지고, 정확하게는 모서리까지 가장자리를 따라가 네온과 강한 빛에 맞습니다.',
  Softer: '더 부드럽게',
  Precise: '정확하게',
  'Outer glow fill': '외부 광선 칠',
  'Inner glow fill': '내부 광선 칠',
  'One color, or a gradient from its color at the edge out to the end color.':
    '한 가지 색, 또는 가장자리의 색에서 바깥으로 끝 색까지의 그라데이션입니다.',
  'Outer glow end color': '외부 광선 끝 색',
  'Inner glow end color': '내부 광선 끝 색',
  'Outer glow gradient colors': '외부 광선 그라데이션 색',
  'Inner glow gradient colors': '내부 광선 그라데이션 색',
  'Colors between the glow’s color and its end color, each at its place out from the edge.':
    '광선의 색과 끝 색 사이의 색이며, 가장자리에서 바깥으로 저마다의 자리에 있습니다.',
  'Outer glow range': '외부 광선 범위',
  'Inner glow range': '내부 광선 범위',
  'Lower keeps the glow strong further out and fades it late; higher spreads the fade, softer and fainter.':
    '낮추면 광선이 멀리까지 진하다가 늦게 사라지고, 높이면 넓게 흐려져 더 부드럽고 옅어집니다.',
  'Outer glow jitter': '외부 광선 지터',
  'Inner glow jitter': '내부 광선 지터',
  'Scatters the gradient’s colors pixel by pixel.':
    '그라데이션의 색을 픽셀마다 흩뜨립니다.',
  'Satin contour': '새틴 윤곽',
  'Stroke blend': '획 블렌드',
  'Stroke fill': '획 칠',
  'Stroke gradient start': '획 그라데이션 시작',
  'Outline gradient': '윤곽선 그라데이션',
  'From the outline color to its end: across the shape as it shows through the outline, along the outline from its start to its end, or across it from one edge to the other. Along and across draw it solid, over the edge.':
    '윤곽선 색에서 끝 색까지: 모양을 가로질러 윤곽선에 보이게, 윤곽선을 따라 시작에서 끝까지, 또는 윤곽선을 가로질러 한 가장자리에서 다른 가장자리까지. 따라·가로질러는 실선으로, 가장자리 가운데에 그립니다.',
  'Within the outline': '윤곽선 안에',
  'Along the outline': '윤곽선을 따라',
  'Across the outline': '윤곽선을 가로질러',
  'Outline gradient end': '윤곽선 그라데이션 끝',
  'Outline gradient colors': '윤곽선 그라데이션 중간 색',
  'Colors between the outline color and its end, each at its place along the gradient.':
    '윤곽선 색과 끝 색 사이의 색, 각자 그라데이션 위의 자리에.',
  'Outline gradient angle': '윤곽선 그라데이션 각도',
  'Stroke gradient colors': '획 그라데이션 중간 색',
  'Stroke gradient end': '획 그라데이션 끝',
  'Stroke gradient style': '획 그라데이션 스타일',
  'Stroke gradient angle': '획 그라데이션 각도',
  'Stroke gradient scale': '획 그라데이션 비율',
  'Reverse stroke gradient': '획 그라데이션 반전',
  'Gradient moved across': '그라데이션 가로 이동',
  'Gradient moved down': '그라데이션 세로 이동',
  'How far from the middle of what is drawn the gradient’s middle is.':
    '그라데이션의 가운데가 그려진 것의 가운데에서 얼마나 떨어졌는지입니다.',
  'Stroke pattern': '획 패턴',
  'In the stroke color, or a picture.': '획 색으로 그리거나 그림을 씁니다.',
  'Stroke pattern picture': '획 패턴 그림',
  'Stroke pattern angle': '획 패턴 각도',
  'Stroke pattern background': '획 패턴 배경',
  'Stroke pattern size': '획 패턴 크기',
  'Highlight blend': '하이라이트 블렌드',
  'Shade blend': '그늘 블렌드',
  'Bevel contour': '경사 윤곽',
  'Gloss contour': '광택 윤곽',
  'The shape of its fade: Linear as it is; the others ring, round or step it.':
    '사라지는 모양입니다. 선형은 그대로이고, 나머지는 고리·둥근 모양·계단으로 바꿉니다.',
  Cone: '원뿔',
  'Cone inverted': '반전 원뿔',
  'Half round': '반원',
  Ring: '고리',
  'Double ring': '이중 고리',
  'Rolling slope': '완만한 경사',
  'Rounded steps': '둥근 계단',
  Sawtooth: '톱니',
  'Deep cove': '깊은 오목',
  'Shallow cove': '얕은 오목',

  // Knockout
  Knockout: '녹아웃',
  'Where this layer draws, the layers under it are cut away: Shallow to the bottom of the layer it is in, Deep to the photo. With Fill opacity at 0, a hole.':
    '이 레이어가 그려진 곳에서 그 아래 레이어를 뚫습니다. 얕게는 이 레이어가 든 레이어의 맨 아래까지, 깊게는 사진까지. 칠 불투명도가 0이면 구멍이 됩니다.',
  Shallow: '얕게',
  Deep: '깊게',

  // Blend If
  'Blend if': '혼합 조건',
  'Shows this layer only where it, and what is under it, are within a range of brightness or of one color.':
    '이 레이어와 그 아래가 밝기나 한 색의 범위 안에 있는 곳에만 이 레이어를 보입니다.',
  'Blend if channel': '혼합 조건 채널',
  'This layer black': '이 레이어 검정',
  'Below this, this layer is hidden; up to its fade it fades in.':
    '이보다 어두우면 이 레이어가 숨고, 페이드까지 서서히 나타납니다.',
  'This layer black fade': '이 레이어 검정 페이드',
  'This layer white fade': '이 레이어 흰색 페이드',
  'This layer white': '이 레이어 흰색',
  'Above this, this layer is hidden; from its fade it fades out.':
    '이보다 밝으면 이 레이어가 숨고, 페이드부터 서서히 사라집니다.',
  'Underlying black': '아래 레이어 검정',
  'Where what is under this layer is darker, this layer is hidden.':
    '이 레이어 아래가 이보다 어두운 곳에서는 이 레이어가 숨습니다.',
  'Underlying black fade': '아래 레이어 검정 페이드',
  'Underlying white fade': '아래 레이어 흰색 페이드',
  'Underlying white': '아래 레이어 흰색',
  'Where what is under this layer is brighter, this layer is hidden.':
    '이 레이어 아래가 이보다 밝은 곳에서는 이 레이어가 숨습니다.',
  'Merge photos': '사진 합치기',
  'Merges this photo with other shots of the same scene, lined up first: HDR from a bracket of exposures, focus stacking, or a stack that clears passers-by (median), smooths noise or makes a long exposure (mean), or keeps the lights (lighten) or the shadows (darken).':
    '같은 장면을 찍은 다른 사진들을 먼저 맞춘 뒤 이 사진과 합칩니다: 노출을 달리 찍은 사진으로 HDR, 초점 합성, 또는 지나가는 사람을 지우는(중앙값) 합성, 노이즈를 줄이거나 장노출을 만드는(평균) 합성, 밝은 빛만(밝게) 또는 어두운 곳만(어둡게) 남기는 합성을 합니다.',
  'Other shots': '다른 사진',
  'This photo is the reference the others line up to. Pick the other open shots of the same scene.':
    '이 사진이 기준이고 다른 사진이 여기에 맞춰집니다. 같은 장면을 찍은 다른 열린 사진을 고르세요.',
  Merge: '합치기',
  'HDR (exposure fusion)': 'HDR(노출 합성)',
  'Focus stack': '초점 합성',
  Mean: '평균',
  'Lines the shots up first, for photos taken by hand.':
    '손으로 들고 찍은 사진을 위해 먼저 사진들을 맞춥니다.',
  'Merging the photos stopped.': '사진 합치기가 멈췄습니다.',
  'Merging the photos stopped. Try again.':
    '사진 합치기가 멈췄습니다. 다시 해 보세요.',
  'Photos can’t be merged here.': '여기서는 사진을 합칠 수 없습니다.',
  'A part of a shot moved while it was read.':
    '사진을 읽는 동안 자리가 바뀌었습니다. 다시 해 보세요.',
  'Merging photos…': '사진을 합치는 중…',
  Panorama: '파노라마',
  'Stitches this photo and other overlapping shots into one wide picture: finds where they meet, lines them up, blends the seams and evens out their exposure.':
    '이 사진과 겹쳐 찍은 다른 사진들을 한 장의 넓은 사진으로 잇습니다: 만나는 곳을 찾아 맞추고, 이음매를 섞고, 노출을 고르게 합니다.',
  'Blend images together': '이미지 혼합',
  'Blends across the seams and evens out the shots’ exposure. Off cuts sharp at the seams.':
    '이음매를 섞고 사진들의 노출을 고르게 합니다. 끄면 이음매에서 그대로 자릅니다.',
  'Boundary warp': '경계 변형',
  'Bends the panorama so its ragged edge fills the rectangle, keeping what cropping would cut off. 100 fills it all.':
    '파노라마의 들쭉날쭉한 가장자리가 사각형을 채우도록 휘어, 자르면 잃을 부분을 지킵니다. 100이면 모두 채웁니다.',
  'Warping the edges…': '가장자리를 휘는 중…',
  'Fill edges': '가장자리 채우기',
  'Fills the clear edges the shots leave from the picture itself, so nothing is cropped off.':
    '사진들이 남기는 빈 가장자리를 사진 자체의 내용으로 채워, 잘라 낼 것이 없게 합니다.',
  'Filling the edges…': '가장자리를 채우는 중…',
  'Filling the corners…': '모서리를 채우는 중…',
  'Crops off the clear edges the shots leave.':
    '사진들이 남기는 빈 가장자리를 잘라 냅니다.',
  Cylindrical: '원통형',
  'Tilts the horizon, which is made level by itself.':
    '수평을 기울입니다. 수평은 스스로 맞춥니다.',
  'Remove ghosts': '움직인 것 지우기',
  'HDR: what moved between the shots shows once, as it is in this photo.':
    'HDR: 찍는 사이 움직인 것은 이 사진의 모습으로 한 번만 보입니다.',
  'Show what is removed': '지운 자리 보기',
  'Red where only this photo shows, to look at while choosing.':
    '이 사진만 보이는 곳을 빨갛게 보입니다. 고르는 동안 보는 것입니다.',
  Spherical: '구면형',
  Reposition: '위치 변경',
  'Perspective keeps straight lines straight, for a few shots. Cylindrical wraps a wide sweep so its ends don’t stretch, spherical rows of shots above each other. Reposition only moves the shots. Auto picks by how far they reach.':
    '원근은 직선을 그대로 두어 사진 몇 장에 맞습니다. 원통형은 넓게 돌려 찍은 사진의 양 끝이 늘어나지 않게 감고, 구면형은 위아래로 여러 줄 찍은 사진에 맞습니다. 위치 변경은 사진을 옮기기만 합니다. 자동은 얼마나 넓은지 보고 고릅니다.',
  'Finding where the photos meet…': '사진이 만나는 곳을 찾는 중…',
  'Stitching…': '잇는 중…',
  Trim: '재단',
  'Cuts away the edges that are clear, or all one color, as Photoshop’s Trim does.':
    '투명하거나 한 색인 가장자리를 잘라 냅니다(포토샵의 재단).',
  'Based on': '기준',
  'Transparent pixels': '투명 픽셀',
  'Top left pixel color': '왼쪽 위 픽셀 색상',
  'Bottom right pixel color': '오른쪽 아래 픽셀 색상',
  'Perspective crop': '원근 자르기',
  'Crops to four corners and makes them a straight rectangle: a sign, a page or a painting shot from the side, as seen face on.':
    '네 모서리로 자르고 곧은 사각형으로 폅니다: 옆에서 찍은 간판·종이·그림을 정면에서 본 것처럼 만듭니다.',
  'Top edge': '위 가장자리',
  'From the top left corner to the top right one.':
    '왼쪽 위 모서리에서 오른쪽 위 모서리까지.',
  'Bottom edge': '아래 가장자리',
  'From the bottom left corner to the bottom right one.':
    '왼쪽 아래 모서리에서 오른쪽 아래 모서리까지.',
  'Free takes the shape the corners have; any ratio written as width:height works, e.g. 210:297 for A4.':
    '자유는 모서리가 이루는 모양 그대로입니다. 너비:높이로 쓴 비율은 무엇이든 됩니다(예: A4는 210:297).',
  'Copied from': '복사해 온 사진',
  'Another open photo these strokes copy from. None: this one.':
    '이 획이 복사해 오는 다른 열린 사진입니다. 없으면 이 사진입니다.',
  'How large that photo is': '그 사진의 크기',
  'Its shorter side, of this photo’s.':
    '이 사진의 짧은 변에 대한 그 사진의 짧은 변입니다.',
  'Where that photo was': '그 사진이 놓인 자리',
  'Plane top': '평면 위',
  'Vanishing Point: the plane’s top edge, left corner to right. Left as the photo’s edges, copies are a plain shift.':
    '소실점: 평면의 위 가장자리, 왼쪽 모서리에서 오른쪽까지. 사진의 가장자리 그대로면 복사는 그냥 옮기기입니다.',
  'Plane bottom': '평면 아래',
  'The plane’s bottom edge, left corner to right.':
    '평면의 아래 가장자리, 왼쪽 모서리에서 오른쪽까지.',
  'Content-aware scale': '내용 인식 비율',
  'Makes the picture narrower, wider, shorter or taller by taking out or doubling its least important parts, so people and things keep their shape while the sky, sea or wall around them gives.':
    '덜 중요한 부분을 빼거나 늘려 사진을 좁히거나 넓히고 낮추거나 높입니다. 사람과 물체는 모양을 지키고 둘레의 하늘·바다·벽이 줄어들거나 늘어납니다.',
  'How much of the change is content-aware; the rest scales everything alike.':
    '바뀌는 크기 중 내용을 보고 바꿀 몫입니다. 나머지는 모두 같게 늘리거나 줄입니다.',
  'Protect skin tones': '피부 톤 보호',
  'Keeps people whole.': '사람을 그대로 지킵니다.',
  'Finding what can give…': '줄이거나 늘릴 곳을 찾는 중…',
  Eyes: '눈',
  'Red eye': '적목 현상',
  'Turns the red a flash leaves in eyes, or the shine in a pet’s, back to dark pupils: in each eye marked, or in the round spots it finds inside the area.':
    '플래시 때문에 붉어진 눈이나 반려동물의 빛나는 눈을 어두운 눈동자로 되돌립니다. 표시한 눈마다, 표시가 없으면 영역 안의 둥근 점을 찾아 고칩니다.',
  'Eyes marked': '표시한 눈',
  'One dab an eye, over the pupil and a little round it: the pupil in it is found.':
    '눈마다 눈동자를 조금 넘게 덮는 점 하나입니다. 그 안의 눈동자를 찾습니다.',
  'Eyes of': '대상',
  'A person (red eye)': '사람(적목 현상)',
  'A pet (eye shine)': '반려동물(빛나는 눈)',
  'Add catchlight': '눈동자 반사광 추가',
  'A small light on the pupil, as eyes have.':
    '눈에 있는 것처럼 눈동자에 작은 빛을 넣습니다.',
  'Drag the frame over the eyes or the face; red clothes or lights outside it stay as they are.':
    '틀을 눈이나 얼굴 위로 끄세요. 틀 밖의 붉은 옷이나 불빛은 그대로입니다.',
  'Pupil size': '눈동자 크기',
  'How far past the red the fix reaches.':
    '붉은 곳 너머로 얼마나 고칠지입니다.',
  'Darken amount': '어둡게 할 양',
  'Puppet warp': '퍼펫 뒤틀기',
  'Perspective warp': '원근 뒤틀기',
  'Changes the perspective of the picture under it: lay planes along what is flat in it, as a building’s walls, then move their corners; each wall turns as if seen from elsewhere.':
    '아래 그림의 원근을 바꿉니다. 건물의 벽처럼 그림에서 평평한 것을 따라 평면을 놓고 모서리를 옮기면, 벽마다 다른 곳에서 본 것처럼 돌아갑니다.',
  Planes: '평면',
  'Each plane’s four corners where they lie on the picture, clockwise from the top left. Planes beside each other share an edge.':
    '평면마다 그림 위의 네 모서리(왼쪽 위부터 시계 방향). 나란한 평면은 가장자리를 함께 씁니다.',
  'Warped corners': '옮긴 모서리',
  'Where each plane’s four corners went, in the same order; a plane left out stays as it is.':
    '평면마다 네 모서리가 옮겨 간 곳(같은 순서). 빠진 평면은 그대로입니다.',
  'Adaptive wide angle': '응용 광각',
  'Undoes a wide or fisheye lens and straightens lines you trace along a horizon, a wall or a building, as if shot with a straight lens.':
    '광각·어안 렌즈의 휨을 되돌리고 지평선·벽·건물을 따라 그은 선을 곧게 폅니다. 곧은 렌즈로 찍은 것처럼 됩니다.',
  Correction: '보정',
  'Fisheye undoes the lens’s round bend by its focal length; Perspective keeps the lens and only straightens the traced lines. Full spherical turns a 360° panorama (2:1) so its traced uprights stand straight and its level lines lie on the horizon.':
    '어안은 초점 거리로 렌즈의 둥근 휨을 되돌리고, 원근은 렌즈는 그대로 두고 그은 선만 곧게 폅니다. 전체 구형은 360° 파노라마(2:1)를 돌려 그은 수직 선은 곧게 서고 수평 선은 지평선에 놓이게 합니다.',
  'Full spherical': '전체 구형',
  'Focal length': '초점 거리',
  'The lens’s focal length, 35 mm equivalent: shorter bends more.':
    '렌즈의 초점 거리(35mm 환산). 짧을수록 더 휩니다.',
  'How big the result is drawn: smaller shows the corners the correction pulled in.':
    '결과를 그리는 크기. 작게 하면 보정이 당겨 온 모서리가 보입니다.',
  'Straight lines': '곧은 선',
  'Lines traced along what should be straight, any way they run: each a stroke of points along it.':
    '곧아야 할 것을 따라 그은 선(방향은 아무렇게나). 선마다 그것을 따라 찍은 점의 획입니다.',
  'Level lines': '수평 선',
  'Lines traced along what should be straight and level, as a horizon.':
    '지평선처럼 곧고 수평이어야 할 것을 따라 그은 선.',
  'Upright lines': '수직 선',
  'Lines traced along what should be straight and upright, as a wall’s edge.':
    '벽의 모서리처럼 곧고 수직이어야 할 것을 따라 그은 선.',
  'Bends the picture under it with pins: move some and the rest of the picture follows, held by the pins that stay, as an arm bends at the elbow.':
    '핀으로 아래 그림을 구부립니다: 몇 개를 옮기면 나머지 그림이 그대로인 핀에 붙잡힌 채 따라옵니다. 팔이 팔꿈치에서 굽듯이.',
  Pins: '핀',
  'Puppet Warp’s pins, in 0–1 of the box: each where it was put and where it is now; a pin with one point holds its place.':
    '퍼펫 뒤틀기의 핀입니다(상자의 0–1). 핀마다 꽂은 곳과 지금 있는 곳이고, 점이 하나인 핀은 제자리를 지킵니다.',
  'Each pin is where it was put and where it is now; a pin with one point holds its place. Two more points turn it, and what is round it that far out: a place beside where it was put, and where that goes.':
    '핀마다 꽂은 곳과 지금 있는 곳입니다. 점이 하나인 핀은 제자리를 지킵니다. 점 둘을 더하면 그만큼 떨어진 둘레까지 함께 돌아갑니다: 꽂은 곳 옆의 자리와 그 자리가 간 곳.',
  Rigid: '고정',
  'Rigid keeps every part’s shape and only turns it. Normal also lets parts grow and shrink. Distort lets them stretch and shear too.':
    '고정은 모든 부분의 모양을 지키고 돌리기만 합니다. 표준은 부분이 커지고 작아질 수도 있습니다. 왜곡은 늘어나고 기울어질 수도 있습니다.',
  'Pin reach': '핀이 미치는 범위',
  'How far each pin pulls: low keeps the bend near the pins, high spreads it.':
    '핀마다 얼마나 멀리 당기는지입니다. 낮으면 핀 가까이만 굽고 높으면 넓게 퍼집니다.',
  'Pattern overlay': '패턴 오버레이',
  'Paints what is on this layer with a repeating pattern.':
    '이 레이어에 있는 것을 반복되는 패턴으로 칠합니다.',
  Pattern: '패턴',
  Checkerboard: '체커보드',
  Stripes: '줄무늬',
  Dots: '물방울',
  Grid: '격자',
  'Diagonal stripes': '사선 줄무늬',
  Crosshatch: '교차 빗금',
  Bricks: '벽돌',
  Triangles: '삼각형',
  'Pattern color': '패턴 색',
  'Pattern background': '패턴 배경',
  'Pattern size': '패턴 크기',
  'How wide one repeat is, as % of the picture’s shorter side.':
    '한 번 반복되는 폭입니다. 그림의 짧은 변에 대한 %입니다.',
  'Pattern angle': '패턴 각도',
  Artwork: '아트워크',
  'Pattern artwork': '패턴 아트워크',
  'Pattern picture': '패턴 그림',
  'The picture the pattern repeats, kept with the photo; one repeat is the pattern size wide.':
    '패턴이 반복하는 그림으로, 사진과 함께 둡니다. 한 번 반복하는 폭이 패턴 크기입니다.',
  'The stepId or layer id of the layer the pattern repeats. Change that layer and every fill made of it changes.':
    '패턴이 반복하는 레이어의 stepId나 레이어 id입니다. 그 레이어를 바꾸면 그것으로 만든 모든 칠이 바뀝니다.',
  'Tile type': '타일 유형',
  'Brick by row': '행 단위 벽돌',
  'Brick by column': '열 단위 벽돌',
  'Hex by column': '열 단위 육각형',
  'Hex by row': '행 단위 육각형',
  '1/2': '1/2',
  '1/3': '1/3',
  '1/4': '1/4',
  '1/5': '1/5',
  'Space across': '가로 간격',
  'Between copies, as % of the artwork’s width; below 0 they overlap.':
    '사본 사이 간격입니다. 아트워크 폭에 대한 %이고, 0보다 작으면 겹칩니다.',
  'Space down': '세로 간격',
  'Between copies, as % of the artwork’s height; below 0 they overlap.':
    '사본 사이 간격입니다. 아트워크 높이에 대한 %이고, 0보다 작으면 겹칩니다.',
  'Pattern opacity': '패턴 불투명도',
  'Pattern blend': '패턴 블렌드',
  'Pattern fill': '패턴 채우기',
  'Covers the image with a repeating pattern, as Photoshop’s Pattern Fill does: a built-in one in two colors, or a picture defined as a pattern; scaled, turned and moved.':
    '포토샵의 패턴 칠처럼 이미지를 반복되는 패턴으로 덮습니다. 두 색의 기본 패턴이나 패턴으로 정한 그림을 크기·각도·위치를 바꿔 씁니다.',
  'The picture’s size in the pattern, as % of its own pixels.':
    '패턴 안 그림의 크기입니다. 그림 자체 픽셀에 대한 %입니다.',
  'Shift across': '가로 이동',
  'Shift down': '세로 이동',
  'Moves the pattern, as % of one repeat.':
    '패턴을 옮깁니다. 한 번 반복되는 크기에 대한 %입니다.',
  'Apply image': '이미지 적용',
  Calibration: '카메라 보정',
  'Assign profile': '프로파일 지정',
  'Photoshop’s Assign Profile: the numbers in the photo’s file stay, and are taken for another RGB space’s: for a file that says no profile, or the wrong one, and looks dull or too strong.':
    '포토샵의 프로파일 지정: 사진 파일의 숫자는 그대로 두고 다른 RGB 색 공간의 숫자로 봅니다. 프로파일이 없거나 잘못 적혀 색이 탁하거나 너무 진한 파일에 씁니다.',
  'The space the file’s numbers were meant in.':
    '파일의 숫자가 원래 뜻한 색 공간입니다.',
  'The file’s own profile': '파일의 프로파일',
  'The one it was opened by: sRGB when it says none.':
    '열 때 쓴 프로파일입니다. 적혀 있지 않으면 sRGB입니다.',
  'Convert to profile': '프로파일로 변환',
  'Photoshop’s Convert to Profile: the picture’s colors as another RGB space’s numbers, for a file tagged with that profile (Export does). Untagged on screen they look off.':
    '포토샵의 프로파일로 변환: 그림의 색을 다른 RGB 공간의 숫자로 바꿉니다. 그 프로파일이 들어간 파일을 위한 것이고(내보내기가 넣음), 프로파일 없이 화면에서 보면 색이 다르게 보입니다.',
  sRGB: 'sRGB',
  'Display P3': 'Display P3',
  'Adobe RGB (1998)': 'Adobe RGB (1998)',
  'ProPhoto RGB': 'ProPhoto RGB',
  Intent: '렌더링 의도',
  Perceptual: '지각적',
  'Relative colorimetric': '상대 색도계',
  'Absolute colorimetric': '절대 색도계',
  'Black point compensation': '검정점 보정',
  Displace: '변위',
  'Photoshop’s Displace: moves each pixel by another photo’s light (a displacement map), or by the picture under it, its red across and its green down; middle gray stays. Bends a picture over folds or a texture.':
    '포토샵의 변위입니다. 다른 사진(변위 맵)이나 그 아래 그림의 밝기만큼 픽셀을 옮깁니다. 빨강은 가로, 초록은 세로로 옮기고 중간 회색은 그대로입니다. 주름이나 질감을 따라 그림을 휘게 합니다.',
  'Map from': '맵 출처',
  'Another open photo, or the picture under this layer: a design takes the folds of the shirt it is on.':
    '열린 다른 사진, 또는 이 레이어 아래 그림입니다. 디자인이 그것이 놓인 셔츠의 주름을 따릅니다.',
  'The picture under it': '그 아래 그림',
  Map: '맵',
  'The open photo whose light moves the pixels.':
    '밝기로 픽셀을 옮길 열린 사진입니다.',
  'Around its average': '평균 기준',
  'Moves by how the map’s light differs from its own average, not from middle gray: its folds move the pixels, not how bright it is.':
    '중간 회색이 아니라 맵 자신의 평균과 다른 만큼 옮깁니다. 얼마나 밝은지가 아니라 주름이 픽셀을 옮깁니다.',
  'Map smoothing': '맵 부드럽게',
  'The map blurred first, so its grain doesn’t jitter the picture.':
    '맵을 먼저 흐려서 그 결이 그림을 떨리게 하지 않습니다.',
  'Horizontal scale': '가로 비율',
  'At 100 %, the map’s brightest moves a pixel 128 pixels.':
    '100 %이면 맵의 가장 밝은 곳이 픽셀을 128픽셀 옮깁니다.',
  'Vertical scale': '세로 비율',
  'Stretch to fit': '늘여서 맞춤',
  Tile: '바둑판식',
  'Wrap around': '둘러싸기',
  'Repeat edge pixels': '가장자리 픽셀 반복',
  Offset: '오프셋',
  'Photoshop’s Offset: moves the whole picture across and down, the part that leaves one side coming in at the other (to check a pattern’s seams), the edge pixels held, or clear.':
    '포토샵의 오프셋입니다. 그림 전체를 가로와 세로로 옮기고, 한쪽으로 나간 부분은 반대쪽에서 들어오게(패턴의 이음매 확인), 가장자리 픽셀을 반복하거나, 비워 둡니다.',
  'As a share of the width; right is more.':
    '폭에 대한 비율입니다. 오른쪽이 +입니다.',
  'As a share of the height; down is more.':
    '높이에 대한 비율입니다. 아래쪽이 +입니다.',
  'Leave clear': '비워 두기',
  Shear: '기울이기 곡선',
  'Photoshop’s Shear: bends the picture across along a smooth curve through its top, middle and bottom.':
    '포토샵의 기울임입니다. 위·가운데·아래를 지나는 매끄러운 곡선을 따라 그림을 가로로 휘게 합니다.',
  'How far this row moves across, as a share of the width; right is more.':
    '이 줄이 가로로 움직이는 거리입니다. 폭에 대한 비율이고 오른쪽이 +입니다.',
  'Custom filter': '사용자 정의 필터',
  'Photoshop’s Custom filter: each pixel the weighted sum of those round it, by a kernel of your own (3 × 3 or 5 × 5), divided by its scale, plus its offset. Sharpen, emboss or detect edges your way.':
    '포토샵의 사용자 정의 필터입니다. 직접 정한 커널(3 × 3이나 5 × 5)로 주변 픽셀의 가중합을 구해 배율로 나누고 더하기 값을 더합니다. 선명하게, 엠보스, 가장자리 찾기를 원하는 대로.',
  Kernel: '커널',
  '9 or 25 numbers, row by row, the middle one the pixel itself. Anything else leaves the picture as it is.':
    '한 줄씩 적은 숫자 9개나 25개이고, 가운데가 그 픽셀입니다. 그 밖에는 그림을 그대로 둡니다.',
  'What the sum is divided by.': '합을 나누는 값입니다.',
  Plus: '더하기',
  'Added after dividing.': '나눈 뒤에 더합니다.',
  'Lightroom’s camera calibration: moves the red, green and blue primaries every color is made of, and tints the shadows. White stays white.':
    '라이트룸의 카메라 보정입니다. 모든 색을 이루는 빨강·초록·파랑 원색을 옮기고 어두운 영역에 색조를 더합니다. 흰색은 그대로입니다.',
  'Shadows tint': '어두운 영역 색조',
  'Green to the left, magenta to the right, most in the darkest parts.':
    '왼쪽은 초록, 오른쪽은 마젠타입니다. 가장 어두운 곳에 가장 강하게 듭니다.',
  'Red primary hue': '빨강 원색 색조',
  'Turns reds toward magenta (left) or orange (right), and every color with red in it.':
    '빨강과 빨강이 섞인 모든 색을 마젠타(왼쪽)나 주황(오른쪽) 쪽으로 돌립니다.',
  'Red primary saturation': '빨강 원색 채도',
  'Makes the red in every color weaker or stronger.':
    '모든 색에 든 빨강을 약하게 하거나 강하게 합니다.',
  'Green primary hue': '초록 원색 색조',
  'Turns greens toward yellow (left) or cyan (right).':
    '초록을 노랑(왼쪽)이나 시안(오른쪽) 쪽으로 돌립니다.',
  'Green primary saturation': '초록 원색 채도',
  'Makes the green in every color weaker or stronger.':
    '모든 색에 든 초록을 약하게 하거나 강하게 합니다.',
  'Blue primary hue': '파랑 원색 색조',
  'Turns blues toward cyan (left) or purple (right).':
    '파랑을 시안(왼쪽)이나 보라(오른쪽) 쪽으로 돌립니다.',
  'Blue primary saturation': '파랑 원색 채도',
  'Makes the blue in every color weaker or stronger.':
    '모든 색에 든 파랑을 약하게 하거나 강하게 합니다.',
  'Blends a channel of this picture, or of another open photo, onto it, as Photoshop’s Apply Image does: the blue channel multiplied in to darken a sky, another photo’s gray as a texture. Its blend mode and opacity say how.':
    '포토샵의 이미지 적용처럼 이 그림이나 열린 다른 사진의 채널을 이 그림에 섞습니다. 파랑 채널을 곱하기로 섞어 하늘을 어둡게 하거나 다른 사진의 회색을 질감으로 씁니다. 섞는 방법은 블렌드 모드와 불투명도가 정합니다.',
  Source: '소스',
  'This picture': '이 그림',
  'Another photo': '다른 사진',
  'The open photo to take the channel from, stretched to this one.':
    '채널을 가져올 열린 사진입니다. 이 사진 크기로 늘립니다.',
  Channel: '채널',
  Transparency: '투명도',
  Transform: '변형',
  'Moves, scales, turns, slants or bends everything on this layer as one picture, as a smart object. The whole picture when untouched.':
    '이 레이어의 모든 것을 고급 개체처럼 한 장의 그림으로 옮기고 크기를 바꾸고 돌리고 기울이고 휩니다. 손대지 않으면 그림 전체입니다.',
  'Smart object area': '고급 개체 영역',
  'The part of this layer that its transform moves into its box, as a smart object’s own canvas. The whole picture when untouched.':
    '변형이 상자로 옮기는 이 레이어의 부분이며, 고급 개체의 캔버스와 같습니다. 손대지 않으면 그림 전체입니다.',
  Repeat: '반복',
  'Repeats what is on its layer, as Illustrator’s Repeat does: copies around a circle, in a grid, or mirrored across a line. The copies follow the artwork as it changes.':
    '일러스트레이터의 반복처럼 이 레이어에 있는 것을 원을 따라, 격자로, 또는 선에 비춰 되풀이합니다. 작품을 바꾸면 사본도 따라 바뀝니다.',
  'Mirror axis': '대칭 축',
  'The line’s angle: 90° is upright, 0° across.':
    '선의 각도입니다. 90°는 세로, 0°는 가로입니다.',
  Copies: '사본 수',
  'How many around the circle, the artwork one of them.':
    '원을 따라 놓을 개수입니다. 원래 작품도 하나로 셉니다.',
  'Gap across': '가로 간격',
  'Gap down': '세로 간격',
  'Room between copies, as % of the picture’s shorter side. Below 0 they overlap.':
    '사본 사이의 간격입니다. 그림의 짧은 변에 대한 %이고, 0보다 작으면 겹칩니다.',
  'Brick offset': '벽돌 어긋남',
  'Moves every other row or column half a step, as bricks.':
    '벽돌처럼 한 줄 걸러 반 칸씩 옮깁니다.',
  'Turn copies': '사본 돌리기',
  'Copies turn as they go round; off, they stay upright.':
    '사본이 원을 따라 돌아갑니다. 끄면 똑바로 섭니다.',
  Original: '원본',
  Instance: '인스턴스',
  'Draws another layer again, as Illustrator’s symbol instances and Photoshop’s linked smart objects do: change the original and every instance changes. Its placement moves, scales, turns or bends the copy.':
    '일러스트레이터의 심볼 인스턴스나 포토샵의 연결된 고급 개체처럼 다른 레이어를 다시 그립니다. 원본을 바꾸면 모든 인스턴스가 바뀝니다. 배치로 사본을 옮기고 크기를 바꾸고 돌리고 휩니다.',
  'The stepId or layer id of the layer it draws again.':
    '다시 그릴 레이어의 stepId나 레이어 id입니다.',
  'Where the copy goes: what is in `source` lands in it.':
    '사본이 놓이는 자리입니다. `source`에 있는 것이 여기에 놓입니다.',
  'Middle of the circle': '원의 가운데',
  'Mirror line': '거울 선',
  'Next copy': '옆 사본',
  'Original’s box': '원본의 상자',
  'Where the original is: what is there lands in the placement. The whole picture: the placement moves the whole picture the original is on.':
    '원본이 있는 자리입니다. 거기 있는 것이 사본의 자리에 놓입니다. 그림 전체이면 원본이 그려진 그림을 통째로 옮깁니다.',
  'Shape of the picture': '그림의 비율',
  'Width over height of the picture its boxes were measured on; 0 when it has no original’s box.':
    '상자를 잰 그림의 가로 ÷ 세로입니다. 원본의 상자가 없으면 0입니다.',
  Overrides: '재정의',
  'What this instance draws differently (Illustrator’s dynamic symbols): a part of the original (its stepId) and the values it takes here, its fill, stroke, opacity and look; the rest follows the original.':
    '이 인스턴스만 다르게 그리는 것입니다(일러스트레이터의 동적 심볼). 원본의 부분(stepId)과 여기서 쓸 칠, 획, 불투명도, 모양새 값이고, 나머지는 원본을 따릅니다.',
  '9-slice scaling': '9분할 비율 조정',
  'Scaled, the corners keep their size, the edges stretch one way and the middle both: frames, buttons and rounded boxes keep their look.':
    '크기를 바꿔도 모서리는 그대로, 가장자리는 한 방향으로, 가운데는 두 방향으로 늘어납니다. 테두리, 버튼, 둥근 상자의 모양이 그대로 남습니다.',
  '9-slice guides': '9분할 안내선',
  'The middle cell, 0–1 of the part of the original with something on it: the corners are what lies outside it.':
    '가운데 칸입니다. 원본에서 무언가 그려진 부분에 대한 0–1 값이고, 그 바깥이 모서리입니다.',
  // layers/symbols: Illustrator's symbol sets
  'Symbol set': '심볼 세트',
  'Copies of another layer (the symbol), each placed, sized, turned, faded and tinted on its own, as Illustrator’s symbol sets: change the symbol and every copy changes.':
    '일러스트레이터의 심볼 세트처럼 다른 레이어(심볼)의 사본을 저마다 놓고, 크기를 바꾸고, 돌리고, 흐리게 하고, 물들입니다. 심볼을 바꾸면 모든 사본이 바뀝니다.',
  Draws: '그리는 것',
  Symbol: '심볼',
  'The stepId or layer id of the layer it copies, usually a hidden one.':
    '복사할 레이어의 stepId나 레이어 id입니다. 보통 숨긴 레이어입니다.',
  'Each copy: its middle (x, y: 0–1 of the box), size (% of the box’s shorter side), rotation (degrees), opacity (0–100), and a tint with its amount.':
    '사본마다 가운데(x, y: 상자의 0–1), 크기(상자 짧은 변의 %), 회전(도), 불투명도(0–100), 물들일 색과 그 양입니다.',
  'The set’s box: the whole picture by default. Moving or scaling it moves and scales every copy.':
    '세트의 상자입니다. 기본은 그림 전체이고, 옮기거나 크기를 바꾸면 모든 사본이 함께 바뀝니다.',
  Appearance: '모양',
  'More fills and outlines on it, each with its own paint, opacity and blend mode, over its own or behind them; the top one is drawn last. Widths and moves are % of the photo’s shorter side.':
    '칠과 윤곽선을 더 얹습니다. 저마다 색, 불투명도, 블렌드 모드가 있고 원래 것 위나 뒤에 놓입니다. 목록의 맨 위가 마지막에 그려집니다. 두께와 이동은 사진 짧은 변의 %입니다.',
  'More fills and outlines on the letters, each with its own paint, opacity and blend mode, over its own or behind them; the top one is drawn last. Widths and moves are % of the font size.':
    '글자에 칠과 윤곽선을 더 얹습니다. 저마다 색, 불투명도, 블렌드 모드가 있고 원래 것 위나 뒤에 놓입니다. 목록의 맨 위가 마지막에 그려집니다. 두께와 이동은 글자 크기의 %입니다.',
  // layers/live-effects.ts: Illustrator's live effects and Envelope Distort
  'Live effects on the outline, in order: offset, roughen, zig zag, pucker and bloat, twist, tweak, free distort, round corners, scribble, convert to shape, transform with copies. Lengths are % of the photo’s shorter side.':
    '윤곽에 차례로 거는 라이브 효과입니다. 패스 이동, 거칠게 하기, 지그재그, 오목과 볼록, 비틀기, 흔들기, 자유 왜곡, 둥근 모서리, 낙서, 모양으로 변환, 복사본이 있는 변형이 있습니다. 길이는 사진 짧은 변의 %입니다.',
  'Bends it as a whole, as Illustrator’s Envelope Distort does, with a style or a mesh. It stays vector artwork you can edit.':
    '일러스트레이터의 둘러싸기 왜곡처럼 스타일이나 메시로 전체를 휩니다. 그대로 고칠 수 있는 벡터로 남습니다.',
  Mesh: '메시',
  'Envelope mesh': '둘러싸기 메시',
  'Its points, in 0–1 of the box: move them to bend what is in it. In perspective, its four corners.':
    '상자에 대한 0–1 좌표의 점입니다. 점을 옮기면 안의 것이 휩니다. 원근에서는 네 모서리를 씁니다.',
  'Top object': '맨 위 개체',
  'Envelope shape': '둘러싸기 모양',
  'The outline it is bent into (Make with Top Object), in 0–1 of the envelope’s box.':
    '휘어 들어갈 윤곽(맨 위 개체로 만들기)이며, 둘러싸기 상자에 대한 0–1 좌표입니다.',
  'Place in the envelope': '둘러싸기 안의 자리',
  'Where its box’s corners sit in the envelope’s box, when several bend in one envelope.':
    '여럿이 한 둘러싸기로 휠 때 이 상자의 모서리가 둘러싸기 상자의 어디에 있는지입니다.',
  'Distort appearance': '모양까지 왜곡',
  'The envelope bends the outline’s stroke too, its width with it, as Illustrator’s Distort Appearance.':
    '둘러싸기가 윤곽의 획까지 휘어 획 굵기도 함께 바뀝니다. 일러스트레이터의 모양 왜곡과 같습니다.',
  'Justify, last line left': '양쪽 정렬, 마지막 줄 왼쪽',
  'Justify, last line centered': '양쪽 정렬, 마지막 줄 가운데',
  'Justify, last line right': '양쪽 정렬, 마지막 줄 오른쪽',
  'Justify all lines': '모든 줄 양쪽 정렬',
  'Styled ranges': '부분 스타일',
  'Settings on parts of the text: a font, size, color, underline and more on some letters; align, indents and space on some paragraphs.':
    '텍스트 일부에 거는 설정입니다. 일부 글자에는 글꼴, 크기, 색, 밑줄 등을, 일부 단락에는 정렬, 들여쓰기, 공백을 정합니다.',
  // layers/gradient-mesh: Illustrator's gradient mesh
  'Gradient mesh': '그라데이션 메시',
  'Colors that flow smoothly between the points of a mesh. Move a point or change its color, and the colors around it follow.':
    '메시의 점 사이로 색이 부드럽게 이어집니다. 점을 옮기거나 색을 바꾸면 둘레의 색이 따라갑니다.',
  // layers/live-paint: Illustrator's Live Paint
  'Live paint': '라이브 페인트',
  'Paths that divide into faces and edges wherever they cross, each painted on its own: a face filled with a color, an edge stroked or hidden. Moving the paths keeps each face’s color.':
    '패스가 만나는 곳마다 면과 가장자리로 나뉘고, 하나씩 따로 칠합니다. 면은 색으로 채우고 가장자리는 선을 긋거나 숨깁니다. 패스를 옮겨도 면의 색은 그대로입니다.',
  Paths: '패스',
  'The lines that divide it into faces and edges.':
    '면과 가장자리로 나누는 선입니다.',
  'Face colors': '면 색',
  'Each fills the face its point is in: with its color, or a gradient or a pattern (`fill`: a shape’s fill values, across the face’s own box; its color is then the first).':
    '점이 있는 면을 채웁니다: 그 색으로, 또는 그라디언트나 무늬로(`fill`: 도형의 칠 값, 면의 상자에 맞춤. 이때 색은 첫 색입니다).',
  'Edge strokes': '가장자리 선',
  'Each strokes the edge nearest its point, or hides it with a width of 0.':
    '점에서 가장 가까운 가장자리에 선을 긋고, 굵기가 0이면 숨깁니다.',
  'Width of the edges not stroked on their own, as a share of the photo’s shorter side. 0 hides them.':
    '따로 선을 정하지 않은 가장자리의 굵기이며, 사진 짧은 변에 대한 비율입니다. 0이면 숨깁니다.',
  'Edge color': '가장자리 색',
  'Close gaps': '간격 닫기',
  'Ends of paths this close to another path still close a face off: small 0.5, medium 1, large 2, as a share of the photo’s shorter side.':
    '패스 끝이 다른 패스에 이만큼 가까우면 면이 닫힌 것으로 봅니다. 사진 짧은 변에 대한 비율이며 작게 0.5, 보통 1, 크게 2입니다.',
  // layers/brushes.ts: Illustrator's brushes on an outline
  'Draws the outline with a brush, as Illustrator’s brushes do: an oval nib, copies of a layer scattered along it, a layer bent along it, a layer’s tiles repeated along it, or bristles. The outline’s width is the brush’s size.':
    '일러스트레이터의 브러시처럼 윤곽선을 브러시로 그립니다. 타원 펜촉, 선을 따라 흩뿌린 레이어 사본, 선을 따라 휜 레이어, 선을 따라 되풀이한 레이어 타일, 또는 강모로 그립니다. 윤곽선 굵기가 브러시 크기입니다.',
  Calligraphic: '캘리그래피',
  Scatter: '산포',
  Art: '아트',
  Bristle: '강모',
  'Brush angle': '브러시 각도',
  'The nib’s angle, counterclockwise from across.':
    '펜촉의 각도이며, 가로에서 시계 반대 방향으로 잽니다.',
  'The nib’s short side as a share of its long side.':
    '펜촉의 짧은 쪽이 긴 쪽에 대해 갖는 비율입니다.',
  'Angle variation': '각도 변화',
  'How far it strays either way along the line, at random (the seed picks how).':
    '선을 따라 양쪽으로 무작위로 벗어나는 정도입니다. 어떻게 벗어날지는 시드가 정합니다.',
  'Roundness variation': '둥글기 변화',
  'Size variation': '크기 변화',
  'Angle varies by': '각도 변화 기준',
  'Roundness varies by': '둥글기 변화 기준',
  'Size varies by': '크기 변화 기준',
  'At random, or as the pen said when the line was drawn: lightly or hard, upright or lying, which way it leaned, its barrel turned.':
    '무작위로, 또는 선을 그릴 때의 펜대로 바뀝니다. 누른 세기, 기울기, 기운 방향, 펜대의 회전입니다.',
  Pressure: '압력',
  Tilt: '기울기',
  Bearing: '방향',
  'What the pen said as the line was drawn: pressure, tilt, bearing and rotation along it.':
    '선을 그릴 때 펜이 남긴 것입니다. 선을 따라 압력, 기울기, 방향, 회전이 있습니다.',
  'Brush artwork': '브러시 아트워크',
  'The stepId or layer id of the layer the brush draws (a pattern’s side tile). Change that layer and every outline brushed with it changes.':
    '브러시가 그릴 레이어의 stepId나 레이어 id입니다(패턴은 측면 타일). 그 레이어를 바꾸면 이 브러시로 그린 모든 윤곽선이 바뀝니다.',
  'Artwork size': '아트워크 크기',
  'How tall the artwork lands, as a share of the outline’s width.':
    '아트워크가 놓이는 높이이며, 윤곽선 굵기에 대한 비율입니다.',
  'From one copy to the next, as a share of their size.':
    '사본 사이의 거리이며, 사본 크기에 대한 비율입니다.',
  'Spacing variation': '간격 변화',
  'How far off the line the copies go, across it, as a share of their size.':
    '사본이 선에서 가로로 벗어나는 거리이며, 사본 크기에 대한 비율입니다.',
  'Scatter variation': '산포 변화',
  Rotation: '회전',
  'Each copy’s turn, counterclockwise.':
    '사본 하나하나의 회전이며, 시계 반대 방향입니다.',
  'Rotation variation': '회전 변화',
  'Rotation relative to': '회전 기준',
  Page: '페이지',
  'Artwork length': '아트워크 길이',
  'Keep proportions': '비율 유지',
  'Stretch between guides': '안내선 사이 늘이기',
  'Start guide': '시작 안내선',
  'End guide': '끝 안내선',
  'Between the guides the artwork stretches; before the start guide and after the end guide it keeps its shape. As a share of its width.':
    '안내선 사이는 늘어나고, 시작 안내선 앞과 끝 안내선 뒤는 모양을 지킵니다. 아트워크 폭에 대한 비율입니다.',
  'Tile fit': '타일 맞춤',
  'Add space to fit': '간격을 더해 맞춤',
  'Tile spacing': '타일 간격',
  'Room between side tiles, as a share of a tile’s length.':
    '측면 타일 사이의 간격이며, 타일 길이에 대한 비율입니다.',
  'The stepId or layer id of a layer drawn as this tile; empty for none.':
    '이 타일로 그릴 레이어의 stepId나 레이어 id입니다. 비우면 없습니다.',
  'The stepId or layer id of a layer drawn as this tile, or one made of the side tile: auto-centered, auto-between, auto-sliced, auto-overlap; empty for none.':
    '이 타일로 그릴 레이어의 stepId나 레이어 id, 또는 측면 타일로 만드는 auto-centered, auto-between, auto-sliced, auto-overlap입니다. 비우면 없습니다.',
  'Outer corner tile': '바깥쪽 모퉁이 타일',
  'Inner corner tile': '안쪽 모퉁이 타일',
  'Start tile': '시작 타일',
  'End tile': '끝 타일',
  'Flip along': '길이 방향 반전',
  'Flip across': '폭 방향 반전',
  'Corners and folds': '모퉁이와 접힘',
  'Eases the artwork around corners and tight bends, so it does not fold over itself.':
    '모퉁이와 급한 굽이에서 아트워크를 부드럽게 돌려 스스로 겹쳐 접히지 않게 합니다.',
  'Leave as they are': '그대로 두기',
  'Adjust to prevent overlaps': '겹치지 않게 조정',
  Colorization: '색상화',
  'Recolors the artwork from the outline’s color: Tints makes black the outline’s color, Tints and shades keeps black and white, Hue shift turns every hue as far as the artwork’s main color turns to it.':
    '윤곽선 색으로 아트워크를 다시 칠합니다. 색조는 검정을 윤곽선 색으로 바꾸고, 색조 및 음영은 검정과 흰색을 지키며, 색상 이동은 아트워크의 주요 색이 윤곽선 색으로 도는 만큼 모든 색상을 돌립니다.',
  Tints: '색조',
  'Tints and shades': '색조 및 음영',
  'Hue shift': '색상 이동',
  'Bristle shape': '강모 모양',
  'Round point': '둥근 점',
  'Flat point': '평평한 점',
  'Round blunt': '둥근 뭉툭함',
  'Flat blunt': '평평한 뭉툭함',
  'Round curve': '둥근 곡선',
  'Flat curve': '평평한 곡선',
  'Round angle': '둥근 각도',
  'Flat angle': '평평한 각도',
  'Flat fan': '평평한 부채꼴',
  'Bristle length': '강모 길이',
  'Bristle density': '강모 밀도',
  'Bristle thickness': '강모 두께',
  'Paint opacity': '물감 불투명도',
  Stiffness: '강도',
  'Soft bristles wobble and splay; stiff ones keep to the line.':
    '부드러운 강모는 흔들리고 벌어지며, 뻣뻣한 강모는 선을 따라갑니다.',
  'Another number draws other random variations.':
    '다른 숫자를 넣으면 다른 무작위 변화가 그려집니다.',
  // 3D and Materials.
  '3D': '3D',
  'Makes it a 3D object, as Illustrator’s 3D and Materials: a plane turned in space, extruded to a depth, revolved around its left edge, or inflated like a pillow, lit by one light.':
    '일러스트레이터의 3D 및 재질처럼 3D 물체로 만듭니다: 공간에서 돌린 평면, 깊이만큼 돌출, 왼쪽 가장자리를 축으로 회전체, 또는 베개처럼 부풀림. 빛 하나가 비춥니다.',
  Plane: '평면',
  Revolve: '회전체',
  'How round it puffs: 0 rises straight from its edge, 100 is round.':
    '얼마나 둥글게 부풀지 정합니다. 0은 가장자리에서 곧게 오르고 100은 둥급니다.',
  'Inflate both sides': '양쪽 부풀리기',
  'How far its back turns from its front, the sides twisting between.':
    '뒤가 앞에서 얼마나 돌아가는지 정합니다. 옆면이 그 사이에서 비틀립니다.',
  Taper: '가늘게',
  Bevel: '경사',
  'Cuts its front edge in, as Illustrator’s Bevel: straight, round, hollow or in a step.':
    '일러스트레이터의 경사처럼 앞 가장자리를 깎습니다. 곧게, 둥글게, 오목하게, 계단으로 깎을 수 있습니다.',
  Classic: '클래식',
  Cove: '오목',
  Step: '계단',
  'Bevel width': '경사 너비',
  'Bevel height': '경사 높이',
  'Bevel both sides': '양쪽 경사',
  'Cuts its back edge in too.': '뒤 가장자리도 깎습니다.',
  'Mapped artwork': '입힌 아트워크',
  'The stepId or layer id of the layer laid on its front (a revolve: round its side, as a label), as Illustrator’s Map Art; change that layer and the front follows.':
    '일러스트레이터의 아트 매핑처럼 앞면(회전체는 라벨처럼 옆면 둘레)에 입힐 레이어의 stepId나 레이어 id입니다. 그 레이어를 고치면 앞면도 따라 바뀝니다.',
  'Its size, as a share of what fits on the front (a revolve: on its side, unrolled).':
    '앞면(회전체는 펼친 옆면)에 맞는 크기에 대한 비율입니다.',
  'Artwork across': '아트워크 가로 위치',
  'Artwork down': '아트워크 세로 위치',
  'Its back’s size, as a share of its front: the sides narrow to it.':
    '앞에 대한 뒤의 크기입니다. 옆면이 그만큼 좁아집니다.',
  'Puffs its back too; off, its back is flat.':
    '뒤도 부풀립니다. 끄면 뒤는 평평합니다.',
  Cap: '마개',
  'Closes its front and back; off, it is hollow.':
    '앞과 뒤를 막습니다. 끄면 속이 빕니다.',
  'Artwork on a side': '옆면에 입힌 아트워크',
  'The stepId or layer id of the layer laid on one side of an extrusion (the side of a box), upright as it is seen from there; change that layer and the side follows.':
    '돌출의 한 면(상자의 옆면)에 입힐 레이어의 stepId나 레이어 id입니다. 그쪽에서 볼 때 바로 서게 놓이고, 그 레이어를 고치면 따라 바뀝니다.',
  'Which side': '붙일 면',
  'Counted clockwise from the one on the right: a side goes from corner to corner.':
    '오른쪽 면부터 시계 방향으로 셉니다. 한 면은 모퉁이에서 모퉁이까지입니다.',
  'Side artwork size': '옆면 아트워크 크기',
  'Its size, as a share of what fits on the side.':
    '그 면에 꼭 맞는 크기에 대한 비율입니다.',
  'Revolve angle': '회전 각도',
  'Axis offset': '축 오프셋',
  'How far right of its left edge it revolves around.':
    '왼쪽 가장자리에서 오른쪽으로 얼마나 떨어진 곳을 축으로 돌지 정합니다.',
  'Rotate X': 'X 회전',
  'Rotate Y': 'Y 회전',
  'Rotate Z': 'Z 회전',
  'Light direction': '빛 방향',
  'Light height': '빛 높이',
  'Light intensity': '빛 세기',
  'Ambient light': '주변광',
  Highlight: '하이라이트',
  'Shading color': '음영 색',
  // Dimension (Illustrator's Dimension tool)
  Dimension: '치수',
  'Measures and labels, as Illustrator’s Dimension tool does: a length between two points (aligned, across or down, with extension lines), the angle between two edges, or a circle’s radius or diameter, written in the units and scale you choose.':
    '일러스트레이터의 치수 도구처럼 재고 적습니다: 두 점 사이의 길이(정렬·가로·세로, 보조선과 함께), 두 변 사이의 각도, 원의 반지름이나 지름을 고른 단위와 축척으로 씁니다.',
  'Dimension type': '치수 종류',
  Angular: '각도',
  Measure: '재기',
  Aligned: '정렬',
  Across: '가로',
  Down: '세로',
  Diameter: '지름',
  'Measured line': '잰 선',
  'Linear: the two points measured. Angular: one edge. Radial: the circle’s middle, then a point on it.':
    '선형: 잴 두 점. 각도: 한 변. 방사형: 원의 가운데, 그다음 원 위의 한 점.',
  'Second edge': '다른 변',
  'The other edge of the angle; the arc is round where the two edges meet.':
    '각의 다른 변입니다. 호는 두 변이 만나는 곳을 둘러 그려집니다.',
  'Linear: how far the dimension line is from what it measures (below 0, the other side). Angular: the arc’s radius. A share of the shorter side.':
    '선형: 치수선이 잰 것에서 떨어진 거리(0보다 작으면 반대쪽). 각도: 호의 반지름. 짧은 변에 대한 비율입니다.',
  Units: '단위',
  'Pixels (px)': '픽셀(px)',
  'Points (pt)': '포인트(pt)',
  'Picas (pc)': '파이카(pc)',
  'Inches (in)': '인치(in)',
  'Centimeters (cm)': '센티미터(cm)',
  'Millimeters (mm)': '밀리미터(mm)',
  'Feet (ft)': '피트(ft)',
  'A line round all of it, so it reads on any photo.':
    '전체를 두르는 선입니다. 어떤 사진 위에서도 읽힙니다.',
  'Meters (m)': '미터(m)',
  Resolution: '해상도',
  'Pixels an inch, to write inches, centimeters and points.':
    '인치당 픽셀 수입니다. 인치·센티미터·포인트로 쓸 때 씁니다.',
  'Real units for each unit drawn: a plan at 1:100 is 100.':
    '그린 단위 하나가 실제로 몇 단위인지입니다. 1:100 도면이면 100입니다.',
  Decimals: '소수 자릿수',
  'Show units': '단위 표시',
  'Line color': '선 색',
  'Line weight': '선 굵기',
  'A share of the shorter side.': '짧은 변에 대한 비율입니다.',
  Tick: '사선',
  'End size': '끝 크기',
  'Extension lines': '보조선',
  'Lines from the points measured out to the dimension line.':
    '잰 점에서 치수선까지 이어지는 선입니다.',
  'Text position': '글자 위치',
  Above: '위',
  Below: '아래',

  // the languages words are checked in
  'English: Canada': '영어: 캐나다',
  'English: Australia': '영어: 호주',
  Bulgarian: '불가리아어',
  Catalan: '카탈루냐어',
  Croatian: '크로아티아어',
  Czech: '체코어',
  Danish: '덴마크어',
  Dutch: '네덜란드어',
  Estonian: '에스토니아어',
  Hungarian: '헝가리어',
  Latvian: '라트비아어',
  Lithuanian: '리투아니아어',
  Norwegian: '노르웨이어',
  Polish: '폴란드어',
  'Portuguese: Brazil': '포르투갈어: 브라질',
  'Portuguese: Portugal': '포르투갈어: 포르투갈',
  Romanian: '루마니아어',
  Russian: '러시아어',
  Slovak: '슬로바키아어',
  Slovenian: '슬로베니아어',
  Swedish: '스웨덴어',
  Turkish: '터키어',
  Ukrainian: '우크라이나어',
  'On something in the photo': '사진 속 물건 위',
  'The face its art lies on, and where on it. The Mockup tool sets it.':
    '그림이 얹힌 면과 그 위의 자리입니다. 목업 도구가 정합니다.',
  // Match color by a layer, and by its light.
  'Reference layer': '기준 레이어',
  'A layer of this photo (its id) whose colors it takes instead, where it shows: the new sky.':
    '사진 대신 색을 가져올 이 사진의 레이어(id)입니다. 새 하늘이 그렇습니다.',
  'Measured layer': '재는 레이어',
  'A layer of this photo (its id): only the colors where it shows count for this photo, as the old sky under the sky’s mask.':
    '이 사진의 레이어(id)입니다. 이 사진의 색은 그것이 보이는 곳만 잽니다. 하늘 마스크 아래의 옛 하늘이 그렇습니다.',
  Way: '방식',
  'Its colors gives the photo the reference’s average and spread of them. Its light lights the photo by how much lighter, and of what color, the reference is than what is measured: a scene as it would be under another sky.':
    '색은 기준의 평균과 퍼짐을 사진에 줍니다. 빛은 기준이 잰 곳보다 얼마나 밝고 어떤 색인지로 사진을 비춥니다. 다른 하늘 아래에 있는 것처럼 됩니다.',
  'Its colors': '색',
  'Its light': '빛',
  'Its colors gives it the average and spread of the background’s. Its light lights it as the place does: what is dark or red stays dark or red.':
    '색은 배경의 평균 색과 퍼진 정도를 줍니다. 빛은 그 자리의 빛으로 비춥니다. 어둡거나 붉은 것은 그대로 어둡고 붉습니다.',
  'Things by name': '이름으로 물건 찾기',
  'Select things by what they are called': '이름으로 물건을 골라 선택',
  'Hair and fur': '머리카락과 털',
  'Find the hair along a selection’s edge': '선택 가장자리의 머리카락 찾기',
  'Loading the model that knows names…': '이름을 아는 모델 불러오는 중…',
  'Couldn’t load the model that knows names. Check your connection and try again.':
    '이름을 아는 모델을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'This model of names is not supported.': '지원하지 않는 이름 모델입니다.',
  'Stay inside what is under it': '아래 것 안에만',
  'On another layer: painted only where what is under it there draws, edges and all, as Photoshop’s clipped layers are on their base.':
    '다른 레이어 안에 있을 때, 그 안에서 아래에 그려진 곳에만 칠합니다. 포토샵의 클리핑 묶음처럼 가장자리까지 그대로 지킵니다.',
  Rubbing: '문지르기',
  'Rubbed by a brush: smudge drags what is under it along like wet paint, blur softens, sharpen brings out detail without a halo. Each stroke works on what those before it left.':
    '붓으로 문지릅니다. 밀기는 밑의 색을 젖은 물감처럼 끌고, 흐림은 부드럽게, 선명은 테 없이 또렷하게 합니다. 획마다 앞의 획이 남긴 것 위에 일합니다.',
  'Where to rub, each stroke its own way (rub) and strength.':
    '문지를 곳입니다. 획마다 하는 일(rub)과 세기를 지닙니다.',
  'Few colors': '적은 색',
  'Draws the picture in few colors, as Photoshop’s Indexed Color and Bitmap modes do: a table chosen from the picture or your own, or two colors by how light it is, the shades between mixed of them. What shows is what a PNG-8 or a GIF holds.':
    '포토샵의 인덱스 색상과 비트맵 모드처럼 그림을 적은 색으로 그립니다. 그림에서 고른 색 표나 내 색을 쓰거나, 밝기에 따라 두 색으로 나누고, 사이의 색은 섞어서 냅니다. 보이는 그대로 PNG-8과 GIF에 담깁니다.',
  'A table of them': '색 표',
  Two: '두 색',
  'Chosen from': '고르는 곳',
  'The picture': '그림',
  'My colors': '내 색',
  'How many colors': '색의 수',
  'Color table': '색 표',
  'Colors kept in the table, each maybe drawn as another; with My colors, all there are.':
    '색 표에 늘 남는 색이고, 저마다 다른 색으로 그릴 수도 있습니다. 내 색에서는 이것이 전부입니다.',
  'How light it has to be to be paper: higher is more ink.':
    '종이가 되려면 얼마나 밝아야 하는지입니다. 높일수록 잉크가 늘어납니다.',
  'Shades between': '사이의 색',
  'How what the colors lack is mixed of them.':
    '색 표에 없는 색을 어떻게 섞어 내는지입니다.',
  Woven: '무늬',
  'How much of a shade is mixed: less leaves flatter colors.':
    '사이의 색을 얼마나 섞는지입니다. 줄이면 색이 평평해집니다.',
  'Between colors': '사이 섞기',
  'Even to the eye keeps the middle of far colors clear, not muddy: blue to yellow goes through green, not gray. Eased leaves and reaches each color softly, as Photoshop’s Classic (even to the eye: its Perceptual, by light: its Linear); Smooth is one line through them all.':
    '눈에 고르게는 먼 두 색의 가운데가 탁해지지 않습니다. 파랑에서 노랑으로 갈 때 회색이 아니라 초록을 지납니다. 천천히는 색마다 천천히 떠나고 천천히 닿습니다(포토샵의 클래식, 눈에 고르게는 지각적, 빛으로는 선형). 부드럽게는 모든 색을 한 줄로 잇습니다.',
  'Even to the eye': '눈에 고르게',
  Eased: '천천히',
  'Eased, even to the eye': '천천히, 눈에 고르게',
  'By light': '빛으로',
  'Eased, by light': '천천히, 빛으로',
  'Gradient is a circle': '그라데이션을 원으로',
  'A circle in any box; off, it is stretched to the box as an ellipse.':
    '상자가 어떤 모양이든 원으로 둡니다. 끄면 상자에 맞춰 타원이 됩니다.',
  'Plain mix': '그대로',
  'Drawn in': '그리는 색',
  'What photos show': '사진에 담긴 것',
  'Find photos by saying what is in them': '사진에 담긴 것을 말해서 찾기',
  'Fonts mixed in': '섞은 글꼴',
  'Other fonts for some kinds of letters beside the font’s Korean: latin, digits, marks, wide (full-width marks), hanja, kana, each a font with its weight, size %, rise % and width %: latin "g:Inter" size 105 rise -2; digits "g:Roboto". Numbers not said are as the Latin, marks as the letter they belong to.':
    '글꼴의 한글 곁에 다른 글꼴로 둘 글자: latin(영문), digits(숫자), marks(문장 부호), wide(전각 부호), hanja(한자), kana(가나). 저마다 글꼴과 weight, size %, rise %, width %: latin "g:Inter" size 105 rise -2; digits "g:Roboto". 정하지 않은 숫자는 영문을, 부호는 곁의 글자를 따릅니다.',
  'latin "g:Inter" size 105': 'latin "g:Inter" size 105',
  'Paragraph direction': '문단 방향',
  'Which side its lines start from: by the first letters, or the left, or the right, as Arabic and Hebrew do.':
    '줄이 시작하는 쪽: 첫 글자를 따르거나, 왼쪽, 또는 아랍어와 히브리어처럼 오른쪽.',
  'By its letters': '글자를 따라',
  'Justified Arabic is drawn longer where its letters join, rather than with wider spaces.':
    '양쪽 맞춤한 아랍어를 띄어쓰기를 넓히지 않고 글자가 이어진 곳을 늘여 맞춥니다.',
  'Piece of a pie': '부채꼴',
  'Picture in its columns': '막대를 채우는 그림',
  'The stepId or layer id of the layer each column is made of, usually a hidden one; one for each series, apart by ";", or one for all. Change that layer and the graph changes.':
    '막대마다 쓰는 레이어의 id입니다. 계열마다 하나씩 ";"로 나누거나, 모두에 하나를 씁니다. 그 레이어를 고치면 그래프도 바뀝니다.',
  'How it fills a column': '채우는 방식',
  Stretched: '늘이기',
  Grown: '함께 키우기',
  'Stretched at one place': '한 곳만 늘이기',
  'Each stands for': '하나가 나타내는 값',
  'How much one of a stack counts; 0 makes each as wide as its column.':
    '쌓은 그림 하나가 얼마인지입니다. 0이면 막대의 너비에 맞춥니다.',
  'Stretched at': '늘이는 자리',
  'How far up the picture it is stretched; the rest keeps its shape.':
    '그림의 어느 높이를 늘일지입니다. 나머지는 모양을 지킵니다.',
  'In each series’ color': '계열의 색으로',
  Tree: '나무',
  'Grows a tree from a number, as Photoshop’s Render › Tree does, in outlines that stay sharp at any size: an oak, a maple, a birch, a poplar, a cherry in blossom, a willow, a pine, a spruce, a palm, bamboo, a shrub or a bare tree. It stands on the foot of its box.':
    '번호로 나무를 키웁니다. 참나무, 단풍나무, 자작나무, 미루나무, 벚나무, 버드나무, 소나무, 가문비나무, 야자나무, 대나무, 관목, 겨울나무가 있고, 어느 크기에서나 또렷합니다. 상자의 바닥에 섭니다.',
  Oak: '참나무',
  Maple: '단풍나무',
  Birch: '자작나무',
  Poplar: '미루나무',
  'Cherry blossom': '벚나무',
  Willow: '버드나무',
  Pine: '소나무',
  Spruce: '가문비나무',
  Palm: '야자나무',
  Bamboo: '대나무',
  Shrub: '관목',
  'Bare tree': '겨울나무',
  'Another number grows another tree of the kind.':
    '번호를 바꾸면 같은 종류의 다른 나무가 자랍니다.',
  'Leaf size': '잎 크기',
  Branches: '가지',
  'How far its branches reach.': '가지가 뻗는 폭입니다.',
  'How thick its trunk and branches are.': '줄기와 가지의 굵기입니다.',
  'Light from': '빛의 방향',
  'Where the light comes from, counterclockwise from the right.':
    '빛이 오는 쪽입니다. 오른쪽에서 반시계 방향으로 셉니다.',
  'Its own': '기본색',
  Bark: '줄기',
  'Leaves in the shade': '그늘의 잎',
  'Leaves in the light': '빛받은 잎',
  'The box it grows in: it stands on its foot, as tall as fits.':
    '나무가 자라는 상자입니다. 바닥에 서고, 들어가는 만큼 큽니다.',
  'Picture frame': '액자',
  'Draws a frame over the edges of the picture, as Photoshop’s Render › Picture Frame does, in outlines that stay sharp at any size: mouldings of wood, gold or black lacquer, a mat, lines, art deco, a vine, a garland, flowers, dots, waves, scrolls or a postage stamp. Its corners always meet.':
    '사진의 가장자리에 액자를 그립니다. 나무, 금박, 검정과 금, 매트, 선, 아르데코, 덩굴, 잎 띠, 꽃, 점, 물결, 소용돌이, 우표가 있고, 어느 크기에서나 또렷하며 모서리가 늘 맞습니다.',
  Wood: '나무',
  Gilded: '금박',
  'Black and gold': '검정과 금',
  Mat: '매트',
  'Art deco': '아르데코',
  Vine: '덩굴',
  Garland: '잎 띠',
  Flowers: '꽃',
  Scrolls: '소용돌이',
  'Postage stamp': '우표',
  'A share of the shorter side of the picture.':
    '사진의 짧은 변에 대한 비율입니다.',
  'How far in from the edge it begins.':
    '가장자리에서 얼마나 안쪽에서 시작할지입니다.',
  'Ornament size': '장식 크기',
  'Second color': '둘째 색',
  'Another number draws its leaves and its grain another way.':
    '번호를 바꾸면 잎과 나뭇결이 달라집니다.',
  'What it goes round: the whole picture by default.':
    '액자를 두를 곳입니다. 처음에는 사진 전체입니다.',
  Flame: '불꽃',
  'Draws fire along a line, as Photoshop’s Render › Flame does: one flame whose body goes along it, many that rise from it (a burning edge, a word, a ring), or a candle’s. The line’s points are dragged on the picture.':
    '선을 따라 불을 그립니다. 선을 따라 타는 불꽃 하나, 선에서 솟는 여러 불꽃(타는 가장자리, 글자, 고리), 촛불이 있습니다. 선의 점은 사진 위에서 끕니다.',
  'Flame line': '불꽃의 선',
  'Rising from the line': '선에서 솟기',
  Candle: '촛불',
  'The line it burns along, from its foot to its tip, or that it rises from: 0–1 of the picture.':
    '불이 밑에서 끝까지 타는 선, 또는 솟아오르는 선입니다. 사진의 0–1입니다.',
  'How wide a flame is, a share of the shorter side.':
    '불꽃의 너비입니다. 짧은 변에 대한 비율입니다.',
  'How high they rise, a share of the shorter side.':
    '솟는 높이입니다. 짧은 변에 대한 비율입니다.',
  'They rise to': '솟는 방향',
  'Counterclockwise from the right; 90 is up.':
    '오른쪽에서 반시계 방향이고, 90이 위입니다.',
  Turbulence: '일렁임',
  'How wild it is; 0 burns still.':
    '얼마나 거칠게 타는지입니다. 0이면 잔잔합니다.',
  'The light round it.': '둘레의 빛입니다.',
  Hottest: '가장 뜨거운 곳',
  'Flame color': '불꽃 색',
  'Another number burns another way.': '번호를 바꾸면 다르게 탑니다.',
  Thickness: '굵기',
  'Chosen by you': '고른 색',
  'Along a line': '선을 따라',
  Foliage: '잎',
  Flames: '불꽃 수',
  Coloring: '배색',
  Variance: '고르게',
  'Left, the colors near the picked one come together (blotches of skin, a sky of two blues); right, they come apart. Their light stays.':
    '왼쪽으로 밀면 고른 색에 가까운 색이 모이고(피부의 얼룩, 두 가지 파랑의 하늘) 오른쪽으로 밀면 벌어집니다. 밝기는 그대로입니다.',
  'Refine saturation': '채도 다듬기',
  'Free bend': '자유롭게 휘기',
  'Bends the curve through its points as Photoshop does: it may swing past them. Off, it never does.':
    '포토샵처럼 점을 지나며 곡선을 휘게 합니다. 점보다 더 나가기도 합니다. 끄면 점을 넘지 않습니다.',
  'How much of the color the curve adds or takes away stays: 0 keeps the colors as strong as they were.':
    '커브가 더하거나 뺀 채도를 얼마나 남길지입니다. 0이면 원래 채도 그대로입니다.',
  'White paper': '흰 종이',
  'How uneven a photo of plain white paper by the same lens came out, measured: this photo is evened by it.':
    '같은 렌즈로 찍은 흰 종이 사진이 얼마나 고르지 않은지 잰 값입니다. 이 값으로 이 사진을 고르게 합니다.',
  'Even light': '밝기 고르게',
  'How much of the darkness toward the edges the white paper showed is undone; the profile’s vignetting is then left out.':
    '흰 종이에 나타난 가장자리의 어두움을 얼마나 되돌릴지 정합니다. 이때 프로필의 비네팅은 쓰지 않습니다.',
  'Even color': '색 고르게',
  'How much of the color toward the edges the white paper showed is undone. With Even light at 0, only the color.':
    '흰 종이에 나타난 가장자리의 색을 얼마나 되돌릴지 정합니다. 밝기 고르게가 0이면 색만 고칩니다.',
  'Highlights start': '하이라이트 시작',
  'Where a RAW’s highlights were rolled off from: evened in the light before that.':
    'RAW의 하이라이트가 눌리기 시작하는 밝기입니다. 눌리기 전의 빛에서 고르게 합니다.',
  'Shake reduction': '흔들림 줄이기',
  'Makes a photo blurred by a shaking hand or a moving thing sharp again with an AI model that runs on the device. For blur from a lens out of focus, sharpen instead.':
    '손이 떨렸거나 움직여서 번진 사진을 기기에서 도는 AI 모델로 다시 또렷하게 합니다. 초점이 나간 흐림에는 선명하게를 쓰세요.',
  'Lower keeps some of the photo as it was, its fine texture too.':
    '낮추면 원래 사진이 더 남고, 고운 질감도 남습니다.',
  Shake: '흔들림',
  'How far things are smeared in the photo’s own pixels: Small up to about 30, Medium up to 50, Large past that. A larger one than there is loses detail.':
    '사진의 원래 픽셀로 얼마나 번졌는지. 작게는 30픽셀쯤까지, 보통은 50까지, 크게는 그보다 넓을 때. 실제보다 크게 고르면 세부가 사라집니다.',
  'Make photos blurred by a shaking hand sharp again':
    '손이 떨려 번진 사진을 다시 또렷하게',
  'Another shot': '다른 컷',
  'Other shots of this scene, open too: the one that fits best is lined up, its light matched, and what it shows here is laid in.':
    '함께 열어 둔 같은 장면의 다른 컷입니다. 가장 잘 맞는 컷을 찾아 자리와 밝기를 맞추고, 그 컷에 보이는 것을 이 자리에 넣습니다.',
  'The other photos don’t show this place. Pick one taken of the same scene.':
    '다른 사진에 이곳이 보이지 않습니다. 같은 장면을 찍은 사진을 고르세요.',
  'The other photos don’t reach all of this place. Pick one that shows all of it.':
    '다른 사진에 이곳이 다 나오지 않습니다. 이곳이 모두 보이는 사진을 고르세요.',
  'Pick another open photo of the same scene to fill from.':
    '채울 것을 가져올, 같은 장면의 열린 사진을 고르세요.',
  'Itself, less a reflection': '반사를 던 그 자리',
  'Reflection taken off': '걷어 내는 반사',
  'How much of what a glass shows over the scene is taken off. The scene behind it has to be in focus: what is soft is taken for the reflection.':
    '유리에 비쳐 장면 위에 겹친 것을 얼마나 걷어 낼지입니다. 뒤의 장면에 초점이 맞아 있어야 합니다. 흐린 것을 반사로 봅니다.',
};
