import type { Messages } from './messages';

// packages/editor: the shell (widgets, pages, shared) and the features around it.
export const editorShell: Messages = {
  // The host's words (shared/host). "This browser" is `deviceTitle()`.
  'this browser': '이 브라우저',
  'This browser': '이 브라우저',
  'this tab': '이 탭',
  'The file is over 40 MB.': '파일이 40 MB를 넘습니다.',

  // The studio (release 1).
  Home: '홈',

  // Header, tabs, status bar, phone tabs, the workspace.
  View: '보기',
  'Open photos': '열린 사진',
  Start: '시작',
  Samples: '샘플',
  Sections: '섹션',
  Canvas: '캔버스',
  Layers: '레이어',

  // Windows and layout.
  Windows: '창',

  // ⌘K.
  Layer: '레이어',
  // What ⌘K searches for a layer command, after its name.
  '{label} layer': '{label} 레이어',
  Duplicate: '복제',
  'Put on a layer of its own': '새 레이어로 묶기',
  Ungroup: '그룹 해제',
  Delete: '삭제',
  // Shapes: Convert to path, and Combine shapes (also its undo).
  'Convert to path': '패스로 변환',
  Unite: '합치기',
  'Subtract front': '앞 모양 빼기',
  Intersect: '교차 영역',
  Exclude: '교차 영역 제외',
  'Unite shapes': '모양 합치기',
  'Subtract front shapes': '앞 모양 빼기',
  'Intersect shapes': '모양 교차 영역',
  'Exclude shape overlap': '모양 교차 영역 제외',
  'Could not combine the shapes': '모양을 합치지 못했습니다',
  'The shape tools did not load. Check the connection and try again.':
    '모양 도구를 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'Nothing would be left of the shapes': '남는 모양이 없습니다',
  'Nothing changed.': '아무것도 바뀌지 않았습니다.',
  'Could not change the shape': '모양을 바꾸지 못했습니다',
  'It would have more points than one shape holds.':
    '모양 하나에 담을 수 있는 것보다 점이 많아집니다.',
  'Could not look for faces': '얼굴을 찾지 못했습니다',
  'The face model did not load. Check the connection and try again.':
    '얼굴 모델을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'No face found there': '그 얼굴을 찾지 못했습니다',
  'Nothing changed': '바뀐 것이 없습니다',
  'No faces were found in this photo.': '이 사진에서 얼굴을 찾지 못했습니다.',
  'One face was found in this photo.': '이 사진에서 얼굴 하나를 찾았습니다.',
  '{count} faces were found in this photo.':
    '이 사진에서 얼굴 {count}개를 찾았습니다.',
  'Could not look for bodies': '몸을 찾지 못했습니다',
  'No lens profile': '렌즈 프로필 없음',
  'The lens profiles did not load. Check the connection and try again.':
    '렌즈 프로필을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'The photo’s file doesn’t say which lens took it. Choose the lens.':
    '사진 파일에 어느 렌즈로 찍었는지 없습니다. 렌즈를 고르세요.',
  'There is no profile for this lens yet.': '이 렌즈의 프로필은 아직 없습니다.',
  'The body model did not load. Check the connection and try again.':
    '몸 모델을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'No body found there': '그 몸을 찾지 못했습니다',
  'No bodies were found in this photo.': '이 사진에서 몸을 찾지 못했습니다.',
  'One body was found in this photo.': '이 사진에서 몸 하나를 찾았습니다.',
  '{count} bodies were found in this photo.':
    '이 사진에서 몸 {count}개를 찾았습니다.',
  'Could not trace the image': '이미지를 추적하지 못했습니다',
  'The image tracer did not load. Check the connection and try again.':
    '이미지 추적 도구를 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'Too detailed to trace': '너무 세밀해서 추적하지 못했습니다',
  'Try fewer colors or the Logo preset, or smooth the picture first.':
    '색 수를 줄이거나 로고 프리셋을 쓰거나, 먼저 그림을 매끄럽게 하세요.',
  'Try fewer colors, or smooth the picture first.':
    '색 수를 줄이거나, 먼저 그림을 매끄럽게 하세요.',
  'Smooth the picture first, so its grain is not traced.':
    '그림의 결까지 추적하지 않도록 먼저 매끄럽게 하세요.',
  'Nothing to trace': '추적할 그림이 없습니다',
  'Could not make shapes of the text': '글자를 모양으로 바꾸지 못했습니다',
  'Text that repeats across the photo, or whose box is mirrored or slanted, can’t become shapes.':
    '사진 전체에 반복하는 글자나 상자를 뒤집거나 기울인 글자는 모양으로 바꿀 수 없습니다.',
  'This device draws the font with a face it doesn’t share. Pick a Google font or an installed font in Font.':
    '이 기기가 공개하지 않는 글꼴로 그리고 있습니다. 글꼴에서 Google 글꼴이나 설치된 글꼴을 고르세요.',
  'The font did not load. Check the connection and try again.':
    '글꼴을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'The font has no “{letter}”.': '이 글꼴에는 “{letter}” 글자가 없습니다.',
  'There is too much text for one shape. Split it into shorter texts.':
    '한 모양에 담기에는 글자가 너무 많습니다. 짧은 글자 여러 개로 나누세요.',
  Photo: '사진',
  'Download as SVG': 'SVG로 다운로드',
  // Merging, rasterizing and stamping layers (bakeLayers).
  'Merging layers…': '레이어 병합 중…',
  'Rasterizing…': '래스터화 중…',
  'Stamping visible layers…': '보이는 레이어로 새 레이어 만드는 중…',
  'Nothing to merge': '병합할 레이어가 없습니다',
  'Nothing to rasterize': '래스터화할 레이어가 없습니다',
  'Nothing to stamp': '새 레이어로 만들 것이 없습니다',
  'The layers changed meanwhile. Try again.':
    '그사이 레이어가 바뀌었습니다. 다시 시도하세요.',
  'They draw nothing.': '그려지는 것이 없습니다.',
  'Pick two or more layers, or one over a layer that draws.':
    '레이어를 두 개 이상 고르거나, 그림이 있는 레이어 위의 레이어를 고르세요.',
  'Pick text, a shape, an image or a layer.':
    '글자, 도형, 이미지 또는 레이어를 고르세요.',
  'The layers could not be drawn.': '레이어를 그리지 못했습니다.',
  'Try again.': '다시 시도하세요.',
  'Use these layers on all photos': '이 레이어를 모든 사진에 사용',
  // Search words, not shown: the English ones stay so either language finds it.
  History: '기록',
  Help: '도움말',
  Feedback: '피드백',
  Theme: '테마',
  Light: '라이트',
  Dark: '다크',
  System: '시스템',
  Language: '언어',

  // The tour.
  Back: '이전',
  Forward: '다음',
  Next: '다음',
  Done: '완료',
  'Open a photo': '사진 열기',

  // An agent's proposal.
  'What is proposed': '제안 내용',
  Accept: '수락',
  'Proposed photo': '제안된 사진',
  '{name}, as proposed': '{name}, 제안된 모습',
  'Updating the preview': '미리보기 업데이트 중',

  // Renaming a photo.
  Name: '이름',
  Cancel: '취소',
  Rename: '이름 바꾸기',

  // Feedback.
  'Send feedback': '피드백 보내기',
  'This opens your email app with the message ready to send. Photos are never attached.':
    '보낼 메시지가 준비된 상태로 이메일 앱이 열립니다. 사진은 첨부되지 않습니다.',
  'Feedback type': '피드백 유형',
  'Feature idea': '기능 제안',
  'What would make Toollyst Photo better for you?':
    'Toollyst Photo가 어떻게 더 좋아지면 좋을지 알려 주세요.',
  Bug: '버그',
  'What happened, and what did you expect instead?':
    '무슨 일이 있었는지, 어떻게 되기를 기대했는지 적어 주세요.',
  Other: '기타',
  'Your message': '메시지를 입력하세요',
  Message: '메시지',
  'Include browser details': '브라우저 정보 포함',
  'What browser details are included': '포함되는 브라우저 정보',
  'The page, browser, language and window size, plus whether {device} can keep history. No photos, file names or personal data.':
    '페이지, 브라우저, 언어, 창 크기와 {device}가 기록을 보관할 수 있는지 여부입니다. 사진, 파일 이름, 개인 정보는 포함되지 않습니다.',
  'Nothing opened? Copy the message and send it to {email}.':
    '메일 앱이 열리지 않으면 메시지를 복사해 {email} 주소로 보내세요.',
  'Copy email address': '이메일 주소 복사',
  'Copy message': '메시지 복사',
  'Email address copied': '이메일 주소 복사됨',
  'Message copied': '메시지 복사됨',
  'Couldn’t copy the email address': '이메일 주소를 복사하지 못했습니다',
  'Couldn’t copy the message': '메시지를 복사하지 못했습니다',
  'Select the text and copy it yourself.': '텍스트를 선택해 직접 복사하세요.',
  'Open email app': '이메일 앱 열기',

  // Keyboard shortcuts.
  General: '일반',

  // The photo's stage: its handles' names.
  '{name} gradient': '{name} 그라데이션',
  '{name} mask': '{name} 마스크',
  '{name} mask frame': '{name} 마스크 프레임',
  '{name} box': '{name} 상자',
  '{name} frame': '{name} 프레임',

  // Settings (widgets/settings-dialog): one dialog, its sections on the left.
  'On this device': '이 기기',
  'Your work': '내 작업',
  Keys: '단축키',
  // Keys: the keymap, each command bound again by pressing.
  'How to change a key': '키 바꾸는 법',
  'Click a key to change it, then press the new keys. {cancel} leaves it as it was, {clear} takes the key away.':
    '바꿀 단축키를 클릭하고 새 키를 누르세요. {cancel}는 그대로 두고, {clear}는 키를 없앱니다.',
  'Press keys': '키 입력',
  '{key} is used by {name}.': '{key} 키는 {name}에 쓰고 있습니다.',
  '{key} is kept for {name}.': '{key} 키는 {name}에 고정되어 있습니다.',
  'Use here': '여기에 쓰기',
  OK: '확인',
  'Reset all': '모두 초기화',
  About: '정보',
  'The page opens again in that language.':
    '이 페이지가 그 언어로 다시 열립니다.',
  'Version {version} · updates when it starts':
    '버전 {version} · 켤 때 업데이트',
  'Web · updates with the page': '웹 · 페이지와 함께 업데이트',
  'Your photos are edited on {device} and never uploaded. Only an AI you connect sees them, and only when it asks.':
    '사진은 {device}에서 편집되고 업로드되지 않습니다. 연결한 AI만, 그것도 요청할 때만 사진을 봅니다.',
  'Check the connection and try again.': '연결을 확인하고 다시 시도하세요.',
  'Couldn’t download it': '받지 못했습니다',
  Download: '받기',
  'Downloading the {name} model': '{name} 모델 받는 중',
  Models: '모델',
  'On device': '기기에 있음',
  'Remove the {name} model': '{name} 모델 지우기',
  'Download the {name} model': '{name} 모델 받기',
  Remove: '지우기',
  'Stop downloading the {name} model': '{name} 모델 받기 멈추기',
  'Try again': '다시 시도',
  'Update the {name} model': '{name} 모델 업데이트',
  Update: '업데이트',
  'Nothing downloaded yet. Each downloads when first needed.':
    '아직 받은 것이 없습니다. 처음 필요할 때 받습니다.',
  'Using {size} · works offline once downloaded':
    '{size} 사용 중 · 받은 뒤에는 오프라인에서도 동작',
  '{device} · runs on the GPU (WebGPU)': '{device} · GPU에서 실행(WebGPU)',
  '{device} · runs on the processor': '{device} · 프로세서에서 실행',
  '{received} of {total}': '{total} 중 {received}',
  '1 work': '작업 1개',
  '{count} works': '작업 {count}개',
  'Keep my work in Recent': '최근 항목에 작업 보관',
  'Couldn’t turn on Recent': '최근 항목을 켜지 못했습니다',
  'Couldn’t turn off Recent': '최근 항목을 끄지 못했습니다',
  '{device} didn’t let it change. Try again.':
    '{device}에서 바꾸지 못했습니다. 다시 해 보세요.',
  'Layers and a small picture, on {device}. Never a copy of your photo: it opens from where it is.':
    '레이어와 작은 그림을 {device}에 둡니다. 사진의 사본은 두지 않고, 사진은 있던 자리에서 엽니다.',
  'Stop keeping your work?': '작업 보관을 끌까요?',
  'Stop keeping': '보관 끄기',
  'The 1 work in Recent goes from {device}. Your photos stay where they are.':
    '최근 항목의 작업 1개가 {device}에서 지워집니다. 사진은 있던 자리에 그대로 있습니다.',
  'The {count} works in Recent go from {device}. Your photos stay where they are.':
    '최근 항목의 작업 {count}개가 {device}에서 지워집니다. 사진은 있던 자리에 그대로 있습니다.',
  // The models on the device (engine's MODEL_ITEMS), by what they do.
  Faces: '얼굴',
  'Face shape, eyes, smile and skin': '얼굴 모양, 눈, 미소, 피부',
  Bodies: '몸',
  'Shoulders, waist, hips, arms and legs': '어깨, 허리, 골반, 팔, 다리',
  Subject: '피사체',
  'Remove or blur the background, select the subject':
    '배경 지우기·흐리기, 피사체 선택',
  'Remove people and things, filling where they were':
    '사람과 물건을 지우고 그 자리를 채움',
  'Make small photos larger with real detail':
    '작은 사진을 실제 디테일과 함께 크게',
  Noise: '노이즈',
  'Clean up grainy low-light photos and blocky JPEGs':
    '어두운 사진의 노이즈와 JPEG 깍두기 정리',
  Colorize: '색 입히기',
  'Bring color to black-and-white photos': '흑백 사진에 색 입히기',
  People: '사람',
  'Select people and their skin, hair, clothes, eyes and lips':
    '사람과 피부·머리카락·옷·눈·입술 선택',
  Sky: '하늘',
  'Select the sky': '하늘 선택',
  Objects: '물체',
  'Select a thing by drawing a box or brushing over it':
    '상자를 그리거나 브러시로 칠해 물체 선택',
  'Select what is near or far': '가까운 곳이나 먼 곳 선택',
  'Who is who': '같은 사람 찾기',
  'Find the same person across your photos': '여러 사진에서 같은 사람 찾기',
  Generate: '생성',
  'Make or change part of a picture from words':
    '말로 그림의 일부를 만들거나 바꾸기',
  'Generating…': '생성하는 중…',
  'Generating… {percent}%': '생성하는 중… {percent}%',
  'Couldn’t generate': '생성하지 못했습니다',
  'The model stopped. Try again.': '모델이 멈췄습니다. 다시 해 보세요.',
  'Generating needs the desktop app': '생성은 데스크톱 앱에서만 됩니다',
  'Download the Generate model first': '먼저 생성 모델을 받으세요',
  'Nothing to fill': '채울 곳이 없습니다',
  'The canvas doesn’t grow': '캔버스가 커지지 않습니다',
  'No subject found': '피사체를 찾지 못했습니다',
  'It is about 5 GB. Get it in Settings › On this device.':
    '약 5 GB입니다. 설정 › 이 기기에서 받으세요.',
  Generator: '생성기',
  Stop: '끄기',
  'Ready: the next picture starts at once':
    '준비됨: 다음 그림을 바로 시작합니다',
  'Off: it starts with the next picture': '꺼짐: 다음 그림을 만들 때 켜집니다',
  'Stop the generator': '생성기 끄기',
  'Keep ready after a picture': '그림을 만든 뒤 준비해 둘 시간',
  'Until it is done': '끝나면 바로 끔',
  '1 minute': '1분',
  '5 minutes': '5분',
  '15 minutes': '15분',
  '1 hour': '1시간',
  'While it is ready it holds the model in memory, and other programs on this computer can reach it. Nothing leaves the computer.':
    '준비된 동안에는 모델이 메모리에 있고, 이 컴퓨터의 다른 프로그램도 생성기에 닿을 수 있습니다. 컴퓨터 밖으로 나가는 것은 없습니다.',
  'The generator stays ready for {time}': '생성기를 {time} 동안 준비해 둡니다',
  'Other programs on this computer can reach it while it is ready.':
    '준비된 동안에는 이 컴퓨터의 다른 프로그램도 생성기에 닿을 수 있습니다.',
};
