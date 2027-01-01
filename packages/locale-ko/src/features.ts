import type { Messages } from './messages';

// packages/doc: the features and what they work on (features.ts).
export const features: Messages = {
  // The groups.
  Reshape: '변형',
  Selection: '선택 영역',
  'Several photos': '여러 사진',
  Versions: '버전',
  Library: '라이브러리',
  Automate: '자동화',

  // The photo.
  'Everything that shows, as pixels on a new layer on top.':
    '보이는 모든 것을 맨 위 새 레이어에 픽셀로 만듭니다.',
  'The picture as filled vector shapes on a new layer.':
    '그림을 채운 벡터 도형으로 새 레이어에 만듭니다.',
  Pen: '펜',
  'Draws a path, point by point.': '점을 하나씩 찍어 패스를 그립니다.',
  'Reshapes a face and smooths its skin, found on the device.':
    '기기에서 찾은 얼굴의 모양을 다듬고 피부를 매끈하게 합니다.',
  'Reshapes a body: its shoulders, arms, waist, hips and thighs, and longer legs, found on the device.':
    '기기에서 찾은 몸의 어깨, 팔, 허리, 골반, 허벅지를 다듬고 다리를 길게 합니다.',
  'Rectangle selection': '사각형 선택',
  'Selects a box of the photo.': '사진의 사각형 부분을 선택합니다.',
  'Ellipse selection': '타원 선택',
  'Selects an oval of the photo.': '사진의 타원 부분을 선택합니다.',
  Lasso: '올가미',
  'Selects what is drawn around.': '둘러 그린 부분을 선택합니다.',
  'Magnetic lasso': '자석 올가미',
  'Selects along the edges near the points clicked around it.':
    '둘레에 찍은 점 사이를 가까운 경계를 따라 선택합니다.',
  'Quick selection': '빠른 선택',
  'Selects what a brush is rubbed over, out to its edges.':
    '브러시로 문지른 것을 그 가장자리까지 선택합니다.',
  'Select sky': '하늘 선택',
  'Selects the sky, as a model on the device finds it.':
    '기기에서 실행되는 모델이 찾은 하늘을 선택합니다.',
  'Select people': '사람 선택',
  'Selects everyone or one person, whole or in parts: face and body skin, hair, clothes, brows, eyes, lips, teeth.':
    '모든 사람이나 한 사람을 통째로, 또는 부분으로 선택합니다: 얼굴 피부, 몸 피부, 머리카락, 옷, 눈썹, 눈, 입술, 치아.',
  'Select object': '물체 선택',
  'Selects the thing in a box drawn round it, or brushed over.':
    '둘레에 그린 상자 안이나 브러시로 칠한 물체를 선택합니다.',
  'Depth range': '깊이 범위',
  'Selects what lies between two depths, from near to far.':
    '가까운 곳부터 먼 곳까지, 두 깊이 사이에 있는 것을 선택합니다.',
  'Select subject': '피사체 선택',
  'Selects the person or thing the photo is of.':
    '사진의 주인공인 사람이나 물체를 선택합니다.',
  'Select color': '색상 선택',
  'Select in focus': '초점이 맞은 곳 선택',
  'Selects what is sharp, more or less of it: Photoshop’s Focus Area.':
    '또렷한 곳을 선택하고 폭을 조절합니다. 포토샵의 초점 영역입니다.',
  'Border and like colors': '띠와 비슷한 색',
  'The selection made a band along its edge, or grown to the colors like it: those joined to it, or all of the photo.':
    '선택을 가장자리의 띠로 만들거나 비슷한 색으로 넓힙니다. 이어진 곳만 또는 사진 전체입니다.',
  'Selects what has the color of the point picked.':
    '고른 점과 같은 색인 곳을 선택합니다.',
  'Select all': '모두 선택',
  'Selects the whole photo.': '사진 전체를 선택합니다.',
  'Makes the canvas larger or smaller around the picture, what is on it kept in place; the new space can be filled from the picture.':
    '그림 둘레의 캔버스를 키우거나 줄입니다. 캔버스 위의 것은 제자리에 두고, 새로 생긴 곳은 그림으로 채울 수 있습니다.',
  'Add artboard': '아트보드 추가',
  'A new page beside the others, saved as a file or PDF page of its own.':
    '다른 페이지 옆에 새 페이지를 둡니다. 따로 파일 하나나 PDF 한 쪽으로 저장됩니다.',
  'Change artboard': '아트보드 변경',
  'Renames, moves or resizes a page.': '페이지의 이름, 자리, 크기를 바꿉니다.',
  'Remove artboard': '아트보드 삭제',
  'Takes a page away; what is on the canvas stays.':
    '페이지를 지웁니다. 캔버스 위의 것은 그대로 둡니다.',
  'Change case': '대소문자 변경',
  'The letters of the text themselves made UPPERCASE, lowercase, Title Case or Sentence case, each keeping its style.':
    '텍스트의 글자 자체를 대문자, 소문자, 단어 첫 글자 대문자, 문장 첫 글자 대문자로 바꿉니다. 글자마다의 스타일은 그대로입니다.',
  'Smart punctuation': '스마트 문장 부호',
  'Curled quotes and apostrophes, en and em dashes, ellipses, fractions and one space after a full stop, all through the text.':
    '텍스트 전체에서 곧은 따옴표와 아포스트로피를 둥글게, en·em 대시, 말줄임표, 분수로 바꾸고 마침표 뒤 공백을 하나로 줄입니다.',
  'Find font': '글꼴 찾기',
  'The fonts the text is set in and where, and one changed for another everywhere at once.':
    '텍스트에 쓰인 글꼴과 그 자리를 보여 주고, 한 글꼴을 다른 글꼴로 한꺼번에 바꿉니다.',
  'Add anchor points': '고정점 추가',
  'A point in the middle of every segment, the line as it was.':
    '모든 선분의 가운데에 점을 더합니다. 선의 모양은 그대로입니다.',
  Average: '평균',
  'Points of one path or several moved to one height, one place across, or one point.':
    '한 패스나 여러 패스의 점을 같은 높이, 같은 가로 위치, 또는 한 점으로 옮깁니다.',
  'Split into grid': '격자로 나누기',
  'Rows and columns of rectangles filling where it is, a gutter apart, painted as it was; guides at their edges if wanted.':
    '그 자리를 채우는 행과 열의 사각형으로 나눕니다. 사이를 띄우고 원래의 칠을 그대로 두며, 원하면 가장자리에 안내선을 둡니다.',
  'Divide objects below': '아래 오브젝트 나누기',
  'Cuts the filled shapes under it into the part inside it and the part outside, and goes.':
    '아래에 있는 칠한 모양을 이것의 안쪽과 바깥쪽 조각으로 자르고, 이것은 사라집니다.',
  'Clean up': '정리',
  'Takes away stray points, shapes that paint nothing and text with no letters.':
    '떨어진 점, 아무것도 칠하지 않는 모양, 글자가 없는 텍스트를 지웁니다.',
  'Reveal all': '모두 나타내기',
  'Grows the canvas round every layer that reaches past it, so all of it shows; the layers stay where they are.':
    '캔버스 밖으로 나간 레이어를 모두 담도록 캔버스를 키웁니다. 레이어는 제자리에 둡니다.',
  'Fit artboard': '아트보드 맞추기',
  'Fits a page round the art on it, or round the layers picked: Fit to Artwork Bounds and Fit to Selected Art.':
    '페이지를 그 위의 아트워크나 고른 레이어에 꼭 맞춥니다.',
  'Text wrap': '텍스트 감싸기',
  'Text in a box flows around it, an offset off, or inside it.':
    '상자 안의 글이 간격을 두고 이것을 돌아 흐르거나, 안으로 흐릅니다.',
  'What is on it drawn again around a circle, in a grid or mirrored, following it as it changes.':
    '올려놓은 것을 원을 따라, 격자로, 또는 거울처럼 다시 그립니다. 원본을 고치면 따라 바뀝니다.',
  'Linked copy': '이어진 사본',
  'A copy that follows it: change the original and every linked copy changes, each with its own place, size and colors.':
    '원본을 따라가는 사본입니다. 원본을 고치면 이어진 사본이 모두 바뀌고, 자리·크기·색은 저마다 따로 둡니다.',
  'Break link': '연결 끊기',
  '9-slice scaling': '9분할 비율 조정',
  'Guides that keep an instance’s corners their size when it is scaled: the edges stretch one way and the middle both.':
    '인스턴스의 크기를 바꿔도 모서리는 그대로 두는 안내선입니다. 가장자리는 한 방향으로, 가운데는 두 방향으로 늘어납니다.',
  'Dynamic symbol': '동적 심볼',
  'Recolors parts of what an instance draws (fill, stroke, opacity, look) in that instance alone; the rest follows the original.':
    '인스턴스가 그리는 것의 부분(칠, 획, 불투명도, 모양새)을 그 인스턴스에서만 바꿉니다. 나머지는 원본을 따릅니다.',
  '3D and materials': '3D 및 재질',
  'Makes a shape or path a 3D object: a plane turned in space, extruded, revolved or inflated, in perspective, lit by one light; its fill is the material, and another layer can be mapped on its front.':
    '도형이나 패스를 3D 물체로 만듭니다. 공간에서 돌린 평면, 돌출, 회전체, 부풀리기를 원근과 빛 하나로 그립니다. 칠이 재질이고, 다른 레이어를 앞면에 입힐 수 있습니다.',
  'Video clip': '비디오 클립',
  'Makes the layer a clip on the video timeline: when it starts and ends, and how it fades in and out.':
    '레이어를 비디오 타임라인의 클립으로 만듭니다: 언제 시작하고 끝나는지, 어떻게 페이드 인·아웃되는지.',
  Transition: '전환',
  'Fades a clip in or out (to what is under it, or with black, white or a color), or cross fades it with the clip next to it.':
    '클립을 페이드 인·아웃하거나(아래에 있는 것으로, 또는 검정·흰색·색으로) 옆 클립과 크로스 페이드합니다.',
  'Clip speed': '클립 속도',
  'Plays a video clip faster or slower; its clip on the timeline grows or shrinks to play it whole.':
    '비디오 클립을 더 빠르게 또는 느리게 재생합니다. 타임라인의 클립이 그만큼 늘거나 줄어 끝까지 재생됩니다.',
  'Clip sound': '클립 소리',
  'How loud a video or sound clip is, and whether voices stay as high as they were when it plays faster or slower.':
    '비디오나 오디오 클립의 볼륨과, 속도를 바꿔도 목소리 높이를 그대로 둘지 정합니다.',
  'Detach the sound': '소리 분리',
  'Puts a video’s own sound on the timeline by itself, to be moved, cut and set apart from its picture.':
    '비디오의 소리를 타임라인에 따로 놓아 그림과 별개로 옮기고 자르고 조절합니다.',
  'Split clip': '클립 나누기',
  'Cuts clips in two at a moment of the timeline; nothing looks or sounds otherwise until one part is changed.':
    '타임라인의 한 순간에서 클립을 둘로 나눕니다. 한쪽을 바꾸기 전에는 보이고 들리는 것이 그대로입니다.',
  'Remove the gaps': '빈틈 없애기',
  'Closes the gaps between the clips of the timeline, what is laid over them going along.':
    '타임라인의 클립 사이 빈틈을 없앱니다. 클립 위에 얹은 것도 함께 옮겨집니다.',
  Keyframe: '키프레임',
  'Keys the layer’s place, scale, turn or opacity at a moment of the video; between keys it goes smoothly, straight or holds.':
    '비디오의 한 순간에 레이어의 위치, 크기, 회전, 불투명도를 키프레임으로 정합니다. 키 사이는 부드럽게, 곧게 가거나 멈춰 있습니다.',
  Motion: '동작',
  'Pans, zooms or turns the layer over its clip, as Photoshop’s motion presets.':
    '포토샵의 동작 사전 설정처럼 클립 동안 레이어를 패닝하거나 확대하거나 돌립니다.',
  'Pan & Zoom': '패닝 및 확대/축소',
  'Pans, zooms or turns the whole picture over the video, and fades it from and to a color.':
    '비디오 동안 그림 전체를 패닝하거나 확대하거나 돌리고, 색에서 페이드 인·아웃합니다.',
  'Sky replacement': '하늘 바꾸기',
  'Another photo’s sky in place of this one’s, its horizon on this one’s: to move, size and mirror, its edge moved and softened, and the rest lit as it would be under it.':
    '다른 사진의 하늘을 지평선에 맞춰 넣습니다. 옮기고 키우고 뒤집을 수 있고, 가장자리를 다듬고, 그 하늘 아래에 있는 것처럼 나머지를 비춥니다.',
  'An instance into a copy of what it draws, which no longer follows the original.':
    '인스턴스를 그것이 그리던 것의 사본으로 바꿉니다. 사본은 더 이상 원본을 따르지 않습니다.',
  'Layer comps': '레이어 구성',
  'Versions of a design in one document: which layers show, where they are and how they look, by name, to switch between and save each as a file.':
    '한 문서 안의 여러 버전입니다. 어떤 레이어가 보이고 어디에 어떤 모양으로 있는지를 이름으로 두고, 바꿔 보거나 각각 파일로 저장합니다.',
  Straighten: '수평 맞추기',
  'Draw along something that should be level (or upright) and the canvas turns so it is; the Ruler says the line’s length and angle.':
    '수평(또는 수직)이어야 할 것을 따라 그으면 캔버스가 그렇게 돌아갑니다. 눈금자가 그 선의 길이와 각도를 알려 줍니다.',
  Count: '개수 세기',
  'Numbered marks over the picture, in groups with their own color, never drawn in it.':
    '그림 위에 번호 표시를 그룹마다 제 색으로 둡니다. 그림에는 그려지지 않습니다.',
  Slices: '분할 영역',
  'Parts saved as files of their own: a box, or what a layer draws, from the finished picture or the layer alone, at the sizes and formats set (1x, 2x …).':
    '일부를 따로 파일로 저장합니다: 상자, 또는 레이어가 그린 곳을 완성된 그림이나 그 레이어만으로, 정한 크기와 형식(1x, 2x …)으로.',
  'A RAW photo developed again from its camera data: exposure, highlights and white balance with the light the sensor saw, so what was too bright comes back.':
    'RAW 사진을 카메라 데이터에서 다시 현상합니다. 노출, 하이라이트, 화이트 밸런스를 센서가 받은 빛 그대로 다루어 너무 밝던 곳이 되살아납니다.',
  Fonts: '글꼴',
  'Font files the photo holds (TTF, OTF, WOFF) for its text: any font you have, drawn, outlined and exported as the app’s own.':
    '사진이 가진 글꼴 파일(TTF, OTF, WOFF)로 글자를 씁니다. 가진 어떤 글꼴이든 앱의 글꼴처럼 그리고, 윤곽으로 바꾸고, 내보냅니다.',
  'Color guide': '색상 안내',
  'A color group of colors that go with one, by a harmony rule: analogous, monochromatic, triad, complementary, split complementary, square, compound or shades.':
    '한 색과 어울리는 색들의 색상 그룹을 조화 규칙으로 만듭니다: 유사, 단색, 3색, 보색, 분할 보색, 사각, 혼합, 음영.',
  'Straighten planes': '평면 곧게',
  'Stands a perspective warp’s near upright edges straight, or lays its near level ones level, corners the planes share moving as one.':
    '원근 뒤틀기의 거의 수직인 가장자리를 곧게 세우거나 거의 수평인 가장자리를 수평으로 놓습니다. 평면이 함께 쓰는 모서리는 같이 움직입니다.',
  'Brush presets': '브러시 사전 설정',
  'Brushes kept by name to paint with again: one defined from a layer or the selection as a sampled tip (Define Brush Preset), its settings changed, or deleted.':
    '다시 칠할 브러시를 이름으로 둡니다. 레이어나 선택 영역을 브러시 끝으로 정의하고(브러시 사전 설정 정의), 설정을 바꾸거나 지웁니다.',
  'Develop presets': '현상 사전 설정',
  'Chosen parts of a photo’s settings kept on this device by name, put on other photos, open or in Recent, as much as asked (Amount). Local adjustments find their sky or subject again on each photo.':
    '사진 설정의 고른 부분을 이 기기에 이름으로 두고, 열린 사진이나 Recent의 다른 사진에 원하는 만큼(양) 씌웁니다. 부분 보정은 사진마다 하늘이나 피사체를 다시 찾습니다.',
  'Custom shapes': '사용자 모양',
  'Outlines kept by name to draw again as a path, anywhere and at any size: defined from shapes and paths (Define Custom Shape), drawn with the Custom Shape tool, or deleted.':
    '패스로 다시 그릴 윤곽을 이름으로 둡니다. 도형과 패스로 정의하고(사용자 모양 정의), 사용자 모양 도구로 어디에나 어떤 크기로든 그리거나 지웁니다.',
  Libraries: '라이브러리',
  'Swatches and text and graphic styles kept on this device, saved from one photo and used in any other.':
    '견본과 글자·그래픽 스타일을 이 기기에 두고, 한 사진에서 저장해 다른 사진에서 씁니다.',
  'Faces found in your photos on this device, named once and suggested in the others; find photos by who is in them.':
    '이 기기에서 사진 속 얼굴을 찾습니다. 한 번 이름을 붙이면 다른 사진에서도 제안하고, 누가 있는지로 사진을 찾습니다.',
  'Metadata presets': '메타데이터 사전 설정',
  'What you often say about photos (creator, copyright, keywords, a caption) kept by name and said of many photos at once.':
    '사진에 자주 적는 것(만든 이, 저작권, 키워드, 캡션)을 이름으로 두고 여러 사진에 한 번에 적습니다.',
  'Keyword list': '키워드 목록',
  'Keywords under others, with synonyms; finding one finds the photos tagged with what is under it, and exports say the parents too, unless a keyword is private.':
    '키워드를 다른 키워드 아래에 두고 동의어를 붙입니다. 키워드로 찾으면 그 아래 키워드의 사진도 나오고, 내보낼 때 부모 키워드도 넣습니다(비공개 키워드는 뺌).',
  Actions: '액션',
  'Edits recorded by name, as they are made or from the last undo steps, and played again on this photo or on many, open or in Recent (Batch).':
    '편집을 이름으로 기록합니다. 하면서 기록하거나 마지막 실행 취소 단계에서 가져오고, 이 사진이나 열린 사진·최근 작업 여러 장에 다시 재생합니다(일괄 처리).',
  'Scale bar': '길이 자 넣기',
  'A bar on the photo that says how long a round length is for real, in the measured scale or the document’s unit.':
    '사진에 실제 길이를 나타내는 막대를 넣습니다. 잰 축척이나 문서의 단위로 적습니다.',
  'Record measurements': '측정값 기록',
  'The selection’s area, perimeter, circularity, size and gray values, in the document’s units.':
    '선택 영역의 넓이, 둘레, 원형도, 크기와 회색 값을 문서의 단위로 알려 줍니다.',
  Variables: '변수',
  'Name what a layer can change from one version to the next: whether it shows, a text layer’s words, an image layer’s picture.':
    '버전마다 레이어에서 바뀔 것에 이름을 붙입니다. 보일지, 글자 레이어의 글, 이미지 레이어의 그림입니다.',
  'Many from a sheet': '표로 여러 장',
  'The design once for each row of a spreadsheet: its columns go to layers’ words, pictures or whether they show, and each row is a file.':
    '스프레드시트의 줄마다 디자인을 한 장씩 만듭니다. 열은 레이어의 글, 그림, 보임에 이어지고 줄마다 파일이 됩니다.',
  'Saved selections': '저장한 선택',
  'Selections kept by name, to select again or add to, take from or cross with what is selected; those the photo’s light makes; two of them mixed.':
    '이름으로 저장한 선택을 다시 선택하거나 지금 선택에 더하고 빼고 겹칩니다. 사진의 빛으로 선택하고, 둘을 섞을 수도 있습니다.',
  'Save selection': '선택 저장',
  'Keeps what is selected by name, to select it again.':
    '선택한 부분을 이름으로 저장해 다시 선택할 수 있게 합니다.',
  Guides: '안내선',
  'Lines to line things up on and snap to: at a place, as columns and rows, or at a layer’s edges.':
    '맞추고 붙일 선입니다. 원하는 자리에, 열과 행으로, 또는 레이어의 가장자리에 둡니다.',
  Grid: '격자',
  'A grid over the canvas to line things up on and snap to.':
    '캔버스 위에 맞추고 붙일 격자를 둡니다.',
  'Units and resolution': '단위와 해상도',
  'Global light': '전체 조명',
  'Where the light comes from for every layer effect set to use it: drop and inner shadows, bevels.':
    '전체 조명을 쓰는 모든 레이어 효과(드롭·내부 그림자, 경사)의 빛이 오는 방향입니다.',
  'What the canvas is measured in, the pixels an inch for print and exported files, the bleed past where it is cut, and snapping.':
    '캔버스를 재는 단위, 인쇄와 내보낸 파일의 인치당 픽셀, 재단선 밖의 도련, 붙기를 정합니다.',
  'Color settings': '색상 설정',
  'The press the picture is separated and proofed for (inks, dot gain, black generation, ink limits), the rendering intent, and how the proof shows the paper and the ink.':
    '그림을 분판하고 교정할 인쇄 조건(잉크, 망점 확대, 검정 생성, 잉크 한도), 렌더링 의도, 교정에서 종이와 잉크를 어떻게 보일지 정합니다.',

  // A picture.
  Perspective: '원근',
  'Moves the picture’s corners on their own.':
    '그림의 모서리를 하나씩 옮깁니다.',
  'Bends the picture with a mesh, or a style (arc, flag …).':
    '그림을 메시나 스타일(아치, 깃발 등)로 휩니다.',

  // Text and shapes.
  'Convert to shapes': '도형으로 바꾸기',
  'The letters as a filled path, in the same place.':
    '글자를 같은 자리에 채운 패스로 바꿉니다.',
  'Text on path': '패스 위 텍스트',
  'Text in a shape': '모양 안 텍스트',
  'The text wraps inside a shape or closed path, which it takes in.':
    '텍스트가 모양이나 닫힌 패스 안에서 줄을 바꿉니다. 그 모양은 텍스트의 것이 됩니다.',
  'Threaded text': '연결된 텍스트',
  'The text runs on into another box when its own is full, or back to one box.':
    '자기 상자가 차면 다른 상자로 이어지거나, 다시 한 상자로 돌아갑니다.',
  'The text runs along a path or shape, which it takes in.':
    '텍스트가 패스나 도형을 따라 흐르고, 그 패스는 텍스트의 것이 됩니다.',
  'The shape as a path whose points can be moved.':
    '도형을 점을 옮길 수 있는 패스로 바꿉니다.',
  'Edit points': '점 편집',
  'Adds, moves, removes and joins the path’s points.':
    '패스의 점을 더하고 옮기고 지우고 잇습니다.',
  'Outline stroke': '윤곽선을 도형으로',
  'The outline as a filled shape of its own.':
    '윤곽선을 따로 채운 도형으로 만듭니다.',
  'Offset path': '패스 이동',
  'A copy grown or shrunk all round, under it.':
    '둘레를 키우거나 줄인 사본을 아래에 만듭니다.',
  Simplify: '단순화',
  'The same line with fewer points.': '같은 선을 더 적은 점으로 만듭니다.',
  'Every point smooth, the line flowing through them.':
    '모든 점을 부드럽게 하여 선이 매끄럽게 지나게 합니다.',
  'Touch Type': '문자 손질',
  'Moves, scales or turns one letter as if it were a shape, the letters after it staying where they are; the text stays text.':
    '글자 하나를 도형처럼 옮기고 키우고 돌립니다. 뒤의 글자는 제자리에 있고 글자 레이어 그대로입니다.',
  'Tab stops': '탭 자리',
  Words: '낱말',
  'Find and replace': '찾기 및 바꾸기',
  'Finds words in all the photo’s text and replaces them everywhere at once, in any case or matching it, whole words or anywhere, as Illustrator’s and Photoshop’s Find and Replace.':
    '사진의 모든 글자에서 낱말을 찾아 한 번에 바꿉니다(일러스트레이터·포토샵의 찾기 및 바꾸기처럼). 대소문자를 가리거나 가리지 않고, 낱말 전체만 또는 어디서나 찾습니다.',
  'Check spelling': '맞춤법 검사',
  'Finds the words in the photo’s text that the dictionary doesn’t have, and words said twice, with what each might be; words taught to it stay right on this device.':
    '사진의 글자에서 사전에 없는 낱말과 두 번 쓴 낱말을 찾아 고칠 말을 함께 알려 줍니다. 사전에 가르친 낱말은 이 기기에서 계속 맞는 말로 봅니다.',
  'Magnetic pen': '자석 펜',
  'A path along the edges between the points clicked, as Photoshop’s Freeform Pen with Magnetic on: the strongest edges near each line, a few smooth curves, closed or open.':
    '찍은 점 사이를 가장자리를 따라 잇는 패스입니다(포토샵의 자유 형태 펜에서 자석 옵션을 켠 것처럼). 선마다 가까운 가장 강한 가장자리를 따라 매끄러운 곡선 몇 개로 만들고, 닫거나 열어 둡니다.',
  'Area type options': '영역 문자 옵션',
  'The text’s box cut into rows and columns with a gutter between, inset from its edges, its lines flowing down each column or across each row, set from each box’s top, middle or bottom or spread to fill it, the first baseline where it should be, as Illustrator’s Area Type Options.':
    '글자 상자를 행과 열로 나누고 그 사이에 간격을 두며, 가장자리에서 안쪽으로 띄웁니다. 줄은 열마다 아래로, 또는 행마다 옆으로 흐르고, 각 상자의 위·가운데·아래에 두거나 채우도록 벌리며, 첫 기준선을 정합니다(일러스트레이터의 영역 문자 옵션처럼).',
  'Where a tab in the text takes the letters after it, as Illustrator’s Tabs panel: left, center, right and decimal stops, and a leader filling the room before one, on the text or some of its paragraphs.':
    '글자 안의 탭이 그 뒤 글자를 어디로 보낼지 정합니다(일러스트레이터의 탭 패널처럼). 왼쪽·가운데·오른쪽·소수점 탭 자리와 그 앞을 채우는 탭 리더를 글자 전체나 일부 단락에 둡니다.',
  'Variable font': '가변 글꼴',
  'Sets a variable font’s axes on the text or some of its letters, as Photoshop’s and Illustrator’s sliders do: weight, width, slant, optical size and the font’s own, in a font file or an installed font that varies.':
    '가변 글꼴의 축을 글자 전체나 일부 글자에 정합니다(포토샵·일러스트레이터의 슬라이더처럼). 굵기, 너비, 기울기, 광학 크기와 그 글꼴의 축이 있고, 가변 글꼴 파일이나 설치된 가변 글꼴에서 됩니다.',
  'Assisted culling': '골라내기 도움',
  'Finds the photos to set aside, as Lightroom’s assisted culling does: closed eyes and soft focus, read on this device, flagged as rejects if you like.':
    '빼 둘 사진을 찾습니다(라이트룸의 골라내기 도움처럼). 감은 눈과 흐린 초점을 이 기기에서 읽고, 원하면 거부 깃발을 답니다.',
  'Installed fonts': '설치된 글꼴',
  'Sets the text in a font installed on this device, as Photoshop’s font menu does: only its name is kept, and a device without it draws a stand-in.':
    '이 기기에 설치된 글꼴로 글자를 씁니다(포토샵의 글꼴 메뉴처럼). 이름만 남기고, 그 글꼴이 없는 기기에서는 대신하는 글꼴로 그립니다.',
  'Live effects on the letters’ outline: offset, roughen, zig zag, pucker and bloat, twist, tweak, free distort, round corners, scribble, convert to shape, transform with copies. The text stays text.':
    '글자 윤곽에 거는 라이브 효과입니다. 패스 이동, 거칠게 하기, 지그재그, 오목과 볼록, 비틀기, 흔들기, 자유 왜곡, 둥근 모서리, 낙서, 모양으로 변환, 복사본이 있는 변형이 있습니다. 글자는 그대로 글자입니다.',
  'Live effects on the outline: offset, roughen, zig zag, pucker and bloat, twist, tweak, free distort, round corners, scribble, convert to shape, transform with copies.':
    '윤곽에 거는 라이브 효과입니다. 패스 이동, 거칠게 하기, 지그재그, 오목과 볼록, 비틀기, 흔들기, 자유 왜곡, 둥근 모서리, 낙서, 모양으로 변환, 복사본이 있는 변형이 있습니다.',
  'Expand appearance': '모양 확장',
  'Its live effects, envelope, brush and 3D faces as plain paths.':
    '라이브 효과, 둘러싸기, 브러시, 3D의 면을 그대로 그린 일반 패스로 바꿉니다.',
  'Create gradient mesh': '그라데이션 메시 만들기',
  'A mesh of its color over it, clipped by it: points to color and move, the colors flowing between them.':
    '그 색의 메시를 위에 얹고 그 모양으로 자릅니다. 점마다 색을 정하고 옮기면 그 사이로 색이 이어집니다.',
  'Puppet warp on shapes': '도형에 퍼펫 뒤틀기',
  'Pins on shapes and paths, some moved, bend them as one, as Illustrator’s Puppet Warp; they stay vector and the pins stay to move again.':
    '일러스트레이터의 퍼펫 뒤틀기처럼 도형과 패스에 꽂은 핀을 옮겨 함께 휩니다. 벡터 그대로이고 핀은 남아 다시 옮길 수 있습니다.',
  'Envelope distort': '둘러싸기 왜곡',
  'Bends a shape, path or text as a whole, by a style or a mesh; it stays editable.':
    '도형, 패스, 텍스트 전체를 스타일이나 메시로 휩니다. 그대로 고칠 수 있습니다.',

  // A layer.
  'The layer and the one under it, as one layer of pixels.':
    '이 레이어와 아래 레이어를 픽셀 레이어 하나로 합칩니다.',
  Rasterize: '래스터화',
  'The layer as pixels, in its place.': '레이어를 그 자리에서 픽셀로 바꿉니다.',
  'Clipping mask': '클리핑 마스크',
  'Shows the layer only where another layer draws.':
    '다른 레이어가 그려진 곳에만 이 레이어를 보입니다.',
  'Release clipping mask': '클리핑 마스크 풀기',
  'Opacity mask': '불투명 마스크',
  'Shows the layer as much as another layer is light: white shows it, black hides it.':
    '다른 레이어가 밝은 만큼 이 레이어를 보입니다. 흰색은 보이고 검은색은 가립니다.',
  'Select same': '같은 것 선택',
  'Picks everything like this one: its fill, stroke, opacity, font or kind, or the same shape at any size (Global Edit).':
    '이것과 같은 것을 모두 고릅니다. 칠·획·불투명도·글꼴·종류, 또는 크기와 상관없이 같은 모양(전역 편집)으로.',
  Frame: '프레임',
  'A shape, path or text as a frame an open photo fills; on a frame, another photo in it.':
    '모양·패스·글자를 열린 사진이 채우는 프레임으로 만듭니다. 프레임에서는 다른 사진을 넣습니다.',
  Mockup: '목업',
  'Lays art on something in the photo (a cup, a box, a sign, a shirt), taking its shading and bending with its folds; it slides over it and stays editable.':
    '그림을 사진 속 물건(컵, 상자, 간판, 셔츠)에 얹습니다. 음영과 주름을 따르고, 면 위에서 옮기고 계속 고칠 수 있습니다.',
  'Pass through': '통과',
  'Lets the blend modes and adjustments on a layer reach what is under it, as if they were not on a layer.':
    '레이어 위의 블렌드 모드와 보정이 레이어 밖, 그 아래까지 닿게 합니다.',
  'Live paint bucket': '라이브 페인트 통',
  'Fills a face of the live paint where it is clicked, or strokes or hides an edge there.':
    '누른 곳의 라이브 페인트 면을 채우거나, 그곳 가장자리에 선을 긋거나 숨깁니다.',
  'Gap options': '간격 옵션',
  'How far apart the ends of its paths may be and still close a face off.':
    '패스 끝이 얼마나 떨어져 있어도 면이 닫힌 것으로 볼지 정합니다.',
  'Expand live paint': '라이브 페인트 확장',
  'Each painted face and stroked edge as a plain path.':
    '칠한 면과 선을 그은 가장자리를 하나씩 일반 패스로 바꿉니다.',
  'Release live paint': '라이브 페인트 풀기',
  'Its paths back as paths of their own, outlined and not filled.':
    '패스를 하나씩 따로 돌려줍니다. 선만 긋고 채우지 않습니다.',
  'Auto-align layers': '레이어 자동 정렬',
  'Pictures of one scene moved and bent onto one of them by what they show.':
    '한 장면을 찍은 그림들을 보이는 내용에 따라 그중 하나에 맞춰 옮기고 휩니다.',
  'Auto-blend layers': '레이어 자동 혼합',
  'Each picture masked so every part shows from the one sharpest there, or, for a panorama, furthest inside.':
    '그림마다 마스크를 주어 각 부분이 그곳에서 가장 선명한 그림, 파노라마라면 가장 안쪽에 있는 그림에서 보이게 합니다.',
  'Make compound path': '컴파운드 패스 만들기',
  'The filled shapes and paths as one path of all their outlines, in the bottom one’s look, holes where they overlap.':
    '채운 도형과 패스의 윤곽을 모두 하나의 패스로 만듭니다. 맨 아래 것의 모양새이고 겹친 곳은 구멍이 됩니다.',
  'Release compound path': '컴파운드 패스 풀기',
  'Each of the path’s parts as a path of its own, filled again.':
    '패스의 부분을 하나씩 따로 패스로 만들고 다시 채웁니다.',
  'Make live paint': '라이브 페인트 만들기',
  'The shapes and paths as one live paint: faces wherever they close a region off, each filled on its own, and edges between their crossings, each stroked on its own.':
    '도형과 패스를 하나의 라이브 페인트로 만듭니다. 영역을 닫는 곳마다 면이 되어 하나씩 채우고, 만나는 점 사이는 가장자리가 되어 하나씩 선을 긋습니다.',
  'Shows the layer everywhere again.': '레이어를 다시 어디서나 보입니다.',
  'Mirrors it, across or up and down.': '좌우나 위아래로 뒤집습니다.',
  'Transform again': '다시 변형',
  'Moves, scales, turns or mirrors it as the last such change did, or a copy of it.':
    '마지막 이동·크기·회전·뒤집기를 이것에, 또는 그 사본에 다시 합니다.',
  'Slants it sideways or up and down.': '옆이나 위아래로 기울입니다.',
  'Live mask': '살아 있는 마스크',
  'Shows it only in parts worked out from the picture, as Lightroom’s masks: brush, linear and radial gradients, color and tone ranges, the subject, added, taken away or intersected; its edge refined, in one box only if you like.':
    '라이트룸의 마스크처럼 사진에서 구한 부분에만 보입니다. 브러시, 선형·방사형 그라데이션, 색과 톤 범위, 피사체를 더하고 빼고 교차하며, 가장자리를 다듬습니다(원하면 한 상자 안에서만).',
  'Perspective grid': '원근 격자',
  'One-, two- or three-point perspective to draw on: what goes on its planes is drawn in perspective.':
    '1점, 2점, 3점 투시로 그리는 격자입니다. 면에 올린 것은 원근으로 그려집니다.',
  'Attach to perspective': '원근에 붙이기',
  'Puts it on a plane of the perspective grid, or takes it off; it stays editable.':
    '원근 격자의 면에 올리거나 뗍니다. 올려도 그대로 고칠 수 있습니다.',

  // The selected area.
  'Content-aware fill or move': '내용 인식 채우기·이동',
  'Make with top object': '맨 위 개체로 만들기',
  'Bends the shapes and paths under the top one into its outline, together; they stay editable.':
    '맨 위 개체 아래의 모양과 패스를 그 윤곽 안으로 함께 휩니다. 계속 고칠 수 있습니다.',
  'Symbol sprayer': '심볼 분무기',
  'Sprays copies of a layer along a stroke, a symbol set whose copies stay editable.':
    '획을 따라 레이어의 사본을 뿌립니다. 사본을 계속 고칠 수 있는 심볼 세트가 됩니다.',
  'Symbolism tools': '심볼 도구',
  'Shifts, scrunches, sizes, spins, stains, screens or removes the copies of a symbol set under a stroke.':
    '획 아래 심볼 세트의 사본을 옮기고, 모으고, 크기를 바꾸고, 돌리고, 물들이고, 흐리게 하거나 지웁니다.',
  'Removes what is selected, filling it from around, or patches, moves or copies it, matched to where it lands.':
    '선택한 것을 지우고 둘레로 채우거나, 덮거나 옮기거나 복사해 놓인 자리에 맞춥니다.',
  'A color or a pattern where the selection is, with a mode and opacity, on a new layer.':
    '선택한 곳을 한 가지 색이나 패턴으로, 블렌드 모드와 불투명도를 정해 새 레이어에 칠합니다.',
  'A line of a color along the selection’s edge, inside, centered or outside, on a new layer.':
    '선택 영역의 가장자리를 따라 안쪽·가운데·바깥쪽에 한 가지 색의 선을 새 레이어에 그립니다.',
  'Takes what is selected away: off the photo, filled from around it; off a layer, hidden by its mask.':
    '고른 것을 없앱니다. 사진에서는 둘레로 채우고, 레이어에서는 마스크로 가립니다.',
  'Mask from selection': '선택 영역으로 마스크',
  'The selected layer shows only in the selection.':
    '선택한 레이어를 선택 영역 안에서만 보입니다.',
  'Copy to a layer': '레이어로 복사',
  'What shows in the selection, on a new layer.':
    '선택 영역에 보이는 것을 새 레이어로 복사합니다.',
  Feather: '페더',
  'Softens the selection’s edge.': '선택 영역의 가장자리를 부드럽게 합니다.',
  'Transform selection': '선택 변형',
  'Edit capture time': '촬영 시간 편집',
  'When photos were taken: the first set to a time and the others moved as much, all shifted for a time zone, or back to their files’.':
    '사진을 찍은 시간입니다. 첫 사진을 정한 시간으로 하고 나머지를 같은 만큼 옮기거나, 시간대만큼 모두 옮기거나, 파일의 시간으로 되돌립니다.',
  'Moves, scales, turns or slants the selection’s edge, not what is in it.':
    '선택 영역의 내용이 아니라 가장자리를 옮기거나 크기를 바꾸거나 돌리거나 기울입니다.',
  'Invert selection': '선택 반전',
  'Selects everything but what is selected.': '선택한 곳 말고 모두 선택합니다.',
  'Open closed eyes': '감은 눈 뜨게 하기',
  'Someone blinked: their open eyes from another photo of them, picked by the person and met with the skin round them. Only the eyes change.':
    '눈을 감고 찍힌 사람의 뜬 눈을 그 사람의 다른 사진에서 골라 가져와 둘레의 피부에 맞춥니다. 눈만 바뀝니다.',
  'Heal blemishes': '잡티 고치기',
  'Color samples': '색 표본',
  'Places pinned on the photo whose color is read in numbers while values change, never drawn in it.':
    '사진에 점을 꽂아 두고, 값을 바꾸는 동안 그곳의 색을 숫자로 봅니다. 사진에는 그려지지 않습니다.',
  'Edit text in photo': '사진 속 글자 고치기',
  'Reads the text in the photo, takes a line away and puts it there again as text to edit, in the font most like it.':
    '사진의 글자를 읽고, 한 줄을 지운 자리에 가장 닮은 글꼴의 고칠 수 있는 텍스트를 놓습니다.',
  'Finds pimples and sores on the skin of faces and heals them together. Moles and freckles are found too, and stay unless they are pressed.':
    '얼굴 피부의 뾰루지와 상처를 찾아 한 번에 고칩니다. 점과 주근깨도 찾지만 누르지 않으면 그대로 둡니다.',
  'Visualize spots': '얼룩 시각화',
  'Shows dust and specks in the even parts of the photo, and where they are, to heal.':
    '사진의 고른 부분에 있는 먼지와 얼룩을 보여 주고, 고칠 수 있게 그 자리를 알려 줍니다.',
  'History brush': '기록 브러시',
  'Paints back the picture as it was in a snapshot, or as the photo was opened, on a layer of its own.':
    '스냅숏 때의 그림이나 처음 연 그림을 칠해서 되살립니다. 새 레이어에 그립니다.',
  'Crop to selection': '선택으로 자르기',
  'Cuts the canvas to the box round the selection; the layers stay on their pixels.':
    '선택을 둘러싼 상자로 캔버스를 자릅니다. 레이어는 제자리에 남습니다.',
  Deselect: '선택 해제',
  'Selects nothing.': '아무것도 선택하지 않습니다.',

  // Several picked together.
  'Lines them up by an edge or their middles, to each other, the canvas or a key one; spaces them evenly or exactly.':
    '가장자리나 가운데를 기준으로 서로에게, 캔버스에, 또는 기준 개체에 맞춥니다. 고르게 또는 정한 간격으로 벌립니다.',
  'Transform each': '개별 변형',
  'Scales, moves, turns or mirrors each about its own point, by set or random amounts.':
    '하나하나를 자기 기준점에서 정한 양이나 무작위 양만큼 크기를 바꾸고 옮기고 돌리고 뒤집습니다.',
  Arrange: '배치',
  'Lays them out in a grid, a row, a column or a circle.':
    '격자, 가로줄, 세로줄, 원으로 늘어놓습니다.',
  'Unites, subtracts, intersects or excludes the shapes; divides, trims, merges or crops them.':
    '도형을 합치거나 빼거나 겹친 곳만 남기거나 겹친 곳을 뺍니다. 나누거나 다듬거나 병합하거나 자를 수도 있습니다.',
  'Merge layers': '레이어 병합',
  'Them all as one layer of pixels.': '모두 픽셀 레이어 하나로 합칩니다.',

  // Several photos.
  'Gives the other open photos a copy of this photo’s layers.':
    '열린 다른 사진에 이 사진의 레이어를 복사합니다.',
  'Sync settings': '설정 동기화',
  'Gives other open photos chosen parts of this photo’s settings, such as white balance and tone.':
    '열린 다른 사진에 이 사진 설정 중 고른 부분(화이트 밸런스, 톤 등)을 맞춥니다.',
  'Match total exposures': '전체 노출 일치',
  'Sets the other photos’ exposure so each comes out as bright as this one.':
    '다른 사진의 노출을 정해 모두 이 사진만큼 밝게 나오게 합니다.',
  Auto: '자동',
  'White balance and tone set from what the photo shows, as Lightroom’s Auto: each a slider to change by hand. On several photos, each measured on its own.':
    '사진이 보이는 그대로 재서 화이트 밸런스와 톤을 정합니다(라이트룸의 자동). 값은 모두 손으로 고칠 수 있는 슬라이더입니다. 여러 사진이면 사진마다 따로 잽니다.',
  'White balance dropper': '화이트 밸런스 스포이트',
  'A place that should be gray made gray: the photo’s temperature and tint set from the color there, a RAW’s from its camera data.':
    '회색이어야 할 곳을 회색으로 만듭니다. 그곳의 색에서 사진의 색온도와 틴트를 정하고, RAW는 카메라 데이터에서 정합니다.',
  'What a blur by depth keeps in focus, set where the photo is pressed, from a box drawn on it, or on what is nearest toward the middle.':
    '깊이로 흐린 사진에서 또렷하게 남길 것을 정합니다. 사진을 누른 곳, 둘러 그린 상자, 또는 가운데에서 가장 가까운 것에 맞춥니다.',
  'Undoes what the photo’s lens did (distortion, color fringes, vignetting) from its measured profile, as Lightroom’s Enable Profile Corrections: the lens its file names, or one chosen; how much of each a slider.':
    '사진의 렌즈가 만든 왜곡, 색 번짐, 비네팅을 측정한 프로필로 되돌립니다(라이트룸의 프로필 교정 사용). 렌즈는 파일이 말하는 것이나 고른 것이고, 각각 얼마나 되돌릴지는 슬라이더입니다.',
  'Auto sync': '자동 동기화',
  'While on, each change to this photo’s settings is made on the chosen other photos too.':
    '켜 두는 동안 이 사진의 설정을 바꿀 때마다 고른 다른 사진에도 같이 바꿉니다.',
  'Export all': '모두 내보내기',
  'Every open photo’s file, in one ZIP.': '열린 모든 사진의 파일을 ZIP 하나로.',
  'Export with settings': '설정으로 내보내기',
  Print: '인쇄',
  'Chosen photos laid out on pages, a grid or a picture package, with borders, captions and cut guides: one PDF or a JPEG a page.':
    '고른 사진을 격자나 사진 패키지로 쪽에 배치합니다. 테두리·캡션·재단선까지 넣어 PDF 하나나 쪽마다 JPEG로 만듭니다.',
  Book: '책',
  'Chosen photos laid out as a book: a cover with a title, page layouts in turn, captions and page numbers; one PDF or a JPEG a page.':
    '고른 사진을 책으로 배치합니다. 제목이 있는 표지, 차례로 쓰는 쪽 레이아웃, 캡션과 쪽 번호까지 넣어 PDF 하나나 쪽마다 JPEG로 만듭니다.',
  'Web gallery': '웹 갤러리',
  'Chosen photos as a site of plain files: a grid of thumbnails and a page a photo, with captions; one ZIP to open or put on a web host.':
    '고른 사진을 파일만으로 된 사이트로 만듭니다. 썸네일 격자와 사진마다 한 페이지, 캡션까지 넣어 바로 열거나 웹 호스트에 올릴 ZIP 하나로 만듭니다.',
  'A photo as it was opened and as it is now in one picture: beside each other, stacked, or parted by a line, with words on each.':
    '사진을 연 그대로와 지금 모습을 그림 하나에 담습니다. 나란히, 위아래로, 또는 선 하나로 나누고 각각에 글을 넣습니다.',
  Slideshow: '슬라이드쇼',
  'Chosen photos a slide each, fitted or filling, with words, title slides and fades: a video, or a PDF a page a slide.':
    '고른 사진을 한 장씩 슬라이드로 맞추거나 채우고, 글·제목 슬라이드·페이드를 넣어 비디오나 슬라이드마다 한 쪽인 PDF로 만듭니다.',
  'Make pattern': '패턴 만들기',
  'Edit pattern': '패턴 고치기',
  'A pattern swatch made of the chosen artwork, which stays as it is; or that pattern, or a picture, put on shapes and paths as their fill, tiled as a grid, bricks or hexes.':
    '고른 아트워크로 패턴 견본을 만듭니다(아트워크는 그대로). 또는 그 패턴이나 그림을 모양·패스의 칠로 넣고 격자·벽돌·육각형으로 반복합니다.',
  'Graphic style': '그래픽 스타일',
  Pencil: '연필',
  'A line drawn by hand, made a path of a few smooth curves; closed when it ends where it began.':
    '손으로 그린 선을 부드러운 곡선 몇 개의 패스로 만듭니다. 시작한 곳에서 끝나면 닫힙니다.',
  Curvature: '곡률 도구',
  'A smooth path through the points clicked, round where they lie on a curve; a point given twice is a corner.':
    '누른 점들을 지나는 매끄러운 패스를 만듭니다. 곡선 위의 점들이면 둥글게 지나고, 같은 점을 두 번 주면 모퉁이입니다.',
  'Create trim marks': '재단 표시 만들기',
  'Replace contents': '내용 바꾸기',
  'A smart object, or Pixels, shows another picture instead, its transform, mask and style kept.':
    '고급 개체나 픽셀 레이어가 다른 그림을 보여 줍니다. 변형·마스크·스타일은 그대로입니다.',
  'Trim marks': '재단 표시',
  'Cut marks outside the corners of the layers picked, or of everything drawn, as a path on top; Japanese marks doubled at the bleed.':
    '고른 레이어나 그린 것 전체의 모서리 바깥에 재단 표시를 맨 위의 패스로 그립니다. 일본식 표시는 재단 여백에 한 번 더 그립니다.',
  'Arc, spiral and grids': '호·나선·격자',
  'Illustrator’s line tools: an arc between two points, a spiral winding in, a rectangular or polar grid in a box; each a path to edit.':
    '일러스트레이터의 선 도구입니다. 두 점 사이의 호, 안으로 감기는 나선, 상자 안의 사각형·극좌표 격자를 그리고, 모두 고칠 수 있는 패스입니다.',
  'Arc segment': '호',
  Spiral: '나선',
  'Rectangular grid': '사각형 격자',
  'Polar grid': '극좌표 격자',
  'Decontaminate colors': '색 번짐 제거',
  'Along the layer’s mask’s soft edge, takes the colors from those fully inside: a cut-out keeps no halo of its old background.':
    '레이어 마스크의 부드러운 가장자리에서 완전히 안쪽의 색을 가져옵니다. 오려 낸 것에 예전 배경의 테두리가 남지 않습니다.',
  'Stroke path': '패스 획',
  'Draws the brush along its outline, as strokes on a paint layer that stay strokes; it can fade in and out as a pen pressed.':
    '윤곽을 따라 브러시로 칠합니다. 칠 레이어에 획으로 남아 나중에 고칠 수 있고, 펜으로 누른 것처럼 처음과 끝을 가늘게 할 수 있습니다.',
  'Path eraser': '패스 지우개',
  'Takes away the parts of paths a drag passes over: a closed path opens there, an open one may fall in pieces.':
    '끌고 지나간 곳의 패스를 지웁니다. 닫힌 패스는 그곳에서 열리고, 열린 패스는 여러 조각이 될 수 있습니다.',
  'Smooth tool': '매끄럽게 도구',
  'Smooths the part of a path a drag passes over: its points made smooth, and those the curve can lose taken out.':
    '끌고 지나간 곳의 패스를 매끄럽게 합니다. 점을 부드럽게 하고, 곡선을 바꾸지 않고 뺄 수 있는 점은 뺍니다.',
  'Join tool': '연결 도구',
  'A scrub between two open ends of paths joins them.':
    '패스의 열린 두 끝 사이를 문지르면 둘을 잇습니다.',
  'Liquify tools': '유동화 도구',
  'Objects on path': '패스 위 개체',
  'Spreads them evenly along a path and keeps them there as it or they change, turned with it if asked.':
    '패스를 따라 고르게 늘어놓고, 패스나 개체가 바뀌어도 그 위에 둡니다. 원하면 패스 방향으로 돌립니다.',
  Blend: '블렌드',
  'Steps between two shapes, paths or texts, made again whenever either changes: smooth color, a number of steps or one every so far, along a straight way or a path.':
    '두 모양·패스·글자 사이의 단계입니다. 어느 한쪽이 바뀌면 다시 만들어지고, 매끄러운 색상·단계 수·간격으로, 곧은 길이나 패스를 따라 놓입니다.',
  'Illustrator’s Warp, Twirl, Pucker, Bloat, Scallop, Crystallize and Wrinkle: a brush that pushes, turns, draws in, pushes out or crumples the shapes and paths it passes over.':
    '일러스트레이터의 뒤틀기·돌리기·오목·볼록·조개·수정화·주름 도구입니다. 브러시가 지나가는 모양과 패스를 밀고, 돌리고, 오므리고, 부풀리고, 구깁니다.',
  Shaper: '셰이퍼',
  'A rough drawing made the shape it means: a line, rectangle, ellipse, polygon or triangle, drawn true and editable. What is no shape stays the line drawn.':
    '대충 그린 모양을 뜻하는 도형으로 반듯하게 만듭니다: 선, 사각형, 타원, 다각형, 삼각형. 그대로 고칠 수 있습니다. 도형이 아닌 것은 그은 선 그대로 남습니다.',
  'Blob brush': '물방울 브러시',
  'Paints filled shapes that join with the shapes of the same color they touch.':
    '칠한 곳이 채워진 모양이 되고, 닿은 같은 색 모양과 하나로 합쳐집니다.',
  'Eraser on shapes': '모양 지우개',
  'Cuts a stroke out of the filled shapes and paths it crosses.':
    '지나간 곳을 채워진 모양과 패스에서 잘라 냅니다.',
  Knife: '칼',
  'Cuts the filled shapes and paths along a drawn line into pieces.':
    '그은 선을 따라 채워진 모양과 패스를 조각으로 자릅니다.',
  'Shape builder': '모양 만들기',
  'Go over the pieces overlapping shapes make: they become one, or go. The shapes you don’t touch stay as they are.':
    '겹친 모양이 만든 조각 위를 지나가면 하나가 되거나 없어집니다. 지나가지 않은 모양은 그대로입니다.',
  'Part in front': '일부를 앞으로',
  'Draw round a part of a layer: it shows in front of everything there, and follows the layer.':
    '레이어의 한 부분을 둘러 그리면 그곳에서 맨 앞에 보이고, 원본을 고치면 따라 바뀝니다.',
  'Keeps its look by name, or puts a kept look on it; what follows a look changes when the look is redefined.':
    '모양새를 이름으로 저장하거나 저장한 모양새를 입힙니다. 모양새를 다시 정의하면 그것을 따르는 것도 같이 바뀝니다.',
  'Chosen photos as files made the same way: size, sharpening, a watermark, file names and metadata, or a preset.':
    '고른 사진을 같은 방식의 파일로 내보냅니다: 크기, 선명하게, 워터마크, 파일 이름과 메타데이터, 또는 사전 설정.',
  'Full size JPEG': '원본 크기 JPEG',
  'For email': '이메일용',
  'For the web': '웹용',
  'For print': '인쇄용',
  'More fills and outlines on a shape or text, each with its own paint, opacity and blend mode.':
    '도형이나 글자에 칠과 윤곽선을 더 얹습니다. 저마다 색, 불투명도, 블렌드 모드가 있습니다.',
  'Colors kept by name in the document, alone or in groups, from a file (.ase, .aco, CSS, HTML, SVG) too: put on layers, and those made to be followed change everything they are on.':
    '이름을 붙여 문서에 둔 색입니다. 묶음으로 두거나 파일(.ase, .aco, CSS, HTML, SVG)에서 가져올 수 있습니다. 레이어에 씌우고, 따라 바뀌게 한 색을 고치면 쓰인 곳이 모두 바뀝니다.',
  'Each color the design uses changed into another wherever it is, or every hue turned and all of them made more or less vivid and light.':
    '디자인에 쓰인 색을 하나씩 다른 색으로 바꾸면 그 색이 있는 곳이 모두 바뀝니다. 모든 색의 색상, 채도, 명도를 함께 옮길 수도 있습니다.',
  'Fit to the background': '배경에 맞추기',
  'Real size': '실제 크기',
  'How tall a picture put on the photo stands on its ground, in meters, and as tall as it is said to be: by the photo’s horizon, found or put by hand.':
    '사진에 올린 그림이 땅에 서면 몇 미터인지 보고, 적은 키대로 크기를 맞춥니다. 사진의 지평선은 찾아 주거나 손으로 정합니다.',
  'Makes a picture put on the photo belong there: its colors, light and grain as what is behind it, and that light round its edge; its focus and a shadow on the ground too, when asked.':
    '올린 그림을 그 자리에 있던 것처럼 만듭니다. 색과 빛, 그레인을 뒤의 사진에 맞추고 뒤의 빛이 가장자리에 번지게 합니다. 원하면 초점도 맞추고 바닥에 그림자도 드리웁니다.',
  'Find by name': '이름으로 찾기',
  'Selects things by what they are called, in Korean or English: every chair, a red umbrella. Each can be left out or put back.':
    '이름이 같은 것을 한국어나 영어로 찾아 고릅니다: 모든 의자, 빨간 우산. 하나씩 빼거나 다시 넣을 수 있습니다.',
  'Paints a pattern where a brush goes (Pattern Stamp): strokes apart meet in one pattern, whose kind, color and size change after.':
    '붓이 지나는 곳에 패턴을 칠합니다(패턴 도장). 따로 그은 획도 한 패턴으로 이어지고, 종류와 색과 크기는 나중에도 바꿀 수 있습니다.',
  'As path': '경로로',
  'The selection’s edge as a path of few points, to edit, fill or draw along, on a new layer.':
    '선택의 가장자리를 점이 적은 경로로 만들어 새 레이어에 놓습니다. 고치고, 칠하고, 따라 그릴 수 있습니다.',
  'Video of the work': '작업 과정 영상',
  'How the photo was made, as a video as long as asked: every edit its history has, strokes as they were drawn and moves as they went, of all of it or closer to each edit.':
    '사진을 만든 과정을 정한 길이의 영상으로. 기록에 있는 편집마다, 그린 획은 그려지는 대로, 옮긴 것은 지나가며, 전체를 보이거나 고치는 곳으로 다가갑니다.',
  'Evens the darkness and the color the lens and the sensor made toward the edges, by a photo of plain white paper taken with the same lens, as Lightroom’s Flat-Field Correction.':
    '같은 렌즈로 찍은 흰 종이 사진으로 렌즈와 센서가 만든 가장자리의 어두움과 색을 고르게 합니다. 라이트룸의 플랫 필드 교정과 같습니다.',
  'Heal dust': '먼지 지우기',
  'Finds the dust that lay on the camera’s sensor, soft round specks in a sky or on a wall, and heals it together. Pasted on other photos, it is looked for in each.':
    '카메라 센서에 앉은 먼지, 곧 하늘이나 벽에 비친 흐리고 둥근 점을 찾아 한꺼번에 지웁니다. 다른 사진에 붙이면 그 사진에서 다시 찾습니다.',
};
