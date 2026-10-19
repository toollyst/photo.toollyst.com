import type { ToolPageContent } from '../../../../shared/lib/seo';

export const applyLut: ToolPageContent = {
  title: '사진에 LUT 적용',
  description:
    '.cube LUT 파일을 불러와 사진을 컬러 그레이딩하고 강도를 조절하세요. 3D와 1D LUT를 지원합니다. 브라우저에서 무료이며 업로드와 가입이 없습니다.',
  intro:
    '사진을 열고 .cube LUT 파일을 불러오면 그 색감이 사진에 바로 입혀집니다. 강도를 낮추면 원래 색과 섞을 수 있습니다.',
  steps: [
    '사진을 여세요. 여기에 끌어다 놓거나, 붙여넣거나, 파일을 선택하면 됩니다.',
    '".cube 파일 불러오기"를 누르고 LUT를 고르세요.',
    '강도를 정한 뒤 다운로드하세요.',
  ],
  features: [
    'DOMAIN_MIN과 DOMAIN_MAX를 포함한 3D·1D .cube LUT',
    '원본과 섞는 0–100% 강도',
    'LUT는 브라우저에서 읽고 레이어와 함께 저장',
    '업로드·가입·워터마크 없음',
  ],
  faq: [
    [
      'LUT란 무엇인가요?',
      'LUT(룩업 테이블)는 모든 색을 새로운 색으로 바꿔 주는 파일입니다. 영상·사진 앱은 컬러 그레이딩을 .cube LUT로 내보내서 같은 색감을 다른 영상과 사진에 입힐 수 있게 합니다.',
    ],
    [
      '어떤 LUT 파일을 쓸 수 있나요?',
      '텍스트 형식의 .cube 파일을 쓸 수 있으며, 3D는 한 변에 최대 129포인트까지, 또는 1D입니다. Premiere Pro, DaVinci Resolve, Final Cut Pro의 LUT와 대부분의 LUT 팩이 .cube 파일입니다.',
    ],
    [
      'LUT가 정확히 그대로 적용되나요?',
      '거의 그대로 적용됩니다. 큰 테이블은 흔히 쓰는 LUT 크기인 한 변 17포인트로 다시 샘플링해 레이어를 작게 유지합니다. 포인트 사이의 색은 부드럽게 이어집니다.',
    ],
    [
      'LUT 효과를 약하게 하려면 어떻게 하나요?',
      '강도를 낮추세요. 50%에서는 사진의 원래 색과 LUT 색의 중간이 됩니다.',
    ],
    [
      '사진이 업로드되나요?',
      '아니요. LUT 파일과 사진 모두 브라우저 안에서 읽으며 어느 쪽도 기기를 벗어나지 않습니다.',
    ],
  ],
  related: ['tone-curve', 'photo-filters', 'hsl-color-mixer'],
};
