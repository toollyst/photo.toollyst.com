import type { Messages } from './messages';

// packages/editor: recipes and the samples' uses (features/presets, features/samples).
export const editorRecipes: Messages = {
  // Saving and renaming a recipe.
  'Save as recipe': '레시피로 저장',
  'Rename recipe': '레시피 이름 바꾸기',
  'Apply these layers to any photo in one click. Recipes are kept in this browser.':
    '클릭 한 번으로 이 레이어들을 어느 사진에나 적용합니다. 레시피는 이 브라우저에 보관됩니다.',
  'Recipe name': '레시피 이름',
  'My recipe': '내 레시피',
  'Unavailable tool': '사용할 수 없는 도구',
  'Shown in Quick': 'Quick에 표시',
  'Nothing pinned, so Quick applies it as it is. Pin settings with the pin next to them in Properties.':
    '고정한 설정이 없어 Quick은 그대로 적용합니다. 속성에서 설정 옆의 핀으로 고정하세요.',
  Cancel: '취소',
  Rename: '이름 바꾸기',
  'Save recipe': '레시피 저장',
  'Recipe saved': '레시피 저장됨',
  '{name} is in Recipes in the Tools window, and in Quick.':
    '{name} 레시피는 도구 창의 레시피와 Quick에 있습니다.',

  // The recipes list.
  Recipes: '레시피',
  'Saved from your layers.': '내 레이어에서 저장한 레시피입니다.',
  ', {count} steps': ', 레이어 {count}개',
  'Copy a link to {name}': '{name} 링크 복사',

  // Applying one.
  'Open a photo first': '먼저 사진을 여세요',
  'Recipes are applied to the photo you have open.':
    '레시피는 열려 있는 사진에 적용됩니다.',
  '{name} applied': '{name} 적용됨',
  'Added to 1 photo.': '사진 1장에 추가했습니다.',
  'Added to {count} photos.': '사진 {count}장에 추가했습니다.',

  // Recipe links.
  'Link copied': '링크 복사됨',
  'Whoever opens it gets “{name}” on their photos.':
    "링크를 여는 사람의 사진에 '{name}' 레시피가 적용됩니다.",
  'Couldn’t copy the link': '링크를 복사하지 못했습니다',
  'This browser blocked the clipboard. Try again.':
    '이 브라우저가 클립보드를 막았습니다. 다시 시도하세요.',
  'This recipe link doesn’t work': '이 레시피 링크는 작동하지 않습니다',
  'It may be cut short. Ask for the link again.':
    '링크가 잘렸을 수 있습니다. 링크를 다시 받아 보세요.',
  'Shared recipe': '공유받은 레시피',
  '“{name}” added to your recipes': "'{name}' 레시피를 추가했습니다",
  'It is on your photos now.': '지금 사진에 적용되어 있습니다.',
  'Open photos and it goes on them.': '사진을 열면 적용됩니다.',

  // Samples: the sections (features/samples/model/uses.ts).
  'Social media': '소셜 미디어',
  Social: '소셜',
  'Selling and sending': '판매와 전송',
  Selling: '판매',
  Backgrounds: '배경',
  Looks: '스타일',
  'Light & color recipes': '빛과 색 레시피',
  'Light & color': '빛과 색',
  'Text & graphics': '텍스트와 그래픽',
  Text: '텍스트',
  Design: '디자인',

  // Social media.
  'Feed post': '피드 게시물',
  'A 4:5 portrait fills more of the feed.':
    '4:5 세로 사진은 피드를 더 넓게 채웁니다.',
  Story: '스토리',
  'Full-screen 9:16. Keep text off the top and bottom.':
    '전체 화면 9:16입니다. 텍스트는 위아래 끝을 피하세요.',
  'Video thumbnail': '동영상 썸네일',
  'The 1280×720 size YouTube asks for.':
    'YouTube가 요구하는 1280×720 크기입니다.',
  'Any app': '모든 앱',
  'Profile picture': '프로필 사진',
  'See the circle crop others will see.':
    '다른 사람에게 보일 원형 자르기를 확인하세요.',

  // Selling and sending.
  'Online shop': '온라인 쇼핑몰',
  'Product photo': '상품 사진',
  'Square and under 500 KB for fast pages.':
    '페이지가 빨리 열리도록 정사각형, 500 KB 이하로 만듭니다.',
  Email: '이메일',
  Attachment: '첨부 파일',
  'Under 300 KB, so it opens fast on a phone.':
    '300 KB 이하라 휴대폰에서도 빨리 열립니다.',
  'Website · Blog': '웹사이트 · 블로그',
  'Page image': '페이지 이미지',
  'A small WebP, at most 1920 px wide.': '너비 1920 px 이하의 작은 WebP입니다.',
  'Chats · Marketplaces': '채팅 · 중고 거래',
  'Share privately': '개인정보 없이 공유',
  'No location or camera details, at most 2048 px.':
    '위치와 카메라 정보를 빼고, 최대 2048 px로 줄입니다.',

  // Backgrounds.
  Marketplace: '오픈마켓',
  'White background': '흰색 배경',
  'The product on plain white, as marketplaces ask.':
    '오픈마켓이 요구하는 대로 상품을 흰 배경에 놓습니다.',
  'Passport · Visa': '여권 · 비자',
  'ID photo': '증명사진',
  'White background, cut to 35 × 45 mm at 300 dpi.':
    '흰색 배경에, 300 dpi에서 35 × 45 mm로 자릅니다.',
  Portraits: '인물',
  'Portrait mode': '인물 사진 모드',
  'The background blurred, the person kept sharp.':
    '배경은 흐리게, 인물은 선명하게 둡니다.',
  'Portraits · Products': '인물 · 상품',
  'Make the subject pop': '피사체 돋보이게',
  'The background darker and duller; the subject stays as it is.':
    '배경은 더 어둡고 차분하게, 피사체는 그대로 둡니다.',

  // Looks.
  Throwback: '추억',
  'Instant print': '즉석 사진',
  'Film color, a frame and a date stamp.':
    '필름 색감에 프레임과 날짜 스탬프를 더합니다.',
  'Albums · Cards': '앨범 · 카드',
  'Old photograph': '옛날 사진',
  'Sepia print on a cream border.': '크림색 테두리를 두른 세피아 인화입니다.',
  'Stories · Chats': '스토리 · 채팅',
  'Party recap': '파티 기록',
  'A paused VHS frame with a date.': '날짜가 찍힌 VHS 일시정지 화면입니다.',
  'Portraits · Street': '인물 · 거리',
  'Moody black & white': '분위기 있는 흑백',
  'Deep contrast and fine grain.': '깊은 대비와 고운 그레인입니다.',
  'Covers · Banners': '표지 · 배너',
  'Movie still': '영화 스틸컷',
  'A 2.39:1 widescreen crop with a film grade.':
    '2.39:1 와이드스크린 자르기에 영화 색보정을 더합니다.',
  Travel: '여행',
  'Holiday photos': '휴가 사진',
  'Clears haze, adds color and detail.':
    '뿌연 느낌을 걷어 내고 색과 디테일을 더합니다.',
  'Portraits · Couples': '인물 · 커플',
  'Soft glow': '부드러운 글로우',
  'Bright, soft tones with a pink light leak.':
    '밝고 부드러운 톤에 분홍빛 빛샘을 더합니다.',

  // Light & color recipes. The tips name settings and their values.
  'Sunsets · Backlit': '노을 · 역광',
  'Recover dark shadows': '어두운 섀도 살리기',
  'Shadows +60, highlights −40: the land and the sky both show.':
    '섀도 +60, 하이라이트 −40: 땅과 하늘이 모두 살아납니다.',
  'Travel · Landscapes': '여행 · 풍경',
  'Warm golden light': '따뜻한 황금빛',
  'Warmth +35, purples turned pink, and richer oranges.':
    '따뜻함 +35, 보라는 분홍으로 돌리고 주황은 더 진하게 합니다.',
  'Covers · Reels': '표지 · 릴스',
  'Film color grade': '영화 색보정',
  'Blues and purples turned toward teal, warm tones kept orange.':
    '파랑과 보라는 청록 쪽으로 돌리고, 따뜻한 톤은 주황으로 둡니다.',
  'Posters · Art': '포스터 · 아트',
  'Keep only warm colors': '따뜻한 색만 남기기',
  'Saturation −100 on every color but red, orange and yellow.':
    '빨강, 주황, 노랑을 뺀 모든 색에 채도 −100을 줍니다.',
  'Lifestyle · Film': '라이프스타일 · 필름',
  'Matte film fade': '매트 필름 페이드',
  'Blacks lifted on the curve, a soft S, and blue in the shadows.':
    '커브로 블랙을 올리고, 부드러운 S 커브에 섀도에는 파랑을 더합니다.',
  'Fashion · Street': '패션 · 거리',
  'Cross-processed film': '크로스 프로세스 필름',
  'A LUT: contrasty reds, green highlights, blue-washed blacks.':
    'LUT 하나로 빨강은 대비를 세게, 하이라이트는 초록빛으로, 블랙은 푸르게 바꿉니다.',
  'Landscapes · Travel': '풍경 · 여행',
  'Deeper sky': '더 깊은 하늘',
  'Exposure −25, saturation +30 on top, fading out by the middle.':
    '위쪽에 노출 −25, 채도 +30을 주고 가운데로 갈수록 옅어집니다.',
  'Spotlight the middle': '가운데 스포트라이트',
  'Exposure −45 outside a soft oval mask.':
    '부드러운 타원 마스크 바깥에 노출 −45를 줍니다.',

  // Text & graphics.
  'Blog · Pinterest': '블로그 · Pinterest',
  'Cover title': '표지 제목',
  'Dimmed 35% so a big title stands out. Drag it anywhere.':
    '큰 제목이 돋보이도록 35% 어둡게 합니다. 제목은 어디로든 드래그하세요.',
  'Sale badge': '세일 배지',
  'A tilted badge you can move, resize and retype.':
    '옮기고, 크기를 바꾸고, 글자를 고칠 수 있는 기울어진 배지입니다.',
  'YouTube · Reels': 'YouTube · 릴스',
  'Caption bar': '캡션 바',
  'A 60% dark band keeps the caption readable.':
    '60% 어두운 띠가 캡션을 읽기 쉽게 합니다.',
  'Instagram · Blog': 'Instagram · 블로그',
  'Quote card': '인용문 카드',
  'Darkened 45% under serif type. Type your quote.':
    '세리프 글자 아래를 45% 어둡게 합니다. 인용문을 입력하세요.',
  'YouTube · Events': 'YouTube · 행사',
  'Lower third': '하단 자막',
  'A dark strip with a red accent and a name on it.':
    '빨간 포인트가 있는 어두운 띠에 이름을 올립니다.',
  Portfolio: '포트폴리오',
  Watermark: '워터마크',
  'Your name at 70%, small, bottom right.':
    '오른쪽 아래에 이름을 70%로 작게 넣습니다.',
  'Online shop · Batch': '온라인 쇼핑몰 · 일괄',
  'Product promo': '상품 홍보',
  'Three layers: a badge, a price and your shop. Every photo gets them.':
    '배지, 가격, 쇼핑몰 이름의 레이어 세 개입니다. 모든 사진에 들어갑니다.',

  // Design.
  'Instagram · Events': 'Instagram · 행사',
  'Event poster': '행사 포스터',
  '1080×1350, Bebas Neue title, wrapped details, date on a star.':
    '1080×1350, Bebas Neue 제목, 줄바꿈되는 세부 정보, 별 위의 날짜.',
  'Thumbnail callout': '썸네일 말풍선',
  '1280×720 with a speech bubble and an arrow you can move.':
    '1280×720에 옮길 수 있는 말풍선과 화살표가 있습니다.',
  'Instagram · Shop': 'Instagram · 쇼핑몰',
  'Review card': '리뷰 카드',
  'A 1080×1080 square: five stars and your rating on a band.':
    '1080×1080 정사각형: 띠 위에 별 다섯 개와 평점이 있습니다.',
  'Event ticket': '행사 티켓',
  'A ticket shape made with Combine shapes. Type your event.':
    '모양 합치기로 만든 티켓 모양입니다. 행사 이름을 입력하세요.',
  'Sunset banner': '노을 배너',
  'A gradient of four colors, purple to gold. Type your title.':
    '보라에서 금빛까지 네 가지 색의 그라데이션입니다. 제목을 입력하세요.',
  'Sticker title': '스티커 제목',
  'An outline and a drop shadow from the layer’s style: type any word.':
    '윤곽선과 드롭 섀도는 레이어 스타일입니다. 아무 글자나 입력하세요.',
  'Print · 2 sides': '인쇄 · 양면',
  'Front and back as artboards: a file per side, or a two-page PDF.':
    '앞뒷면이 아트보드입니다. 면마다 파일 하나, 또는 2쪽 PDF로 저장됩니다.',
};
