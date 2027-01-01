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

  // Its photos and bringing them in (features/library, features/import-photos).
  'Here already': '이미 있음',
  '{name}, here already': '{name}, 이미 있음',
  'A folder': '폴더',
  Import: '가져오기',
  Photos: '사진',
  '1 is here already, so it is left out. Press it to bring it in again.':
    '1장은 이미 있어 뺐습니다. 다시 가져오려면 누르세요.',
  '{count} are here already, so they are left out. Press one to bring it in again.':
    '{count}장은 이미 있어 뺐습니다. 다시 가져오려면 누르세요.',
  'From {folder}. Your files stay where they are; nothing is copied.':
    '폴더: {folder}. 파일은 제자리에 있고 복사하지 않습니다.',
  'Your files stay where they are; nothing is copied.':
    '파일은 제자리에 있고 복사하지 않습니다.',
  'Import 1 photo': '사진 1장 가져오기',
  'Import photos': '사진 가져오기',
  'Import {count} photos': '사진 {count}장 가져오기',
  Keywords: '키워드',
  'No presets yet': '사전 설정 없음',
  'Photos come into Recent, which is off.':
    '가져온 사진은 최근 항목에 놓이는데 지금 꺼져 있습니다.',
  'Photos to import': '가져올 사진',
  Preset: '사전 설정',
  'Subfolders too': '하위 폴더 포함',
  'trip, paris': '여행, 파리',
  '{chosen} of {total} selected': '{total}장 중 {chosen}장 선택',
  'Photo duplicated': '사진을 복제했습니다',
  '{count} photos duplicated': '사진 {count}장을 복제했습니다',
  'The photo’s file stays one. Only the edits are apart.':
    '사진 파일은 그대로 하나이고 편집만 따로입니다.',
  'No stars': '별 없음',
  '1 star': '별 1개',
  '2 stars': '별 2개',
  '3 stars': '별 3개',
  '4 stars': '별 4개',
  '5 stars': '별 5개',
  'Date added': '추가한 날',
  'Date taken': '찍은 날',
  'Last edited': '최근 편집',
  'Space taken': '차지한 크기',
  Stars: '별점',
  'Blue label': '파랑 라벨',
  'Red label': '빨강 라벨',
  'Green label': '초록 라벨',
  'Yellow label': '노랑 라벨',
  'Flag as a pick': '채택으로 표시',
  'Flag as a reject': '제외로 표시',
  'Take the flag off': '깃발 떼기',
  'Move between photos': '사진 사이 이동',
  'Larger photos': '사진 크게',
  'Smaller photos': '사진 작게',
  'Open or close the stack': '스택 펼치기·접기',
  'Select or not': '선택·해제',
  Stack: '스택으로 묶기',
  Unstack: '스택 풀기',
  Camera: '카메라',
  Edited: '편집함',
  'Not edited': '편집 안 함',
  'No flag': '깃발 없음',
  Picks: '채택',
  Rejects: '제외',
  'Show all photos': '모두 보기',
  'Stars, at least': '별점 (이상)',
  'Taken in': '찍은 달',
  '1 selected': '1장 선택',
  'Filter: {count} on': '필터: {count}개 켜짐',
  'Find photos': '사진 찾기',
  Open: '열기',
  'Order: {by}': '차례: {by}',
  'Photo size': '사진 크기',
  Pick: '채택',
  Reject: '제외',
  '{found} of {total}': '{total}장 중 {found}장',
  'No photo is like that': '맞는 사진이 없습니다',
  'Take a filter off, or look at them all.': '필터를 하나 끄거나 모두 보세요.',
  'Close the stack of {count}': '{count}장 스택 접기',
  'Open the stack of {count}': '{count}장 스택 펼치기',
  Picked: '채택됨',
  Rejected: '제외됨',
  'Select {name}': '선택: {name}',
  'Close the stack': '스택 접기',
  'Open the stack': '스택 펼치기',
  'Open together': '함께 열기',
  '1 photo isn’t where it was': '사진 1장이 제자리에 없습니다',
  '{count} photos aren’t where they were': '사진 {count}장이 제자리에 없습니다',
  '1 more photo found': '사진 1장을 더 찾았습니다',
  '{count} more photos found': '사진 {count}장을 더 찾았습니다',
  'They were in the folder that moved.': '옮겨진 폴더에 함께 있던 사진입니다.',
  'Open each on its own to find its file.':
    '하나씩 열면 파일을 다시 찾을 수 있습니다.',
  'Couldn’t remove {count} photos from Recent':
    '사진 {count}장을 최근에서 지우지 못했습니다',
  'Removed {count} photos from Recent': '사진 {count}장을 최근에서 지웠습니다',
  'Something of what you removed is still here':
    '지운 것의 일부가 아직 남아 있습니다',
  'Your files stay where they are.': '파일은 제자리에 그대로 있습니다.',
  // Looking at them large.
  'Find photos to set aside': '빼도 될 사진 찾기',
  'Eyes closed': '눈 감음',
  'Out of focus': '초점 흐림',
  'All photos': '모든 사진',
  'Open in the editor': '편집기에서 열기',
  'Whole or 100%': '전체 또는 100%',
  Closer: '더 가까이',
  Farther: '더 멀리',
  'Compare with the next': '다음 사진과 비교',
  'Next in its place': '이 자리에 다음 사진',
  'Previous in its place': '이 자리에 이전 사진',
  'Compare without it': '비교에서 빼기',
  'Next face': '다음 얼굴',
  'Where it was focused': '초점 맞춘 곳',
  'Show where it was focused': '초점 맞춘 곳 보기',
  'This photo’s file doesn’t say where it was focused.':
    '이 사진의 파일에는 초점을 맞춘 곳이 적혀 있지 않습니다.',
  'Show faces': '얼굴 보기',
  'Looking at photos': '사진 크게 보기',
  'Looking closer': '크게 보기',
  'Previous or next photo': '이전·다음 사진',
  'Looking through the photos…': '사진을 살펴보는 중…',
  'The photos couldn’t be looked through': '사진을 살펴보지 못했습니다',
  '{count} couldn’t be read.': '{count}장은 읽지 못했습니다.',
  'Nothing stood out in {count} photos':
    '사진 {count}장에서 뺄 만한 것이 없습니다',
  '1 photo may be set aside': '빼도 될 사진 1장',
  '{count} photos may be set aside': '빼도 될 사진 {count}장',
  'Nothing is marked. Look at each and decide.':
    '아직 아무 표시도 하지 않았습니다. 한 장씩 보고 정하세요.',
  'Look at them': '보기',
  'How close': '배율',
  'Finding faces needs a model on this device: {size}.':
    '얼굴을 찾으려면 이 기기에 모델이 필요합니다: {size}.',
  'No faces in this photo.': '이 사진에는 얼굴이 없습니다.',
  'This photo couldn’t be looked through.': '이 사진은 살펴보지 못했습니다.',
  'Next once marked': '표시하면 다음으로',
  'The photo isn’t where it was. This is its small picture.':
    '사진이 있던 자리에 없습니다. 작은 그림으로 보여 줍니다.',
  'Open it to allow reading it. This is its small picture.':
    '열면 읽기를 허용할 수 있습니다. 작은 그림으로 보여 줍니다.',
  'It couldn’t be read. This is its small picture.':
    '읽지 못했습니다. 작은 그림으로 보여 줍니다.',
  'All of them': '모든 사진',
  'Reading it closely…': '가까이 볼 그림을 읽는 중…',
  'Show it whole': '전체 보기',
  'Look at 100%': '100%로 보기',
  'Reject all {count}': '{count}장 모두 제외',
  '{name}, {number} of {total}': '{name}, {total}장 중 {number}번째',
  'Read on this device. You look at what is found, and nothing is marked until you do.':
    '이 기기에서만 읽습니다. 찾은 것은 직접 보고 정하며, 그 전에는 아무 표시도 하지 않습니다.',
  'Look through 1 photo': '사진 1장 살펴보기',
  'Look through {count} photos': '사진 {count}장 살펴보기',
  '1 stack made': '스택 1개를 만들었습니다',
  '{count} stacks made': '스택 {count}개를 만들었습니다',
  '1 photo is in {name}': '사진 1장을 넣었습니다: {name}',
  '{count} photos are in {name}': '사진 {count}장을 넣었습니다: {name}',
  'Taken out of {name}': '뺐습니다: {name}',
  '{count} photos taken out of {name}': '사진 {count}장을 뺐습니다: {name}',
  '{name} is gone': '지웠습니다: {name}',
  'Its photos are where they were.': '사진은 그대로 있습니다.',
  '{name} is out of the list': '목록에서 뺐습니다: {name}',
  'Photos tagged with it keep the word.': '사진에 붙은 키워드는 그대로입니다.',
  'Keep the change': '바꾼 대로 저장',
  'Keep as a collection…': '모음으로 저장…',
  'Change the keyword': '키워드 바꾸기',
  'New keyword': '새 키워드',
  'Another name goes on every photo tagged with it.':
    '이름을 바꾸면 붙어 있는 사진에서도 바뀝니다.',
  'A photo tagged with it is found by what it is under, too.':
    '붙인 사진은 위의 키워드로도 찾을 수 있습니다.',
  'There is a keyword by that name already.':
    '같은 이름의 키워드가 이미 있습니다.',
  Under: '위의 키워드',
  Nothing: '없음',
  'Also called': '비슷한 말',
  'Separated by commas': '쉼표로 나누기',
  'Written in exported files': '내보내는 파일에 넣기',
  Save: '저장',
  'Collections and keywords': '모음과 키워드',
  Information: '정보',
  'Take out of the collection': '모음에서 빼기',
  'No photos in it yet': '아직 사진이 없습니다',
  'Put photos in it from their menu.': '사진의 메뉴에서 넣으세요.',
  'Photos that are of it show here.': '해당하는 사진이 여기에 보입니다.',
  'Rename the collection': '모음 이름 바꾸기',
  'Keep the filter as a collection': '필터를 모음으로 저장',
  'New collection': '새 모음',
  'Its photos stay as they are.': '사진은 그대로입니다.',
  'Photos the filter finds are in it, those to come too.':
    '필터에 맞는 사진이 들어가고, 앞으로 맞는 사진도 저절로 들어갑니다.',
  'The photo selected goes in it.': '고른 사진이 들어갑니다.',
  'The {count} photos selected go in it.': '고른 사진 {count}장이 들어갑니다.',
  'Add to a collection': '모음에 넣기',
  'New collection…': '새 모음…',
  'Stack by time…': '시간으로 스택 묶기…',
  'What to do with {name}': '{name} 메뉴',
  'Rename…': '이름 바꾸기…',
  'Change its filter': '필터 바꾸기',
  'Delete the collection': '모음 지우기',
  'Change…': '바꾸기…',
  'New keyword under it…': '아래에 새 키워드…',
  'Keep in the list': '목록에 두기',
  'Take out of the list': '목록에서 빼기',
  Collections: '모음',
  People: '사람',
  'Name the faces': '얼굴에 이름 붙이기',
  'Open {name}': '{name} 열기',
  'Close {name}': '{name} 닫기',
  'What the photos are in': '사진이 들어 있는 곳',
  '{count} s': '{count}초',
  '{count} min': '{count}분',
  '{count} h': '{count}시간',
  'Stack by time': '시간으로 스택 묶기',
  'Photos taken one right after another go in one stack.':
    '이어서 찍은 사진을 한 스택으로 묶습니다.',
  'At most this long apart': '사진 사이 최대 간격',
  'Makes {count} stacks of {photos} photos.':
    '사진 {photos}장으로 스택 {count}개를 만듭니다.',
  'No photos were taken that close together.':
    '그만큼 가까이 찍은 사진이 없습니다.',
  '1 face is {name}': '얼굴 1개에 이름을 붙였습니다: {name}',
  '{count} faces are {name}': '얼굴 {count}개에 이름을 붙였습니다: {name}',
  '1 face is no longer {name}': '얼굴 1개에서 이름을 뗐습니다: {name}',
  '{count} faces are no longer {name}':
    '얼굴 {count}개에서 이름을 뗐습니다: {name}',
  '1 face is left out': '얼굴 1개를 뺐습니다',
  '{count} faces are left out': '얼굴 {count}개를 뺐습니다',
  '{name} is forgotten': '이름을 지웠습니다: {name}',
  'Who are they?': '누구인가요?',
  'Select the faces that are someone else.': '다른 사람의 얼굴을 고르세요.',
  'Take off the faces that are someone else.':
    '다른 사람의 얼굴은 선택을 푸세요.',
  '{count} of {total} selected': '{total}개 중 {count}개 선택',
  'I don’t know who': '누군지 모름',
  'Leave out: no one I know': '모르는 사람, 빼기',
  '1 photo': '사진 1장',
  'Show the photos': '사진 보기',
  'Look at the faces…': '얼굴 하나씩 보기…',
  'Forget the name': '이름 지우기',
  '1 face': '얼굴 1개',
  '{count} faces': '얼굴 {count}개',
  'What to do with these faces': '얼굴 메뉴',
  'It is {name}': '{name} 맞음',
  'Finding people needs two models on this device: {size}. Your photos stay here.':
    '사람을 찾으려면 이 기기에 모델 두 개가 필요합니다: {size}. 사진은 기기 밖으로 나가지 않습니다.',
  'Looking for faces: {done} of {total}': '얼굴 찾는 중: {total}장 중 {done}장',
  'Looking for faces…': '얼굴 찾는 중…',
  'Looking for faces ended early. What was found is kept.':
    '얼굴 찾기가 도중에 끝났습니다. 찾은 것은 남아 있습니다.',
  '{count} photos couldn’t be read now.':
    '지금 읽지 못한 사진이 {count}장 있습니다.',
  '1 photo isn’t looked through yet.':
    '아직 살펴보지 않은 사진이 1장 있습니다.',
  '{count} photos aren’t looked through yet.':
    '아직 살펴보지 않은 사진이 {count}장 있습니다.',
  'Every photo is looked through.': '모든 사진을 살펴봤습니다.',
  'Look for faces': '얼굴 찾기',
  'Show more ({count})': '더 보기 ({count})',
  'There is a {name} already: they become one person.':
    '같은 이름이 이미 있습니다: {name}. 한 사람이 됩니다.',
  'Their photos are found by the new name.':
    '새 이름으로 사진을 찾을 수 있습니다.',
  'Make them one': '한 사람으로',
  'Who is it?': '누구인가요?',
  'Changed on 1 photo': '사진 1장을 바꿨습니다',
  'Changed on {count} photos': '사진 {count}장을 바꿨습니다',
  '{name} is kept': '저장했습니다: {name}',
  'Keep what is said here': '적은 것 저장',
  'Its texts and keywords go on other photos from Presets. One by the same name is replaced.':
    '사전 설정에서 다른 사진에 글과 키워드를 붙일 수 있습니다. 같은 이름이 있으면 바꿉니다.',
  'When it was taken': '찍은 때',
  'For a camera whose clock was wrong. The file itself stays as it is.':
    '카메라의 시계가 틀렸을 때 바로잡습니다. 원본 파일은 그대로입니다.',
  'How to change it': '바꾸는 방법',
  'Set the first, move the rest as much':
    '첫 사진을 정하고 나머지도 그만큼 옮기기',
  'Set it': '직접 정하기',
  'Move by hours': '시간 단위로 옮기기',
  'As the camera said': '카메라가 적은 대로',
  Taken: '찍은 때',
  Hours: '시간',
  'Not known': '알 수 없음',
  'Change {count} photos': '사진 {count}장 바꾸기',
  Change: '바꾸기',
  Title: '제목',
  Description: '설명',
  'Made by': '만든 이',
  Copyright: '저작권',
  Place: '자리',
  'Take off': '떼기',
  Lens: '렌즈',
  Exposure: '노출',
  'Keywords in the file': '파일에 든 키워드',
  Size: '크기',
  'Select photos to see and write what they are.':
    '사진을 고르면 정보를 보고 적을 수 있습니다.',
  'Keywords there are': '있는 키워드',
  'Add a keyword': '키워드 추가',
  'Put it on all {count}': '{count}장 모두에 붙이기',
  '{name}, on {some} of {count}': '{name}, {count}장 중 {some}장',
  'Take {name} off': '{name} 떼기',
  'On photos taken with these': '함께 찍은 사진의 키워드',
  Presets: '사전 설정',
  'Keep what is said here…': '적은 것 저장…',
  'Delete a preset': '사전 설정 지우기',
  'They differ': '서로 다름',
  // 지도(N-10)
  'Map {{world}}': '지도',
  'Within {km} km of {place}': '{place}에서 {km} km 안',
  'Has one': '있음',
  'No place': '장소 없음',
  'Change it on the map': '지도에서 고치기',
  '1 photo is placed': '사진 1장에 장소를 적었습니다',
  '{count} photos are placed': '사진 {count}장에 장소를 적었습니다',
  'It has no points with a time on them.': '시각이 적힌 점이 없습니다.',
  'Place by a track': '이동 기록으로 장소 적기',
  '{count} tracks': '이동 기록 {count}개',
  'The camera’s clock': '카메라의 시계',
  'What this clock is': '카메라의 시계란',
  'A track keeps world time, a camera the time it was set to. The dots move as you change it.':
    '이동 기록은 세계 표준시로, 카메라는 맞춰 둔 시각으로 적습니다. 바꾸면 점이 따라 움직입니다.',
  'The camera’s time zone': '카메라의 시간대',
  'Minutes the camera was fast': '카메라가 빠른 분',
  min: '분',
  'Those with a place too': '장소가 있는 사진도',
  '{count} of {total} photos were taken on it.':
    '{total}장 가운데 {count}장을 이 길에서 찍었습니다.',
  '{count} don’t say when they were taken.':
    '{count}장은 찍은 때를 알 수 없습니다.',
  'Place them': '장소 적기',
  'It is among the collections. Photos taken there come to it.':
    '모음에 있습니다. 거기서 찍은 사진이 저절로 들어옵니다.',
  'Change the place': '장소 고치기',
  'Keep this place': '이 장소 저장',
  'What it is called': '장소의 이름',
  'How far round it goes': '둘레의 크기',
  'Move the map until the ring is where you want it.':
    '원이 원하는 곳에 오도록 지도를 움직이세요.',
  'The streets don’t come now. Everything else works.':
    '지금은 길을 받을 수 없습니다. 나머지는 그대로 됩니다.',
  'Press the map where they were taken.': '찍은 곳을 지도에서 누르세요.',
  'Place 1 photo': '사진 1장 놓기',
  'Place {count} photos': '사진 {count}장 놓기',
  'Arrows move it, plus and minus go nearer and further, 0 shows every photo, Enter takes the photos in the middle.':
    '방향키로 움직이고, 더하기와 빼기로 확대·축소하고, 0으로 모든 사진을 보고, Enter로 가운데의 사진을 고릅니다.',
  'Photos listed': '보이는 사진',
  'On the map': '지도 안',
  'Every photo here has a place.': '모든 사진에 장소가 있습니다.',
  'No photo was taken here. Pull one onto the map, or move the map.':
    '여기서 찍은 사진이 없습니다. 사진을 지도로 끌어 놓거나 지도를 움직이세요.',
  Streets: '길과 동네',
  'Streets and names come over the network from OpenFreeMap. It can tell which part of the world the map shows, so about where your photos were taken, and your internet address.':
    '길과 이름은 OpenFreeMap에서 네트워크로 받습니다. 그곳은 지도에 보이는 곳, 곧 사진을 찍은 곳 근처와 인터넷 주소를 알 수 있습니다.',
  'Your photos and what you say of them stay on this device. You can turn the streets off here at any time.':
    '사진과 사진에 적은 것은 이 기기에만 있습니다. 여기서 언제든 다시 끌 수 있습니다.',
  'Turn on the streets': '길과 동네 켜기',
  'Place by a track (GPX)…': '이동 기록으로 장소 적기(GPX)…',
  'Keep this place…': '이 장소 저장…',
  Nearer: '가까이',
  Further: '멀리',
  'Show every photo': '모든 사진 보기',
  'Show on the map': '지도에서 보기',
  '{count} of {total} have one': '{total}장 가운데 {count}장에 있음',
  'Where they were taken': '찍은 곳',
  'Kept with what you say of the photos. Their files stay as they are.':
    '사진에 적은 것과 함께 둡니다. 원본 파일은 그대로입니다.',
  'Latitude and longitude, or a map’s link': '위도와 경도, 또는 지도의 링크',
  'That says no place. A short link doesn’t have it in itself: open it, and copy the long one.':
    '장소를 알 수 없습니다. 짧은 링크에는 장소가 없으니, 열어서 긴 주소를 복사하세요.',
  'Latitude and longitude, or a link copied from a map.':
    '위도와 경도를 적거나 지도에서 복사한 링크를 붙여 넣으세요.',
  'Places kept': '저장한 장소',
  'Open as layers of one': '한 사진의 레이어로 열기',
};
