import type { ToolPageContent } from '../../../../shared/lib/seo';

export const heicToJpg: ToolPageContent = {
  title: 'HEIC를 JPG로 변환',
  description:
    'iPhone HEIC 사진을 브라우저에서 JPG로 변환하세요. 여러 장도 한 번에 되고, 품질을 골라 어디서나 열리는 JPG로 받습니다. 무료, 업로드 없음.',
  intro:
    'HEIC 사진을 열고 JPG로 다운로드하세요. 사진은 한 장씩 기기 안에서 변환되므로 개인적인 사진에도 쓸 수 있습니다.',
  steps: [
    'HEIC 사진을 여세요. 여기에 끌어다 놓거나, 붙여넣거나, 파일을 선택하면 됩니다.',
    'JPG 품질을 고르세요.',
    'JPG를 한 장씩 다운로드하거나, 모두 ZIP 하나로 받으세요.',
  ],
  features: [
    'iPhone과 iPad의 HEIC·HEIF 사진',
    '여러 장 한 번에',
    '품질 조절',
    '업로드·가입·워터마크 없음',
  ],
  faq: [
    [
      'HEIC 파일이란 무엇인가요?',
      'HEIC는 iPhone이 사진을 저장할 때 쓰는 형식입니다. 파일은 작지만 Windows, 많은 Android 휴대폰, 많은 웹사이트에서 열리지 않습니다.',
    ],
    [
      'HEIC 사진 여러 장을 한 번에 변환할 수 있나요?',
      '네. 이 페이지에서 함께 열면 한 장씩 모두 JPG가 됩니다. 사진 창의 모두 다운로드를 누르면 ZIP 하나로 저장됩니다.',
    ],
    [
      'HEIC를 JPG로 바꾸면 화질이 떨어지나요?',
      '거의 떨어지지 않습니다. 품질 90%에서는 JPG와 HEIC를 구별하기 매우 어렵지만, 파일은 보통 더 커집니다.',
    ],
    [
      '첫 HEIC 사진은 왜 시간이 조금 걸리나요?',
      '대부분의 브라우저는 HEIC를 읽지 못하므로, 처음 열 때 변환기를 내려받습니다. 그다음 사진부터는 더 빨리 변환됩니다.',
    ],
    [
      '사진이 업로드되나요?',
      '아니요. HEIC 사진은 브라우저 안에서 JPG로 변환되며 기기를 벗어나지 않습니다.',
    ],
  ],
  related: ['convert-image', 'compress-image', 'resize-image'],
};
