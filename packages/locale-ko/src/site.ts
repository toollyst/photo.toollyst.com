import type { Messages } from './messages';

// packages/site: the pages' chrome. Their writing is in the site, beside the English.
export const site: Messages = {
  // Home (pages/home)
  'Send feedback': '피드백 보내기',
  Questions: '자주 묻는 질문',

  // The home (pages/home): the Mac app
  'Edit by hand.': '손으로 고치거나,',
  'Or just say it.': '말로 시키세요.',
  'Two ways in': '두 가지 방법',
  'Your hands or your words. The same layers.': '손으로든 말로든, 같은 레이어.',
  'By hand': '손으로',
  'Layers, masks, blend modes, retouching, type and shapes, with the keys you know. Every setting is there to open.':
    '레이어, 마스크, 블렌드 모드, 리터치, 글자, 도형을 익숙한 단축키로 다룹니다. 모든 설정을 열어 볼 수 있습니다.',
  'Or just say it': '말로 시키기',
  'Suggest changes': '변경 제안',
  Discard: '버리기',
  'Keep all': '모두 남기기',
  'What it does': '하는 일',
  'Retouch and grade': '리터치와 색 보정',
  'Healing, clone and remove. Curves, colour grading, profiles and LUTs. Faces reshaped and skin smoothed.':
    '복구, 복제, 지우기. 곡선, 컬러 그레이딩, 프로필, LUT. 얼굴 다듬기와 피부 보정.',
  'Type and vectors': '글자와 벡터',
  'Type on a path, shapes, pen paths and pathfinder. SVG and PDF stay vectors.':
    '경로 위 글자, 도형, 펜 경로, 패스파인더. SVG와 PDF는 벡터 그대로 나갑니다.',
  'Remove the background, select the sky or a person, upscale ×4 and clean up noise, without uploading.':
    '배경 지우기, 하늘·사람 선택, 4배 업스케일, 노이즈 제거를 업로드 없이 합니다.',
  'Opens what you have': '가진 파일 그대로',
  Opens: '여는 파일',
  'Camera RAW, Photoshop files with their layers, and SVG and PDF as layers.':
    '카메라 RAW, 레이어가 살아 있는 Photoshop 파일, 레이어로 여는 SVG와 PDF.',
  'Merge photos': '사진 합치기',
  'HDR, panoramas, focus stacks, and people walked out of a scene.':
    'HDR, 파노라마, 초점 쌓기, 지나가는 사람 지우기.',
  'Library, export and print': '라이브러리, 내보내기, 인쇄',
  'Stars, flags and collections, synced settings, export presets and print layouts.':
    '별점, 깃발, 모음, 설정 동기화, 내보내기 프리셋, 인쇄 레이아웃.',
  'Look only': '보기만',
  'Make changes': '바로 변경',
  'Before you download': '다운로드 전에',
  You: '나',
  'Watch every step': '모든 단계 보기',
  '{title}, before': '{title}, 전',
  '{title}, after': '{title}, 후',
  'Before and after': '전과 후',
  Sections: '섹션',
  'The app': '앱',
  'Yes. The app is free and shows no ads.':
    '네. 앱은 무료이고 광고가 없습니다.',
  'Can I edit in my browser?': '브라우저에서 편집할 수 있나요?',

  // Shared
  Home: '홈',
  Tools: '도구',

  // The Mac app (pages/home)
  'Download for Mac': 'Mac용 다운로드',
  'Mac app': 'Mac 앱',
  'In the app, choose Start with AI on Home, or open Settings › AI.':
    '앱의 홈에서 Start with AI를 누르거나 설정 › AI를 여세요.',
  'Is there a Windows version?': 'Windows 버전도 있나요?',

  // llms.txt and structured data (shared/lib)
  'Key facts:': '핵심 정보:',
  'Opens JPEG, PNG, HEIC, WebP, PSD and SVG. Layers, masks, retouching, text, shapes and paths.':
    'JPEG, PNG, HEIC, WebP, PSD, SVG를 엽니다. 레이어, 마스크, 리터치, 글자, 도형, 경로가 있습니다.',
  Pages: '페이지',
  Sitemap: '사이트맵',
  Language: '언어',

  // Samples to replay (entities/sample, widgets/sample-replay, pages/sample)
  Samples: '샘플',
  Watch: '보기',
  '“{request}”': '“{request}”',
  '{steps} steps': '{steps}단계',
  '{steps} steps · 1 check': '{steps}단계 · 확인 1번',
  '{steps} steps · {checks} checks': '{steps}단계 · 확인 {checks}번',
  Replay: '다시 보기',
  'Replay controls': '다시 보기 조작',
  'Step {n}: {name}': '{n}단계: {name}',
  'Step {n} of {count}': '{count}단계 중 {n}단계',
  'The request: {request}': '요청: {request}',
  Pause: '일시 정지',
  Play: '재생',
  'Where you are': '현재 위치',
  'More samples': '다른 샘플',
  'Rooftop party poster': '루프톱 파티 포스터',
  'Turn this into a poster for our rooftop party, Friday 24 Oct at 7 PM, Saigon.':
    '이 사진으로 루프톱 파티 포스터를 만들어 주세요. 10월 24일 금요일 저녁 7시, 사이공입니다.',
  'Open the photo': '사진 열기',
  'Opening your rooftop photo.': '루프톱 사진을 엽니다.',
  'Crop 4:5': '4:5로 자르기',
  'A 4:5 poster frame first. I keep the open sky for the title and the crowd under the canopy.':
    '먼저 4:5 포스터 비율로 자릅니다. 트인 하늘은 제목 자리로, 차양 아래 사람들은 그대로 남깁니다.',
  'Warmer evening light': '더 따뜻한 저녁 빛',
  'The light is already golden. I warm it a little more and lift the colors, so it feels like the party starts at sunset.':
    '빛은 이미 금빛입니다. 조금 더 따뜻하게 하고 색을 살려, 해 질 녘에 파티가 시작되는 느낌을 줍니다.',
  'Title: Rooftop Party': '제목: Rooftop Party',
  "Now the party's name, big, up in the open sky.":
    '이제 파티 이름을 트인 하늘에 크게 넣습니다.',
  'Check: title on the sky': '확인: 하늘 위의 제목',
  'Checked it: the cream title nearly vanishes into the bright sky.':
    '확인해 보니 크림색 제목이 밝은 하늘에 거의 묻힙니다.',
  'Shade from the top': '위에서 내려오는 그늘',
  'A dark shade from the top of the sky, so a light title can read on it.':
    '하늘 위쪽에 어두운 그늘을 깔아 밝은 제목이 읽히게 합니다.',
  'Shade falls from the top': '그늘을 위에서 아래로',
  'It came in from the side. I turn it to fall straight from the top and soften it, so the skyline still glows.':
    '그늘이 옆에서 들어왔습니다. 위에서 곧게 내려오도록 돌리고 부드럽게 해서, 스카이라인의 빛은 살립니다.',
  'Shade under the title': '그늘을 제목 아래로',
  'The shade went on top of the title. I move it under, so the name sits on the dark.':
    '그늘이 제목 위에 올라갔습니다. 아래로 옮겨 이름이 어두운 바탕 위에 놓이게 합니다.',
  'Date: Friday 24 Oct, 7 PM': '날짜: 10월 24일 금요일 저녁 7시',
  'The date under it, small and calm, in the warm color of the canopy.':
    '그 아래에 날짜를 작고 차분하게, 차양의 따뜻한 색으로 넣습니다.',
  'Place: Saigon': '장소: 사이공',
  "And the city, a touch bigger, in the title's cream.":
    '도시 이름은 조금 더 크게, 제목과 같은 크림색으로 넣습니다.',
  'Check again: all clear': '다시 확인: 문제 없음',
  'Checked once more: the title reads now, and nothing touches the edges. Done.':
    '한 번 더 확인했습니다. 이제 제목이 잘 읽히고 가장자리에 닿는 것도 없습니다. 끝입니다.',
  'Spring menu card': '봄 메뉴 카드',
  'A spring menu card for our café: five dishes with prices, warm and simple.':
    '카페의 봄 메뉴 카드를 만들어 주세요. 메뉴 다섯 개와 가격, 따뜻하고 단순하게요.',
  'Opening the table photo: flowers and a wooden bowl on the left, utensils on the right.':
    '테이블 사진을 엽니다. 왼쪽에 꽃과 나무 그릇, 오른쪽에 식기가 있습니다.',
  'Softer, warmer light': '더 부드럽고 따뜻한 빛',
  'Lifting the light a little and warming it, so it reads as a spring morning.':
    '빛을 조금 밝히고 따뜻하게 해서 봄날 아침처럼 보이게 합니다.',
  'A paper card for the menu': '메뉴를 올릴 종이 카드',
  'A cream card over the busy right side, where the menu will sit. The flowers stay in view.':
    '복잡한 오른쪽 위에 메뉴가 놓일 크림색 카드를 올립니다. 꽃은 그대로 보입니다.',
  'Title: Spring Menu': '제목: Spring Menu',
  'The title in a soft serif, dark brown like the wood.':
    '제목은 부드러운 세리프로, 나무처럼 진한 갈색으로 씁니다.',
  'Five dishes': '메뉴 다섯 개',
  'The five dishes, one per line, with room between them.':
    '메뉴 다섯 개를 한 줄에 하나씩, 사이를 넉넉히 두고 넣습니다.',
  Prices: '가격',
  'Prices in their own column on the right, on the same lines.':
    '가격은 오른쪽에 따로 한 열로, 같은 줄에 맞춰 넣습니다.',
  'Check the card': '카드 확인',
  'Checking the card: everything fits, but the light green prices are a little faint on the paper.':
    '카드를 확인합니다. 모두 들어가지만, 연한 초록 가격이 종이 위에서 조금 흐립니다.',
  'Deeper green prices': '더 진한 초록 가격',
  'A deeper green so the prices read as clearly as the dishes.':
    '가격을 더 진한 초록으로 바꿔 메뉴만큼 또렷하게 읽히게 합니다.',
  'Check again': '다시 확인',
  'Checked again: every line reads clearly and nothing spills off the card.':
    '다시 확인했습니다. 모든 줄이 또렷하고 카드 밖으로 넘치는 것이 없습니다.',
  'Autumn sale story': '가을 세일 스토리',
  'An Instagram story for our autumn sale: 30% off everything this weekend.':
    '가을 세일 인스타그램 스토리를 만들어 주세요. 이번 주말 전 품목 30% 할인입니다.',
  'Opening the leaves photo from the folder you gave me.':
    '허락해 주신 폴더에서 낙엽 사진을 엽니다.',
  'Crop to a story': '스토리 비율로 자르기',
  'A tall 9:16 story frame, centred on the big orange maple leaf.':
    '큰 주황색 단풍잎을 가운데에 두고 세로로 긴 9:16 스토리 비율로 자릅니다.',
  'Richer colour': '더 풍부한 색',
  'A little more warmth and colour so the leaves glow.':
    '따뜻함과 색을 조금 더해 잎이 빛나게 합니다.',
  'Shade for the words': '글자를 위한 그늘',
  'A dark shade rising from the bottom, so the sale words can sit on the busy leaves.':
    '아래에서 올라오는 어두운 그늘을 깔아, 복잡한 잎 위에서도 세일 문구가 읽히게 합니다.',
  'The offer: 30% off': '할인: 30% OFF',
  'The offer itself, big and cream-coloured, in the darker lower half.':
    '할인 문구를 어두운 아래쪽에 크림색으로 크게 넣습니다.',
  'Autumn sale': '가을 세일',
  'What it is, in small spaced letters above the offer.':
    '무슨 행사인지 할인 문구 위에 작고 자간을 넓힌 글자로 넣습니다.',
  'When: this weekend': '기간: 이번 주말',
  'When, right under the offer: this weekend only, on everything.':
    '할인 문구 바로 아래에 기간을 넣습니다. 이번 주말에만, 전 품목입니다.',
  'Check the story': '스토리 확인',
  'Checking the story: are the words readable on the leaves?':
    '스토리를 확인합니다. 잎 위에서 글자가 잘 읽히나요?',
  'Story size': '스토리 크기',
  'The crop is only 600 px wide; stories are 1080 × 1920, so I resized it to that. The words are drawn at the new size, so they stay sharp.':
    '자른 사진의 폭이 600 px뿐인데 스토리는 1080 × 1920이라 그 크기로 키웠습니다. 글자는 새 크기로 다시 그려지므로 선명하게 남습니다.',
  'Checked at full size: 1080 × 1920, every line readable, nothing near the edges.':
    '원래 크기로 확인했습니다. 1080 × 1920, 모든 줄이 읽히고 가장자리에 붙은 것이 없습니다.',
  'Moody black-and-white portrait': '분위기 있는 흑백 인물 사진',
  'Make this portrait black and white and moody, but keep the face soft and bright.':
    '이 인물 사진을 분위기 있는 흑백으로 만들어 주세요. 얼굴은 부드럽고 밝게 두고요.',
  'Opening the portrait. Hard window light from the left, a warm wall behind.':
    '인물 사진을 엽니다. 왼쪽에서 강한 창빛이 들어오고 뒤에는 따뜻한 색의 벽이 있습니다.',
  'Black & white, skin kept light': '흑백, 피부는 밝게',
  'Black and white, choosing how light each color turns. Skin is mostly red and yellow, so I lift those and the face stays bright.':
    '흑백으로 바꾸면서 색마다 얼마나 밝아질지 정합니다. 피부는 대부분 빨강과 노랑이라 그 두 색을 올려 얼굴을 밝게 둡니다.',
  'Deeper shadows, calmer window': '더 깊은 그림자, 차분한 창',
  'For the mood: the bright window comes down, and the shadow side of the room goes deeper.':
    '분위기를 위해 밝은 창은 낮추고 방의 그림자 쪽은 더 깊게 합니다.',
  'Edges fall away': '가장자리를 어둡게',
  'A soft vignette, so the eye goes to the face first.':
    '부드러운 비네팅을 넣어 시선이 얼굴로 먼저 가게 합니다.',
  'Look closer at the face': '얼굴 자세히 보기',
  'A closer look at the face: the skin stays light and smooth, the glasses keep their edge.':
    '얼굴을 자세히 봅니다. 피부는 밝고 매끄럽고, 안경의 윤곽은 살아 있습니다.',
  'Bakery ring logo': '베이커리 원형 로고',
  'A round logo for our bakery, Hearth & Crumb: simple, and it has to work in one colour.':
    '베이커리 Hearth & Crumb의 둥근 로고를 만들어 주세요. 단순하게, 한 가지 색으로도 쓸 수 있어야 합니다.',
  'A blank square': '빈 정사각형',
  'A 1080 × 1080 square on warm cream, the colour of flour and paper bags.':
    '밀가루와 종이봉투 색인 따뜻한 크림색 1080 × 1080 정사각형입니다.',
  'The ring': '고리',
  'One bold ring in dark brown: the shape people will remember.':
    '진한 갈색 굵은 고리 하나. 사람들이 기억할 모양입니다.',
  'A fine inner ring': '안쪽의 가는 고리',
  'A thin ring just inside, like the edge of a stamp.':
    '바로 안쪽에 도장 테두리 같은 가는 고리를 넣습니다.',
  'The name': '이름',
  'The name across the middle in a warm serif.':
    '가운데를 가로질러 따뜻한 세리프로 이름을 넣습니다.',
  'A small star above': '위의 작은 별',
  'A small eight-point star above the name, a spark from the oven.':
    '이름 위에 오븐의 불꽃 같은 작은 팔각 별을 넣습니다.',
  'What it is': '무슨 가게인지',
  'BAKERY in small spaced capitals under the name.':
    '이름 아래에 BAKERY를 작고 자간을 넓힌 대문자로 넣습니다.',
  'Check the logo': '로고 확인',
  'Checking the logo: everything inside the ring, nothing touching, clear contrast.':
    '로고를 확인합니다. 모두 고리 안에 있고, 서로 닿지 않고, 대비가 분명합니다.',
  'As a vector file': '벡터 파일로',
  'Saved as SVG: the rings, the star and the lettering are all vector shapes, so a printer can scale it to any size in one colour.':
    'SVG로 저장했습니다. 고리, 별, 글자가 모두 벡터 모양이라 인쇄소에서 한 가지 색으로 어떤 크기로든 키울 수 있습니다.',
  'Jazz night ticket': '재즈 나이트 티켓',
  'A ticket for our jazz night at The Blue Room: Friday 14 November, doors at 8, £12, with a tear-off stub.':
    'The Blue Room 재즈 나이트 티켓을 만들어 주세요. 11월 14일 금요일, 8시 입장, £12, 떼어 내는 부분도 있게요.',
  'A ticket-shaped canvas': '티켓 모양 캔버스',
  'A long 2000 × 760 canvas in deep night blue, the shape of a ticket.':
    '티켓 모양의 긴 2000 × 760 캔버스를 깊은 밤색 파랑으로 엽니다.',
  'A gold record': '금색 레코드',
  'A gold disc on the right of the main part, like a record or a spotlight: the one picture the ticket needs.':
    '본문 오른쪽에 레코드나 조명 같은 금색 원을 둡니다. 티켓에 필요한 그림은 이것 하나입니다.',
  "The record's grooves": '레코드 홈',
  'A thin dark ring for the grooves, so the disc starts to read as a record.':
    '홈을 나타내는 가는 어두운 고리를 넣어 원이 레코드처럼 보이기 시작합니다.',
  'The centre hole': '가운데 구멍',
  "A small hole in the middle, in the ticket's blue, finishes the record.":
    '가운데에 티켓과 같은 파랑의 작은 구멍을 넣어 레코드를 완성합니다.',
  'Title: Jazz Night': '제목: Jazz Night',
  'The title big on the left in tall cream capitals.':
    '왼쪽에 제목을 크림색의 길쭉한 대문자로 크게 넣습니다.',
  Where: '장소',
  'The venue under the title, in gold to tie it to the record.':
    '제목 아래에 장소를 레코드와 어울리는 금색으로 넣습니다.',
  When: '일시',
  'The day and the doors on one line below.':
    '그 아래 한 줄에 날짜와 입장 시간을 넣습니다.',
  'Try to line up the left edge': '왼쪽 끝 맞추기 시도',
  "The venue line starts further in. Align says the three boxes already share a left edge, so the gap is inside the venue's box.":
    '장소 줄이 더 안쪽에서 시작합니다. 정렬해 보니 세 상자의 왼쪽 끝은 이미 같아서, 틈은 장소 상자 안에 있습니다.',
  'Fit the box to the words': '상자를 글자에 맞추기',
  "The venue's letters sat centred in a box wider than they are; narrowing the box to the words brings them to the shared edge.":
    '장소 글자가 자기보다 넓은 상자의 가운데에 있었습니다. 상자를 글자 폭으로 줄이니 같은 왼쪽 끝에 맞습니다.',
  'The tear line': '절취선',
  'A dotted line across the ticket where the stub tears off.':
    '떼어 내는 자리에 티켓을 가로지르는 점선을 넣습니다.',
  'The price on the stub': '떼는 부분의 가격',
  'The price big on the stub, in gold, so the door staff see it at a glance.':
    '입구 직원이 한눈에 보도록 떼는 부분에 가격을 금색으로 크게 넣습니다.',
  'Admit one': '1인 입장',
  'ADMIT ONE under the price, small and spaced, as tickets say it.':
    '가격 아래에 티켓에 흔히 쓰는 ADMIT ONE을 작고 자간을 넓혀 넣습니다.',
  'Check the ticket': '티켓 확인',
  'Checking the ticket: words readable, nothing crossing the tear line or the edges.':
    '티켓을 확인합니다. 글자가 읽히고, 절취선이나 가장자리를 넘는 것이 없습니다.',

  // The home (pages/home): chapters of samples
  'As they were opened': '처음 연 그대로',
  'Watch the samples': '샘플 보기',
  'Retouch, relight, remove. Just ask.':
    '다듬고, 빛을 바꾸고, 지우기. 말만 하세요.',
  Design: '디자인',
  'Posters, logos and charts. Vector to the last point.':
    '포스터, 로고, 차트. 마지막 점까지 벡터로.',
  'Type on a path, shapes, graphs and Image Trace. Every layer stays open to change, and the SVG comes out clean.':
    '패스 위 글자, 도형, 그래프, 이미지 추적. 모든 레이어를 언제든 다시 고칠 수 있고, SVG도 깔끔하게 나옵니다.',
  'Many photos': '여러 사진',
  'One look across every shot.': '모든 사진을 하나의 톤으로.',
  'Copy a look, match the light, lay them out together. Lightroom’s sync, done for you, and still yours to adjust.':
    '톤을 복사하고, 빛을 맞추고, 한데 늘어놓기. 라이트룸의 동기화를 대신 해 주고, 고치는 것은 여전히 내 몫입니다.',
  'To be continued.': '다음 이야기는 곧.',
  'Play the steps': '단계 재생',
  Steps: '단계',
  'Step {n} of {count}: {name}': '{count}단계 중 {n}단계: {name}',
  '{n} / {count}': '{n} / {count}',

  // Samples recorded 2026-10-20
  'Store listing photo': '상품 등록 사진',
  'Make this backpack photo a store listing: pure white background, the bag centred, 4:5 for the shop.':
    '이 백팩 사진을 상품 등록용으로 만들어 주세요. 배경은 완전한 흰색, 가방은 가운데, 쇼핑몰에 맞게 4:5로요.',
  'Opening your backpack photo.': '백팩 사진을 엽니다.',
  'Background to white': '배경을 흰색으로',
  'The model finds the backpack and turns everything around it pure white. A soft shadow underneath keeps it standing, not floating.':
    '모델이 백팩을 찾아 그 둘레를 모두 완전한 흰색으로 바꿉니다. 아래에 부드러운 그림자를 깔아 떠 있지 않고 서 있게 합니다.',
  'Centre it, 4:5': '가운데에, 4:5로',
  'Now a 4:5 frame around the bag, with the same white margin on every side, so it sits in the middle like the rest of the shop.':
    '이제 가방 둘레에 4:5 틀을 잡고 사방에 같은 흰 여백을 둡니다. 쇼핑몰의 다른 상품처럼 가운데에 놓입니다.',
  'Check: the white and the edges': '확인: 흰색과 가장자리',
  'Checked the colours: the corners are pure white, but the shadow runs into the bottom edge, so it looks cut off.':
    '색을 확인했습니다. 모서리는 완전한 흰색이지만, 그림자가 아래 가장자리까지 닿아 잘려 보입니다.',
  'More room below': '아래 여백 넓히기',
  'A wider margin gives the shadow room to fade out before the edge.':
    '여백을 넓혀 그림자가 가장자리에 닿기 전에 사라질 자리를 줍니다.',
  'Check again: still grey below': '다시 확인: 아래가 아직 회색',
  'Still grey at the very bottom: the shadow itself spreads too far, so more margin alone does not fix it.':
    '맨 아래가 아직 회색입니다. 그림자 자체가 너무 멀리 퍼져서 여백만 늘려서는 해결되지 않습니다.',
  'A tighter shadow': '더 좁은 그림자',
  'A tighter, crisper shadow: it still grounds the bag but fades out well before the edge.':
    '더 좁고 또렷한 그림자로 바꿉니다. 가방은 여전히 바닥에 서 있고, 그림자는 가장자리 훨씬 전에 사라집니다.',
  'Checked again: pure white all round, the bag centred, and the shadow fades out before the edge.':
    '다시 확인했습니다. 사방이 완전한 흰색이고, 가방은 가운데에 있으며, 그림자는 가장자리 전에 사라집니다.',
  'Warm LinkedIn headshot': '따뜻한 LinkedIn 프로필 사진',
  'Polish my headshot for LinkedIn: natural skin, a little less orange, and a square crop.':
    'LinkedIn에 쓸 프로필 사진을 다듬어 주세요. 피부는 자연스럽게, 주황빛은 조금 덜, 정사각형으로 잘라서요.',
  'Opening your headshot.': '프로필 사진을 엽니다.',
  'Check: the skin colour': '확인: 피부색',
  'Measured the cheeks and forehead: the skin leans strongly yellow-orange (b* around 30–36), so the warmth is real, not just the light.':
    '볼과 이마를 쟀습니다. 피부가 노란 주황 쪽으로 많이 기울어 있어(b* 30–36 정도), 조명 탓만이 아니라 실제로 따뜻한 색입니다.',
  'Natural skin': '자연스러운 피부',
  'Found one face. Smoothing the skin naturally: blemishes and redness even out, the pores and the beard stay.':
    '얼굴 하나를 찾았습니다. 피부를 자연스럽게 다듬습니다. 잡티와 붉은 기는 고르게 하고, 모공과 수염은 남깁니다.',
  'Less orange skin': '피부 주황빛 줄이기',
  "Took the orange out of the skin tone only: the skin colour itself, a little less saturated and a touch lighter. The white shirt and grey wall don't move.":
    '피부 톤에서만 주황빛을 뺐습니다. 피부색 자체를 채도는 조금 낮추고 살짝 밝게 했습니다. 흰 셔츠와 회색 벽은 그대로입니다.',
  'Check: skin and shirt': '확인: 피부와 셔츠',
  'Skin is now a natural warm tone (b* about 24). But the white shirt reads cold blue-grey, and it was like that from the start.':
    '이제 피부는 자연스럽고 따뜻한 톤입니다(b* 약 24). 그런데 흰 셔츠가 차가운 청회색으로 보이고, 처음부터 그랬습니다.',
  'A whiter shirt': '더 하얀 셔츠',
  'Took the blue out of the shirt only, so it reads white. The skin stays where it is.':
    '셔츠에서만 푸른 기를 빼서 흰색으로 보이게 했습니다. 피부는 그대로입니다.',
  'Check: the skin lost warmth': '확인: 피부가 차가워짐',
  'The shirt is white now, but the skin dropped to b* 17: the shirt fix reached the skin too, and it looks grey.':
    '셔츠는 이제 흰색이지만 피부가 b* 17로 떨어졌습니다. 셔츠 보정이 피부까지 닿아 잿빛으로 보입니다.',
  'Narrower shirt fix': '셔츠 보정 범위 좁히기',
  'Narrowed the shirt fix to colours close to the shirt, so the skin is out of its reach.':
    '셔츠 보정을 셔츠와 가까운 색으로만 좁혀 피부에는 닿지 않게 했습니다.',
  'Square crop': '정사각형으로 자르기',
  'A square crop from the top of the photo, with the face in the upper middle and the shoulders in.':
    '사진 위쪽에서 정사각형으로 자릅니다. 얼굴은 위쪽 가운데에 두고 어깨까지 넣습니다.',
  'Check: the square': '확인: 정사각형',
  'Checked the square: 1200 × 1200, nothing clipped or crowding an edge, no blown or crushed tones, and the shirt is the whitest thing in it.':
    '정사각형을 확인했습니다. 1200 × 1200, 잘리거나 가장자리에 붙은 것이 없고, 날아가거나 뭉개진 톤도 없으며, 셔츠가 가장 하얀 부분입니다.',
  'Clear the gallery': '갤러리 비우기',
  'Clear the two people on the right, so the painting has room.':
    '오른쪽의 두 사람을 지워서 그림 주변이 트이게 해 주세요.',
  'Opening the gallery photo.': '갤러리 사진을 엽니다.',
  'Find the people': '사람 찾기',
  'Four people found, left to right. The two you want gone are 3 (the man with the leaflet) and 4 (the woman at the far right).':
    '왼쪽부터 네 사람을 찾았습니다. 지우려는 두 사람은 3번(전단지를 든 남자)과 4번(맨 오른쪽 여자)입니다.',
  'Select person 3': '3번 사람 선택',
  'Selecting person 3 exactly, hair and jacket included.':
    '머리카락과 재킷까지 3번 사람을 정확히 선택합니다.',
  'Add person 4': '4번 사람 추가',
  'Adding person 4 to the selection.': '선택 영역에 4번 사람을 더합니다.',
  'A little wider': '조금 넓히기',
  'Widening the selection a little so no outline is left behind.':
    '윤곽이 남지 않도록 선택 영역을 조금 넓힙니다.',
  'Remove them': '두 사람 지우기',
  'The remove model paints in what was behind them: the white wall, the bench and the stone floor.':
    '지우기 모델이 그 뒤에 있던 것을 채워 그립니다. 흰 벽, 벤치, 돌바닥입니다.',
  'Look: something left behind': '살펴보기: 남은 흔적',
  "Looked closer at the right: the woman's boots weren't part of her outline, so they're still standing on the floor, with a smear above them.":
    '오른쪽을 자세히 봤습니다. 여자의 부츠가 윤곽에 들어가지 않아 아직 바닥에 서 있고, 그 위에 번진 자국이 있습니다.',
  'Remove the boots': '부츠 지우기',
  'Removing the boots and the smear with the same model, in a box around them.':
    '부츠와 번진 자국을 상자로 감싸 같은 모델로 지웁니다.',
  'Look again: two traces': '다시 살펴보기: 흔적 두 개',
  'Closer again: the boots are gone, but her dark reflection still runs down the floor, and a faint curl of his ponytail is left on the wall.':
    '더 가까이 봤습니다. 부츠는 사라졌지만 여자의 어두운 반사가 아직 바닥에 길게 남아 있고, 벽에는 남자의 묶은 머리 끝이 희미하게 남았습니다.',
  'Remove the reflection': '반사 지우기',
  'Removing the reflection, so the floor only reflects the people who are still there.':
    '반사를 지워서 바닥에는 남아 있는 사람들만 비치게 합니다.',
  'Heal the curl': '머리 끝 복구',
  'Healing the curl on the wall from the clean white around it.':
    '벽에 남은 머리 끝을 둘레의 깨끗한 흰색으로 복구합니다.',
  'Look: all clear': '살펴보기: 문제 없음',
  'Looked once more: the wall, the bench end and the floor run on clean. The right side is empty, the painting has room.':
    '한 번 더 봤습니다. 벽, 벤치 끝, 바닥이 깨끗하게 이어집니다. 오른쪽이 비어 그림 주변이 트였습니다.',
  'Alpine postcard': '알프스 엽서',
  'Turn this into a postcard: let the sunset glow, keep the grass natural, and write Greetings from the Alps on it.':
    '이 사진으로 엽서를 만들어 주세요. 노을은 빛나게, 풀밭은 자연스럽게 두고, Greetings from the Alps라고 써 주세요.',
  'Opening the lake photo.': '호수 사진을 엽니다.',
  'Check: light and colour': '확인: 빛과 색',
  'Measured it: the photo is on the dark side (tone 35 of 100), the sunset pink is soft and the grass is a deep olive green.':
    '재 보니 사진이 어두운 편(톤 100 중 35)이고, 노을의 분홍은 은은하며, 풀밭은 짙은 올리브 초록입니다.',
  'Warm the sky': '하늘 따뜻하게',
  'A light and colour layer for the sky: warmer, more vivid, a little brighter.':
    '하늘에 쓸 보정 레이어를 더합니다. 더 따뜻하고, 더 선명하고, 조금 더 밝게 합니다.',
  'Only on the sky': '하늘에만',
  'The sky model finds the sky, so that layer only touches the sky. The grass stays as it was.':
    '하늘 모델이 하늘을 찾으므로 그 레이어는 하늘에만 닿습니다. 풀밭은 그대로입니다.',
  'Check: the glow': '확인: 노을 빛',
  "The sky glows now and the grass didn't move. But 2% by the sun has gone pure white, and the lake still mirrors the old, duller sky.":
    '이제 하늘이 빛나고 풀밭은 그대로입니다. 그런데 해 근처 2%가 완전한 흰색으로 날아갔고, 호수에는 아직 예전의 칙칙한 하늘이 비칩니다.',
  "Keep the sun's colour": '해의 색 지키기',
  'Took the extra brightness back out of the sky layer. The glow now comes from warmth and vividness, so the sun keeps its colour.':
    '하늘 레이어에서 더했던 밝기를 다시 뺐습니다. 이제 빛은 따뜻함과 선명함에서 나오므로 해가 제 색을 지킵니다.',
  'Warm the lake': '호수 따뜻하게',
  'A second light and colour layer for the lake, so the water mirrors the warmer sky.':
    '호수에 쓸 두 번째 보정 레이어를 더해, 물에 따뜻해진 하늘이 비치게 합니다.',
  "Pick the water's colours": '물의 색 고르기',
  "Picking the water by its colours: the pinks, mauves and slate blues the lake reflects. Green grass doesn't match.":
    '물을 색으로 고릅니다. 호수가 비추는 분홍, 연보라, 회청색입니다. 초록 풀밭은 들어가지 않습니다.',
  'Only inside the lake': '호수 안에만',
  "Those colours are in the sky too, so the mask keeps only what's inside a box around the lake.":
    '그 색은 하늘에도 있어서, 마스크는 호수를 감싼 상자 안의 것만 남깁니다.',
  'Check: water and grass': '확인: 물과 풀밭',
  'Compared before and after: the lake is rosier now, matching the sky, and the grass beside it measures the same green as before.':
    '전과 후를 비교했습니다. 호수는 하늘에 맞게 더 발그레해졌고, 옆의 풀밭은 재 보니 전과 같은 초록입니다.',
  'Write the greeting': '인사말 쓰기',
  'Greetings from the Alps in a flowing script, white, across the open sky above the peaks.':
    '봉우리 위의 트인 하늘에 Greetings from the Alps를 흐르는 필기체로, 흰색으로 씁니다.',
  'Check: the postcard': '확인: 엽서',
  'Checked the whole card: the greeting fits its box and reads clearly against the sky, nothing is cut at the edges, and the sun keeps its colour.':
    '엽서 전체를 확인했습니다. 인사말은 상자에 맞고 하늘 위에서 또렷이 읽히며, 가장자리에서 잘린 것이 없고, 해는 제 색을 지킵니다.',
  'Night market, print-ready': '야시장, 인쇄용',
  'I want to print this street food shot at A3: make it big enough, and clean.':
    '이 길거리 음식 사진을 A3로 인쇄하고 싶어요. 충분히 크고 깨끗하게 만들어 주세요.',
  'Opening the night market photo.': '야시장 사진을 엽니다.',
  'Check: A3 print': '확인: A3 인쇄',
  'At A3 this photo would print at only 74 dpi, which looks soft. Making it 4× larger would bring it to 296 dpi.':
    '이 사진을 A3로 인쇄하면 74 dpi밖에 되지 않아 흐릿해 보입니다. 4배로 키우면 296 dpi가 됩니다.',
  'Look: the blocks': '살펴보기: 깍두기',
  'Up close, the face and the shirt show blocky JPEG compression and smudged detail from the night shot. A plain stretch would make those blocks 4× bigger.':
    '가까이 보면 얼굴과 셔츠에 JPEG 압축의 깍두기와 밤 촬영으로 뭉개진 디테일이 보입니다. 그냥 늘리면 그 깍두기도 4배로 커집니다.',
  'Make it 4× larger': '4배로 키우기',
  "The upscale model on this Mac makes it 4× larger. It draws new detail instead of stretching pixels, so the blocks don't come along.":
    '이 Mac의 업스케일 모델로 4배 키웁니다. 픽셀을 늘리지 않고 디테일을 새로 그리므로 깍두기는 따라오지 않습니다.',
  'Look: clean, a little waxy': '살펴보기: 깨끗하지만 밀랍 같음',
  'Same spot, 4× larger: the blocks are gone and the stripes are crisp. But the skin has turned a little smooth and waxy, too clean for a night street.':
    '같은 자리를 4배로 봤습니다. 깍두기는 사라지고 줄무늬는 또렷합니다. 그런데 피부가 조금 매끈한 밀랍처럼 되어, 밤거리 사진치고는 너무 깨끗합니다.',
  'A little film grain': '약간의 필름 그레인',
  'A fine grain over the whole photo gives the skin and the dark back some texture, so it reads as a photo again, not a painting.':
    '사진 전체에 고운 그레인을 넣어 피부와 어두운 배경에 질감을 줍니다. 그림이 아니라 다시 사진처럼 보입니다.',
  'Check: is the grain there?': '확인: 그레인이 보이나요?',
  'Measured the cheek at full size: the texture spread is 22.1 with the grain and 22.1 without. At 4× size, that grain is too faint to do anything.':
    '원래 크기로 볼을 쟀습니다. 질감의 퍼짐이 그레인이 있어도 22.1, 없어도 22.1입니다. 4배 크기에서는 그 그레인이 너무 약해 아무 효과가 없습니다.',
  'More grain': '그레인 더하기',
  'Raised the grain to 30, enough to give the skin texture back at print size.':
    '그레인을 30으로 올렸습니다. 인쇄 크기에서 피부에 질감을 되돌려 주기에 충분합니다.',
  'Check: A3 again': '확인: 다시 A3',
  'Checked once more: 5600 × 3456 now prints A3 at 296 dpi, close to the 300 a print shop asks for, and the cheek shows fine grain (spread 22.6) instead of wax.':
    '한 번 더 확인했습니다. 이제 5600 × 3456이라 A3에 296 dpi로 인쇄되어 인쇄소가 요구하는 300에 가깝고, 볼에는 밀랍 대신 고운 그레인이 보입니다(퍼짐 22.6).',
  'Coffee roaster badge': '커피 로스터리 배지',
  'A round badge for our coffee roastery, Hill & Hearth, est. 2019. Dark green and cream, as an SVG.':
    '커피 로스터리 Hill & Hearth의 둥근 배지를 만들어 주세요. est. 2019, 짙은 초록과 크림색, SVG로요.',
  'A square canvas': '정사각형 캔버스',
  'A 1200 × 1200 canvas with a transparent background, so the badge can sit on anything.':
    '배지를 어디에든 올릴 수 있게 배경이 투명한 1200 × 1200 캔버스를 엽니다.',
  'The green disc': '초록 원판',
  'A dark green disc filling the canvas, with a thin margin.':
    '얇은 여백을 두고 캔버스를 채우는 짙은 초록 원판입니다.',
  'A cream ring': '크림색 고리',
  'A thin cream ring just inside the edge.':
    '가장자리 바로 안쪽에 가는 크림색 고리를 넣습니다.',
  'A circle for the name': '이름을 올릴 원',
  'An invisible circle for the name to run along, between the ring and the middle.':
    '고리와 가운데 사이에, 이름이 따라 흐를 보이지 않는 원을 둡니다.',
  "The roastery's name in spaced capitals, cream on green.":
    '로스터리 이름을 자간을 넓힌 대문자로, 초록 위에 크림색으로 넣습니다.',
  'Run it round the circle': '원을 따라 두르기',
  "Now the name runs round that circle, Illustrator's Type on a Path.":
    '이제 이름이 그 원을 따라 돕니다. Illustrator의 패스 위 텍스트입니다.',
  'Look: name upside down': '살펴보기: 이름이 거꾸로',
  'Looked at it: the circle starts at the right and runs clockwise, so Hill & Hearth hangs upside down along the bottom. The name should sit on top.':
    '살펴보니 원이 오른쪽에서 시작해 시계 방향으로 돌아서, Hill & Hearth가 아래쪽에 거꾸로 매달려 있습니다. 이름은 위에 있어야 합니다.',
  'Name centred on top': '이름을 위 가운데로',
  'Centring the name and moving where it starts, so its middle lands at the top of the circle and it reads left to right.':
    '이름을 가운데 정렬하고 시작점을 옮겨, 이름의 가운데가 원의 맨 위에 오고 왼쪽에서 오른쪽으로 읽히게 합니다.',
  'A circle for the bottom line': '아래 줄을 올릴 원',
  "A second invisible circle, a little wider, so the bottom line's letters stand inside it in the same band as the name.":
    '조금 더 큰 두 번째 보이지 않는 원을 둡니다. 아래 줄의 글자가 그 안쪽에 서서 이름과 같은 띠에 놓입니다.',
  'Coffee Roasters': 'Coffee Roasters',
  'Coffee Roasters, a size smaller, set to run backwards along its circle and centred at the bottom so it reads the right way up.':
    'Coffee Roasters를 한 단계 작게 해서 원을 거꾸로 따라가게 하고 아래 가운데에 두어, 바로 선 채로 읽히게 합니다.',
  'Round the bottom': '아래쪽으로 두르기',
  'Coffee Roasters goes onto the wider circle.':
    'Coffee Roasters를 더 큰 원에 올립니다.',
  'A hill': '언덕',
  'For the middle, a hill: a cream triangle.':
    '가운데에는 언덕을 둡니다. 크림색 삼각형입니다.',
  'A second hill': '두 번째 언덕',
  'A smaller hill overlapping it on the right, for a ridge.':
    '능선이 되도록 오른쪽에 더 작은 언덕을 겹칩니다.',
  'Bases on one line': '밑변을 한 선에',
  "Looking at it, the small hill's base sits lower than the big one's. Lifting it so both stand on the same line.":
    '보니 작은 언덕의 밑변이 큰 언덕보다 낮습니다. 둘이 같은 선에 서도록 올립니다.',
  'One mark': '마크 하나로',
  "Joining the two hills into one shape, Pathfinder's Unite, so the mark is a single clean path in the SVG.":
    '패스파인더의 합치기로 두 언덕을 한 모양으로 이어, SVG에서 마크가 깔끔한 패스 하나가 되게 합니다.',
  'Est. 2019': 'Est. 2019',
  'Est. 2019 under the mark, in the same cream, lighter and spaced.':
    '마크 아래에 Est. 2019를 같은 크림색으로, 더 가늘고 자간을 넓혀 넣습니다.',
  Check: '확인',
  "Checked the layout: the mountain's peak reaches into the space the name's arc spans, and the mark sits a little right of centre. The disc 2 px from the edge is meant: it fills the badge.":
    '배치를 확인했습니다. 산봉우리가 이름의 호가 걸친 자리까지 올라가 있고, 마크가 가운데에서 조금 오른쪽에 있습니다. 원판이 가장자리에서 2 px인 것은 배지를 채우려는 의도입니다.',
  'Centre the middle': '가운데 맞추기',
  'Moving the mountain and the date together, down and a touch left, so they sit in the middle of the badge with room under the name.':
    '산과 날짜를 함께 아래로, 살짝 왼쪽으로 옮겨 이름 아래에 여유를 두고 배지 가운데에 놓이게 합니다.',
  'Look: clear of the name': '살펴보기: 이름과 떨어짐',
  'Looked closer: the overlap left is the empty corners of their boxes; the peak stands well clear of the letters, so it stays.':
    '자세히 봤습니다. 남은 겹침은 상자의 빈 모서리끼리입니다. 봉우리는 글자와 충분히 떨어져 있으니 그대로 둡니다.',
  'Date back in the middle': '날짜를 다시 가운데로',
  'Looking again, the date moved left with the mountain and is now off centre. Centring it on the badge.':
    '다시 보니 날짜가 산과 함께 왼쪽으로 가서 가운데에서 벗어났습니다. 배지 가운데에 맞춥니다.',
  'As an SVG': 'SVG로',
  'Saved it as an SVG: the disc, ring, mountain and all three lines of type come out as vector paths.':
    'SVG로 저장했습니다. 원판, 고리, 산, 글자 세 줄이 모두 벡터 패스로 나옵니다.',
  'Fox vector sticker': '여우 벡터 스티커',
  'Turn this fox into a flat vector sticker, with an SVG I can send to the printer.':
    '이 여우를 평평한 벡터 스티커로 만들어 주세요. 인쇄소에 보낼 수 있는 SVG로요.',
  'Opening the fox photo.': '여우 사진을 엽니다.',
  'Only the fox': '여우만',
  'A sticker is the fox alone, so the model takes the snowy background away, with a clean edge for cutting.':
    '스티커에는 여우만 있어야 하므로 모델이 눈 덮인 배경을 지우고, 칼선을 위해 가장자리를 깔끔하게 남깁니다.',
  'Trace to vector': '벡터로 추적',
  'Image Trace turns what shows into flat filled shapes, eight colours at most, like a sticker printer wants.':
    '이미지 추적이 보이는 것을 평평하게 칠한 모양으로 바꿉니다. 스티커 인쇄소가 원하는 대로 최대 8색입니다.',
  'Look: the eyes': '살펴보기: 눈',
  'Looked closer: the eye in shade came out as one flat dark shape, without the shine the other eye keeps.':
    '자세히 봤습니다. 그늘진 눈이 어두운 평면 하나로 나왔고, 다른 눈에 있는 반짝임이 없습니다.',
  'Remove that trace': '그 추적 지우기',
  'Removing that trace to try again with more colours.':
    '색을 더 써서 다시 하려고 그 추적을 지웁니다.',
  'Trace again, 14 colours': '14색으로 다시 추적',
  'Tracing again with up to fourteen colours, so the shaded eye gets its own shades.':
    '그늘진 눈에도 제 음영이 생기도록 최대 14색으로 다시 추적합니다.',
  'Look: the eye again': '살펴보기: 다시 눈',
  "Looked again: the shaded eye now has the right shape but is still one flat dark, its amber iris gone. More colours won't bring it back, so it gets drawn by hand.":
    '다시 봤습니다. 그늘진 눈은 이제 모양은 맞지만 여전히 어두운 평면 하나이고, 호박색 홍채가 사라졌습니다. 색을 더해도 돌아오지 않으니 손으로 그립니다.',
  'The iris': '홍채',
  'An amber iris in that eye, in the brown sampled from the other eye.':
    '그 눈에 다른 눈에서 따온 갈색으로 호박색 홍채를 넣습니다.',
  'The pupil': '동공',
  'A dark pupil in the middle of it.': '그 가운데에 어두운 동공을 넣습니다.',
  'A catchlight': '캐치라이트',
  'A small cream catchlight at the top left, where the other eye catches the light.':
    '다른 눈이 빛을 받는 자리처럼 왼쪽 위에 작은 크림색 캐치라이트를 넣습니다.',
  'First SVG: too heavy': '첫 SVG: 너무 무거움',
  'Saved a first SVG and looked inside: 2.6 MB, because the photo itself is still in it, underneath the trace. A printer wants only the shapes.':
    '첫 SVG를 저장하고 안을 봤습니다. 추적한 모양 아래에 사진 자체가 아직 들어 있어서 2.6 MB입니다. 인쇄소에는 모양만 필요합니다.',
  'A clear canvas': '투명한 캔버스',
  'A transparent canvas the same size as the photo, for the shapes alone.':
    '모양만 담을, 사진과 같은 크기의 투명한 캔버스를 엽니다.',
  'Only the shapes over': '모양만 옮기기',
  'Copying just the layers across, the traced shapes and the drawn eye, and leaving the photo and its cut-out behind.':
    '추적한 모양과 그린 눈, 그 레이어만 옮겨 오고 사진과 배경 제거는 두고 옵니다.',
  'The sticker SVG': '스티커 SVG',
  'Saved the sticker as an SVG again: 0.9 MB of filled paths only, no picture inside, ready to send to the printer.':
    '스티커를 다시 SVG로 저장했습니다. 칠한 패스만 0.9 MB이고 안에 그림이 없어, 인쇄소에 바로 보낼 수 있습니다.',
  'Bakery sales chart': '베이커리 판매 차트',
  "A post for our bakery's Instagram: loaves sold each month this half-year against last year. Our colours are deep blue and warm yellow.":
    '베이커리 인스타그램에 올릴 게시물을 만들어 주세요. 이번 반기에 달마다 판 빵을 작년과 비교해서요. 우리 색은 짙은 파랑과 따뜻한 노랑입니다.',
  'A post-sized canvas': '게시물 크기 캔버스',
  "A 1080 × 1350 canvas, Instagram's tall post, in a warm flour white.":
    '인스타그램 세로 게시물 크기인 1080 × 1350 캔버스를 따뜻한 밀가루 흰색으로 엽니다.',
  'The headline': '제목',
  'The headline across the top in deep blue.':
    '위쪽을 가로질러 짙은 파랑으로 제목을 넣습니다.',
  'What it shows': '무엇을 보여 주는지',
  'A line under it saying what the bars count.':
    '그 아래 한 줄로 막대가 무엇을 세는지 적습니다.',
  'The chart': '차트',
  "Illustrator's Column Graph from the numbers, last year in yellow and this year in blue.":
    '숫자로 Illustrator의 막대 그래프를 만듭니다. 작년은 노랑, 올해는 파랑입니다.',
  'Checked it: nothing overlaps or runs out, and the text reads clearly on the flour white. But nothing says how much better this year is, and the bottom is empty.':
    '확인했습니다. 겹치거나 넘치는 것이 없고, 글자는 밀가루 흰색 위에서 또렷이 읽힙니다. 하지만 올해가 얼마나 나은지 말해 주는 것이 없고, 아래가 비어 있습니다.',
  'The takeaway': '핵심 한 줄',
  "June's number as the takeaway, 1,480 against 1,010 is 47% more, on a yellow band at the bottom.":
    '아래쪽 노란 띠에 6월의 숫자를 핵심으로 넣습니다. 1,010에 비해 1,480이면 47% 더 많습니다.',
  'Line it up': '줄 맞추기',
  "Looking at it, the yellow band sits centred while the headline, the line under it and the chart all start at the left margin. Aligning its left edge to the headline's.":
    '보니 노란 띠는 가운데에 있는데 제목, 그 아래 줄, 차트는 모두 왼쪽 여백에서 시작합니다. 띠의 왼쪽 끝을 제목에 맞춥니다.',
  'Saved for Instagram': '인스타그램용으로 저장',
  'Checked once more, nothing to fix, and saved it at full size for the post; the chart stays editable if the numbers change.':
    '한 번 더 확인해 고칠 것이 없어서 게시물용으로 원래 크기로 저장했습니다. 숫자가 바뀌어도 차트는 계속 고칠 수 있습니다.',
  'Portrait series': '인물 사진 시리즈',
  'Three portraits from different shoots for my portfolio page. Make them feel like one series, then put them side by side.':
    '포트폴리오 페이지에 쓸, 서로 다른 촬영에서 나온 인물 사진 세 장이에요. 한 시리즈처럼 느껴지게 맞춘 다음 나란히 놓아 주세요.',
  'First portrait': '첫 번째 인물 사진',
  'Opening the first portrait: a bright, warm smile against a city.':
    '첫 번째 인물 사진을 엽니다. 도시를 배경으로 밝고 따뜻하게 웃는 모습입니다.',
  'Second portrait': '두 번째 인물 사진',
  'The second: grey street light, cool and flat.':
    '두 번째는 잿빛 거리의 빛으로, 차갑고 밋밋합니다.',
  'Third portrait': '세 번째 인물 사진',
  'The third: dark, by a window, with a teal cast.':
    '세 번째는 창가에서 어둡게 찍혔고, 청록빛이 끼어 있습니다.',
  'Check: far apart': '확인: 서로 많이 다름',
  'Measured all three: the dark one averages 26 with a fifth of it crushed to black, the bright one 52, the street one 39 and grey-blue. They need one light and one colour.':
    '세 장을 모두 쟀습니다. 어두운 사진은 평균 26에 5분의 1이 검게 뭉개졌고, 밝은 사진은 52, 거리 사진은 39에 회청색입니다. 빛과 색을 하나로 맞춰야 합니다.',
  'A look on the street portrait': '거리 사진의 톤',
  'Starting the series look on the middle one: warmer, a little more contrast, colours eased back.':
    '가운데 사진에서 시리즈의 톤을 잡기 시작합니다. 더 따뜻하게, 대비는 조금 더, 색은 살짝 누그러뜨립니다.',
  'Teal and amber': '청록과 호박색',
  'A soft colour grade: teal in the shadows, amber in the highlights, the same film-like split for every frame.':
    '은은한 컬러 그레이딩입니다. 섀도에는 청록, 하이라이트에는 호박색, 모든 사진에 같은 필름 느낌의 스플릿 톤입니다.',
  'Same look on all three': '세 장에 같은 톤',
  'Copying that look, the warmth, contrast and colour grade, onto the other two portraits.':
    '따뜻함, 대비, 컬러 그레이딩까지 그 톤을 나머지 두 장에 복사합니다.',
  'Match their brightness': '밝기 맞추기',
  "Lightroom's Match Total Exposures: setting each one's exposure so it comes out as bright as the street portrait.":
    'Lightroom의 전체 노출 일치로 사진마다 노출을 정해, 거리 사진만큼 밝게 나오게 합니다.',
  'Look: smile too dark': '살펴보기: 웃는 얼굴이 어두움',
  'Looked at the first portrait: matching pulled it down a lot because its big pale sky counted as light, and now her face is muddy.':
    '첫 번째 사진을 봤습니다. 넓고 밝은 하늘이 빛으로 계산되어 맞추면서 많이 어두워졌고, 이제 얼굴이 탁합니다.',
  'Ease it back up': '조금 다시 올리기',
  'Easing her exposure back up, from -37 to -15, so the face is bright again while the frame still sits with the others.':
    '노출을 -37에서 -15로 다시 올려 얼굴은 다시 밝게 하고, 사진은 여전히 다른 두 장과 어울리게 둡니다.',
  'Look: still teal': '살펴보기: 아직 청록빛',
  'Looked at the third: its window light was cyan to begin with, so with the teal shadows on top it reads cold next to the others.':
    '세 번째 사진을 봤습니다. 창빛이 처음부터 시안 빛이었는데 청록 섀도까지 얹혀, 다른 사진 옆에서 차갑게 보입니다.',
  'Warm the third': '세 번째 따뜻하게',
  'Warming it further and nudging the tint toward magenta, to take the cyan out of his skin.':
    '더 따뜻하게 하고 틴트를 마젠타 쪽으로 살짝 옮겨 피부의 시안 빛을 뺍니다.',
  'Check: one set': '확인: 한 세트',
  'Measured again: all three now share the warm highlights and teal shadows, with their light within a few points of each other.':
    '다시 쟀습니다. 이제 세 장 모두 따뜻한 하이라이트와 청록 섀도를 함께 지니고, 밝기 차이도 몇 포인트 안입니다.',
  'A wide page': '넓은 페이지',
  'A wide 2400 × 1000 canvas in a warm off-white for the portfolio strip.':
    '포트폴리오 띠에 쓸, 따뜻한 미색의 넓은 2400 × 1000 캔버스를 엽니다.',
  'The first in': '첫 번째 넣기',
  'Placing portrait 1 on the page, filling a tall frame.':
    '인물 사진 1을 페이지에 놓고 세로로 긴 틀을 채웁니다.',
  'The second in': '두 번째 넣기',
  'Placing portrait 2 on the page, filling a tall frame.':
    '인물 사진 2를 페이지에 놓고 세로로 긴 틀을 채웁니다.',
  'The third in': '세 번째 넣기',
  'Placing portrait 3 on the page, filling a tall frame.':
    '인물 사진 3을 페이지에 놓고 세로로 긴 틀을 채웁니다.',
  'Laying the three out in a row with even gaps, left to right.':
    '세 장을 왼쪽부터 같은 간격으로 한 줄에 늘어놓습니다.',
  'Look: hair cut off': '살펴보기: 머리카락이 잘림',
  'Looked at the page: the first frame cuts through her hair at its right edge and leaves empty rooftops on the left.':
    '페이지를 봤습니다. 첫 번째 틀의 오른쪽 끝이 머리카락을 자르고, 왼쪽에는 빈 지붕만 남았습니다.',
  'Crop around her': '인물에 맞춰 자르기',
  "Cropping the first portrait to the frame's shape around her, so the frame centres on her face.":
    '첫 번째 사진을 인물을 중심으로 틀 모양에 맞게 잘라, 틀 가운데에 얼굴이 오게 합니다.',
  'Saved for the site': '사이트용으로 저장',
  'Saved the strip as a full-size image for the portfolio page; the three portraits stay editable underneath.':
    '포트폴리오 페이지용으로 띠를 원래 크기 이미지로 저장했습니다. 아래의 세 인물 사진은 계속 고칠 수 있습니다.',
  // The home, the samples and the bar: the app for Mac and Windows, any AI
  'Toollyst Photo for Mac and Windows': 'Mac·Windows용 Toollyst Photo',
  'A photo editor and design app for Mac and Windows, with layers, masks, retouching, type and vectors. Ask an AI, and it builds the same layers you would, so you can open each one and change it.':
    '레이어, 마스크, 리터치, 글자, 벡터를 갖춘 Mac·Windows용 사진·디자인 앱입니다. AI에게 말하면 사람이 쓰는 것과 같은 레이어를 만들어 주므로, 하나하나 열어 고칠 수 있습니다.',
  'Free · No ads · Your photos stay on your computer':
    '무료 · 광고 없음 · 사진은 내 컴퓨터에만',
  'Tell the AI what you want. It adds the layers you would, checks its work, and you keep what it suggests or throw it away.':
    'AI에게 원하는 것을 말하세요. 사람이 쓰는 레이어를 더하고 스스로 확인하며, 제안한 것은 남기거나 버릴 수 있습니다.',
  'Models on your computer': '내 컴퓨터에서 도는 모델',
  'You decide what the AI may do.': 'AI가 할 일은 내가 정합니다.',
  'AI apps such as Claude Desktop and Claude Code connect to the app on your computer. Change your mind at any time; it applies from the next thing the AI does.':
    'Claude Desktop, Claude Code 같은 AI 앱이 내 컴퓨터의 앱에 연결됩니다. 언제든 바꿀 수 있고, AI가 다음에 하는 일부터 적용됩니다.',
  'The AI sees the photo and answers. It changes nothing.':
    'AI가 사진을 보고 답합니다. 아무것도 바꾸지 않습니다.',
  'The AI’s edits wait for you. Keep them or throw them away.':
    'AI의 편집이 나를 기다립니다. 남기거나 버리세요.',
  'The AI edits right away. Undo takes any of it back.':
    'AI가 바로 편집합니다. 실행 취소로 무엇이든 되돌립니다.',
  'Connect AI': 'AI 연결',
  'Not right now. The editor is in the app for Mac and Windows; this site shows what it does.':
    '지금은 안 됩니다. 편집기는 Mac·Windows 앱에 있고, 이 사이트는 앱이 하는 일을 보여 줍니다.',
  'Toollyst Photo for Mac and Windows: a free photo editor app with Photoshop-like layers and masks, no ads, and AI editing your photos with you over MCP.':
    'Mac·Windows용 Toollyst Photo는 Photoshop 같은 레이어와 마스크를 갖춘 무료 사진 편집 앱입니다. 광고가 없고, AI가 MCP로 함께 편집합니다.',
  'Free photo editor app for Mac and Windows':
    'Mac·Windows용 무료 사진 편집 앱',
  'Download for Windows': 'Windows용 다운로드',
  'Coming soon': '출시 예정',
  'Coming soon for Mac and Windows': 'Mac·Windows용 출시 예정',
  'Connect an AI to Toollyst Photo': 'Toollyst Photo에 AI 연결하기',
  'Pick your AI app, such as Claude Desktop or Claude Code, and what it may do: look only, suggest changes, or make changes.':
    'Claude Desktop, Claude Code 같은 AI 앱을 고르고, 할 수 있는 일을 고르세요. 보기만, 변경 제안, 바로 변경 중에서 선택합니다.',
  'Install it with one click, or paste the line it gives you into your AI app.':
    '한 번 눌러 설치하거나, 앱이 알려 주는 한 줄을 AI 앱에 붙여넣으세요.',
  'Ask the AI, for example: “Make the open photo warmer and add a caption.”':
    'AI에게 요청하세요. 예: "열려 있는 사진을 더 따뜻하게 만들고 캡션을 넣어 줘."',
  'Is the app free?': '앱은 무료인가요?',
  'What does the AI see when I connect it?':
    'AI를 연결하면 무엇을 보게 되나요?',
  'Only what you allow and what it asks for: the open photos’ names, layers and settings, and a picture of a photo when it asks to look. That picture goes to the AI and its provider. Nothing else leaves your computer.':
    '허용한 것과 AI가 요청한 것만 봅니다. 열려 있는 사진의 이름, 레이어, 설정, 그리고 보겠다고 요청했을 때의 사진 이미지입니다. 그 이미지는 AI와 그 제공업체로 전송됩니다. 그 밖의 것은 내 컴퓨터를 떠나지 않습니다.',
  'Which AI apps can connect?': '어떤 AI 앱을 연결할 수 있나요?',
  'AI apps that connect over MCP, such as Claude Desktop (through an extension the app installs) and Claude Code. They connect to the app on your computer only, with a token made when you pair them, and you can remove one at any time.':
    'MCP로 연결하는 AI 앱입니다. 앱이 설치해 주는 확장으로 Claude Desktop을, 그리고 Claude Code를 연결할 수 있습니다. 연결할 때 만든 토큰으로 내 컴퓨터의 앱에만 접속하며, 언제든지 삭제할 수 있습니다.',
  'Yes. The app is for Mac and Windows.': '네. 앱은 Mac과 Windows용입니다.',
  '{name} for Mac and Windows': 'Mac·Windows용 {name}',
  'A photo and design editor app for Mac and Windows. Free, with no ads. No sign-up or account.':
    'Mac·Windows용 사진·디자인 편집 앱. 무료이고 광고가 없으며, 가입이나 계정이 필요 없습니다.',
  "Photos stay on the user's computer. One leaves it only when a paired AI asks to look at it.":
    '사진은 사용자의 컴퓨터에 남습니다. 연결한 AI가 보겠다고 요청한 사진만 컴퓨터를 벗어납니다.',
  'AI apps such as Claude Code and Claude Desktop edit photos in the app over MCP, with the same layers a person uses.':
    'Claude Code, Claude Desktop 같은 AI 앱이 MCP로 앱에서 사진을 편집하며, 사람이 쓰는 것과 같은 레이어를 씁니다.',
  'The website has no editor. The editor is the app for Mac and Windows.':
    '웹사이트에는 편집기가 없습니다. 편집기는 Mac·Windows 앱입니다.',
  'the app, and how to connect an AI': '앱과 AI 연결 방법',
  'Make one in the app': '앱에서 만들기',
  '{title}, made by AI': 'AI가 만든 {title}',
  'Watch every step the AI took in Toollyst Photo to make it: “{request}”':
    'AI가 Toollyst Photo에서 이것을 만든 모든 단계를 보세요: “{request}”',
  'Every step the AI took in Toollyst Photo, with the tool it called, recorded as it worked. Each one is a layer you can open and change.':
    'AI가 Toollyst Photo에서 거친 모든 단계와 부른 도구를 작업하는 그대로 기록했습니다. 단계마다 직접 열어 고칠 수 있는 레이어입니다.',
  'every step the AI took for “{request}”':
    '“{request}” 요청에 AI가 거친 모든 단계',
  'Skin, sky, colour and the people who walked into the shot. The AI uses the models on your computer, checks what it did and fixes what it missed.':
    '피부, 하늘, 색, 그리고 사진에 끼어든 사람까지. AI가 내 컴퓨터의 모델로 고치고, 한 일을 확인해 놓친 것을 바로잡습니다.',
  'The app is almost ready for Mac and Windows. Every sample on this page was made in it, step by step. Wait for it.':
    'Mac·Windows 앱이 거의 준비됐습니다. 이 페이지의 샘플은 모두 그 앱에서 한 단계씩 만들었습니다. 조금만 기다려 주세요.',
  AI: 'AI',
  'Previous samples': '이전 샘플',
  'Next samples': '다음 샘플',
  Conversation: '대화',
};
