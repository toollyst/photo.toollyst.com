import type { Messages } from './messages';

// Home (packages/editor-home) and the works behind its Recent: when a work
// was edited, the top bar's save state, opening a work again
// (packages/editor: entities/work, features/works, features/open-photo).
export const editorHome: Messages = {
  // When a work was edited (entities/work).
  Today: '오늘',
  Yesterday: '어제',
  '{count} days ago': '{count}일 전',
  'Last week': '지난주',
  '{count} weeks ago': '{count}주 전',
  'Last month': '지난달',
  '{count} months ago': '{count}개월 전',
  'Edited just now': '방금 수정함',
  'Edited {count} min ago': '{count}분 전 수정함',
  'Edited today': '오늘 수정함',
  'Edited yesterday': '어제 수정함',
  'Edited {count} days ago': '{count}일 전 수정함',
  'Edited last week': '지난주 수정함',
  'Edited {count} weeks ago': '{count}주 전 수정함',
  'Edited last month': '지난달 수정함',
  'Edited {count} months ago': '{count}개월 전 수정함',

  // Keeping works (features/works).
  'Couldn’t save your work': '작업을 저장하지 못했습니다',
  'No room to keep part of your work': '작업의 일부를 저장할 공간이 없습니다',
  '{device} is out of space. Your settings are saved, but these layers will run again when you open this photo: {layers}.':
    '{device}의 공간이 부족합니다. 설정은 저장했고, 이 사진을 다시 열면 다음 레이어를 다시 계산합니다: {layers}.',
  '{device} may be out of space. Your photo is still open.':
    '{device}의 저장 공간이 부족할 수 있습니다. 사진은 그대로 열려 있습니다.',

  // Opening a work again (features/open-photo).
  'This photo has a different shape': '사진의 비율이 다릅니다',
  '{name} was edited on a photo of another shape, so its layers may sit differently.':
    '{name}은 비율이 다른 사진에서 편집했습니다. 레이어 위치가 달라 보일 수 있습니다.',
  'This photo is a different size': '사진의 크기가 다릅니다',
  '{name} was edited on a photo of another size. Its layers keep their places on it.':
    '{name}은 크기가 다른 사진에서 편집했습니다. 레이어는 같은 자리에 놓입니다.',
  'The photo changed': '사진이 바뀌었습니다',
  '{name} was saved again since you edited it. Your layers are on it as it is now.':
    '편집한 뒤 {name}이 다시 저장되었습니다. 레이어를 지금의 사진 위에 올렸습니다.',
  'Its settings are damaged.': '설정이 손상되었습니다.',
  // A library file that doesn't read (entities/work).
  'Your collections couldn’t be read': '모음을 읽지 못했습니다',
  'Your stacks couldn’t be read': '스택을 읽지 못했습니다',
  'Your Keyword List couldn’t be read': '키워드 목록을 읽지 못했습니다',
  'Your people couldn’t be read': '인물 정보를 읽지 못했습니다',
  'The file was kept as {name} in the library folder, and a new one starts.':
    '기존 파일은 library 폴더에 {name}(으)로 남겨 두고 새로 시작합니다.',
  'Pick the photo again': '사진 다시 고르기',
  '{name} isn’t where it was. Pick it again, and your layers go back on it.':
    '{name}이 있던 자리에 없습니다. 다시 고르면 레이어가 그 위에 돌아갑니다.',
  '{device} keeps your layers, never a copy of your photo. Pick {name} again, and your layers go back on it.':
    '{device}에는 레이어만 남고 사진 사본은 남지 않습니다. {name}을 다시 고르면 레이어가 그 위에 돌아갑니다.',
  'Not now': '나중에',
  'Pick the photo': '사진 고르기',
  'Open the photo again': '사진 다시 열기',
  '{device} needs your permission to open {name} again.':
    '{name}을 다시 열려면 {device}에서 허용해야 합니다.',
  Allow: '허용',
  'Where is {name}?': '{name}은 어디에 있나요?',
  '{work} has it on a layer, and it isn’t where it was. Find it, and it goes back on.':
    '{work}의 레이어에 있는 파일인데 있던 자리에 없습니다. 찾으면 다시 올라갑니다.',
  'Open without it': '빼고 열기',
  'Find it': '찾기',
  'That isn’t {name}': '{name}이 아닙니다',
  'Pick the file {work} has on a layer.':
    '{work}의 레이어에 있는 파일을 고르세요.',

  // The studio's addresses (pages/studio): a sample or a work by its address.
  'This photo isn’t in Recent': '이 사진은 최근에 없습니다',
  'It was removed, or edited in another browser or app.':
    '지웠거나 다른 브라우저나 앱에서 편집한 사진입니다.',

  // Leaving a photo that would lose something (widgets/leave-guard).
  'Recent is off': '최근 항목 보관이 꺼져 있습니다',
  'Your latest edits aren’t saved': '마지막 편집이 저장되지 않았습니다',
  'Home won’t list this photo, and your edits go when you close {window}. Export it, or turn Recent on to keep it here.':
    '홈에 이 사진이 나오지 않고, {window}을 닫으면 편집한 내용이 사라집니다. 내보내거나 최근 항목 보관을 켜세요.',
  'Recent has this photo as it was before them. Export it to keep what you did.':
    '최근에는 그 편집 전의 사진이 있습니다. 편집한 내용을 남기려면 내보내세요.',
  'Leave anyway': '그냥 나가기',
  Stay: '머무르기',
  'Export…': '내보내기…',
  'Turn on Recent': '최근 항목 켜기',
  // Closing the app's window or quitting (widgets/leave-guard).
  'Your edits to {name} go when the app closes. Export it, or turn Recent on to keep it here.':
    '앱을 닫으면 {name}에 한 편집이 사라집니다. 내보내거나 최근 항목 보관을 켜세요.',
  'Recent has {name} as it was before them. Export it to keep what you did.':
    '최근에는 {name}의 그 편집 전 모습이 있습니다. 편집한 내용을 남기려면 내보내세요.',
  'Your edits are still being saved': '편집한 내용을 아직 저장하고 있습니다',
  'Recent hasn’t written all of {name} yet. Closing now loses what isn’t written.':
    '{name}을 아직 다 저장하지 못했습니다. 지금 닫으면 저장하지 못한 내용이 사라집니다.',
  'The app can’t find this photo again': '앱이 이 사진을 다시 찾지 못합니다',
  'Recent keeps your edits to {name}, but you’ll pick the photo again to open it. Export it to keep it as it is.':
    '최근에 {name}의 편집은 남지만, 다시 열려면 사진을 다시 골라야 합니다. 지금 모습 그대로 남기려면 내보내세요.',
  'The AI’s changes are waiting': 'AI의 변경이 기다리고 있습니다',
  'What the AI proposed for {name} goes when the app closes. Accept or discard it first.':
    '앱을 닫으면 AI가 {name}에 제안한 변경이 사라집니다. 먼저 받거나 버리세요.',
  'An export is still running': '아직 내보내고 있습니다',
  'Closing now stops it, and what it made so far goes.':
    '지금 닫으면 멈추고, 그때까지 만든 것은 사라집니다.',
  'this photo': '이 사진',
  'Quit anyway': '그냥 끝내기',
  'Close anyway': '그냥 닫기',
  'One more photo would lose something too.':
    '다른 사진 한 장도 잃는 것이 있습니다.',
  '{count} more photos would lose something too.':
    '다른 사진 {count}장도 잃는 것이 있습니다.',

  // New canvas (features/new-canvas).
  'Any size': '원하는 크기',
  'white background': '흰색 배경',
  'black background': '검정 배경',
  'color background': '색 배경',
  'clear background': '투명 배경',
  '{size} at {dpi} dpi': '{size}, {dpi} dpi',
  '{size}, {pixels}, {background}': '{size}, {pixels}, {background}',
  'Pick the color': '색 고르기',
  Create: '만들기',

  // Home (widgets/home-screen).
  'What are we making?': '무엇을 만들까요?',
  Recent: '최근',
  'Edited with {agent} · {when}': '편집: {agent} · {when}',
  '{name}, {when}': '{name}, {when}',
  'Remove from Recent': '최근에서 지우기',
  // No particle after {name}: a name ends in any letter, Hangul or Latin.
  'Removed {name} from Recent': '{name}: 최근에서 지웠습니다',
  'Couldn’t remove {name} from Recent': '{name}: 최근에서 지우지 못했습니다',
  'A collection or this device’s link to its file may still mention it.':
    '모음이나 이 기기의 파일 연결에 아직 남아 있을 수 있습니다.',
  'Nothing here yet': '아직 아무것도 없습니다',
  'Open a photo or start a new canvas above.':
    '위에서 사진을 열거나 새 캔버스를 시작하세요.',
};
