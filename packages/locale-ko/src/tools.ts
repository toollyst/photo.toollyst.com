import type { Messages } from './messages';

// packages/engine-tools: tool names and descriptions, their fields and summaries, recipes, ready-made layers and samples.
//
// Four slider ends of the recipes are English words another file says with
// another meaning ("Light" the theme, "Dark" the theme, "Clear" the button,
// "Solid" the outline style). They are here in the `slider-end` context, for
// whoever shows a slider's ends to ask with: t(end, undefined, 'slider-end').
export const tools: Messages = {
  // ── Tools: names and descriptions ──────────────────────────────────────

  // Edit
  'Compress Image': '이미지 압축',
  'Make a photo smaller in file size while it still looks sharp. Lower the quality until the size is right.':
    '사진을 선명하게 유지하면서 파일 크기를 줄입니다. 원하는 크기가 될 때까지 품질을 낮추세요.',
  'Compress to Size': '용량 맞춰 압축',
  'Get a photo under a file size limit, such as 100 KB for an online form. The best quality that fits is picked for you.':
    '온라인 양식의 100 KB 같은 파일 크기 제한에 맞춰 사진을 줄입니다. 제한 안에서 가장 좋은 품질을 자동으로 고릅니다.',
  'Compress to 20 KB': '20 KB로 압축',
  'Get a photo, signature or small ID picture under 20 KB for an online form. Quality and, if needed, pixel size are reduced for you.':
    '온라인 양식에 낼 사진, 서명, 작은 증명사진을 20 KB 이하로 줄입니다. 품질을 낮추고, 필요하면 픽셀 크기도 자동으로 줄입니다.',
  'Compress to 50 KB': '50 KB로 압축',
  'Get a photo under 50 KB for an application form or profile upload, at the best quality that fits.':
    '지원서나 프로필 업로드용으로 사진을 50 KB 이하로 줄입니다. 그 안에서 가장 좋은 품질로 저장합니다.',
  'Compress to 100 KB': '100 KB로 압축',
  'Get a photo under 100 KB, the most common upload limit on forms, at the best quality that fits.':
    '양식에서 가장 흔한 업로드 제한인 100 KB 이하로 사진을 줄입니다. 그 안에서 가장 좋은 품질로 저장합니다.',
  'Compress to 500 KB': '500 KB로 압축',
  'Get a photo under 500 KB for email, marketplaces or websites, usually without shrinking its pixel size.':
    '이메일, 오픈마켓, 웹사이트용으로 사진을 500 KB 이하로 줄입니다. 대개 픽셀 크기는 그대로입니다.',
  'Resize Image': '이미지 크기 조절',
  'Change the size of a photo in pixels or by percentage. Keep its shape, or fit it to an exact size.':
    '사진 크기를 픽셀이나 퍼센트로 바꿉니다. 비율을 유지하거나 정확한 크기에 맞출 수 있습니다.',
  'Upscale Image': '이미지 업스케일',
  'Make a small or low-resolution photo 2 or 4 times larger with AI that runs on your device. It draws real detail instead of blur, so the photo prints sharper.':
    '작거나 해상도가 낮은 사진을 기기에서 실행되는 AI로 2배나 4배 키웁니다. 흐릿하게 늘리지 않고 실제 디테일을 그려서 인쇄해도 선명합니다.',
  'Crop Image': '이미지 자르기',
  'Cut a photo down to the part you want. Drag the frame on the photo, or pick a ratio such as 1:1 or 16:9.':
    '사진에서 원하는 부분만 남기고 잘라냅니다. 사진 위의 프레임을 끌거나 1:1, 16:9 같은 비율을 고르세요.',
  'Remove Background': '배경 제거',
  'Cut out the person or object in a photo with AI that runs on your device. Keep the background transparent, or fill it with a color.':
    '기기에서 실행되는 AI로 사진 속 사람이나 물체만 오려 냅니다. 배경을 투명하게 두거나 색으로 채울 수 있습니다.',
  'Change Background Color': '배경색 바꾸기',
  'Replace the background of a photo with white or any color. AI finds the person or object on your device.':
    '사진의 배경을 흰색이나 원하는 색으로 바꿉니다. AI가 기기에서 사람이나 물체를 찾습니다.',
  'Center Product Photo': '제품 사진 가운데 맞추기',
  'Center the product in a square or any ratio with the same margin on every side, at the size Amazon, Etsy or Naver Smartstore asks for. AI finds the product on your device.':
    '제품을 정사각형이나 원하는 비율 가운데에 사방 같은 여백으로 놓고, 아마존·Etsy·네이버 스마트스토어가 요구하는 크기로 맞춥니다. AI가 기기에서 제품을 찾습니다.',
  'No resize': '크기 그대로',
  'Amazon · 2000×2000': '아마존 · 2000×2000',
  'Etsy · 2667×2000': 'Etsy · 2667×2000',
  'Naver Smartstore · 1000×1000': '네이버 스마트스토어 · 1000×1000',
  '{shape} · {margin}% margin': '{shape} · 여백 {margin}%',
  'Resize for Social Media': 'SNS용 크기 조절',
  'Fit a photo to the exact size Instagram, TikTok, YouTube, X, Facebook, LinkedIn or Pinterest expects. Crop to fill, or keep the whole photo with padding.':
    'Instagram, TikTok, YouTube, X, Facebook, LinkedIn, Pinterest가 요구하는 정확한 크기에 사진을 맞춥니다. 잘라서 채우거나, 여백을 두고 사진 전체를 유지할 수 있습니다.',
  'Passport Photo': '여권 사진',
  'Crop a photo to the exact passport, visa or ID photo size, ready to upload or print at 300 dpi.':
    '사진을 여권, 비자, 증명사진 규격에 정확히 맞춰 자릅니다. 바로 업로드하거나 300 dpi로 인쇄할 수 있습니다.',
  'Rotate & Flip': '회전 및 뒤집기',
  'Turn a photo the right way up, mirror it, or straighten a tilted horizon.':
    '사진을 똑바로 돌리거나, 좌우로 뒤집거나, 기울어진 수평선을 바로잡습니다.',
  'Add Border': '테두리 추가',
  'Put a border or frame around a photo, in any color, with square or rounded corners.':
    '사진 둘레에 원하는 색의 테두리나 프레임을 두릅니다. 모서리는 각지게 하거나 둥글게 할 수 있습니다.',
  'Round Corners': '둥근 모서리',
  'Give a photo rounded corners. The corners stay transparent, so it is saved as PNG.':
    '사진의 모서리를 둥글게 만듭니다. 모서리가 투명하게 남으므로 PNG로 저장됩니다.',
  'Circle Crop': '원형 자르기',
  'Cut a photo into a circle, ready for a profile picture. Drag the frame to pick the face or subject.':
    '프로필 사진으로 쓰기 좋게 사진을 원형으로 자릅니다. 프레임을 끌어 얼굴이나 피사체를 고르세요.',
  'Fit Without Cropping': '자르지 않고 맞추기',
  'Pad a photo to a square or any other ratio so nothing gets cut off, for Instagram and other feeds.':
    'Instagram 같은 피드에서 잘리는 부분이 없도록, 여백을 넣어 사진을 정사각형이나 다른 비율로 맞춥니다.',
  'Polaroid Frame': '폴라로이드 프레임',
  'Put a photo in an instant-film frame with a wide bottom edge and an optional handwritten caption.':
    '아래쪽이 넓은 즉석 필름 프레임에 사진을 넣습니다. 손글씨 캡션도 넣을 수 있습니다.',
  'Flip Image': '이미지 뒤집기',
  'Mirror a photo left to right, or flip it upside down, such as to fix a mirrored selfie.':
    '사진을 좌우로 뒤집거나 위아래로 뒤집습니다. 좌우가 바뀐 셀카를 바로잡을 때 씁니다.',
  'Rotate Image': '이미지 회전',
  'Rotate a photo by 90 or 180 degrees, or by any small angle to straighten it.':
    '사진을 90도나 180도로 돌리거나, 작은 각도로 돌려 수평을 맞춥니다.',

  // Adjust
  'Adjust Light & Color': '빛과 색 보정',
  'Fix a dark, flat or off-color photo with exposure, contrast, highlights, shadows, saturation and white balance sliders.':
    '어둡거나 밋밋하거나 색이 틀어진 사진을 노출, 대비, 하이라이트, 섀도, 채도, 화이트 밸런스 슬라이더로 바로잡습니다.',
  'Highlights & Shadows': '하이라이트 및 섀도',
  'Bring back detail in a bright sky or a dark face without changing the rest of the photo.':
    '사진의 나머지는 그대로 두고, 밝은 하늘이나 어두운 얼굴의 디테일을 되살립니다.',
  'HSL Color Mixer': 'HSL 색 혼합',
  'Change one color at a time: make a sky bluer, grass less yellow, or skin tones brighter, and leave the other colors alone.':
    '한 번에 한 가지 색만 바꿉니다. 하늘을 더 파랗게, 잔디의 노란 기를 덜하게, 피부 톤을 더 밝게 하고 다른 색은 그대로 둡니다.',
  'Tone Curve': '톤 커브',
  'Bend the curve to set contrast, lift or crush the blacks, or tint the shadows and highlights one channel at a time.':
    '커브를 구부려 대비를 정하고, 블랙을 띄우거나 누르고, 채널별로 섀도와 하이라이트에 색을 입힙니다.',
  'Apply LUT': 'LUT 적용',
  'Load a .cube LUT file and give the photo its color grade, then dial the strength down to taste.':
    '.cube LUT 파일을 불러와 그 색 보정을 사진에 입히고, 강도를 취향에 맞게 낮춥니다.',
  'White Balance': '화이트 밸런스',
  'Take a color cast off a photo: put the frame on something that should be white or grey, like a white background, and it turns neutral.':
    '사진의 색 치우침을 걷어 냅니다. 흰 배경처럼 흰색이나 회색이어야 할 곳에 프레임을 두면 중립색이 됩니다.',
  'Match Color': '색감 맞추기',
  'Make a photo take the colors and light of another one, so a set of shots looks like it was taken together.':
    '사진이 다른 사진의 색과 빛을 따라가게 해서, 여러 장이 한자리에서 찍은 것처럼 보이게 합니다.',
  'Auto Enhance': '자동 보정',
  'Fix a flat, dull or tinted photo in one step: the tones are stretched, color casts removed and detail sharpened.':
    '밋밋하거나 칙칙하거나 색이 치우친 사진을 한 번에 바로잡습니다. 톤을 넓히고, 색 치우침을 없애고, 디테일을 선명하게 합니다.',
  'Change Hue': '색상 바꾸기',
  'Turn every color in a photo around the color wheel, and make them richer or more muted.':
    '사진의 모든 색을 색상환을 따라 돌리고, 더 진하게 또는 더 차분하게 만듭니다.',
  'Sharpen Image': '이미지 선명하게',
  'Make a soft photo look crisper by bringing out edges and fine detail.':
    '가장자리와 미세한 디테일을 살려 흐릿한 사진을 더 또렷하게 만듭니다.',
  'Reduce Noise': '노이즈 줄이기',
  'Clean up grainy night and indoor photos and blocky JPEGs with AI that runs on your device, keeping the detail of skin and fabric.':
    '기기에서 실행되는 AI로 자글자글한 야간·실내 사진과 깍두기 진 JPEG를 깨끗하게 만듭니다. 피부와 옷감의 디테일은 지킵니다.',

  // Effects
  'Photo Filters': '사진 필터',
  'Give a photo a look in one click: film, vintage, faded, golden hour, black and white and more, at any strength.':
    '클릭 한 번으로 사진에 색감을 입힙니다. 필름, 빈티지, 페이드, 골든 아워, 흑백 등을 원하는 강도로 적용합니다.',
  'Black & White': '흑백',
  'Turn a color photo into black and white: soft grayscale, high-contrast noir or warm sepia.':
    '컬러 사진을 흑백으로 바꿉니다. 부드러운 그레이스케일, 대비가 강한 누아르, 따뜻한 세피아가 있습니다.',
  'Film Effect': '필름 효과',
  'Make a digital photo look shot on film: soft faded color, grain and a gentle vignette.':
    '디지털 사진을 필름으로 찍은 것처럼 만듭니다. 부드럽게 바랜 색, 그레인, 은은한 비네팅이 들어갑니다.',
  'Y2K Digicam Effect': 'Y2K 디카 효과',
  'Make a photo look taken on an early 2000s digital camera: bright flash look, cool colors, crisp noise and an orange date stamp.':
    '2000년대 초반 디지털카메라로 찍은 것처럼 만듭니다. 밝은 플래시 느낌, 차가운 색, 또렷한 노이즈, 주황색 날짜 스탬프가 들어갑니다.',
  'Disposable Camera Effect': '일회용 카메라 효과',
  'Turn a phone photo into a disposable camera shot: warm faded color, heavy grain, dark corners, and a date stamp you can move and restyle.':
    '휴대폰 사진을 일회용 카메라로 찍은 것처럼 바꿉니다. 따뜻하게 바랜 색, 거친 그레인, 어두운 모서리에, 옮기고 꾸밀 수 있는 날짜 스탬프가 붙습니다.',
  'Duotone Effect': '듀오톤 효과',
  'Turn a photo into two colors, one for the shadows and one for the highlights, for a bold poster look.':
    '사진을 섀도의 색 하나와 하이라이트의 색 하나, 두 가지 색으로 바꿔 강렬한 포스터 느낌을 냅니다.',
  'Blur Image': '이미지 블러',
  'Blur a whole photo, or only part of it such as a face, a license plate or the background.':
    '사진 전체를 흐리게 하거나, 얼굴, 번호판, 배경 같은 일부만 흐리게 합니다.',
  'Blur Face': '얼굴 블러',
  'Hide a face, a license plate or a name in a photo by blurring just that spot.':
    '사진 속 얼굴, 번호판, 이름을 그 부분만 흐리게 해서 가립니다.',
  'Blur Background': '배경 블러',
  'Keep the person or object sharp and blur everything behind it, like a camera’s portrait mode. AI finds the subject on your device.':
    '카메라의 인물 사진 모드처럼 사람이나 물체는 선명하게 두고 그 뒤를 모두 흐리게 합니다. AI가 기기에서 피사체를 찾습니다.',
  'Pixelate Image': '이미지 모자이크',
  'Pixelate a photo or just a part of it to hide faces, names or numbers with a mosaic.':
    '사진 전체나 일부를 모자이크로 처리해 얼굴, 이름, 숫자를 가립니다.',
  'Tilt-Shift Effect': '틸트 시프트 효과',
  'Make a scene look like a tiny model: keep a band in focus, blur above and below it and boost the color.':
    '풍경을 작은 모형처럼 보이게 합니다. 띠 모양의 영역만 선명하게 두고 그 위아래를 흐리게 하며 색을 진하게 합니다.',
  'Add Film Grain': '필름 그레인 추가',
  'Add fine or coarse film grain to a photo, in gray or color, for an analog texture.':
    '사진에 곱거나 거친 필름 그레인을 회색 또는 컬러로 더해 아날로그 질감을 냅니다.',
  'Add Vignette': '비네팅 추가',
  'Darken or lighten the edges of a photo so the eye goes to the subject.':
    '사진 가장자리를 어둡게 또는 밝게 해서 시선이 피사체로 가게 합니다.',
  'Pixel Art': '픽셀 아트',
  'Turn a photo into retro 8-bit pixel art with chunky pixels and a small color palette.':
    '사진을 큼직한 픽셀과 적은 색으로 된 레트로 8비트 픽셀 아트로 바꿉니다.',
  'Invert Colors': '색 반전',
  'Flip every color to its opposite for a negative image, or blend it in partway.':
    '모든 색을 반대색으로 뒤집어 네거티브 이미지를 만들거나, 일부만 섞습니다.',
  'Tint Photo': '사진 틴트',
  'Wash a whole photo in one color, like a blue, rose or amber monochrome, keeping its light and shade.':
    '사진 전체를 파랑, 장밋빛, 호박색 같은 한 가지 색으로 물들입니다. 밝고 어두운 정도는 그대로 유지됩니다.',
  'Light Leak': '빛샘',
  'Add a warm glow bleeding in from a corner, like light leaking into an old film camera.':
    '오래된 필름 카메라에 빛이 새어 든 것처럼, 모서리에서 번져 드는 따뜻한 빛을 더합니다.',
  'Gradient Overlay': '그라데이션 오버레이',
  'Lay a two-color gradient over a photo, linear or radial, and choose how it mixes: lighten, darken, color and more.':
    '사진 위에 두 가지 색의 선형 또는 방사형 그라데이션을 얹고, 밝게, 어둡게, 색 등 섞이는 방식을 고릅니다.',
  'Glitch Effect': '글리치 효과',
  'Break a photo up like a corrupted screen: color channels pulled apart, torn slices and scan lines.':
    '고장 난 화면처럼 사진을 깨뜨립니다. 색 채널이 어긋나고, 조각이 찢기고, 주사선이 생깁니다.',
  'VHS Effect': 'VHS 효과',
  'Make a photo look like a paused VHS tape: washed-out color, color bleed, scan lines, noise and a PLAY label.':
    '사진을 일시 정지한 VHS 테이프처럼 만듭니다. 물 빠진 색, 색 번짐, 주사선, 노이즈에 PLAY 라벨이 붙습니다.',
  'Halftone Effect': '하프톤 효과',
  'Turn a photo into printed dots like a newspaper or pop-art poster, with your own ink and paper colors.':
    '사진을 신문이나 팝아트 포스터처럼 인쇄 망점으로 바꿉니다. 잉크와 종이 색을 직접 고를 수 있습니다.',
  'Photo to Sketch': '사진을 스케치로',
  'Turn a photo into a pencil drawing, in graphite gray or colored pencil, with fine or broad lines.':
    '사진을 연필 그림으로 바꿉니다. 흑연 회색이나 색연필로, 가는 선이나 굵은 선으로 그립니다.',
  'Mirror Effect': '미러 효과',
  'Make a photo symmetrical by reflecting one half onto the other, or one quarter into all four corners.':
    '사진의 한쪽 절반을 반대쪽에, 또는 4분의 1을 네 모서리에 반사해 대칭으로 만듭니다.',

  // Text
  'Add Text to Photo': '사진에 텍스트 추가',
  'Write a caption or title on a photo. Pick the font, size, color and position, with an outline, shadow or box behind it.':
    '사진에 캡션이나 제목을 씁니다. 글꼴, 크기, 색, 위치를 고르고 윤곽선, 그림자, 텍스트 뒤 상자를 넣을 수 있습니다.',
  'Meme Generator': '밈 만들기',
  'Make a classic meme from any photo: bold white top and bottom text with a black outline.':
    '어떤 사진으로든 클래식한 밈을 만듭니다. 검은 윤곽선이 있는 굵은 흰색 텍스트가 위아래에 들어갑니다.',
  'Watermark Photo': '사진 워터마크',
  'Protect a photo with your name or site as a see-through watermark, once in a corner or tiled across the whole image.':
    '이름이나 사이트 주소를 반투명 워터마크로 넣어 사진을 보호합니다. 모서리에 하나만 넣거나 이미지 전체에 반복해 넣을 수 있습니다.',
  'Add Date Stamp': '날짜 스탬프 추가',
  'Add an orange film camera date stamp to the corner of a photo, with any date you like.':
    '사진 모서리에 필름 카메라의 주황색 날짜 스탬프를 원하는 날짜로 넣습니다.',

  // Combine & split
  'Photo Collage': '사진 콜라주',
  'Put several open photos together in a grid or mosaic, with gaps, margins, rounded corners and a background color.':
    '열린 사진 여러 장을 격자나 모자이크로 모읍니다. 간격, 여백, 둥근 모서리, 배경 색을 정할 수 있습니다.',
  'Photo Booth Strip': '네컷사진',
  'Make a photo booth strip from three or four photos, with a colored frame and a caption at the bottom.':
    '사진 서너 장으로 포토부스 스트립을 만듭니다. 색 프레임과 아래쪽 캡션이 들어갑니다.',
  'Merge Images': '이미지 합치기',
  'Join photos into one image side by side or top to bottom, each kept whole at its own shape.':
    '사진들을 좌우로 나란히 또는 위에서 아래로 이어 이미지 한 장으로 합칩니다. 각 사진은 잘리지 않고 제 비율 그대로 들어갑니다.',
  'Add Logo to Photo': '사진에 로고 추가',
  'Put your logo, a sticker or another picture on a photo, then drag it into place, resize it and turn it.':
    '사진 위에 로고, 스티커, 다른 그림을 올린 뒤 끌어서 자리를 잡고 크기를 바꾸고 돌립니다.',
  'Carousel Splitter': '캐러셀 분할',
  'Cut a wide photo or panorama into equal slides for a seamless Instagram carousel that scrolls as one picture.':
    '넓은 사진이나 파노라마를 같은 크기의 슬라이드로 잘라, 한 장처럼 이어서 넘어가는 Instagram 캐러셀을 만듭니다.',
  'Split Image into Grid': '이미지 그리드 분할',
  'Cut one photo into a grid of tiles, such as a 3 × 3 Instagram profile grid, and download them numbered in order.':
    '사진 한 장을 3 × 3 Instagram 프로필 그리드처럼 여러 타일로 자르고, 순서대로 번호를 붙여 다운로드합니다.',
  'Image to PDF': '이미지를 PDF로',
  'Put one or more photos into a single PDF, one photo per page, on A4, Letter or pages the size of each photo.':
    '사진 한 장 이상을 PDF 하나로 만듭니다. 한 페이지에 사진 한 장씩, A4, 레터 또는 사진 크기의 페이지에 넣습니다.',
  'JPG to PDF': 'JPG를 PDF로',
  'Turn JPG photos into one PDF file, one photo per page, ready to email or upload.':
    'JPG 사진들을 한 페이지에 한 장씩 PDF 파일 하나로 만듭니다. 바로 이메일로 보내거나 업로드할 수 있습니다.',
  'PNG to PDF': 'PNG를 PDF로',
  'Turn PNG images and screenshots into one PDF file, one image per page.':
    'PNG 이미지와 스크린샷을 한 페이지에 한 장씩 PDF 파일 하나로 만듭니다.',

  // Convert
  'Convert Image': '이미지 변환',
  'Change a photo to JPEG, PNG or WebP. Transparent areas get a background color when the format has no transparency.':
    '사진을 JPEG, PNG, WebP로 바꿉니다. 투명도가 없는 형식에서는 투명한 부분이 배경 색으로 채워집니다.',
  'Remove Metadata': '메타데이터 삭제',
  'Save a copy of a photo without its hidden details: GPS location, camera, date taken and other EXIF data.':
    '사진에 숨어 있는 정보(GPS 위치, 카메라, 촬영 날짜, 그 밖의 EXIF 데이터)를 뺀 사본을 저장합니다.',
  'HEIC to JPG': 'HEIC를 JPG로',
  'Convert iPhone HEIC photos into JPG files that open on Windows, Android and every upload form.':
    'iPhone의 HEIC 사진을 Windows, Android, 모든 업로드 양식에서 열리는 JPG 파일로 변환합니다.',
  'PNG to JPG': 'PNG를 JPG로',
  'Convert PNG images to JPG to make them much smaller. Transparent areas get a background color you choose.':
    'PNG 이미지를 JPG로 변환해 파일 크기를 크게 줄입니다. 투명한 부분은 고른 배경 색으로 채워집니다.',
  'JPG to PNG': 'JPG를 PNG로',
  'Convert JPG photos to lossless PNG so later edits add no more compression.':
    'JPG 사진을 무손실 PNG로 변환해, 이후 편집에서 압축 손실이 더 생기지 않게 합니다.',
  'WebP to JPG': 'WebP를 JPG로',
  'Convert WebP images saved from the web into JPG files that every app and site accepts.':
    '웹에서 저장한 WebP 이미지를 모든 앱과 사이트에서 받는 JPG 파일로 변환합니다.',
  'WebP to PNG': 'WebP를 PNG로',
  'Convert WebP images into PNG files, keeping transparency and every pixel.':
    'WebP 이미지를 투명도와 모든 픽셀을 그대로 유지한 PNG 파일로 변환합니다.',
  'JPG to WebP': 'JPG를 WebP로',
  'Convert JPG photos to WebP, which looks the same at a smaller size and makes web pages load faster.':
    'JPG 사진을 WebP로 변환합니다. 같은 화질에 파일이 더 작아 웹 페이지가 더 빨리 열립니다.',
  'PNG to WebP': 'PNG를 WebP로',
  'Convert PNG images to WebP to cut the file size a lot while keeping transparency.':
    'PNG 이미지를 WebP로 변환해 투명도는 유지하면서 파일 크기를 크게 줄입니다.',

  // ── Tools: field labels, hints and options they write themselves ───────

  // Compress
  'PNG files shrink much more as JPEG or WebP.':
    'PNG 파일은 JPEG나 WebP로 바꾸면 훨씬 더 작아집니다.',
  'Same as original': '원본과 같게',
  'Size limit': '용량 제한',

  // Crop, social media sizes, passport photo
  'Drag the frame or its handles on the photo.':
    '사진 위에서 프레임이나 핸들을 끌어 조절하세요.',
  'Drag the frame on the photo.': '사진 위의 프레임을 끌어 조절하세요.',
  Size: '크기',
  'Instagram square · 1080×1080': 'Instagram 정사각형 · 1080×1080',
  'Instagram portrait · 1080×1350': 'Instagram 세로 · 1080×1350',
  'Instagram landscape · 1080×566': 'Instagram 가로 · 1080×566',
  'Story or Reel · 1080×1920': '스토리·릴스 · 1080×1920',
  'YouTube thumbnail · 1280×720': 'YouTube 썸네일 · 1280×720',
  'YouTube banner · 2560×1440': 'YouTube 배너 · 2560×1440',
  'X post · 1600×900': 'X 게시물 · 1600×900',
  'X header · 1500×500': 'X 헤더 · 1500×500',
  'Facebook post · 1200×630': 'Facebook 게시물 · 1200×630',
  'Facebook cover · 851×315': 'Facebook 커버 · 851×315',
  'LinkedIn post · 1200×627': 'LinkedIn 게시물 · 1200×627',
  'LinkedIn banner · 1584×396': 'LinkedIn 배너 · 1584×396',
  'Pinterest pin · 1000×1500': 'Pinterest 핀 · 1000×1500',
  // The same names alone, in the summary.
  'Instagram square': 'Instagram 정사각형',
  'Instagram portrait': 'Instagram 세로',
  'Instagram landscape': 'Instagram 가로',
  'Story or Reel': '스토리·릴스',
  'YouTube thumbnail': 'YouTube 썸네일',
  'YouTube banner': 'YouTube 배너',
  'X post': 'X 게시물',
  'X header': 'X 헤더',
  'Facebook post': 'Facebook 게시물',
  'Facebook cover': 'Facebook 커버',
  'LinkedIn post': 'LinkedIn 게시물',
  'LinkedIn banner': 'LinkedIn 배너',
  'Pinterest pin': 'Pinterest 핀',
  Fit: '맞춤',
  'Crop to fill': '잘라서 채우기',
  'Fit with padding': '여백 두고 맞춤',
  'Drag the frame on the photo to choose what stays in.':
    '사진 위의 프레임을 끌어 남길 부분을 고르세요.',
  'Photo size': '사진 크기',
  '35 × 45 mm · Korea passport': '35 × 45 mm · 한국 여권',
  '3 × 4 cm · Korea résumé': '3 × 4 cm · 반명함 (이력서)',
  '2 × 2 in · US passport': '2 × 2 in · 미국 여권',
  '35 × 45 mm · Japan passport': '35 × 45 mm · 일본 여권',
  '35 × 45 mm · France ID, passport': '35 × 45 mm · 프랑스 신분증·여권',
  '33 × 48 mm · China visa': '33 × 48 mm · 중국 비자',
  '50 × 70 mm · Canada passport': '50 × 70 mm · 캐나다 여권',
  'Drag the frame so the head sits in the middle, with a little space above it.':
    '머리가 가운데에 오고 그 위에 여백이 조금 남도록 프레임을 끄세요.',
  'File size limit': '파일 용량 제한',
  'For an online form. The JPEG is saved at the best quality under this size, at the same pixels. 0 for no limit.':
    '온라인 제출용입니다. 픽셀 크기는 그대로 두고, 이 용량 안에서 가장 좋은 화질의 JPEG로 저장합니다. 0이면 제한이 없습니다.',

  // Borders and frames
  'Corner color': '모서리 색',
  'Outside color': '바깥 색',
  'Padding color': '여백 색',
  'Extra margin': '추가 여백',
  'Frame color': '프레임 색',
  Caption: '캡션',

  // Light and color
  Darker: '어둡게',
  Brighter: '밝게',
  Flatter: '밋밋하게',
  Punchier: '강렬하게',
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
  Classic: '클래식',
  Noir: '누아르',
  Sepia: '세피아',
  'Film stock': '필름 종류',
  'Everyday color': '일상 컬러',
  Vintage: '빈티지',
  Faded: '페이드',
  Golden: '골든',
  'Black & white': '흑백',
  'Color strength': '색 강도',
  Grain: '그레인',
  'Dark corners': '어두운 모서리',
  'Flash brightness': '플래시 밝기',
  'Sensor noise': '센서 노이즈',
  'Color cast': '색 치우침',
  'Date stamp': '날짜 스탬프',
  Colors: '색 조합',
  Sunset: '노을',
  Ocean: '바다',
  Rose: '로즈',
  Forest: '숲',
  Pop: '팝',
  Custom: '직접 지정',

  // Blur and other effects
  'Drag the frame over the face or plate.':
    '프레임을 얼굴이나 번호판 위로 끄세요.',
  'Sharp band': '선명한 띠',
  'Drag the band over what should stay sharp.':
    '선명하게 남길 곳 위로 띠를 끄세요.',
  Blur: '블러',
  'Blur fade': '블러 번짐',
  'Color boost': '색 강조',
  'Tint amount': '틴트 양',
  From: '시작 위치',
  'Top left': '왼쪽 위',
  'Top right': '오른쪽 위',
  'Bottom left': '왼쪽 아래',
  'Bottom right': '오른쪽 아래',
  Color: '색',
  Variation: '변형',
  'Try other numbers for a different tear pattern.':
    '숫자를 바꾸면 찢기는 모양이 달라집니다.',
  'Color bleed': '색 번짐',
  Noise: '노이즈',
  Label: '라벨',

  // Text
  'Top text': '위 텍스트',
  'Bottom text': '아래 텍스트',
  'Text size': '텍스트 크기',
  'Text color': '텍스트 색',
  'Watermark text': '워터마크 텍스트',
  Date: '날짜',
  'Type any date or text.': '원하는 날짜나 텍스트를 입력하세요.',

  // Combine & split
  'Side by side': '좌우 나란히',
  Stacked: '위아래로',
  'Three across': '가로 3장',
  'One big, two small': '1장 크게, 2장 작게',
  'One wide, three below': '1장 넓게, 아래 3장',
  Photos: '사진',
  '4 photos': '4장',
  '3 photos': '3장',
  '2 strips of 4': '4장 2줄',
  'Photo shape': '사진 비율',
  Direction: '방향',
  'Top to bottom': '위에서 아래로',
  Logo: '로고',
  Position: '위치',
  Slides: '슬라이드 수',
  'Slide shape': '슬라이드 비율',
  '4:5 fills the most of the feed. 1:1 is a classic square.':
    '4:5가 피드를 가장 넓게 채웁니다. 1:1은 기본 정사각형입니다.',
  'Drag the frame to choose the part of the panorama to use.':
    '프레임을 끌어 파노라마에서 쓸 부분을 고르세요.',
  'Tile shape': '타일 비율',
  'Instagram profiles show tiles as 3:4. Keep the photo’s shape to split it as it is.':
    'Instagram 프로필은 타일을 3:4로 보여 줍니다. 사진 비율을 유지하면 있는 그대로 나눕니다.',
  'Keep shape': '비율 유지',
  'Drag the frame to choose the part of the photo to split.':
    '프레임을 끌어 사진에서 나눌 부분을 고르세요.',

  // Convert
  'Convert to': '변환 형식',
  'JPEG and WebP photos are saved again at this quality. PNG stays lossless.':
    'JPEG와 WebP 사진은 이 품질로 다시 저장됩니다. PNG는 무손실 그대로입니다.',
  Background: '배경',
  Transparent: '투명',

  // ── Summaries: the line under a layer's name ──────────────────────────

  'No change': '변경 없음',
  '{count} more': '외 {count}개',
  '{count} changes': '변경 {count}개',
  'Original format': '원본 형식',

  '{size}% border': '테두리 {size}%',
  'Grain {amount}% · size {size}': '그레인 {amount}% · 크기 {size}',
  'Logo · {opacity}%': '로고 · {opacity}%',
  'Open a logo too': '로고도 여세요',
  'Whole photo': '사진 전체',
  'From the frame': '프레임에서',
  'Whole photo · {strength}%': '사진 전체 · {strength}%',
  'From the frame · {strength}%': '프레임에서 · {strength}%',
  'Color {color}% · light {light}%': '색 {color}% · 밝기 {light}%',
  'Open a reference too': '기준 사진도 여세요',
  'Light edges {amount}': '밝은 가장자리 {amount}',
  'Vignette {amount}': '비네팅 {amount}',
  'No LUT yet': 'LUT 없음',
  'Auto tones and color': '톤과 색 자동',
  'Auto tones': '톤 자동',
  'Background blur {blur}%': '배경 블러 {blur}%',
  'Blur {radius}% inside the frame': '프레임 안 블러 {radius}%',
  'Blur {radius}%': '블러 {radius}%',
  'Blur outside the frame': '프레임 밖 블러',
  'Blur inside the frame': '프레임 안 블러',
  '{slides} slides · {shape}': '슬라이드 {slides}장 · {shape}',
  'On {color}': '{color} 배경',
  'Hue {shift}°': '색상 {shift}°',
  Circle: '원형',
  Collage: '콜라주',
  '{count} photos': '사진 {count}장',
  'Under {size} KB': '{size} KB 이하',
  'To {format}': '{format} 변환',
  'Free crop': '자유 자르기',
  '{aspect} crop': '{aspect} 자르기',
  'Disposable · grain {grain}%': '일회용 · 그레인 {grain}%',
  'Custom duotone': '직접 지정 듀오톤',
  'Film · grain {grain}%': '필름 · 그레인 {grain}%',
  Mirrored: '좌우 뒤집기',
  'Upside down': '상하 뒤집기',
  'Split {split}% · {slices} slices': '분리 {split}% · 조각 {slices}개',
  'Radial gradient': '방사형 그라데이션',
  'Linear gradient': '선형 그라데이션',
  '{columns} × {rows} tiles': '타일 {columns} × {rows}',
  'Dots {size}% at {angle}°': '망점 {size}% · {angle}°',
  '1 page': '1페이지',
  '{count} pages': '{count}페이지',
  Letter: '레터',
  Legal: '리걸',
  Inverted: '반전',
  'Inverted {amount}%': '반전 {amount}%',
  'Leak from {corner}': '{corner} 빛샘',
  'top left': '왼쪽 위',
  'top right': '오른쪽 위',
  'bottom left': '왼쪽 아래',
  'bottom right': '오른쪽 아래',
  Meme: '밈',
  'Mirror {side}': '{side} 반사',
  left: '왼쪽',
  right: '오른쪽',
  top: '위쪽',
  bottom: '아래쪽',
  quad: '네 방향',
  'Padded to {aspect}': '{aspect} 여백 맞춤',
  Filter: '필터',
  Film: '필름',
  'Golden hour': '골든 아워',
  Warm: '웜',
  Cool: '쿨',
  Chrome: '크롬',
  Invert: '반전',
  'Strip of 3': '3컷 스트립',
  'Strip of 4': '4컷 스트립',
  'Colored pencil': '색연필',
  'Pencil sketch': '연필 스케치',
  '{size}% pixels · {levels} levels': '픽셀 {size}% · {levels}단계',
  '{size}% pixels': '픽셀 {size}%',
  'Pixels {size}%': '픽셀 {size}%',
  'Pixelate outside the frame': '프레임 밖 모자이크',
  'Pixelate inside the frame': '프레임 안 모자이크',
  'Polaroid frame': '폴라로이드 프레임',
  'No location, camera or date': '위치·카메라·날짜 없음',
  '{width} px wide': '너비 {width} px',
  '{height} px tall': '높이 {height} px',
  'Longest side {longest} px': '긴 변 {longest} px',
  'Fit in {width}×{height}': '{width}×{height} 안에 맞춤',
  flipped: '좌우 뒤집기',
  'upside down': '상하 뒤집기',
  'straightened {angle}°': '수평 맞추기 {angle}°',
  '{radius}% corners': '모서리 {radius}%',
  'Sharpen {amount}% · {radius}px': '선명하게 {amount}% · {radius}px',
  'Noise reduced {strength}%': '노이즈 줄임 {strength}%',
  'Blur {radius}% · color +{saturation}': '블러 {radius}% · 색 +{saturation}',
  'Tint {color}° · {strength}%': '틴트 {color}° · {strength}%',
  Curve: '커브',
  'Straight curve': '직선 커브',
  'VHS · noise {noise}%': 'VHS · 노이즈 {noise}%',
  Tiled: '반복',
  Placed: '배치',
  Corner: '모서리',
  'Digicam · noise {noise}%': '디카 · 노이즈 {noise}%',

  // A changed slider by its name: "shadows +40", "red sat +50".
  exposure: '노출',
  brightness: '밝기',
  contrast: '대비',
  highlights: '하이라이트',
  shadows: '섀도',
  whites: '화이트',
  blacks: '블랙',
  saturation: '채도',
  vibrance: '생동감',
  warmth: '따뜻함',
  tint: '틴트',
  '{color} {channel}': '{color} {channel}',
  red: '빨강',
  orange: '주황',
  yellow: '노랑',
  green: '초록',
  aqua: '청록',
  blue: '파랑',
  purple: '보라',
  magenta: '마젠타',
  hue: '색상',
  sat: '채도',
  lum: '광도',

  // Manual layers
  'no {label}': '{label} 없음',
  '{kind} mask': '{kind} 마스크',
  '1 stroke': '획 1개',
  '{count} strokes': '획 {count}개',
  'Placed image': '놓은 이미지',
  'Kept as pixels': '픽셀로 둠',
  'Open an image too': '이미지도 여세요',
  'No text yet': '텍스트 없음',
  'No area yet': '영역 없음',
  'Filled from around': '주변으로 채움',

  // ── Manual layers and the Add layer menu ──────────────────────────────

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

  // ── Ready-made layers ─────────────────────────────────────────────────

  'Sale badge': '세일 배지',
  'A tilted red circle in the top-right corner: SALE −30%.':
    '오른쪽 위 모서리에 기울어진 빨간 원으로 SALE −30%를 넣습니다.',
  'Caption bar': '캡션 바',
  'A see-through dark band along the bottom with a caption.':
    '아래쪽에 반투명한 어두운 띠를 깔고 캡션을 넣습니다.',
  'Cover title': '표지 제목',
  'The photo dimmed a little, with a big serif title in the middle.':
    '사진을 살짝 어둡게 하고 가운데에 큰 명조 제목을 넣습니다.',
  'Title and subtitle': '제목과 부제',
  'A bold title at the top with a quieter line under it.':
    '위쪽에 굵은 제목을, 그 아래에 차분한 한 줄을 넣습니다.',
  'Lower third': '하단 자막',
  'A name and title on a dark strip at the bottom left, as on TV.':
    'TV처럼 왼쪽 아래의 어두운 띠에 이름과 직함을 넣습니다.',
  Quote: '인용문',
  'The photo darkened, with a quote in serif type in the middle.':
    '사진을 어둡게 하고 가운데에 명조 인용문을 넣습니다.',
  'Price tag': '가격표',
  'A price on a dark tag in the top-left corner.':
    '왼쪽 위 모서리의 어두운 태그에 가격을 넣습니다.',
  'New label': 'NEW 라벨',
  'NEW on a red label in the top-right corner.':
    '오른쪽 위 모서리의 빨간 라벨에 NEW를 넣습니다.',
  'Footer band': '하단 띠',
  'A solid band at the bottom with a line of small text.':
    '아래쪽에 불투명한 띠를 깔고 작은 텍스트 한 줄을 넣습니다.',
  Watermark: '워터마크',
  'Your name, small and see-through, in the bottom-right corner.':
    '오른쪽 아래 모서리에 이름을 작고 반투명하게 넣습니다.',
  'An orange film-camera date in the bottom-right corner.':
    '오른쪽 아래 모서리에 필름 카메라의 주황색 날짜를 넣습니다.',
  'Thin frame': '얇은 프레임',
  'A thin white line inset from the edges.':
    '가장자리 안쪽에 얇은 흰색 선을 두릅니다.',
  'Event poster': '행사 포스터',
  'A big title in Bebas Neue, a short paragraph and the date on a star.':
    'Bebas Neue 글꼴의 큰 제목, 짧은 문단, 별 위의 날짜가 들어갑니다.',
  Callout: '콜아웃',
  'A speech bubble that says Look at this! with an arrow.':
    'Look at this!라고 적힌 말풍선과 화살표가 들어갑니다.',
  'Star rating': '별점',
  'Five stars and a rating on a dark rounded band at the bottom.':
    '아래쪽의 어둡고 둥근 띠에 별 다섯 개와 평점을 넣습니다.',
  Ticket: '티켓',
  'An amber ticket with round notches cut from its sides: ADMIT ONE.':
    '양옆이 둥글게 파인 호박색 티켓에 ADMIT ONE을 넣습니다.',
  'Gradient banner': '그라데이션 배너',
  'A rounded banner in a four-color sunset gradient with a bold white title.':
    '노을빛 네 가지 색 그라데이션의 둥근 배너에 굵은 흰색 제목을 넣습니다.',
  'Sticker title': '스티커 제목',
  'A big white word with a thick pink outline and a drop shadow, like a sticker: the layer’s style.':
    '두꺼운 분홍 윤곽선과 드롭 섀도가 있는 큰 흰 글자를 스티커처럼 넣습니다. 레이어 스타일로 그립니다.',

  // ── Recipes: names, descriptions and pinned settings ──────────────────

  'Instagram Post': 'Instagram 게시물',
  'A 4:5 portrait post with a little punch, sharpened and compressed for upload.':
    '색을 살짝 살린 4:5 세로 게시물을 만들고, 선명하게 한 뒤 업로드용으로 압축합니다.',
  'Color pop': '색 살리기',
  Muted: '차분하게',
  'Web Ready': '웹용',
  'At most 1920 px, lightly sharpened and saved as a small WebP.':
    '최대 1920 px로 줄이고 살짝 선명하게 해서 작은 WebP로 저장합니다.',
  Quality: '품질',
  'Smaller file': '작은 파일',
  Sharper: '더 선명하게',
  'White Background': '흰색 배경',
  'The product cut out onto plain white, at most 1600 px, as marketplaces ask.':
    '오픈마켓이 요구하는 대로 상품을 오려 흰 배경에 놓고 최대 1600 px로 줄입니다.',
  'Marketplace Ready': '오픈마켓 대표 이미지',
  'The product cut out onto pure white, centred in a square with the same margin in every photo, a soft shadow under it, at 2000×2000 for Amazon (or Etsy’s or Smartstore’s size).':
    '제품을 오려 순백색 위에 놓고, 사진마다 같은 여백으로 정사각형 가운데에 맞춘 뒤 아래에 부드러운 그림자를 넣어 아마존용 2000×2000(또는 Etsy·스마트스토어 크기)으로 만듭니다.',
  Marketplace: '마켓',
  Tight: '좁게',
  Roomy: '넉넉하게',
  'ID Photo': '증명사진',
  'A white background and the 35 × 45 mm passport size, at 300 dpi.':
    '흰색 배경에 35 × 45 mm 여권 규격, 300 dpi로 만듭니다.',
  Document: '규격',
  'Portrait Mode': '인물 사진 모드',
  'The background softly blurred so the person stands out, with a touch more color.':
    '배경을 부드럽게 흐려 인물이 돋보이게 하고 색을 조금 더합니다.',
  'Background blur': '배경 블러',
  Strong: '강하게',
  'Light {{slider-end}}': '약하게',
  'Dark {{slider-end}}': '어둡게',
  'Clear {{slider-end}}': '투명하게',
  'Solid {{slider-end}}': '불투명하게',
  'Safe to Share': '안심 공유',
  'At most 2048 px and saved without location, camera or date details.':
    '최대 2048 px로 줄이고 위치, 카메라, 날짜 정보 없이 저장합니다.',
  'Longest side': '긴 변',
  'Vintage Memory': '빈티지 추억',
  'Faded film color, dark corners and a date stamp, in an instant-print frame.':
    '바랜 필름 색, 어두운 모서리, 날짜 스탬프를 넣고 즉석 사진 프레임에 담습니다.',
  None: '없음',
  Heavy: '많이',
  'Y2K Story': 'Y2K 스토리',
  'A 9:16 story with the early 2000s digicam look and a date stamp.':
    '2000년대 초반 디카 느낌과 날짜 스탬프를 넣은 9:16 스토리를 만듭니다.',
  'Profile Picture': '프로필 사진',
  'A round crop at 800 px with a touch of brightness and color.':
    '800 px 원형으로 자르고 밝기와 색을 조금 더합니다.',
  Brightness: '밝기',
  'Product Listing': '상품 등록',
  'A bright, crisp square photo under 500 KB for marketplaces.':
    '오픈마켓에 올릴 밝고 또렷한 정사각형 사진을 500 KB 이하로 만듭니다.',
  'Moody Black & White': '분위기 있는 흑백',
  'High-contrast noir with fine grain and dark corners.':
    '대비가 강한 누아르에 고운 그레인과 어두운 모서리를 더합니다.',
  'Email Friendly': '이메일용',
  'At most 1600 px and under 300 KB, so it attaches anywhere.':
    '어디에나 첨부할 수 있게 최대 1600 px, 300 KB 이하로 줄입니다.',
  'Old Photograph': '옛날 사진',
  'Sepia tones, heavy grain and faded edges on a cream border, like a print from an album.':
    '앨범 속 인화 사진처럼 세피아 톤, 거친 그레인, 바랜 가장자리에 크림색 테두리를 두릅니다.',
  'Border color': '테두리 색',
  Cinematic: '시네마틱',
  'A 2.39:1 widescreen crop with a film grade, a little contrast and dark corners.':
    '2.39:1 와이드스크린으로 자르고 영화 색보정, 약간의 대비, 어두운 모서리를 더합니다.',
  'Film grade': '영화 색보정',
  Subtle: '약하게',
  'Retro Tape': '레트로 테이프',
  'A paused VHS frame with a PLAY label and a date in the corner.':
    'PLAY 라벨과 모서리의 날짜가 있는, 일시 정지한 VHS 화면을 만듭니다.',
  'Travel Pop': '생생한 여행',
  'Auto-fixed tones with richer color and crisp detail for holiday shots.':
    '휴가 사진의 톤을 자동으로 바로잡고 색은 더 진하게, 디테일은 또렷하게 합니다.',
  'Video Thumbnail': '동영상 썸네일',
  'A 1280×720 thumbnail with bold, punchy color and sharp detail.':
    '강렬한 색과 선명한 디테일의 1280×720 썸네일을 만듭니다.',
  'Dreamy Glow': '몽환적인 빛',
  'Soft, bright tones with a pink glow from the corner and fine grain.':
    '부드럽고 밝은 톤에 모서리에서 번지는 분홍빛과 고운 그레인을 더합니다.',
  'Glow color': '빛 색',
  Glow: '빛',
  Faint: '희미하게',
  'Backlit Rescue': '역광 살리기',
  'Lifts dark land and faces against a bright sky, and pulls the sky back so both show.':
    '밝은 하늘 아래 어두운 땅과 얼굴을 밝히고 하늘은 눌러서 둘 다 보이게 합니다.',
  'Dark areas': '어두운 부분',
  Deeper: '더 깊게',
  Lifted: '더 환하게',
  Sky: '하늘',
  'Pulled back': '덜 밝게',
  'Low-Light Rescue': '어두운 사진 살리기',
  'Cleans the grain out of a dark indoor or night photo, then lifts the shadows and warms it a little.':
    '어두운 실내·야간 사진의 노이즈를 걷어 낸 뒤 그림자를 밝히고 조금 따뜻하게 합니다.',
  'Clean up': '깨끗하게',
  'Some grain': '조금 남김',
  'Golden Hour': '골든 아워',
  'Warmer light with richer, brighter oranges and yellows, like the hour before sunset.':
    '해 지기 한 시간 전처럼 빛은 더 따뜻하게, 주황과 노랑은 더 진하고 밝게 합니다.',
  'Teal & Orange': '틸 앤 오렌지',
  'Blues and purples turned toward teal and warm tones kept orange: the classic film grade.':
    '파랑과 보라는 청록 쪽으로 돌리고 따뜻한 톤은 주황으로 남기는, 고전적인 영화 색보정입니다.',
  'Color Splash': '컬러 스플래시',
  'Every color turned gray except reds, oranges and yellows, so the warm parts stand out.':
    '빨강, 주황, 노랑만 남기고 모든 색을 회색으로 바꿔 따뜻한 부분이 돋보이게 합니다.',
  'Matte Fade': '매트 페이드',
  'Faded blacks, softer whites and cool shadows, like a matte film print.':
    '매트한 필름 인화처럼 블랙은 바래고 화이트는 부드럽고 섀도는 차갑게 합니다.',
  'Cross Process': '크로스 프로세스',
  'Punchy contrast, yellow-green highlights and blue-washed blacks, like slide film developed the wrong way.':
    '슬라이드 필름을 다른 방식으로 현상한 것처럼 대비는 강하게, 하이라이트는 연두색으로, 블랙은 푸르게 합니다.',
  'Sky Pop': '하늘 살리기',
  'A darker, richer sky: the top of the photo gets less light and more color, fading out by the middle.':
    '하늘을 더 어둡고 진하게 합니다. 사진 위쪽의 빛을 줄이고 색을 더하며, 가운데로 갈수록 효과가 옅어집니다.',
  'Sky light': '하늘 밝기',
  'Sky color': '하늘 색',
  Richer: '진하게',
  Spotlight: '스포트라이트',
  'Darkens everything outside a soft oval, so the middle of the photo stands out.':
    '부드러운 타원 바깥을 모두 어둡게 해서 사진 가운데가 돋보이게 합니다.',
  Edges: '가장자리',
  Softness: '부드러움',
  Sharp: '또렷하게',
  Soft: '부드럽게',
  'Subject Pop': '피사체 강조',
  'Finds the subject and dims and mutes everything behind it, so the person or product stands out.':
    '피사체를 찾아 그 뒤를 모두 어둡고 차분하게 해서 인물이나 상품이 돋보이게 합니다.',
  'Background light': '배경 밝기',
  'Background color': '배경 색',
  Colorful: '다채롭게',
  'Cover Title': '표지 제목',
  'The photo dimmed a little, with a big title in the middle. Type your own and drag it where you like.':
    '사진을 살짝 어둡게 하고 가운데에 큰 제목을 넣습니다. 제목을 직접 입력하고 원하는 곳으로 끌어 옮기세요.',
  Darken: '어둡게',
  Title: '제목',
  Place: '자리',
  'Sale Badge': '세일 배지',
  'A tilted round badge in the top-right corner that says SALE −30%. Change the text, the color or where it sits.':
    '오른쪽 위 모서리에 SALE −30%라고 적힌 기울어진 둥근 배지를 넣습니다. 텍스트, 색, 자리를 바꿀 수 있습니다.',
  'Badge color': '배지 색',
  'Badge text': '배지 텍스트',
  'Caption Bar': '캡션 바',
  'A see-through dark band along the bottom with a caption on it, readable on any photo.':
    '아래쪽에 반투명한 어두운 띠를 깔고 그 위에 캡션을 넣어, 어떤 사진에서도 잘 읽힙니다.',
  Band: '띠',
  'Quote Card': '인용문 카드',
  'The photo darkened under a quote in serif type, ready to post. Type your own words.':
    '어둡게 한 사진 위에 명조 인용문을 넣어 바로 올릴 수 있습니다. 원하는 문구를 입력하세요.',
  'Lower Third': '하단 자막',
  'A name and title on a dark strip at the bottom left, as on TV. Change the words and the accent color.':
    'TV처럼 왼쪽 아래의 어두운 띠에 이름과 직함을 넣습니다. 문구와 강조색을 바꿀 수 있습니다.',
  Accent: '강조색',
  'Name and title': '이름과 직함',
  'Your name, small and see-through, in the bottom-right corner of every photo.':
    '모든 사진의 오른쪽 아래 모서리에 이름을 작고 반투명하게 넣습니다.',
  Name: '이름',
  Visible: '진하기',
  'Shop Promo': '쇼핑몰 홍보',
  'Three layers for a product photo: a sale badge, a price tag and your shop on a band at the bottom. Drop in photos and each gets them.':
    '상품 사진을 위한 레이어 세 개입니다. 세일 배지, 가격표, 그리고 아래쪽 띠의 상점 이름이 들어갑니다. 사진을 놓으면 사진마다 적용됩니다.',
  Shop: '상점',
  Price: '가격',
  'Event Poster': '행사 포스터',
  'An Instagram portrait poster: a big title, a short paragraph and the date on a star, over your photo.':
    'Instagram 세로 포스터를 만듭니다. 사진 위에 큰 제목, 짧은 문단, 별 위의 날짜가 올라갑니다.',
  Details: '상세 내용',
  'Thumbnail Callout': '썸네일 콜아웃',
  'A 1280×720 thumbnail with a speech bubble and an arrow pointing at what matters.':
    '말풍선과 중요한 곳을 가리키는 화살표가 있는 1280×720 썸네일을 만듭니다.',
  Bubble: '말풍선',
  'Review Card': '리뷰 카드',
  'A square post with five stars and your rating on a dark band at the bottom.':
    '아래쪽 어두운 띠에 별 다섯 개와 평점이 있는 정사각형 게시물을 만듭니다.',
  Rating: '평점',
  'Event Ticket': '행사 티켓',
  'A square post with an amber ticket in the middle, its sides notched, and your event on it.':
    '양옆이 파인 호박색 티켓을 가운데에 두고 행사 이름을 넣은 정사각형 게시물을 만듭니다.',
  'Ticket text': '티켓 문구',
  'Sunset Banner': '노을 배너',
  'A square post with a rounded banner in a sunset gradient of four colors and your title on it.':
    '네 가지 색 노을 그라데이션의 둥근 배너에 제목을 넣은 정사각형 게시물을 만듭니다.',
  'Sticker Title': '스티커 제목',
  'A 1280×720 thumbnail with a big white word in a thick pink outline and a drop shadow, drawn by the layer’s style.':
    '두꺼운 분홍 윤곽선과 드롭 섀도가 있는 큰 흰 글자를 넣은 1280×720 썸네일을 만듭니다. 레이어 스타일로 그립니다.',
  'Sticker text': '스티커 문구',

  // Texts to add in one click (textPresets) and the looks' categories.
  'Big title': '큰 제목',
  Subtitle: '부제목',
  Body: '본문',
  Handwritten: '손글씨',
  'Outline title': '윤곽 제목',
  Food: '음식',

  // Base features that are not a tool (features.ts) and their groups.
  'Paint over a spot with pixels copied from another part of the photo.':
    '사진의 다른 곳에서 복사한 픽셀로 덧칠합니다.',
  'Paint over a blemish; it takes on the texture and light around it.':
    '잡티 위를 칠하면 둘레의 질감과 빛에 맞게 메워집니다.',
  'Paint over something and it is filled in with what is around it.':
    '지울 것 위를 칠하면 둘레의 모습으로 채워집니다.',
  'Dodge and burn': '닷지·번',
  'Lighten or darken by painting, or soften and boost color.':
    '칠해서 밝게·어둡게 하거나 색을 빼고 더합니다.',
  'Push, bloat, pucker or twirl the photo with a brush.':
    '브러시로 사진을 밀고, 부풀리고, 오므리고, 돌립니다.',
  'Reshape a face and smooth its skin, keeping its texture.':
    '얼굴 모양을 다듬고 질감은 살린 채 피부를 매끄럽게 합니다.',
  'Image trace': '이미지 추적',
  'Turn the picture into filled shapes you can edit.':
    '그림을 고칠 수 있는 채운 모양으로 바꿉니다.',
  Pen: '펜',
  'Draw a path point by point, with curves.':
    '점을 하나씩 찍어 곡선이 있는 패스를 그립니다.',
  'Stamp visible': '보이는 것 합치기',
  'Put everything you see on one new layer of pixels.':
    '보이는 것을 모두 새 픽셀 레이어 하나에 담습니다.',
  'Select a box': '상자 선택',
  'Drag a rectangle or an ellipse to select that part.':
    '사각형이나 타원을 끌어 그 부분을 선택합니다.',
  Lasso: '올가미',
  'Draw around the part to select.': '선택할 부분을 둘러 그립니다.',
  'Select subject': '피사체 선택',
  'Select the person or thing in front.':
    '앞에 있는 사람이나 물건을 선택합니다.',
  'Select a color': '색 선택',
  'Click a color to select it and what is like it.':
    '색을 누르면 그 색과 비슷한 곳을 선택합니다.',
  Perspective: '원근',
  'Move a corner of the picture on its own.':
    '그림의 모서리 하나를 따로 옮깁니다.',
  Warp: '뒤틀기',
  'Bend the picture with a mesh, or a ready-made curve.':
    '메시나 준비된 곡선으로 그림을 휩니다.',
  'Convert to shapes': '모양으로 변환',
  'Turn the words into the font’s outlines, to edit point by point.':
    '글자를 글꼴의 윤곽으로 바꿔 점마다 고칠 수 있게 합니다.',
  'Turn the shape into a path with the same look.':
    '도형을 같은 모습의 패스로 바꿉니다.',
  'Edit points': '점 편집',
  'Move, add or remove the points and curves of a path.':
    '패스의 점과 곡선을 옮기고, 더하고, 지웁니다.',
  'Mirror the layer across or up and down.':
    '레이어를 좌우나 위아래로 뒤집습니다.',
  Skew: '기울이기',
  'Slant the layer’s box.': '레이어의 상자를 기울입니다.',
  'Clip to layer': '레이어에 클립',
  'Show the layer only where another layer draws.':
    '다른 레이어가 그린 곳에서만 이 레이어를 보입니다.',
  'Merge down': '아래와 병합',
  'Merge the layer into the one under it.':
    '레이어를 바로 아래 레이어와 합칩니다.',
  Rasterize: '래스터화',
  'Turn the layer into pixels.': '레이어를 픽셀로 바꿉니다.',
  'Fill the selection with a color.': '선택 영역을 색으로 채웁니다.',
  'Clear the selection from a layer of pixels.':
    '픽셀 레이어에서 선택 영역을 지웁니다.',
  'Show a layer only inside the selection.':
    '선택 영역 안에서만 레이어를 보입니다.',
  'Copy to a layer': '레이어로 복사',
  'Put what is in the selection on a new layer.':
    '선택 영역 안의 것을 새 레이어에 담습니다.',
  Feather: '페더',
  'Soften the selection’s edge.': '선택 영역의 가장자리를 부드럽게 합니다.',
  'Select everything else.': '나머지를 모두 선택합니다.',
  'Line up the picked things with each other.':
    '고른 것들을 서로에 맞춰 정렬합니다.',
  Arrange: '배치',
  'Lay the picked things out in a grid, a row or a circle.':
    '고른 것들을 격자, 줄, 원으로 늘어놓습니다.',
  'Combine shapes': '모양 합치기',
  'Unite, subtract, intersect or exclude the picked shapes.':
    '고른 모양을 합치고, 빼고, 겹친 곳만 남기거나 겹친 곳을 뺍니다.',
  Merge: '병합',
  'Merge the picked layers into one layer of pixels.':
    '고른 레이어를 픽셀 레이어 하나로 합칩니다.',
  'Put on every photo': '모든 사진에 넣기',
  'Put the selected layers on every open photo.':
    '고른 레이어를 열린 모든 사진에 넣습니다.',
  'Export all': '모두 내보내기',
  'Save every open photo in one ZIP.':
    '열린 사진을 모두 ZIP 하나로 저장합니다.',
  Retouch: '리터치',
  Reshape: '모양 바꾸기',
  Selection: '선택 영역',
  'Several photos': '여러 사진',
};
