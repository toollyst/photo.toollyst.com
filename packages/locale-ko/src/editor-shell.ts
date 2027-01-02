import type { Messages } from './messages';

// packages/editor: the shell (widgets, pages, shared) and the features around it.
export const editorShell: Messages = {
  // The host's words (shared/host). "This browser" is `deviceTitle()`.
  'this browser': '이 브라우저',
  'This browser': '이 브라우저',
  'this tab': '이 탭',
  'The file is over 1 GB.': '파일이 1 GB를 넘습니다.',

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
  'Tracing the image…': '이미지를 추적하는 중…',
  'Nothing to trace': '추적할 그림이 없습니다',
  'The trace was stopped': '추적을 멈췄습니다',
  'Nothing was added.': '아무것도 더하지 않았습니다.',
  'The image tracer stopped before it was done.':
    '이미지 추적 도구가 끝나기 전에 멈췄습니다.',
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
  // What a feature pressed by name says of itself (pressFeature).
  'Working on it…': '처리하는 중…',
  'There was nothing to change.': '바꿀 것이 없었습니다.',
  'Nothing is selected': '선택된 곳이 없습니다',
  'No pixel is in it by half or more.': '절반 넘게 든 픽셀이 하나도 없습니다.',
  'It can’t work on what is selected.': '고른 것에는 할 수 없습니다.',
  'Matched the exposure of 1 photo': '사진 1장의 노출을 맞췄습니다',
  'Matched the exposure of {count} photos':
    '사진 {count}장의 노출을 맞췄습니다',
  'Undo all': '모두 되돌리기',
  '1 photo was changed since, and stays as it is':
    '그 뒤에 고친 사진 1장은 그대로 두었습니다',
  '{count} photos were changed since, and stay as they are':
    '그 뒤에 고친 사진 {count}장은 그대로 두었습니다',
  'Select a layer first.': '먼저 레이어를 고르세요.',
  // Auto, matching exposures and the white balance dropper.
  'The photo’s light and color is hidden or locked':
    '사진의 빛과 색이 숨겨졌거나 잠겨 있습니다',
  'Turn it back on first. Nothing changed.':
    '먼저 다시 켜세요. 바뀐 것은 없습니다.',
  'The white balance is of the empty canvas. Select what is on it and add White balance over it.':
    '화이트 밸런스는 빈 캔버스에 걸려 있습니다. 위에 얹은 것을 고르고 그 위에 화이트 밸런스를 추가하세요.',
  'Too bright to read its color': '너무 밝아 색을 읽을 수 없습니다',
  'Pick a gray that isn’t blown out to white.':
    '하얗게 날아가지 않은 회색을 고르세요.',
  'Too dark to read its color': '너무 어두워 색을 읽을 수 없습니다',
  'Pick a lighter gray.': '더 밝은 회색을 고르세요.',
  'Nothing of the photo is there': '그곳에는 사진이 없습니다',
  'Pick a gray on the photo.': '사진 위의 회색을 고르세요.',
  'It is gray there already': '그곳은 이미 회색입니다',
  'Some of the color cast is left': '색 치우침이 조금 남았습니다',
  'Temperature and tint went as far as they go.':
    '색온도와 틴트를 갈 수 있는 데까지 옮겼습니다.',
  // A RAW's camera data.
  'The RAW file isn’t where it was, so its camera data can’t be read.':
    'RAW 파일이 원래 자리에 없어 카메라 데이터를 읽을 수 없습니다.',
  'The camera data couldn’t be read. Check your connection, then try again.':
    '카메라 데이터를 읽지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'Select something first.': '먼저 바꿀 것을 고르세요.',
  'Pick the line they go on too: a path or a shape.':
    '올려놓을 선도 함께 고르세요. 패스나 도형입니다.',
  'Pick two or more things first.': '먼저 두 개 이상 고르세요.',
  'Select a picture first.': '먼저 그림을 고르세요.',
  'Select a text first.': '먼저 글자를 고르세요.',
  'Select a shape first.': '먼저 도형을 고르세요.',
  'Select a live paint first.': '먼저 라이브 페인트를 고르세요.',
  'Select a compound path first.': '먼저 컴파운드 패스를 고르세요.',
  'Move, scale or turn something first.':
    '먼저 무언가를 옮기거나, 크기를 바꾸거나, 돌리세요.',
  'Select the two shapes to blend first.':
    '먼저 블렌드할 도형 두 개를 고르세요.',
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
  'This is too long for an email link: the email gets only its start. Copy the message and paste it into the email.':
    '이메일 링크에 담기에는 너무 깁니다. 이메일에는 앞부분만 들어갑니다. 메시지를 복사해 이메일에 붙여 넣으세요.',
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
  'It came, but this device could not keep it. Its disk may be full.':
    '받았지만 이 기기에 저장하지 못했습니다. 디스크가 가득 찼을 수 있습니다.',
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
  'What you did to each photo, so you can undo it whenever you open it again.':
    '사진마다 한 일입니다. 언제 다시 열어도 되돌릴 수 있습니다.',
  'Clear…': '지우기…',
  'Clear the history of all your work?': '모든 작업의 기록을 지울까요?',
  'Every photo stays as it is, with its layers and snapshots. What you did before now can’t be undone any more.':
    '사진은 레이어와 스냅숏까지 지금 그대로입니다. 지금까지 한 일은 더는 되돌릴 수 없습니다.',
  'Couldn’t clear every history': '지우지 못한 기록이 있습니다',
  'History cleared': '기록을 지웠습니다',
  'The photo stays as it is.': '사진은 그대로입니다.',
  'The oldest edits left the history': '오래된 편집이 기록에서 빠졌습니다',
  '{device} is out of space. Your photo is saved as it is; its oldest edits can’t be undone any more.':
    '{device}에 자리가 없습니다. 사진은 지금 그대로 저장했고, 가장 오래된 편집은 더는 되돌릴 수 없습니다.',
  'Results of the models': '모델의 결과',
  'Kept with each work, so it opens again just as you left it. They go when the work goes.':
    '작업마다 함께 두어, 다시 열면 하던 그대로 이어집니다. 작업을 지우면 함께 지워집니다.',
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
  'Read the text in a photo and write it anew': '사진 속 글자를 읽고 다시 쓰기',
  'The model stopped. Try again.': '모델이 멈췄습니다. 다시 해 보세요.',

  // features/area-selection: what is found in the photo
  'A model finds the subject. It downloads once, {size}. The photo stays on this device.':
    '피사체를 찾는 모델을 한 번 받습니다 · {size} · 사진은 기기를 떠나지 않습니다',
  'Ready to find the subject': '피사체를 찾을 준비가 됐습니다',
  'No subject was found': '피사체를 찾지 못했습니다',
  'Press a thing with Object, or draw round it.':
    '물체 도구로 누르거나 둘레를 그리세요.',
  'Finding the color…': '색을 찾는 중…',
  'A model finds the sky. It downloads once, {size}. The photo stays on this device.':
    '하늘을 찾는 모델을 한 번 받습니다 · {size} · 사진은 기기를 떠나지 않습니다',
  'Ready to find the sky': '하늘을 찾을 준비가 됐습니다',
  'Finding the horizon…': '지평선을 찾는 중…',
  'A model finds the ground. It downloads once, {size}. The photo stays on this device.':
    '모델이 땅을 찾습니다. 한 번만 내려받고({size}), 사진은 기기를 떠나지 않습니다.',
  'Ready to find the horizon': '지평선을 찾을 준비가 됐습니다',
  'No ground was found': '땅을 찾지 못했습니다',
  'Drag the horizon to where it is.': '지평선을 있는 자리로 끌어 옮기세요.',
  'No sky was found': '하늘을 찾지 못했습니다',
  'Press it with Color, or draw round it.':
    '색 도구로 누르거나 둘레를 그리세요.',
  'Models find people and their faces. They download once, {size}. The photo stays on this device.':
    '사람과 얼굴을 찾는 모델을 한 번 받습니다 · {size} · 사진은 기기를 떠나지 않습니다',
  'Ready to find people': '사람을 찾을 준비가 됐습니다',
  'Finding faces…': '얼굴 찾는 중…',
  'Models find faces, and who they are of so the background stays. They download once, {size}. The photo stays on this device.':
    '얼굴과, 배경이 그대로 있도록 누구의 얼굴인지를 모델이 찾습니다. 한 번만 받으며 {size}입니다. 사진은 이 기기에만 있습니다.',
  'Ready to find faces': '얼굴을 찾을 준비가 됐습니다',
  'Finding blemishes…': '잡티를 찾는 중…',
  'A model finds the faces the blemishes are on. It downloads once, {size}. The photo stays on this device.':
    '모델이 잡티가 있는 얼굴을 찾습니다. {size}를 한 번 내려받습니다. 사진은 이 기기에 남습니다.',
  'Finding their open eyes…': '눈을 뜬 사진을 찾는 중…',
  'Models find the same person in your other photos. They download once, {size}. Your photos stay on this device.':
    '모델이 다른 사진에서 같은 사람을 찾습니다. 한 번만 받습니다({size}). 사진은 이 기기를 떠나지 않습니다.',
  'Ready to find their open eyes': '눈을 뜬 사진을 찾을 준비가 됐습니다',
  'No other photo of them has their eyes open': '눈을 뜬 다른 사진이 없습니다',
  'Ready to find blemishes': '잡티를 찾을 준비가 됐습니다',
  'Reading the text…': '글자를 읽는 중…',
  'A model reads the text: Korean, English and numbers. It downloads once, {size}. The photo stays on this device.':
    '모델이 한글, 영어, 숫자를 읽습니다. 한 번만 받으면 됩니다({size}). 사진은 이 기기를 떠나지 않습니다.',
  'Ready to read the text': '글자를 읽을 준비가 됐습니다',
  'There is no text in the photo': '사진에 글자가 없습니다',
  'Finding the hair…': '머리카락을 찾는 중…',
  'A model finds hair, fur and veils along the edge. It downloads once, {size}. The photo stays on this device.':
    '모델이 가장자리의 머리카락, 털, 베일을 찾습니다. 한 번만 받습니다({size}). 사진은 이 기기를 떠나지 않습니다.',
  'Ready to find hair': '머리카락을 찾을 준비가 되었습니다',
  'There is no edge to find hair along': '머리카락을 찾을 가장자리가 없습니다',
  'Finding red eyes…': '적목을 찾는 중…',
  'A model finds the faces the eyes are in. It downloads once, {size}. The photo stays on this device. An eye pressed by hand needs none.':
    '눈이 있는 얼굴을 모델이 찾습니다. 한 번만 받으며 {size}입니다. 사진은 이 기기에만 있습니다. 눈을 직접 누를 때는 필요 없습니다.',
  'Ready to find red eyes': '적목을 찾을 준비가 됐습니다',
  'Finding bodies…': '몸 찾는 중…',
  'Models find bodies, and who they are of so the background stays. They download once, {size}. The photo stays on this device.':
    '몸과, 배경이 그대로 있도록 누구의 몸인지를 모델이 찾습니다. 한 번만 받으며 {size}입니다. 사진은 이 기기에만 있습니다.',
  'Ready to find bodies': '몸을 찾을 준비가 됐습니다',
  'Making the mask…': '마스크 만드는 중…',
  'Making the layer…': '레이어 만드는 중…',
  'Taking the color from the edge…': '가장자리의 색 빼는 중…',
  'What is selected is the layer’s mask now':
    '고른 곳을 레이어의 마스크로 만들었습니다',
  'It took the place of the mask it had.': '있던 마스크를 바꾸었습니다.',
  'Made a layer of what is selected': '고른 곳으로 레이어를 만들었습니다',
  'The photo under it is as it was, so nothing looks different.':
    '아래 사진이 그대로 있어 화면은 같습니다.',
  'Took the old background’s color from the edge':
    '가장자리에서 옛 배경의 색을 뺐습니다',
  'Color fringe was 0, so all of it went: {amount}%. Change it on its layer.':
    '색 번짐이 0이라 {amount}%로 올려 모두 뺐습니다. 그 레이어에서 바꿀 수 있습니다.',
  'Nothing is left of what is selected.': '고른 곳이 남아 있지 않습니다.',
  'What is selected couldn’t be drawn.': '고른 곳을 그리지 못했습니다.',
  'That part of them was not found': '그 부위를 찾지 못했습니다',
  'Pick another part, or draw round it.':
    '다른 부위를 고르거나 둘레를 그리세요.',
  'No person was found there': '사람을 찾지 못했습니다',
  'Press them with Object, or drag a box round them.':
    '물체 도구로 누르거나 상자로 두르세요.',
  'A model finds what you press. It downloads once, {size}. The photo stays on this device.':
    '누른 물체를 찾는 모델을 한 번 받습니다 · {size} · 사진은 기기를 떠나지 않습니다',
  'Ready to find objects': '물체를 찾을 준비가 됐습니다',
  'Nothing was found there': '거기서는 찾지 못했습니다',
  'Press on the thing itself, or drag a box round it.':
    '물건 위를 누르거나 상자로 두르세요.',
  'No such color is in the photo': '사진에 그런 색이 없습니다',
  'Finding how far things are…': '깊이를 찾는 중…',
  'A model finds how far things are. It downloads once, {size}. The photo stays on this device.':
    '깊이를 찾는 모델을 한 번 받습니다 · {size} · 사진은 기기를 떠나지 않습니다',
  'Ready to select by depth': '깊이로 고를 준비가 됐습니다',
  'Ready to blur by depth': '깊이로 흐릴 준비가 됐습니다',
  'Nothing is that far': '그만큼 떨어진 곳이 없습니다',

  // widgets/luts: the LUTs the person keeps
  'Reading {name}…': '{name} 읽는 중…',
  'Adding LUTs…': 'LUT 넣는 중…',
  Stop: '멈추기',
  '1 LUT added': 'LUT 1개를 넣었습니다',
  '{count} LUTs added': 'LUT {count}개를 넣었습니다',
  '{count} LUTs added, {failed} not read':
    'LUT {count}개를 넣고 {failed}개는 읽지 못했습니다',
  'Couldn’t read {count} files': '파일 {count}개를 읽지 못했습니다',
  'And {count} more.': '그 밖에 {count}개.',
  'These LUTs are in already': '이미 있는 LUT입니다',
  'No LUTs were added': '넣은 LUT가 없습니다',
  'The rest were not put in.': '나머지는 넣지 않았습니다.',
  'The others were in already.': '나머지는 이미 있습니다.',
  'Couldn’t keep the LUTs': 'LUT를 넣지 못했습니다',
  'There are no LUTs in this folder': '이 폴더에는 LUT가 없습니다',
  'A LUT is a .cube file.': 'LUT는 .cube 파일입니다.',
  '{name} was taken off the list': '{name} LUT를 목록에서 뺐습니다',
  '{count} LUTs were taken off the list': 'LUT {count}개를 목록에서 뺐습니다',
  'The files stay where they are, and photos keep their colors.':
    '파일은 그대로 있고, 쓴 사진의 색도 그대로입니다.',
  'The LUT on this photo is locked': '이 사진의 LUT가 잠겨 있습니다',
  'Unlock its layer to change it.': '바꾸려면 그 레이어의 잠금을 푸세요.',

  // An import, and what a folder dropped has.
  'Nothing in this folder opens here': '이 폴더에는 열 수 있는 것이 없습니다',
  'Photos and .cube LUTs come in from a folder.':
    '폴더에서는 사진과 .cube LUT를 가져옵니다.',
  '1 photo imported': '사진 1장을 가져왔습니다',
  '{count} photos imported': '사진 {count}장을 가져왔습니다',
  '1 was here already.': '1장은 이미 있었습니다.',
  '{count} were here already.': '{count}장은 이미 있었습니다.',
  'Couldn’t import the photos': '사진을 가져오지 못했습니다',
  'Couldn’t read {names}.': '읽지 못한 파일: {names}.',
  'Importing photos…': '사진을 가져오는 중…',
  'No photos were imported': '가져온 사진이 없습니다',
  'The rest did not come in.': '나머지는 가져오지 않았습니다.',
  '{device} may be out of space. The rest did not come in.':
    '{device}의 공간이 부족한 것 같습니다. 나머지는 가져오지 않았습니다.',
  'Finding it by its name…': '이름으로 찾는 중…',
  'Models find things by their name, in Korean or English. They download once, {size}. The photo stays on this device.':
    '모델이 한국어나 영어 이름으로 물건을 찾습니다. 한 번만 내려받고({size}), 사진은 이 기기를 떠나지 않습니다.',
  'Ready to find things by name': '이름으로 찾을 준비가 됨',
  'Nothing called that was found': '그런 이름의 것을 찾지 못했습니다',
  'Try another word for it, or press it with Object.':
    '다른 말로 찾거나, 물체 도구로 누르세요.',
  'The layers show the file as it is now': '레이어가 지금의 파일을 보여 줍니다',
  'The changed file couldn’t be read.': '바뀐 파일을 읽지 못했습니다.',
  '{name} was changed in another app': '{name} 파일을 다른 앱에서 고쳤습니다',
  '{count} files were changed in other apps':
    '파일 {count}개를 다른 앱에서 고쳤습니다',
  'Read it again to see it here: your layers stay on it.':
    '다시 읽으면 여기에도 나타납니다. 레이어는 그대로입니다.',
  'Read it again to see it here: its place and mask stay.':
    '다시 읽으면 여기에도 나타납니다. 자리와 마스크는 그대로입니다.',
  'Read again': '다시 읽기',
  'Write .xmp files beside my photos': '사진 옆에 .xmp 파일 적기',
  'Stars, labels, words, keywords, time and place, for other programs to read. Your photos themselves are never changed, nor what others wrote there.':
    '다른 프로그램이 읽을 별, 라벨, 글, 키워드, 때와 자리입니다. 사진 파일은 바꾸지 않고, 남이 적어 둔 것도 그대로 둡니다.',
  '{count} still to write': '{count}장 남음',
  '1 couldn’t be written.': '1장을 적지 못했습니다.',
  '{count} couldn’t be written.': '{count}장을 적지 못했습니다.',
  'Lens data': '렌즈 데이터',
  'undo what a lens does to a photo': '렌즈가 사진에 한 것을 되돌리기',
  '{count} of {total} files': '파일 {total}개 중 {count}개',
  '{size} of {total} here; the rest comes when it is needed':
    '{total} 중 {size} 받음, 나머지는 필요할 때 받습니다',
  'Download all of the lens data': '렌즈 데이터 모두 받기',
  'Remove the lens data': '렌즈 데이터 지우기',
  'Letters blend only with letters. Convert the text to a path.':
    '글자는 글자와만 블렌드됩니다. 글자를 경로로 바꾸세요.',
  'Only shapes, paths and texts blend.': '도형, 경로, 글자만 블렌드됩니다.',
  '{name} is taken to be in inches': '{name}을 인치로 보았습니다',
  '{name} is taken to be in millimeters': '{name}을 밀리미터로 보았습니다',
  'The file doesn’t say its unit.': '파일에 단위가 적혀 있지 않습니다.',
  'There is nothing drawn in this DXF file.':
    '이 DXF 파일에는 그린 것이 없습니다.',
  'It is not a DXF drawing, or it is damaged.':
    'DXF 도면이 아니거나 파일이 손상되었습니다.',
  'A DWG file opens once it is saved as DXF (in AutoCAD: Save As, DXF).':
    'DWG 파일은 DXF로 저장하면 열립니다(AutoCAD의 다른 이름으로 저장에서 DXF).',
  'things past the first two million': '이백만 개를 넘는 요소',
  'layers that are turned off': '꺼 둔 도면층',
  'dimensions without a picture': '그림이 없는 치수',
  pictures: '그림',
  solids: '입체',
  'lines without an end': '끝이 없는 선',
  'tables, callouts and multilines': '표, 지시선, 다중선',
  'other things AutoCAD draws': '그 밖의 AutoCAD 요소',
  'gradients of hatches': '해치의 그라디언트',
  'HDR panorama': 'HDR 파노라마',
  'Places beside each other, each at several exposures: every bracket merged, then joined.':
    '옆으로 돌며 자리마다 여러 노출로 찍은 사진: 자리마다 합친 뒤 이어 붙입니다.',
  'These aren’t brackets of places beside each other. Merge them as HDR, or as a panorama.':
    '자리마다 여러 노출로 찍은 사진이 아닙니다. HDR이나 파노라마로 합치세요.',
};
