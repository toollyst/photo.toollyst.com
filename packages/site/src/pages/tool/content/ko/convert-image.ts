import type { ToolPageContent } from '../../../../shared/lib/seo';

export const convertImage: ToolPageContent = {
  title: '이미지를 JPG·PNG·WebP로 변환',
  description:
    'PNG를 JPG로, JPG를 PNG로, WebP를 JPG로 브라우저에서 무료로 변환하세요. 품질과 투명 영역의 배경색을 고를 수 있고 업로드가 없습니다.',
  intro:
    'JPEG, PNG, WebP 중에서 형식을 고르고 변환된 사진을 다운로드하세요. 새 형식이 투명도를 지원하지 않으면 투명한 영역은 배경색으로 채워집니다.',
  steps: [
    '사진을 여세요. 여기에 끌어다 놓거나, 붙여넣거나, 파일을 선택하면 됩니다.',
    '변환할 형식을 고르고, JPEG나 WebP라면 품질도 정하세요.',
    '변환된 사진을 다운로드하세요.',
  ],
  features: [
    'PNG → JPG, JPG → PNG, WebP → JPG, JPG → WebP, WebP → PNG, PNG → WebP',
    'iPhone HEIC 사진도 열림',
    'JPEG와 WebP 품질 조절',
    'JPEG로 저장할 때 투명 영역의 배경색 선택',
    '업로드·가입·워터마크 없음',
  ],
  faq: [
    [
      '사진 여러 장을 한 번에 변환할 수 있나요?',
      '네. 이 페이지에서 여러 장을 함께 열면 한 장씩 모두 변환됩니다. 그런 다음 사진 창의 모두 다운로드를 누르면 모든 사진이 ZIP 하나로 저장됩니다.',
    ],
    [
      '투명한 영역은 어떻게 되나요?',
      'PNG와 WebP에서는 투명하게 유지됩니다. JPEG는 투명도를 지원하지 않으므로 직접 고른 색으로 채워집니다.',
    ],
    [
      '어떤 형식을 써야 하나요?',
      '어디서나 열려야 하는 사진은 JPEG, 그래픽이나 투명 배경은 PNG, 웹에서 가장 작은 파일이 필요하면 WebP가 좋습니다.',
    ],
    [
      '사진이 업로드되나요?',
      '아니요. 사진은 브라우저 안에서 변환되며 기기를 벗어나지 않습니다.',
    ],
  ],
  related: ['compress-image', 'compress-to-size', 'resize-image'],
};
