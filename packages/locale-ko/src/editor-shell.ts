import type { Messages } from './messages';

// packages/editor: the shell (widgets, pages, shared) and the features around it.
export const editorShell: Messages = {
  // The host's words (shared/host). "This browser" is `deviceTitle()`.
  'this browser': '이 브라우저',
  'This browser': '이 브라우저',
  'this tab': '이 탭',
  'History uses this browser’s private file storage for this site (OPFS).':
    '기록은 이 브라우저가 이 사이트에 제공하는 비공개 파일 저장소(OPFS)를 사용합니다.',
  'It isn’t synced. Other browsers and devices won’t see it.':
    '동기화되지 않습니다. 다른 브라우저와 기기에서는 보이지 않습니다.',
  'Clearing site data or using a private window removes it.':
    '사이트 데이터를 지우거나 시크릿 창을 사용하면 삭제됩니다.',
  'The file is over 40 MB.': '파일이 40 MB를 넘습니다.',

  // The studio (release 1).
  Home: '홈',
  'How it was made': '만든 과정',
  '{name}, after step {step}': '{step}단계 뒤의 {name}',

  // Header, tabs, status bar, phone tabs, the workspace.
  'Pick a look, adjust a little, save': '스타일 선택, 간단히 조정, 저장',
  'Every layer and setting': '모든 레이어와 설정',
  View: '보기',
  'Search tools and commands': '도구와 명령 검색',
  'Open photos': '열린 사진',
  Start: '시작',
  Samples: '샘플',
  'Close Samples': '샘플 닫기',
  'Close {name}': '{name} 닫기',
  Sections: '섹션',
  'recalculating · output {size} · {type} · {bytes}':
    '다시 계산 중 · 출력 {size} · {type} · {bytes}',
  'output {size} · {type} · {bytes}': '출력 {size} · {type} · {bytes}',
  'Resize photos and layers': '사진과 레이어 크기 조절',
  'Resize tools and settings': '도구와 설정 크기 조절',
  'Resize the left column': '왼쪽 열 크기 조절',
  'Resize the right column': '오른쪽 열 크기 조절',
  Canvas: '캔버스',
  Layers: '레이어',
  'Restoring your workspace…': '작업 공간을 복원하는 중…',

  // Windows and layout.
  'Hide photos and layers': '사진과 레이어 숨기기',
  'Show photos and layers': '사진과 레이어 표시',
  'Hide tools and settings': '도구와 설정 숨기기',
  'Show tools and settings': '도구와 설정 표시',
  'Customize layout': '레이아웃 사용자 지정',
  Windows: '창',
  'Hide {name}': '{name} 숨기기',
  'Show {name}': '{name} 표시',
  'Reset layout': '레이아웃 초기화',

  // ⌘K.
  'No matches.': '일치하는 항목이 없습니다.',
  Layer: '레이어',
  // What ⌘K searches for a layer command, after its name.
  '{label} layer': '{label} 레이어',
  Duplicate: '복제',
  'Put on a layer of its own': '새 레이어로 묶기',
  Ungroup: '그룹 해제',
  'Move up': '위로 이동',
  'Move down': '아래로 이동',
  'Lock or unlock': '잠금 / 잠금 해제',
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
  'One shape of them all.': '모두를 한 모양으로 합칩니다.',
  'The bottom shape, less the ones in front of it.':
    '맨 아래 모양에서 앞에 있는 모양을 뺍니다.',
  'Only where they all overlap.': '모두 겹치는 부분만 남깁니다.',
  'Only where they do not overlap.': '겹치지 않는 부분만 남깁니다.',
  'Could not combine the shapes': '모양을 합치지 못했습니다',
  'The shape tools did not load. Check the connection and try again.':
    '모양 도구를 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'Nothing would be left of the shapes': '남는 모양이 없습니다',
  'Nothing changed.': '아무것도 바뀌지 않았습니다.',
  'Could not look for faces': '얼굴을 찾지 못했습니다',
  'The face model did not load. Check the connection and try again.':
    '얼굴 모델을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'No face found there': '그 얼굴을 찾지 못했습니다',
  'Nothing changed': '바뀐 것이 없습니다',
  'No faces were found in this photo.': '이 사진에서 얼굴을 찾지 못했습니다.',
  'One face was found in this photo.': '이 사진에서 얼굴 하나를 찾았습니다.',
  '{count} faces were found in this photo.':
    '이 사진에서 얼굴 {count}개를 찾았습니다.',
  'Could not trace the image': '이미지를 추적하지 못했습니다',
  'The image tracer did not load. Check the connection and try again.':
    '이미지 추적 도구를 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'Too detailed to trace': '너무 세밀해서 추적하지 못했습니다',
  'Try fewer colors, or the Logo preset.':
    '색 수를 줄이거나 로고 프리셋을 쓰세요.',
  'Nothing to trace': '추적할 그림이 없습니다',
  'Could not make shapes of the text': '글자를 모양으로 바꾸지 못했습니다',
  'Only text in one of the Google fonts can become shapes, and not when it repeats across the photo. Pick a Google font in Font.':
    'Google 글꼴로 쓴 글자만 모양으로 바꿀 수 있고, 사진 전체에 반복하는 글자는 바꿀 수 없습니다. 글꼴에서 Google 글꼴을 고르세요.',
  'The font did not load. Check the connection and try again.':
    '글꼴을 불러오지 못했습니다. 연결을 확인하고 다시 시도하세요.',
  'The font has no “{letter}”.': '이 글꼴에는 “{letter}” 글자가 없습니다.',
  'There is too much text for one shape. Split it into shorter texts.':
    '한 모양에 담기에는 글자가 너무 많습니다. 짧은 글자 여러 개로 나누세요.',
  Photo: '사진',
  'Open photo…': '사진 열기…',
  'New canvas…': '새 캔버스…',
  'Undo {label}': '실행 취소: {label}',
  'Redo {label}': '다시 실행: {label}',
  'Nothing to undo': '실행 취소할 작업 없음',
  'Nothing to redo': '다시 실행할 작업 없음',
  'Duplicate photo': '사진 복제',
  'Rename photo…': '사진 이름 바꾸기…',
  'Download output': '출력 다운로드',
  'Download as SVG': 'SVG로 다운로드',
  // Merging, rasterizing and stamping layers (bakeLayers).
  'Merging layers…': '레이어 병합 중…',
  'Rasterizing…': '래스터화 중…',
  'Stamping visible layers…': '보이는 레이어로 새 레이어 만드는 중…',
  'Nothing to merge': '병합할 레이어 없음',
  'Nothing to rasterize': '래스터화할 레이어 없음',
  'Nothing to stamp': '새 레이어로 만들 것 없음',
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
  'use these layers on all photos copy batch steps':
    '이 레이어를 모든 사진에 사용 복사 일괄 use these layers on all photos copy batch steps',
  'Download all photos (ZIP)': '모든 사진 다운로드 (ZIP)',
  'download all photos zip batch':
    '모든 사진 다운로드 일괄 압축 download all photos zip batch',
  'Go to Start': '시작으로 이동',
  History: '기록',
  'Turn off history…': '기록 끄기…',
  'Turn on history…': '기록 켜기…',
  Help: '도움말',
  'Take the tour': '둘러보기',
  'take the tour guide help':
    '둘러보기 투어 가이드 도움말 take the tour guide help',
  Feedback: '피드백',
  'Keyboard shortcuts': '키보드 단축키',
  'keyboard shortcuts keys help':
    '키보드 단축키 키 도움말 keyboard shortcuts keys help',
  'Suggest a feature…': '기능 제안…',
  'Report a bug…': '버그 신고…',
  Theme: '테마',
  Light: '라이트',
  Dark: '다크',
  System: '시스템',
  'Theme: system': '테마: 시스템',
  'Theme: light': '테마: 라이트',
  'Theme: dark': '테마: 다크',
  Language: '언어',

  // The tour.
  '{{current}} of {{total}}': '{{current}} / {{total}}',
  Back: '이전',
  Next: '다음',
  Done: '완료',
  'Close tour': '둘러보기 닫기',
  'Open a photo': '사진 열기',
  'Drop it here, paste it with <kbd>⌘V</kbd>, or choose a file. It never leaves your device.':
    '여기에 놓거나, <kbd>⌘V</kbd>로 붙여넣거나, 파일을 선택하세요. 사진은 기기를 벗어나지 않습니다.',
  'Choose a photo or paste one. It never leaves your device.':
    '사진을 선택하거나 붙여넣으세요. 사진은 기기를 벗어나지 않습니다.',
  'Or start from a sample': '또는 샘플로 시작',
  'See every recipe on a sample photo, and open the one you like.':
    '샘플 사진에 적용한 모든 레시피를 보고, 마음에 드는 것을 여세요.',
  'Add tools, elements and recipes': '도구, 요소, 레시피 추가',
  'Tools change the photo. Elements are text, shapes and ready-made layers. A recipe adds many at once.':
    '도구는 사진을 바꿉니다. 요소는 텍스트, 도형, 준비된 레이어입니다. 레시피는 여러 개를 한 번에 추가합니다.',
  'Stack your layers': '레이어 쌓기',
  'The newest layer is on top and the photo at the bottom. A layer holds text, shapes and images. Drag to reorder, hide one to compare, and undo anything with <kbd>⌘Z</kbd>.':
    '가장 새로운 레이어가 맨 위에, 사진이 맨 아래에 있습니다. 레이어에는 텍스트, 도형, 이미지를 담습니다. 끌어서 순서를 바꾸고, 숨겨서 비교하고, <kbd>⌘Z</kbd>로 무엇이든 실행 취소하세요.',
  'Draw on the photo': '사진 위에 그리기',
  'Move, text, brush and shapes, as in Photoshop: <kbd>V</kbd>, <kbd>T</kbd>, <kbd>B</kbd>, <kbd>U</kbd>. Press <kbd>?</kbd> for every shortcut.':
    'Photoshop처럼 이동, 텍스트, 브러시, 도형을 씁니다: <kbd>V</kbd>, <kbd>T</kbd>, <kbd>B</kbd>, <kbd>U</kbd>. <kbd>?</kbd>를 누르면 모든 단축키가 나옵니다.',
  'Fine-tune in Properties': '속성에서 세부 조정',
  'Change the selected layer here. The canvas updates as you go.':
    '선택한 레이어를 여기에서 바꾸세요. 캔버스에 바로 반영됩니다.',
  'Change the selected layer here.': '선택한 레이어를 여기에서 바꾸세요.',
  'Work on several photos': '여러 사진 작업',
  'Each photo keeps its own layers. Switch between them here or with the tabs above the canvas.':
    '사진마다 레이어가 따로 있습니다. 여기에서 또는 캔버스 위의 탭으로 사진을 전환하세요.',
  'Find anything': '무엇이든 찾기',
  'Press <kbd>⌘K</kbd> to search tools, recipes and commands. You can replay this tour from there or from Start.':
    '<kbd>⌘K</kbd>를 눌러 도구, 레시피, 명령을 검색하세요. 둘러보기는 거기에서 또는 시작에서 다시 볼 수 있습니다.',
  'Search tools, recipes and commands. You can replay this tour from there or from Start.':
    '도구, 레시피, 명령을 검색하세요. 둘러보기는 거기에서 또는 시작에서 다시 볼 수 있습니다.',
  'Pick a tool': '도구 선택',
  'Tap a tool to add it to your photo as a layer.':
    '도구를 누르면 사진에 레이어로 추가됩니다.',
  'Photos and layers': '사진과 레이어',
  'Switch photos, and reorder, hide or remove their layers.':
    '사진을 전환하고, 레이어의 순서를 바꾸거나 숨기거나 삭제하세요.',

  // An agent's proposal.
  'Proposed changes': '제안된 변경',
  '1 proposed change': '제안된 변경 1개',
  '{count} proposed changes': '제안된 변경 {count}개',
  'What is proposed': '제안 내용',
  'From {name}. The preview shows the photo with these changes; nothing is changed until you accept.':
    '{name}의 제안입니다. 미리보기는 이 변경을 적용한 사진을 보여 주며, 수락하기 전에는 아무것도 바뀌지 않습니다.',
  'Hold to see the photo as it is': '누르고 있는 동안 현재 사진 보기',
  'Discard the proposed changes': '제안된 변경 버리기',
  Accept: '수락',
  'Proposed photo': '제안된 사진',
  '{name}, as proposed': '{name}, 제안된 모습',
  'Updating the preview': '미리보기 업데이트 중',

  // Renaming a photo.
  'Rename photo': '사진 이름 바꾸기',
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
  'The page, browser, language and window size, plus whether this browser can keep history. No photos, file names or personal data.':
    '페이지, 브라우저, 언어, 창 크기와 이 브라우저가 기록을 보관할 수 있는지 여부입니다. 사진, 파일 이름, 개인 정보는 포함되지 않습니다.',
  'Nothing opened? Copy the message and send it to {email}.':
    '아무것도 열리지 않았습니까? 메시지를 복사해 {email} 주소로 보내세요.',
  'Copy email address': '이메일 주소 복사',
  'Copy message': '메시지 복사',
  'Email address copied': '이메일 주소 복사됨',
  'Message copied': '메시지 복사됨',
  'Couldn’t copy the email address': '이메일 주소를 복사하지 못했습니다',
  'Couldn’t copy the message': '메시지를 복사하지 못했습니다',
  'Select the text and copy it yourself.': '텍스트를 선택해 직접 복사하세요.',
  'Open email app': '이메일 앱 열기',

  // Keyboard shortcuts.
  'On a Mac use ⌘ and ⌥; on Windows, Ctrl and Alt.':
    'Mac에서는 ⌘와 ⌥, Windows에서는 Ctrl과 Alt를 사용하세요.',
  General: '일반',
  'Search tools, recipes and commands': '도구, 레시피, 명령 검색',
  'Undo / redo': '실행 취소 / 다시 실행',
  'Paste a photo or a .cube LUT': '사진 또는 .cube LUT 붙여넣기',
  'Hide or show the left / right windows': '왼쪽 / 오른쪽 창 숨기기 또는 표시',
  'These shortcuts': '이 단축키 목록',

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
  'A link carries the recipe itself, never your photo.':
    '링크에는 레시피만 담기고 사진은 담기지 않습니다.',
  'Copy link': '링크 복사',
  'Delete {name}': '{name} 삭제',
  'Deleted “{name}”': '“{name}” 삭제함',
  'Keep my work in Recent': '최근 항목에 작업 보관',
  'Layers and a small picture, on {device}. Never a copy of your photo: it opens from where it is.':
    '레이어와 작은 그림을 {device}에 둡니다. 사진의 사본은 두지 않고, 사진은 있던 자리에서 엽니다.',
  'My recipes': '내 레시피',
  'No recipes yet. A recipe link you open is kept here.':
    '아직 레시피가 없습니다. 연 레시피 링크가 여기에 남습니다.',
  'Stop keeping your work?': '작업 보관을 끌까요?',
  'Stop keeping': '보관 끄기',
  'The 1 work in Recent goes from {device}. Your photos stay where they are.':
    '최근 항목의 작업 1개가 {device}에서 지워집니다. 사진은 있던 자리에 그대로 있습니다.',
  'The {count} works in Recent go from {device}. Your photos stay where they are.':
    '최근 항목의 작업 {count}개가 {device}에서 지워집니다. 사진은 있던 자리에 그대로 있습니다.',
  // The models on the device (engine's MODEL_ITEMS), by what they do.
  Faces: '얼굴',
  'Face shape, eyes, smile and skin': '얼굴 모양, 눈, 미소, 피부',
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
};
