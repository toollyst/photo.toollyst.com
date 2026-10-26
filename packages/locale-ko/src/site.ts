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
  'Check again': '다시 확인',
  'The name': '이름',

  // The home (pages/home): chapters of samples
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
  'To be continued.': '다음 이야기는 곧.',
  'How this picture was made': '이 사진을 만든 과정',
  'Every step is a layer you can open.':
    '모든 단계는 열어 볼 수 있는 레이어입니다.',
  'Scroll on, and the photo changes with each layer the AI added. Nothing is painted over: in the app, open any layer and change it by hand.':
    '스크롤하면 AI가 레이어를 하나씩 더할 때마다 사진이 바뀝니다. 덧칠한 것은 없습니다. 앱에서 어느 레이어든 열어 손으로 고칠 수 있습니다.',
  '{count} samples · every step recorded': '샘플 {count}개 · 모든 단계 기록',
  'All made in the app.': '모두 앱에서 만들었습니다.',
  'Every picture here was made in the app by an AI, step by step, and each one opens into its layers. Pick one to replay it. The app is almost ready for Mac and Windows.':
    '여기 있는 그림은 모두 AI가 앱에서 단계별로 만들었고, 하나하나 레이어로 열립니다. 하나를 골라 다시 보세요. Mac·Windows 앱이 곧 나옵니다.',
  'Play the steps': '단계 재생',
  Steps: '단계',
  'Step {n} of {count}: {name}': '{count}단계 중 {n}단계: {name}',
  '{n} / {count}': '{n} / {count}',

  // Samples recorded 2026-10-20
  'One mark': '마크 하나로',
  Check: '확인',
  'The headline': '헤드라인',

  // The home, the samples and the bar: the app for Mac and Windows, any AI
  'Toollyst Photo for Mac and Windows': 'Mac·Windows용 Toollyst Photo',
  'A photo editor and design app for Mac and Windows, with layers, masks, retouching, type and vectors. Ask an AI, and it builds the same layers you would, so you can open each one and change it.':
    '레이어, 마스크, 리터치, 글자, 벡터를 갖춘 Mac·Windows용 사진·디자인 앱입니다. AI에게 말하면 사람이 쓰는 것과 같은 레이어를 만들어 주므로, 하나하나 열어 고칠 수 있습니다.',
  'Free · No ads · Your photos stay on your computer':
    '무료 · 광고 없음 · 사진은 내 컴퓨터에만',
  'Tell the AI what you want. It adds the layers you would, checks its work, and you keep what it suggests or throw it away.':
    'AI에게 원하는 것을 말하세요. 사람이 쓰는 레이어를 더하고 스스로 확인하며, 제안한 것은 남기거나 버릴 수 있습니다.',
  'Models on your computer': '내 컴퓨터에서 도는 모델',
  'Not right now. The editor is in the app for Mac and Windows; this site shows what it does.':
    '지금은 안 됩니다. 편집기는 Mac·Windows 앱에 있고, 이 사이트는 앱이 하는 일을 보여 줍니다.',
  'Free photo editor app for Mac and Windows':
    'Mac·Windows용 무료 사진 편집 앱',
  'Download for Windows': 'Windows용 다운로드',
  'Coming soon': '출시 예정',
  'Coming soon for Mac and Windows': 'Mac·Windows용 출시 예정',
  'Connect an AI to Toollyst Photo': 'Toollyst Photo에 AI 연결하기',
  'Install it with one click, or paste the line it gives you into your AI app.':
    '한 번 눌러 설치하거나, 앱이 알려 주는 한 줄을 AI 앱에 붙여넣으세요.',
  'Ask the AI, for example: “Make the open photo warmer and add a caption.”':
    'AI에게 요청하세요. 예: "열려 있는 사진을 더 따뜻하게 만들고 캡션을 넣어 줘."',
  'Is the app free?': '앱은 무료인가요?',
  'What does the AI see when I connect it?':
    'AI를 연결하면 무엇을 보게 되나요?',
  'Only what it asks for, when it asks: what is said about your photos (their names, layers and settings, camera details and where they were taken), and a picture of a photo when it asks to see it or for its file, up to the whole file. That goes to the AI and its provider. Nothing else leaves your computer. You can keep where they were taken from it in Settings › AI.':
    'AI가 요청할 때 요청한 것만 봅니다. 사진에 대한 정보(이름, 레이어와 설정, 카메라 정보, 찍은 곳)와, 보겠다거나 파일을 달라고 요청했을 때의 사진 이미지(원본 파일까지)입니다. 이것은 AI와 그 제공업체로 전송됩니다. 그 밖의 것은 내 컴퓨터를 떠나지 않습니다. 찍은 곳은 설정 › AI에서 AI에게 알리지 않도록 할 수 있습니다.',
  'Which AI apps can connect?': '어떤 AI 앱을 연결할 수 있나요?',
  'Yes. The app is for Mac and Windows.': '네. 앱은 Mac과 Windows용입니다.',
  '{name} for Mac and Windows': 'Mac·Windows용 {name}',
  'A photo and design editor app for Mac and Windows. Free, with no ads. No sign-up or account.':
    'Mac·Windows용 사진·디자인 편집 앱. 무료이고 광고가 없으며, 가입이나 계정이 필요 없습니다.',
  "Photos stay on the user's computer. One leaves it only when a paired AI asks to look at it.":
    '사진은 사용자의 컴퓨터에 남습니다. 연결한 AI가 보겠다고 요청한 사진만 컴퓨터를 벗어납니다.',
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
  'The request': '요청',
  'The result': '결과',
  'Copy a look, match the light, lay them out together. Synced settings, done for you, and still yours to adjust.':
    '톤을 복사하고, 빛을 맞추고, 한데 늘어놓기. 설정 동기화를 대신 해 주고, 고치는 것은 여전히 내 몫입니다.',
  'Camera RAW, PSD files with their layers, and SVG and PDF as layers.':
    '카메라 RAW, 레이어가 살아 있는 PSD 파일, 레이어로 여는 SVG와 PDF.',
  'AI apps edit photos in the app over MCP, with the same layers a person uses.':
    'AI 앱이 MCP로 앱에서 사진을 편집하며, 사람이 쓰는 것과 같은 레이어를 씁니다.',
  'Toollyst Photo for Mac and Windows: a free photo editor app with pro layers and masks, no ads, and AI editing your photos with you over MCP.':
    'Mac·Windows용 Toollyst Photo는 전문가용 레이어와 마스크를 갖춘 무료 사진 편집 앱입니다. 광고가 없고, AI가 MCP로 함께 편집합니다.',
  'Pick your AI app and what it may do: look only, suggest changes, or make changes.':
    'AI 앱을 고르고, 할 수 있는 일을 고르세요. 보기만, 변경 제안, 바로 변경 중에서 선택합니다.',
  'AI apps that connect over MCP, through an extension the app installs or a line you paste. They connect to the app on your computer only, with a token made when you pair them, and you can remove one at any time.':
    'MCP로 연결하는 AI 앱입니다. 앱이 설치해 주는 확장이나 붙여넣는 한 줄로 연결합니다. 연결할 때 만든 토큰으로 내 컴퓨터의 앱에만 접속하며, 언제든지 삭제할 수 있습니다.',
  'Sunset over the lighthouse': '등대 위의 노을',
  'The sky in my lighthouse photo came out flat grey. Give it the purple sunset from my other shot, and make the pier look like it is really in that light.':
    '등대 사진의 하늘이 밋밋한 회색으로 나왔어요. 다른 사진의 보라색 노을 하늘로 바꾸고, 방파제도 정말 그 빛 아래 있는 것처럼 해 주세요.',
  'Open the lighthouse': '등대 사진 열기',
  'Opening your lighthouse photo: a white tower at the end of a long pier, shot low with a shallow focus, so the tower and the far shore are soft under a flat, grey sky.':
    '등대 사진을 엽니다. 긴 방파제 끝의 하얀 탑을 낮은 자리에서 얕은 초점으로 찍어서, 탑과 먼 물가가 밋밋한 회색 하늘 아래 부드럽게 흐려져 있습니다.',
  'Open the sunset': '노을 사진 열기',
  'Opening your sunset shot too: a sky full of purple clouds with an orange band low down, over the dark roofs of a town. Its sky is what goes in, the orange band low on the horizon where a sunset sits.':
    '노을 사진도 엽니다. 마을의 어두운 지붕 위로 보라색 구름이 가득하고 낮은 곳에 주황빛 띠가 있는 하늘입니다. 이 하늘을 넣되, 주황빛 띠는 노을이 있을 자리인 수평선 바로 위에 둡니다.',
  'Sky replaced, its sunset on the horizon': '하늘 바꾸기, 노을은 수평선에',
  'The swap: the sky model finds the grey sky and the sunset fills it through one live mask. Then I move the new sky down, as you would drag it in Photoshop, so its orange band lies just above the horizon instead of being cut off below the frame.':
    '하늘을 바꿉니다. 하늘 모델이 회색 하늘을 찾고, 노을이 살아 있는 마스크 하나로 그 자리를 채웁니다. 그다음 포토샵에서 끌어 옮기듯 새 하늘을 아래로 내려, 주황빛 띠가 화면 아래로 잘리지 않고 수평선 바로 위에 오게 합니다.',
  'Look: the sky model missed parts': '확인: 하늘 모델이 놓친 곳',
  'Check points at a grey rim beside the tower, and looking closer, region by region, there is more: the sky model left a wedge of the old sky over the railing and a pale band along the horizon, and it took the tops of the posts and the cable as sky. So I build the mask the way a retoucher would: all the sky down to the far shore, less its dark tones softly, since the posts and cable are out of focus, less the tower, found by the objects model.':
    '확인 도구가 탑 옆의 회색 테두리를 짚고, 영역마다 가까이 보니 더 있습니다. 하늘 모델이 난간 위에 옛 하늘을 쐐기 모양으로 남기고 수평선을 따라 옅은 띠를 남겼으며, 기둥 윗부분과 줄을 하늘로 보았습니다. 그래서 리터처처럼 마스크를 다시 만듭니다. 먼 물가까지의 하늘 전체에서, 기둥과 줄은 초점 밖이라 어두운 톤을 부드럽게 빼고, 물체 모델이 찾은 탑을 뺍니다.',
  'The pier in the dusk light': '저녁빛 속의 방파제',
  "Now the sky is dusk but the pier is still lit like a grey noon. The sky's own light, blurred and multiplied over everything but the sky, was faint, so I raise it until the pier, the sea and the far shore sit under the purple.":
    '이제 하늘은 저녁인데 방파제는 아직 흐린 한낮의 빛입니다. 하늘이 아닌 곳에 흐리게 곱해 얹은 하늘의 빛이 약해서, 방파제와 바다, 먼 물가가 보랏빛 아래 놓일 때까지 올립니다.',
  'The sky in the same soft focus': '하늘도 같은 초점으로',
  "The pasted sky was sharp, cloud by cloud, behind a tower the lens left soft. The sky is farther than the tower, so it can't be sharper: a lens blur on the sky layer alone puts it in the same depth of field.":
    '붙인 하늘은 구름 하나하나가 선명한데, 그 앞의 탑은 렌즈가 흐리게 남겼습니다. 하늘은 탑보다 멀어서 더 선명할 수 없으니, 하늘 레이어에만 렌즈 흐림을 걸어 같은 피사계 심도에 둡니다.',
  'The sunset on the water': '물 위의 노을',
  "Side by side with your photo, the sea and the far shore were still a cold grey under an orange horizon. Water near the horizon takes the sky's color, so I add a layer shown wherever the sky is not: the sunset's orange in soft light, strongest at the horizon and gone before the near pier. The tower and the rail catch it too.":
    '원본과 나란히 보니 바다와 먼 물가가 주황빛 수평선 아래에서 아직 차가운 회색입니다. 수평선 가까운 물은 하늘의 색을 받으므로, 하늘이 아닌 곳에만 보이는 레이어를 더합니다. 노을의 주황을 소프트 라이트로, 수평선에서 가장 세고 가까운 방파제 앞에서 사라지게 둡니다. 탑과 난간도 그 빛을 받습니다.',
  'Final check': '마지막 확인',
  "Checked the whole picture: no halo around the tower or the posts, nothing flattened. The check points at three soft changes, on the horizon left and right and in the clouds above the pier. Looked at close up, they are the new sky's own glow and clouds; where the sky meets the sea the edge is crisp, with no seam. The sky runs behind the tower's legs and the railing, and the pier, the sea and the lighthouse sit in the sunset's light, so it reads as one evening.":
    '전체를 확인했습니다. 탑과 기둥 둘레의 테두리도, 뭉개진 곳도 없습니다. 검사가 수평선 왼쪽과 오른쪽, 방파제 위 구름의 부드러운 변화 세 곳을 짚었습니다. 가까이 확대해 보니 새 하늘 자체의 노을빛과 구름이고, 하늘과 바다가 만나는 곳은 또렷해 이음매가 없습니다. 하늘은 탑의 다리 사이와 난간 뒤로 이어지고, 방파제와 바다와 등대가 노을빛 속에 있어 한 저녁의 사진처럼 보입니다.',
  'Old portrait restored': '오래된 인물 사진 복원',
  "An old portrait of a little girl, scanned with its card mount and the archive's colour chart. Restore it: just the photo, the dust and specks gone, the grain cleaned up, big enough to print, and the faded contrast back.":
    '판지 대지와 보관소의 색상표까지 같이 스캔된 어린 소녀의 옛 인물 사진이에요. 사진만 남기고, 먼지와 얼룩을 없애고, 입자를 정리하고, 인쇄할 만큼 크게, 바랜 대비도 되살려 주세요.',
  'Open the scan': '스캔 열기',
  'Opening the scan: the print sits on a dark card, with a colour chart and a label under it.':
    '스캔을 엽니다. 사진이 어두운 판지 위에 붙어 있고, 아래에 색상표와 라벨이 있습니다.',
  'Just the print': '사진만 남기기',
  'Cropping to the print itself, just inside its edge, so the card, the chart and the label go.':
    '사진의 가장자리 바로 안쪽으로 잘라, 판지와 색상표, 라벨을 덜어 냅니다.',
  'Dust and specks': '먼지와 얼룩',
  'Looking closely at the wall behind her, there are white dust spots and a few dark specks from the old print. I heal each one from the paper texture around it.':
    '뒤쪽 벽을 가까이 보니 하얀 먼지 자국과 오래된 인화지의 작은 검은 얼룩이 있습니다. 하나씩 주변 종이 질감으로 복구합니다.',
  'Look: a ring is left': '확인: 자국이 남음',
  'Compared it closely: the biggest dust spot left a faint ring, and two small marks were still at the top. I go over them again with a wider brush.':
    '가까이 비교해 보니 가장 큰 먼지 자리에 옅은 테두리가 남았고, 위쪽에 작은 자국 두 개가 그대로입니다. 더 넓은 브러시로 다시 지웁니다.',
  'Grain cleaned up': '입자 정리',
  "The scan is full of paper grain and JPEG blocks. The denoise model on this computer takes them out at 50%, so the print's own texture stays on her skin and in the folds of the dress.":
    '스캔은 종이 입자와 JPEG 깍두기로 가득합니다. 이 컴퓨터의 노이즈 제거 모델이 50%로 걷어 내어, 아이의 피부와 드레스 주름에 인화지 본래의 결이 남게 합니다.',
  'Look: specks on her face': '확인: 얼굴의 티',
  'With the grain gone, a few white specks show on her forehead, under her eye, on her cheek and on her nose, and a dark mark on the wall. I heal them too, with a small brush so her skin keeps its shading.':
    '입자가 걷히자 이마, 눈 아래, 볼, 코에 흰 티 몇 개와 벽의 검은 자국 하나가 드러납니다. 이것도 작은 브러시로 복구해, 피부의 음영은 그대로 둡니다.',
  'Four times bigger': '4배로 키우기',
  'The print is only 521 × 746 px, too small to print. The upscale model on this computer makes it 4× (2084 × 2984 px), drawing real hair, lace and pearls instead of blur.':
    '사진이 521 × 746 px뿐이라 인쇄하기에는 너무 작습니다. 이 컴퓨터의 업스케일 모델로 4배(2084 × 2984 px)로 키우면서, 흐릿하게 늘리는 대신 머리카락과 레이스, 진주를 실제로 그려 냅니다.',
  'Faded contrast back': '바랜 대비 되살리기',
  'The print has faded to a flat beige: no real black, no clean white. Auto tone measures the picture and sets the exposure, blacks, whites and contrast, leaving the white balance alone so the warm sepia stays.':
    '인화가 바래 평평한 베이지가 되었습니다. 진짜 검정도 깨끗한 흰색도 없습니다. 자동 톤이 사진을 재서 노출, 검정, 흰색, 대비를 정하고, 화이트 밸런스는 그대로 두어 따뜻한 세피아를 지킵니다.',
  'Look: too dark': '확인: 너무 어두움',
  'Looked at it: Auto counted the pale wall as too bright and pulled the whole print down, so her face went grey and the white dress dull. I ease the exposure back, from -28 to -8.':
    '살펴보니 자동 톤이 밝은 벽을 너무 밝다고 보고 사진 전체를 끌어내려, 얼굴은 잿빛이 되고 흰 드레스는 칙칙해졌습니다. 노출을 -28에서 -8로 되돌립니다.',
  'The dress and the hair': '드레스와 머리카락',
  "Auto pushed the whites to +60, so the white dress went flat with no folds, and her hair is one solid black. I take the whites down to +15 and the highlights to -30 so the folds and the lace come back, and lift the blacks from -55 to -25 so the strands and the ribbon's shadow show while the print keeps its depth.":
    '자동이 흰색을 +60까지 올려 흰 드레스가 주름 없이 납작해졌고, 머리카락은 한 덩어리의 검정입니다. 흰색을 +15, 하이라이트를 -30으로 내려 주름과 레이스를 되살리고, 검정을 -55에서 -25로 올려 머리카락 결과 리본의 그림자가 보이게 하되 사진의 깊이는 지킵니다.',
  'The check flags edges at her ear, her mouth and her hand. Zoomed in beside the scan: the ear and mouth are just drawn crisper by the upscale, with no fringe, but the model left a pale blotch on the back of her hand that the print never had. I heal that one spot.':
    '확인이 귀와 입, 손의 가장자리를 짚습니다. 스캔과 나란히 확대해 보니 귀와 입은 업스케일이 더 또렷하게 그렸을 뿐 번짐이 없지만, 손등에는 원래 인화에 없던 흐린 얼룩을 모델이 남겼습니다. 그 한 곳을 복구합니다.',
  'Look: specks in the shadows': '확인: 어두워진 티',
  'With the contrast back, eight small dark specks stand out on the wall and at the left edge. A last pass of spot healing on its own layer takes them out.':
    '대비가 돌아오자 벽과 왼쪽 가장자리에 작은 검은 티 여덟 개가 도드라집니다. 별도 레이어에서 마지막으로 스팟 복구해 없앱니다.',
  'Final check: ready to print': '마지막 확인: 인쇄 준비 완료',
  'Checked it as an 8 × 10 inch print: 261 dpi, enough to print well, where the scan alone would have given 65. The edges it still names are the ear, mouth and hand looked at just now; the specks are gone, the contrast is back, and the sepia is still warm.':
    '8 × 10인치 인화로 확인했습니다. 261 dpi로 인화하기에 충분하며, 스캔 그대로였다면 65 dpi였을 것입니다. 아직 짚는 가장자리는 방금 확대해 본 귀, 입, 손이고, 티는 사라졌고 대비는 돌아왔으며 세피아는 여전히 따뜻합니다.',
  'Cathedral panorama': '성당 파노라마',
  "Three overlapping shots of the cathedral in Gatchina, because it didn't fit in one. Stitch them into a single picture of the whole cathedral, from the steps to the crosses on the domes.":
    '가치나의 성당이 한 장에 다 들어오지 않아서 겹치게 세 장을 찍었어요. 계단부터 돔 위의 십자가까지, 성당 전체가 한 장에 담기게 이어 주세요.',
  'The lower shot': '아래쪽 사진',
  'Opening the first shot: the entrance, the steps and the cars; the domes are cut off at the top.':
    '첫 번째 사진을 엽니다. 입구와 계단, 자동차가 보이고 돔은 위에서 잘려 있습니다.',
  'The middle shot': '가운데 사진',
  'The second: the facade and the three green domes, from a step further back.':
    '두 번째는 한 걸음 물러서서 찍은 정면과 세 개의 초록 돔입니다.',
  'The top shot': '위쪽 사진',
  'The third: the domes and their crosses against the clouds.':
    '세 번째는 구름을 배경으로 한 돔과 십자가입니다.',
  'Stitched into one': '한 장으로 잇기',
  'Stitching the three on the middle shot: the app finds the corners they share, lines them up and blends the seams so the light matches.':
    '가운데 사진을 기준으로 세 장을 잇습니다. 앱이 서로 겹치는 모서리를 찾아 맞추고, 빛이 맞도록 이음매를 섞습니다.',
  'Look: ragged edges': '확인: 들쭉날쭉한 가장자리',
  'Looked at it: the whole cathedral is there, crosses to cars, but the three shots leave empty notches at the edges. I crop to the biggest rectangle all of them fill.':
    '살펴보니 십자가부터 자동차까지 성당 전체가 담겼지만, 세 장이 가장자리에 빈 홈을 남겼습니다. 사진이 모두 채우는 가장 큰 사각형으로 자릅니다.',
  'Towers stand straight': '탑을 곧게 세우기',
  'Shot looking up, the towers lean in toward the top. Upright measures the vertical lines and straightens them, zooming just enough that no empty edge shows.':
    '올려다보며 찍어서 탑이 위로 갈수록 안쪽으로 기울었습니다. 업라이트가 세로선을 재서 곧게 펴고, 빈 가장자리가 보이지 않을 만큼만 확대합니다.',
  'Checked it: one 3870 × 4624 px picture of the whole cathedral, with no seams or empty edges, that prints at 280 dpi on A3.':
    '확인했습니다. 이음매도 빈 가장자리도 없는 성당 전체의 3870 × 4624 px 한 장이고, A3로 280 dpi에 인쇄됩니다.',

  // Samples recorded 2026-10-20 and 2026-10-21
  'A listing photo at dusk': '해 질 녘의 매물 사진',
  'Our listing photo was shot on a grey, gloomy afternoon. Turn it into the twilight hero shot buyers click on: a dusk sky, the lights on inside, the house glowing.':
    '매물 사진을 흐리고 우중충한 오후에 찍었어요. 사는 사람들이 눌러 보는 황혼의 대표 사진으로 바꿔 주세요. 해 질 녘 하늘, 안에 켜진 불, 빛나는 집으로요.',
  'Open the house': '집 사진 열기',
  'Opening your listing photo: a white brick house under a flat grey sky, the whole picture cold and blue-green.':
    '매물 사진을 엽니다. 밋밋한 회색 하늘 아래 흰 벽돌집이 있고, 사진 전체가 차갑고 청록빛입니다.',
  'Open the dusk sky': '저녁 하늘 열기',
  'Opening the evening sky you sent too: violet clouds over a warm band at the horizon. It goes in behind the house.':
    '보내 주신 저녁 하늘도 엽니다. 지평선의 따뜻한 띠 위로 보랏빛 구름이 있습니다. 집 뒤에 들어갑니다.',
  'Replace the sky': '하늘 바꾸기',
  'Sky Replacement puts your dusk sky in as layers to change by hand: one sky mask, the new sky, the house taking on its colour and light. Looking close, the bare trees on the right still hold the grey sky between their branches.':
    '하늘 바꾸기가 보내 주신 저녁 하늘을 손으로 고칠 수 있는 레이어로 넣습니다. 하늘 마스크 하나, 새 하늘, 그 색과 빛을 받는 집입니다. 가까이 보니 오른쪽의 앙상한 나무들은 아직 가지 사이에 회색 하늘을 품고 있습니다.',
  'Sky through the branches': '가지 사이로 하늘',
  'The sky model took each bare tree as one solid shape. On trees a retoucher masks by brightness: inside a box round the trees on the right and the tree line on the left, the mask adds what is lighter than the branches (the old sky measured about half bright, the twigs about a fifth). The edge round the house is tightened too, so the roof no longer glows.':
    '하늘 모델은 앙상한 나무를 하나의 덩어리로 봤습니다. 나무에서는 리터처가 밝기로 마스크를 땁니다. 오른쪽 나무들과 왼쪽 나무 줄을 두른 상자 안에서, 가지보다 밝은 곳을 마스크에 더합니다(예전 하늘은 절반쯤, 잔가지는 5분의 1쯤 밝기로 쟀습니다). 집 둘레의 가장자리도 좁혀 지붕이 더는 번져 빛나지 않습니다.',
  'Glow at the horizon': '지평선의 노을',
  "The sky photo's warm band lay below the house's horizon, hidden under the lawn. Moved down at its own shape, it now glows behind the trees on the right. The clouds overhead looked like a storm, so on the sky alone they are lighter, softer and bluer.":
    '하늘 사진의 따뜻한 띠는 집의 지평선보다 아래, 잔디 밑에 가려져 있었습니다. 원래 비율대로 내리니 이제 오른쪽 나무 뒤에서 빛납니다. 머리 위의 구름은 폭풍처럼 보여서, 하늘에만 더 밝고 부드럽고 푸르게 바꿉니다.',
  'Evening on the house': '집에 내린 저녁',
  'The house and garden still had afternoon light. On everything but the sky (the same sky mask, turned round) the light goes down a little and cooler, so the windows will be the brightest part.':
    '집과 정원에는 아직 오후의 빛이 있었습니다. 하늘을 뺀 모든 곳(같은 하늘 마스크를 뒤집어)에서 빛을 조금 낮추고 차갑게 해서, 창문이 가장 밝은 곳이 되게 합니다.',
  'Lights on inside': '실내에 불 켜기',
  'Nine windows lit from inside: on the glass only, crisp at the frames, brighter and warm, with a warm overlay that keeps the blinds, the wreath and the sashes. The garage stays dark, as it would at dusk.':
    '창문 아홉 개에 안에서 불을 켭니다. 유리에만, 창틀에서 또렷하게, 더 밝고 따뜻하게 하고, 따뜻한 오버레이로 블라인드와 리스, 창살이 그대로 보이게 합니다. 차고는 해 질 녘처럼 어둡게 둡니다.',
  'Lamps on, lawn out of the dark': '등을 켜고 잔디를 어둠에서',
  'The two lamps by the garage doors and the lantern on its post are lit: warm light round each, fading over the white wall. The lawn had gone almost black, so a gradient from the front gives back a little light and colour.':
    '차고 문 옆의 등 두 개와 기둥 위의 랜턴을 켭니다. 등마다 따뜻한 빛이 흰 벽 위로 번지며 사라집니다. 잔디는 거의 검게 가라앉아서, 앞에서부터 그라디언트로 빛과 색을 조금 되돌립니다.',
  'Check the listing': '매물 사진 확인',
  "Checked the whole picture. It points at two light edges by the bay window and a dormer: looked at close, that is the new window light against the blue wall, meant. A third in the branches on the right is soft twigs against the glow, with no grey rim of the old sky. The seam at the right edge is the sky's own glow fading out. No sky left between the trees.":
    '사진 전체를 확인했습니다. 돌출창과 지붕창 옆의 밝은 가장자리 두 곳을 가리키는데, 가까이 보니 파란 벽에 닿은 새 창문 빛이라 의도한 것입니다. 오른쪽 가지 사이의 세 번째는 노을을 배경으로 한 부드러운 잔가지이고, 예전 하늘의 회색 테두리는 없습니다. 오른쪽 끝의 이음매는 하늘 자신의 노을이 옅어지는 곳입니다. 나무 사이에 남은 하늘은 없습니다.',
  'Beauty retouch for a campaign': '캠페인 뷰티 리터치',
  "This is the hero shot for our skincare campaign. Retouch it to print-ad standard: clear, even skin that still looks like real skin, brighter eyes, and a warmer studio backdrop. Don't change her face.":
    '스킨케어 캠페인의 메인 컷이에요. 인쇄 광고 수준으로 리터치해 주세요. 피부는 맑고 고르되 진짜 피부처럼, 눈은 더 밝게, 스튜디오 배경은 더 따뜻하게요. 얼굴은 바꾸지 말아 주세요.',
  'Open the portrait': '인물 사진 열기',
  'Opening the portrait: soft window light, a grey-green backdrop, a few red spots and some blotchy redness on the cheeks and nose.':
    '인물 사진을 엽니다. 부드러운 창가 빛, 회녹색 배경에 붉은 뾰루지 몇 개와 볼과 코의 얼룩덜룩한 붉은기가 보입니다.',
  'Heal the spots': '잡티 복구',
  'Spot healing takes away the passing blemishes, a red spot by the nostril, one beside the nose, one on the chin and one on the neck, each filled with the skin texture right round it. Her freckles and the mole by her lip stay: they are her.':
    '스팟 복구로 잠깐 생긴 잡티를 없앱니다. 콧방울, 코 옆, 턱, 목의 붉은 뾰루지를 하나씩 바로 둘레의 피부 질감으로 채웁니다. 주근깨와 입술 옆의 점은 그 사람다움이라 그대로 둡니다.',
  'Even the skin': '피부 고르게',
  'The face model finds her skin, keeping out the eyes, brows and lips, and evens its tone by half: the blotchy redness on the cheeks and nose settles, while most of the fine texture, the pores and freckles, stays so it still reads as skin.':
    '얼굴 모델이 눈, 눈썹, 입술을 뺀 피부를 찾아 톤을 절반만큼 고르게 합니다. 볼과 코의 얼룩덜룩한 붉은기는 가라앉고, 모공과 주근깨 같은 고운 질감은 대부분 남아 여전히 피부로 보입니다.',
  'Brighter eyes': '더 밝은 눈',
  'The people model finds the coloured part of her eyes and the whites, each as a soft-edged live mask. The irises get a little more light and colour, the whites get brighter and lose their red, so the eyes catch the light without looking edited.':
    '사람 모델이 눈의 홍채와 흰자를 찾아 각각 가장자리가 부드러운 살아 있는 마스크로 만듭니다. 홍채는 빛과 색을 조금 더 받고, 흰자는 더 밝아지며 붉은기가 빠져, 손댄 티 없이 눈에 빛이 맺힙니다.',
  'A warm backdrop': '따뜻한 배경',
  "The grey-green backdrop turns a warm sand. It is recoloured, not painted over: in Color blend through the background model's mask, so the wall keeps its own light and grain and the colour stops cleanly at her hair and shoulders. A soft light behind her head lifts her off it, as a background light in the studio would.":
    '회녹색 배경을 따뜻한 모래색으로 바꿉니다. 덮어 칠하지 않고 색만 바꿉니다. 배경 모델의 마스크를 거친 색상(Color) 블렌드라 벽의 빛과 결은 그대로이고, 색은 머리카락과 어깨에서 깔끔하게 멈춥니다. 스튜디오의 배경 조명처럼 머리 뒤의 부드러운 빛이 인물을 배경에서 띄웁니다.',
  'Sculpt with light': '빛으로 입체감 살리기',
  "Dodge and burn, the way a retoucher shapes a face: soft strokes of light down the forehead, the bridge of the nose, the tops of the cheekbones and the chin, and soft shade under the cheekbones, so the face reads with more depth. Her features don't move.":
    '리터처가 얼굴을 다듬듯 닷지 및 번을 씁니다. 이마, 콧대, 광대 위, 턱에는 부드러운 빛을, 광대 아래에는 부드러운 그늘을 칠해 얼굴이 더 입체적으로 보입니다. 이목구비는 움직이지 않습니다.',
  'Finish the colour': '색 마무리',
  "Her hair had taken on the backdrop's green and the film's cast: through the people model's hair mask it turns back to a warm brown, flyaways included. Then a last, light grade on the whole picture, a little warmer and with a touch more contrast, so her skin looks healthy against the warm backdrop.":
    '머리카락이 배경의 초록과 필름의 색 기운을 머금고 있었습니다. 사람 모델의 머리카락 마스크로 잔머리까지 따뜻한 갈색으로 되돌립니다. 그다음 사진 전체에 가볍게 색을 보정해, 조금 더 따뜻하게, 대비는 살짝 더해 따뜻한 배경 앞에서 피부가 건강해 보입니다.',
  'Check the result': '결과 확인',
  "A last look: nothing clipped and the skin's highlights keep their detail. The check points at three small spots, both eyes and an earring, where colours jump at an edge. Looked at close up, they are her lashes over brighter whites and the earring's stones on warmer skin, with no rim of the old backdrop anywhere, so the file is ready for print.":
    '마지막으로 확인합니다. 잘린 곳이 없고 피부의 하이라이트도 디테일을 지킵니다. 검사가 양쪽 눈과 귀걸이, 가장자리에서 색이 튀는 작은 세 곳을 짚었습니다. 가까이 확대해 보니 더 밝아진 흰자 위의 속눈썹과 따뜻해진 피부 위의 귀걸이 보석이고, 예전 배경의 테두리는 어디에도 없어 인쇄할 준비가 되었습니다.',
  'A serum launch ad': '세럼 출시 광고',
  'Turn this plain shot of our serum bottle into the launch ad for the website: put our name on the blank label, give it warm late-afternoon window light, and add the headline. It has to be good enough to go live.':
    '세럼 병을 그냥 찍은 이 사진을 웹사이트용 출시 광고로 만들어 주세요. 빈 라벨에 우리 이름을 넣고, 늦은 오후의 따뜻한 창문 빛을 주고, 헤드라인을 더해 주세요. 바로 올릴 수 있을 만큼 좋아야 해요.',
  'Open the bottle': '병 사진 열기',
  'Opening your bottle: amber glass with a black dropper and a blank paper label, on a stone block against a flat beige wall.':
    '병 사진을 엽니다. 검은 스포이트와 빈 종이 라벨이 달린 호박색 유리병이, 밋밋한 베이지 벽 앞 돌 받침 위에 있습니다.',
  'Name on the label': '라벨에 이름 넣기',
  'The label is blank, so I set your name on it: ATELIER 07 in a fine serif, the product in small spaced capitals, the size at the foot, all centered in the paper.':
    '라벨이 비어 있어 이름을 넣습니다. ATELIER 07은 가는 세리프로, 제품명은 작게 띄운 대문자로, 용량은 맨 아래에 넣고, 모두 종이 가운데에 맞춥니다.',
  'A warmer, deeper room': '더 따뜻하고 깊은 공간',
  'Now the room around it: a little darker, warmer and with more contrast, only behind the bottle, found by the subject model, so the product keeps its own light and color.':
    '이제 둘레의 공간입니다. 피사체 모델이 찾은 병의 뒤쪽만 조금 더 어둡고 따뜻하게, 대비를 높여, 제품은 자기 빛과 색을 지키게 합니다.',
  'Window light': '창문 빛',
  'Sunlight through a window: a grid of warm panes and dark frames on a layer of its own, laid over the room in soft light so it warms the wall and the stone, and kept off the bottle by the same subject mask.':
    '창으로 드는 햇빛입니다. 따뜻한 유리창과 어두운 창살의 격자를 따로 한 레이어에 그려 소프트 라이트로 공간 위에 얹어, 벽과 돌은 따뜻하게 하고 같은 피사체 마스크로 병에는 닿지 않게 합니다.',
  'Light at an angle': '비스듬한 빛',
  "Straight on, the grid looks printed. I turn the whole light layer in perspective, as a smart object, so the panes fall long and slanted from a window up on the left, its corners well past the picture's so the light never ends inside the frame.":
    '정면 그대로라 격자가 인쇄한 것처럼 보입니다. 빛 레이어 전체를 고급 개체로 원근에 맞춰 돌려, 왼쪽 위 창에서 유리창 그림자가 길고 비스듬히 떨어지게 합니다. 모서리는 그림 밖으로 넉넉히 두어 빛이 화면 안에서 끝나지 않습니다.',
  'Soft shadows': '부드러운 그림자',
  'Real window shadows are never razor sharp, so I blur everything on the light layer a little.':
    '진짜 창문 그림자는 칼로 자른 듯 선명하지 않으므로, 빛 레이어의 모든 것을 조금 흐립니다.',
  'Falloff to the corners': '모서리로 줄어드는 빛',
  'A soft vignette lets the light fall off toward the corners, so the eye goes to the bottle first.':
    '부드러운 비네팅으로 빛이 모서리로 갈수록 줄어들게 해, 시선이 병으로 먼저 가게 합니다.',
  "The headline goes in the open wall on the left, in the label's serif so the ad and the bottle speak with one voice.":
    '헤드라인은 왼쪽의 빈 벽에 라벨과 같은 세리프로 넣어, 광고와 병이 한 목소리로 말하게 합니다.',
  'The product line': '제품 줄',
  "Under it, the product and size in small bold capitals, spaced wide like the label, lined up with the headline's left edge.":
    '그 아래에 제품명과 용량을 작고 굵은 대문자로 라벨처럼 넓게 띄워 넣고, 헤드라인의 왼쪽 가장자리에 맞춥니다.',
  'Look: the copy sits in a shadow': '확인: 글이 그림자 속에 있음',
  'Look: a rim round the dropper': '확인: 스포이트 둘레의 테두리',
  "Up close, the dropper's cap has a thin light rim: the subject model's edge runs a pixel or two outside the cap, so the room's darkening stops short and leaves a ring of the old, brighter wall. I make the darkening's mask a live one, everything but the subject, and refine its edge so it snaps to the cap's own edge in the photo.":
    '가까이 보면 스포이트 캡에 옅고 밝은 테두리가 있습니다. 피사체 모델의 경계가 캡보다 한두 픽셀 바깥을 지나서, 공간을 어둡게 한 것이 그 앞에서 멈추고 예전의 밝은 벽이 고리처럼 남았습니다. 어둡게 하는 마스크를 피사체를 뺀 전부인 살아 있는 마스크로 바꾸고, 가장자리를 다듬어 사진 속 캡의 경계에 맞춥니다.',
  "Checked the ad by numbers: the headline reads at only 2.1 to 1 and the product line at 2.4, because a window frame's shadow runs through the copy. Rather than paint light behind the words, I slide the whole light layer up and to the right, so the copy sits in one clear pane and the frame's shadow falls between it and the bottle.":
    '광고를 숫자로 확인했습니다. 창살 그림자가 글 위를 지나가서 헤드라인의 대비가 2.1:1, 제품 줄은 2.4:1밖에 되지 않습니다. 글 뒤에 빛을 칠하지 않고 빛 레이어 전체를 오른쪽 위로 옮겨, 글이 맑은 유리창 하나 안에 놓이고 창살 그림자는 글과 병 사이로 지나가게 합니다.',
  "Checked it again: no text past its box or low on contrast, no rim round the bottle, and the label's ink reads crisp on the paper. The wall and stone glow warm in the window's light, the bottle keeps its own clean light, and the ad is ready for the site.":
    '다시 확인했습니다. 상자를 넘치거나 대비가 낮은 글자도, 병 둘레의 테두리도 없고, 라벨의 잉크는 종이 위에서 선명하게 읽힙니다. 벽과 돌은 창빛에 따뜻하게 빛나고, 병은 자기의 깨끗한 빛을 지키며, 광고는 사이트에 올릴 준비가 되었습니다.',
  'The Eiffel Tower without the crowd': '사람 없는 에펠탑',
  'Our travel campaign needs this classic Eiffel Tower view, but people keep walking through the park. Clear them off the path so it reads as a quiet early morning, and keep the tower, the trees and the city behind exactly as they are.':
    '여행 캠페인에 이 에펠탑 명소 풍경이 필요한데, 공원에 사람들이 계속 지나가요. 길에서 사람들을 지워 조용한 이른 아침처럼 보이게 하고, 탑과 나무, 뒤의 도시는 그대로 남겨 주세요.',
  'Open the view': '풍경 열기',
  'Opening your photo: the tower behind a winter park, a gravel path across the lawn, and a handful of people walking along it.':
    '사진을 엽니다. 겨울 공원 너머의 탑, 잔디를 가로지르는 자갈길, 그 길을 걷는 사람 몇 명이 보입니다.',
  'Find the walkers on the left': '왼쪽의 사람들 찾기',
  'The object model finds the two women and the man on the left path from a box round each. I widen the selection a little so their shadows and soft edges go too.':
    '물체 모델이 왼쪽 길의 두 여자와 남자를 각자 둘레의 상자로 찾습니다. 그림자와 부드러운 가장자리까지 함께 지워지도록 선택을 조금 넓힙니다.',
  'Take them away': '사람 지우기',
  'Generative Fill on the selection, asked to remove the three and keep everything else: it draws what was behind them, the hedge, the gravel and the street beyond, in the light around it.':
    '선택한 곳에 생성형 채우기를 쓰고, 세 사람을 지우되 나머지는 그대로 두라고 합니다. 그들 뒤에 있던 산울타리, 자갈, 그 너머의 길을 둘레와 같은 빛으로 그립니다.',
  'Find the couple on the right': '오른쪽의 두 사람 찾기',
  'The same for the two walking on the right: a box round each, the selection widened a little.':
    '오른쪽을 걷는 두 사람도 같습니다. 사람마다 상자를 그리고 선택을 조금 넓힙니다.',
  'Take them away too': '이들도 지우기',
  'Generative Fill again, asked to remove the two: the hedge runs on, the gravel path is clear, and the white car they hid is whole again.':
    '다시 생성형 채우기로 두 사람을 지우라고 합니다. 산울타리가 이어지고 자갈길이 비었으며, 두 사람에게 가려졌던 흰 차도 온전히 돌아옵니다.',
  'Pick the cleaner one': '더 깨끗한 쪽 고르기',
  'Generative Fill made two variations. In the second the gravel meets the hedge more cleanly where the path turns, so I keep that one; the other stays in the layer.':
    '생성형 채우기가 두 가지를 만들었습니다. 두 번째는 길이 꺾이는 곳에서 자갈과 산울타리가 더 깔끔하게 만나므로 그것을 고릅니다. 다른 하나도 레이어에 남아 있습니다.',
  'Find the small ones': '작은 것들 찾기',
  'Two small ones are left: the pigeon on the path at the left and the one standing at the hedge on the right. The object model finds each from a box.':
    '작은 것이 둘 남았습니다. 왼쪽 길 위의 비둘기와 오른쪽 산울타리 옆에 선 사람입니다. 물체 모델이 각각을 상자로 찾습니다.',
  'Remove them': '지우기',
  'Small against plain gravel and hedge, so the remove model fills each from what is right round it.':
    '작고 둘레가 단순한 자갈과 산울타리라서, 지우기 모델이 각각을 바로 둘레의 것으로 채웁니다.',
  'Find the two at the edge': '끝의 두 사람 찾기',
  'Two more walk at the right edge, behind the trees. The object model finds them from a box.':
    '오른쪽 끝, 나무 뒤로 두 사람이 더 걷습니다. 물체 모델이 상자로 찾습니다.',
  'Take them away at the edge': '끝의 사람 지우기',
  'At the edge there is little round them to fill from, so Generative Fill again, asked to remove the two: the pavement and the wall behind the trees come back.':
    '끝이라 둘레에 채울 거리가 적으므로 다시 생성형 채우기로 두 사람을 지우라고 합니다. 나무 뒤의 보도와 벽이 돌아옵니다.',
  "Up close on the left: the hedge, the gravel and the street behind are whole again, the lamp post and the bare tree the three hid included. One thing is left: a green sleeve and hand, raised with a phone, floating over the street by the white van; it was someone's arm reaching past them.":
    '왼쪽을 가까이 봅니다. 세 사람이 가렸던 가로등과 앙상한 나무까지, 산울타리와 자갈, 뒤의 길이 온전합니다. 하나가 남았습니다. 흰 승합차 옆 길 위에 휴대폰을 든 초록 소매와 손이 떠 있습니다. 그들 너머로 뻗은 누군가의 팔이었습니다.',
  'Box the sleeve': '소매 상자 선택',
  'A small box round the sleeve and the hand.':
    '소매와 손 둘레에 작은 상자를 그립니다.',
  'Take the sleeve away': '소매 지우기',
  'Generative Fill on the box, asked to remove the sleeve: the white car and the street behind it close up.':
    '상자에 생성형 채우기를 쓰고 소매를 지우라고 합니다. 흰 차와 그 뒤의 길이 메워집니다.',
  'Look at the right': '오른쪽 보기',
  "Close up on the right of the path: the car, the hedge and the gravel run on, but two dark smudges are left low on the path, where the couple's feet cast their shadows.":
    '길의 오른쪽을 가까이 봅니다. 차, 산울타리, 자갈은 이어지지만, 길 아래쪽 두 사람의 발이 그림자를 드리웠던 곳에 짙은 얼룩 두 개가 남았습니다.',
  'Stamp the shadows out': '그림자 찍어 지우기',
  'Clone Stamp, three thin strokes along the smudges, copying the clean gravel a few pixels above them.':
    '복제 도장으로 얼룩을 따라 가는 획 세 번을 긋고, 몇 픽셀 위의 깨끗한 자갈을 옮겨 찍습니다.',
  'Stamp the left too': '왼쪽도 찍기',
  "The same on the left: a straight dark streak where the three walkers' shadows were, stamped over with the gravel just below it, and a dark speck by the tree at the right edge.":
    '왼쪽도 같습니다. 세 사람의 그림자가 있던 곧고 짙은 줄을 바로 아래의 자갈로 찍어 덮고, 오른쪽 끝 나무 옆의 짙은 점도 덮습니다.',
  'The whole park once more, with no one left on the path and nothing left where they were.':
    '공원 전체를 한 번 더 봅니다. 길에는 아무도 없고, 사람이 있던 자리에도 아무것도 남지 않았습니다.',
  'Clear the haze': '안개 걷기',
  'The tower sits in a grey winter haze that flattens it. Dehaze takes the haze of distance out and a little clarity gives the ironwork back its edges, without touching the colours of the lawn.':
    '탑이 회색 겨울 안개에 묻혀 밋밋합니다. 안개 제거로 먼 거리의 뿌연 기운을 걷고, 부분 대비를 조금 올려 철골의 윤곽을 되살립니다. 잔디의 색은 건드리지 않습니다.',
  'Early morning light': '이른 아침의 빛',
  'For an early morning, the light gets warmer: gold in the highlights on the tower, the clouds and the lawn, and a cool blue kept in the shadows, as under a low sun.':
    '이른 아침답게 빛을 따뜻하게 합니다. 탑과 구름, 잔디의 하이라이트에는 금빛을 넣고, 그림자에는 낮은 해 아래처럼 차가운 파랑을 남깁니다.',
  'Lead the eye': '시선 이끌기',
  'A soft vignette darkens the corners a little, so the eye runs up the empty path to the tower.':
    '부드러운 비네팅으로 모서리를 조금 어둡게 해, 시선이 빈 길을 따라 탑까지 올라가게 합니다.',
  'A last look in numbers. It flags a mild halo in three places, twice on the tower and once across the bridge; up close the ironwork has no bright rim against the sky, only the crisper edges the dehaze gave it, and the street where the man stood runs on clean, so I leave them. The tones keep their detail.':
    '마지막으로 숫자로 확인합니다. 탑에서 두 곳, 다리에서 한 곳, 모두 세 곳에 약한 헤일로를 짚었습니다. 확대해 보니 철골과 하늘 사이에 밝은 테두리는 없고 안개 제거로 가장자리가 또렷해졌을 뿐이며, 남자가 서 있던 길도 깨끗하게 이어지므로 그대로 둡니다. 톤도 세부를 지킵니다.',
  'A night alley, cleaned up': '깨끗해진 밤 골목',
  'This alley at night is our hero image for a travel campaign, but it came out dark and grainy. Rescue it: clean, bright enough to see the street, and the neon glowing like it did that night.':
    '밤의 이 골목은 여행 캠페인의 대표 이미지인데, 어둡고 노이즈가 많게 나왔어요. 살려 주세요. 깨끗하고, 거리가 보일 만큼 밝게, 네온은 그날 밤처럼 빛나게요.',
  'Open the night shot': '밤 사진 열기',
  'Opening your shot: a narrow alley lit only by neon, most of it lost in the dark, the shadows full of grain.':
    '사진을 엽니다. 네온만 비추는 좁은 골목으로, 대부분이 어둠에 묻혀 있고 그림자에는 입자가 가득합니다.',
  'Clean the grain': '입자 걷어 내기',
  'First the grain, before anything brightens it: the denoise model takes the noise and the blocky compression out of the dark at 60%, so the rolled shutters and brick keep their texture and the street still looks like a photo.':
    '밝게 하기 전에 먼저 입자부터 정리합니다. 노이즈 제거 모델이 어두운 곳의 노이즈와 압축 깍두기를 60%로 걷어 내어, 말린 셔터와 벽돌이 결을 지키고 거리가 여전히 사진처럼 보이게 합니다.',
  'Out of the dark': '어둠에서 꺼내기',
  'Now the dark can come up: shadows lifted so the shutters, walls and pavement appear, the blacks held deep and the bright signs held back, then the whole picture a little brighter. Still a night.':
    '이제 어둠을 끌어올립니다. 셔터와 벽, 길바닥이 드러나도록 섀도를 올리되 검정은 깊게, 밝은 간판은 눌러 두고, 사진 전체를 조금 밝게 합니다. 여전히 밤입니다.',
  'The street and the right side': '길과 오른쪽',
  'Looked again: the near pavement and the houses on the right were still sunk. A soft brush lifts their shadows by hand, only there, as a retoucher dodges.':
    '다시 보니 가까운 길바닥과 오른쪽 집들이 아직 가라앉아 있습니다. 부드러운 브러시로 그곳의 섀도만 손으로 올립니다. 리터처가 닷지하듯이요.',
  'Make the neon glow': '네온 빛내기',
  'The neon should glow as it did on the night. A copy of the picture keeps only its brightest lights, blurred wide, and is screened back over the street: the signs bloom and spill colour onto the walls.':
    '네온은 그날 밤처럼 빛나야 합니다. 사진의 복사본에서 가장 밝은 빛만 남겨 넓게 흐리고, 거리 위에 스크린으로 다시 얹습니다. 간판이 번지며 벽에 색을 흘립니다.',
  'Night colour': '밤의 색',
  "A colour grade for a night that still reads as night: shadows a little deeper and blue-teal, the highlights pushed toward the neon's magenta, so the green and pink lights pull apart instead of muddying.":
    '여전히 밤으로 보이는 컬러 그레이딩입니다. 섀도는 조금 더 깊은 청록으로, 하이라이트는 네온의 마젠타 쪽으로 밀어, 초록과 분홍 빛이 탁하게 섞이지 않고 서로 갈라지게 합니다.',
  'Checked by its numbers: nothing is burnt to white and half the picture is still night-dark, as it should be. It flags rims along edges across much of the picture, most on the rolled shutter at the left and the balconies at the top right.':
    '숫자로 확인했습니다. 하얗게 날아간 곳이 없고 사진의 절반은 밤답게 어둡습니다. 다만 사진 곳곳의 가장자리를 따라 테두리가 있다고 짚는데, 왼쪽의 말린 셔터와 오른쪽 위 발코니에 가장 많습니다.',
  'Look closer': '가까이 보기',
  "Zoomed in on the shutter and the balconies beside the photo as it came: what it counts are the shutter's own ridges, the wires and the sign's letters, brighter now. No new rim or fringe runs along any edge, so nothing to fix.":
    '셔터와 발코니를 원래 사진과 나란히 확대해 봤습니다. 짚은 것은 셔터의 주름, 전선, 간판 글자가 밝아진 것입니다. 어느 가장자리에도 새 테두리나 번짐이 없으니 고칠 것이 없습니다.',
  'A film still from a road trip': '로드 트립의 영화 스틸',
  'Make this road trip snapshot look like a still from a film: wide cinema frame, a real film grade, grain, and an English subtitle line from the scene.':
    '이 로드 트립 스냅 사진을 영화의 한 장면처럼 만들어 주세요. 넓은 시네마 화면, 진짜 영화 같은 색 보정, 그레인, 그리고 그 장면의 영어 자막 한 줄도요.',
  'Open the snapshot': '스냅 사진 열기',
  'Opening your snapshot: a dusty track across badlands, a car small in the middle, a big pale sky over flat mesas.':
    '스냅 사진을 엽니다. 황무지를 가로지르는 먼지 낀 길, 가운데에 작게 보이는 차, 평평한 메사 위로 넓고 옅은 하늘입니다.',
  'A 16:9 frame': '16:9 화면',
  'First a 16:9 frame, the shape of a screen: the empty top of the sky goes and the scrub below the track stays, so the car rides in the lower third with ground under it.':
    '먼저 화면 모양인 16:9 틀을 잡습니다. 하늘의 빈 윗부분은 덜어 내고 길 아래 덤불은 남겨, 차가 아래쪽 3분의 1에서 땅을 딛고 달리게 합니다.',
  'Cinema bars': '시네마 띠',
  'Two black bars on one layer matte the frame down to 2.39:1, the widescreen of a feature film; the picture under them stays whole, so the bars can move later.':
    '한 레이어에 검은 띠 두 개를 두어 화면을 장편 영화의 와이드스크린인 2.39:1로 가립니다. 그 아래 사진은 온전히 남으므로 나중에 띠를 옮길 수 있습니다.',
  'Film grade': '영화 색 보정',
  'Under the bars, a film grade: the bright sky pulled down and cooled so the clouds get weight, deeper blacks, warm sand in the midtones and highlights against teal shadows, and a little colour taken out, as on film stock.':
    '띠 아래에 영화 색 보정을 겁니다. 밝은 하늘을 낮추고 차갑게 해 구름에 무게를 주고, 검정은 더 깊게, 중간 톤과 하이라이트에는 따뜻한 모래색을, 섀도에는 청록을 두고, 필름처럼 색을 조금 뺍니다.',
  'Sun and grain': '해와 그레인',
  'A low sun high in the corner flares across the lens: a soft halo and the long horizontal streak of a cinema lens. Fine grain goes over the whole picture, as on 35 mm film. Both stay under the bars.':
    '구석 높이 걸린 낮은 해가 렌즈에 플레어를 일으킵니다. 부드러운 빛무리와 시네마 렌즈 특유의 긴 가로 줄입니다. 사진 전체에는 35 mm 필름처럼 고운 그레인을 덮습니다. 둘 다 띠 아래에 있습니다.',
  'A low sun': '낮게 뜬 해',
  'The subtitle': '자막',
  'The subtitle goes in the lower bar, as a cinema print shows it: one short line in plain white, set small and centred so it reads at a glance without covering the picture.':
    '자막은 극장 상영본처럼 아래 띠에 들어갑니다. 짧은 한 줄을 평범한 흰색으로 작게 가운데에 두어, 사진을 가리지 않고 한눈에 읽히게 합니다.',
  'Check the frame': '화면 확인',
  'Checked by its numbers: the subtitle sits inside the bar and reads clearly on the black, and nothing is burnt to white. It flags rims along edges across the ground.':
    '숫자로 확인했습니다. 자막은 띠 안에 있고 검정 위에서 또렷이 읽히며, 하얗게 날아간 곳도 없습니다. 다만 땅 전체의 가장자리를 따라 테두리가 있다고 짚습니다.',
  'Zoomed in on the car and the scrub beside the snapshot as it came: the grade has made the brush darker and the sand warmer, as a film grade does, but no rim or fringe runs along any edge. Nothing to fix.':
    '차와 덤불을 원래 사진과 나란히 확대해 봤습니다. 필름 그레이딩답게 덤불은 더 어둡고 모래는 더 따뜻해졌지만, 어느 가장자리에도 테두리나 번짐이 없습니다. 고칠 것이 없습니다.',
  "A noodle shop's identity": '국숫집 브랜드 아이덴티티',
  "We're opening a hand-pulled noodle shop in Seoul called Kettle & Knot. Make us a logo and a brand sheet: the mark, the name, a round badge for stamps and stickers, an app icon and our colors. The sign maker needs a vector file and the app needs its icons.":
    '서울에 Kettle & Knot라는 수타 국숫집을 열어요. 로고와 브랜드 시트를 만들어 주세요. 마크, 이름, 도장과 스티커에 쓸 둥근 배지, 앱 아이콘, 그리고 우리 색까지요. 간판 업체에는 벡터 파일이, 앱에는 아이콘이 필요해요.',
  'A sheet for the brand': '브랜드 시트',
  "A 1600 × 1000 sheet in a warm rice-paper color, the ground the brand will mostly sit on: bags, menus, the shop's walls.":
    '따뜻한 한지 색의 1600 × 1000 시트입니다. 봉투, 메뉴, 가게 벽처럼 브랜드가 주로 놓일 바탕입니다.',
  'Draw the bowl': '그릇 그리기',
  "The mark starts with the bowl: a circle cut to its lower half with Pathfinder's Intersect, and a rounded rim across its top, in a deep chili red.":
    '마크는 그릇에서 시작합니다. 원을 패스파인더의 교차 영역으로 아래쪽 반만 남기고, 위에 둥근 테두리를 얹어 짙은 고추 빨강으로 칠합니다.',
  'Tie the knot': '매듭 묶기',
  "The knot is a noodle lifted out of the bowl and tied in a loop, drawn with the pen as one curve with round ends: the shop's name in a single line.":
    '매듭은 그릇에서 건져 올려 고리로 묶은 면 한 가닥입니다. 펜으로 끝이 둥근 곡선 하나로 그려, 가게 이름을 한 획에 담습니다.',
  "Outline Stroke turns the noodle's line into a filled shape so Unite can join it to the bowl and rim as one path. A thin band knocked out of the bowl with Subtract gives it the broth line. One clean shape scales from a stamp to a sign.":
    '윤곽선을 도형으로 바꿔 면의 선을 채운 도형으로 만들고, 모양 합치기로 그릇·테두리와 한 패스로 잇습니다. 앞 모양 빼기로 그릇에서 가는 띠를 덜어 내 국물 선을 냅니다. 깔끔한 도형 하나라 도장부터 간판까지 그대로 키울 수 있습니다.',
  'Under the mark, KETTLE & KNOT in Oswald, tall and condensed like a noodle-bar sign, in an ink black, and a wide-spaced line in the red: HAND-PULLED NOODLES · SEOUL.':
    '마크 아래에는 국숫집 간판처럼 길고 좁은 Oswald로 KETTLE & KNOT을 먹색으로, 그 아래 빨강으로 자간을 넓힌 한 줄 HAND-PULLED NOODLES · SEOUL을 넣습니다.',
  'Round badge': '둥근 배지',
  "For stamps and stickers: a red disc with the mark in cream, and the shop's line set round it on a circle with Type on a Path, HAND-PULLED NOODLES across the top.":
    '도장과 스티커용으로 빨간 원 위에 크림색 마크를 두고, 패스 위 텍스트로 가게 문구를 원을 따라 둘러 위쪽에 HAND-PULLED NOODLES를 넣습니다.',
  'App icon': '앱 아이콘',
  'The app icon: the mark in cream on a rounded red tile, 256 px on the sheet so its exports land on the standard icon sizes.':
    '앱 아이콘은 둥근 빨간 타일 위의 크림색 마크입니다. 시트에 256 px로 두어, 내보내면 표준 아이콘 크기에 딱 맞습니다.',
  'Brand colors': '브랜드 색',
  'The four colors become global swatches, Kettle Red, Broth Ink, Kraft and Rice Paper, linked to every layer that uses them, so changing one later changes the whole sheet. Chips with their names and hex values for the printer.':
    '네 가지 색 Kettle Red, Broth Ink, Kraft, Rice Paper를 전역 견본으로 만들어 그 색을 쓰는 모든 레이어에 연결합니다. 나중에 하나를 바꾸면 시트 전체가 바뀝니다. 인쇄소를 위해 이름과 hex 값을 적은 색 칩도 둡니다.',
  'Check it': '확인',
  "Checked by its numbers: nothing crowds an edge or covers anything else, every line of type reads on what it sits on, the badge's ring included, and only the brand's colors are used.":
    '숫자로 확인했습니다. 가장자리에 붙거나 다른 것을 가리는 것이 없고, 배지의 고리를 포함해 모든 글이 바탕 위에서 잘 읽히며, 브랜드 색만 썼습니다.',
  'Vector file for the sign': '간판용 벡터 파일',
  'The sign maker gets an SVG with no pixels in it: the mark, the badge and the type are all vector paths, so the logo cuts or prints sharp at any size.':
    '간판 업체에는 픽셀이 하나도 없는 SVG를 줍니다. 마크, 배지, 글자가 모두 벡터 패스라 어떤 크기로 자르거나 인쇄해도 로고가 선명합니다.',
  'Icon sizes': '아이콘 크기',
  'The app icon becomes an asset of its own, drawn alone on clear, set to export at 128, 256, 512 and 1024 px, each drawn again at its size so the edges stay crisp.':
    '앱 아이콘을 따로 에셋으로 만들어 투명한 바탕에 혼자 그리고, 128, 256, 512, 1024 px로 내보내게 합니다. 크기마다 다시 그려 가장자리가 또렷합니다.',
  'Export the icons': '아이콘 내보내기',
  'One export gives the four icon files, each exactly its size, ready for the app stores and the website.':
    '한 번 내보내면 저마다 크기가 정확한 아이콘 파일 네 개가 나옵니다. 앱 스토어와 웹사이트에 바로 쓸 수 있습니다.',
  'A fashion magazine cover': '패션 잡지 표지',
  'Turn this studio shot into the autumn cover of our fashion magazine, LUSTRE: the masthead behind her head like the big titles do it, a few cover lines, ready for print.':
    '이 스튜디오 사진을 우리 패션 잡지 LUSTRE의 가을호 표지로 만들어 주세요. 큰 잡지들처럼 제호는 머리 뒤로, 표지 문구 몇 줄, 그리고 인쇄할 수 있게요.',
  'Open the shot': '사진 열기',
  'Opening the studio shot: she sits on a white seamless in a brown tee and black trousers, plenty of white space above and to her left.':
    '스튜디오 사진을 엽니다. 갈색 티셔츠와 검정 바지 차림으로 흰 배경지 위에 앉아 있고, 위와 왼쪽에 흰 여백이 넉넉합니다.',
  'Cover format': '표지 비율',
  "Cropped to the cover's 3:4, tighter on her, so she fills the page and her head comes up into the space where the masthead goes.":
    '표지 비율 3:4로 인물에 더 가깝게 잘라, 인물이 지면을 채우고 머리가 제호 자리까지 올라오게 합니다.',
  'The cold white seamless takes a warm stone colour that matches her tee. It multiplies over the background only, so the floor shadows under her stay.':
    '차가운 흰 배경지에 티셔츠와 어울리는 따뜻한 돌색을 입힙니다. 배경에만 곱하기로 얹어 발밑의 바닥 그림자는 그대로 남습니다.',
  'Masthead behind her': '인물 뒤의 제호',
  'LUSTRE goes across the top in Playfair Display Black, as big as the page allows and low enough to meet her hair. Its layer is masked to everything but her, from the subject model, so her head comes in front of the letters, as on the big fashion covers.':
    'LUSTRE를 Playfair Display Black으로 위쪽에 가로질러, 지면이 허락하는 만큼 크게, 머리카락에 닿을 만큼 낮게 넣습니다. 피사체 모델로 인물만 빼고 레이어를 마스크해, 큰 패션 표지처럼 머리가 글자 앞으로 나옵니다.',
  'Cover lines': '표지 문구',
  "The cover lines go in the open stone space to her left, where nothing of her is covered: the lead story big in Montserrat Black, a line of Lora under it, a second story in her tee's brown, and the issue and season small at the foot.":
    '표지 문구는 인물을 가리지 않는 왼쪽의 빈 돌색 공간에 둡니다. 메인 기사는 Montserrat Black으로 크게, 그 아래 Lora 한 줄, 두 번째 기사는 티셔츠의 갈색으로, 호수와 계절은 아래에 작게 넣습니다.',
  'Print grade': '인쇄용 색 보정',
  'A light grade on the photograph alone, under the type: a little more contrast and warmth so the tee and the gold chain read richly in print, while the black of the masthead stays pure.':
    '글자 아래의 사진에만 가볍게 색을 보정합니다. 대비와 온기를 조금 더해 티셔츠와 금 체인이 인쇄에서 풍성하게 보이고, 제호의 검정은 순수하게 남습니다.',
  'Ready for print': '인쇄 준비',
  'At 8 × 10 inches the photo would print at only 282 dpi. The upscale model draws it twice as large with real detail in the hair, knit and chain, and the type is drawn again at the new size, sharp as type should be.':
    '8 × 10인치로는 사진이 282 dpi밖에 되지 않습니다. 업스케일 모델이 머리카락, 니트, 체인의 디테일을 실제로 그리며 두 배로 키우고, 글자는 새 크기로 다시 그려 글자답게 선명합니다.',
  'Look: a pale rim round her hair': '확인: 머리카락 둘레의 옅은 테두리',
  "Close up, a pale rim shows round her hair against the black letters and the stone: the white seamless still caught in the hair's soft edge. Both masks become live areas of 'not her' pulled a little into the hair, so the letters and the backdrop colour reach right under its edge.":
    "가까이 보니 검은 글자와 돌색 배경 앞에서 머리카락 둘레에 옅은 테두리가 보입니다. 머리카락의 부드러운 가장자리에 흰 배경지가 아직 남아 있습니다. 두 마스크를 머리카락 쪽으로 조금 당긴 '인물이 아닌 곳'의 살아 있는 영역으로 바꿔, 글자와 배경색이 그 가장자리 바로 아래까지 닿게 합니다.",
  'Check the cover': '표지 확인',
  'A last look in numbers: every line sits inside the page and reads clearly against the backdrop, and at 8 × 10 inches the cover now prints at over 500 dpi.':
    '마지막으로 숫자로 확인했습니다. 모든 줄이 지면 안에 있고 배경 위에서 또렷이 읽히며, 이제 표지가 8 × 10인치에서 500 dpi 넘게 인쇄됩니다.',
  'An album cover': '앨범 커버',
  'Our band SALT STATIC needs the cover for the new record, Low Tide Hymns. Use this portrait, make it graphic: two-tone, a printed texture, bold type, square for the streaming services and the vinyl.':
    '저희 밴드 SALT STATIC의 새 음반 Low Tide Hymns의 커버가 필요해요. 이 인물 사진으로 그래픽하게 만들어 주세요. 두 가지 색, 인쇄한 질감, 굵은 글자, 스트리밍 서비스와 바이닐에 맞는 정사각형으로요.',
  'Opening the portrait: a man in profile, white roll-neck, against a plain white wall.':
    '인물 사진을 엽니다. 흰 터틀넥을 입은 남자의 옆모습이 무지 흰 벽 앞에 있습니다.',
  'Cropped square for the streaming services and the sleeve, with room above his head and his shoulders running off the bottom edge.':
    '스트리밍 서비스와 슬리브에 맞게 정사각형으로 자릅니다. 머리 위에 여유를 두고, 어깨는 아래 가장자리 밖으로 이어지게 합니다.',
  'Two-tone': '투톤',
  "A gradient map turns the photo into the record's colours: deep navy in the shadows, a hot coral through the middle and pale peach in the light.":
    '그라데이션 맵으로 사진을 음반의 색으로 바꿉니다. 섀도는 깊은 남색, 중간은 강렬한 코럴, 밝은 곳은 옅은 피치입니다.',
  'A printed backdrop': '인쇄한 듯한 배경',
  'The white wall becomes solid coral with a fine halftone of darker dots on its own layer, masked to the background so he stays clean, like a screen-printed sleeve.':
    '흰 벽은 단색 코럴이 되고, 따로 둔 레이어에 더 짙은 망점의 고운 하프톤을 배경으로 마스크해 얹어 인물은 깨끗하게 둡니다. 실크스크린으로 찍은 슬리브처럼 보입니다.',
  "A big mustard sun goes behind his head on the background's mask, so his profile cuts across it.":
    '배경의 마스크 위로 머리 뒤에 커다란 머스터드색 해를 넣어, 옆얼굴이 그 해를 가로지르게 합니다.',
  'Bold type': '굵은 글자',
  "The band's name goes over the top of the sun in Anton, a tall condensed face, bent into an arc that follows the circle, in the navy of his hair; the record's title sits small and widely spaced in the corner.":
    '밴드 이름은 키가 큰 좁은 서체 Anton으로 해 위쪽에 얹고, 원을 따라 호로 휘어 머리카락의 남색으로 칠합니다. 음반 제목은 구석에 작고 넓게 띄워 둡니다.',
  'Print grain': '인쇄 입자',
  'Fine grain over everything, so the flat colours feel printed on a sleeve rather than drawn on a screen.':
    '전체에 고운 입자를 얹어, 평평한 색이 화면에 그린 것이 아니라 슬리브에 인쇄한 것처럼 느껴지게 합니다.',
  'Checking it in numbers before it goes out.':
    '내보내기 전에 숫자로 확인합니다.',
  'Look: two lines to move': '확인: 옮길 줄 두 개',
  "The check found the band's name 2.5% from the top edge, too close for a sleeve's trim, so it comes down a little; and the small title at 2.9:1 against the dots, so it turns cream, a touch larger, into the clear corner on the right. The name crossing the sun is meant.":
    '확인해 보니 밴드 이름이 위 가장자리에서 2.5%로 슬리브 재단선에 너무 가까워서 조금 내립니다. 작은 제목은 망점 위에서 2.9:1이라 크림색으로 바꾸고 조금 키워 오른쪽의 빈 구석으로 옮깁니다. 이름이 해를 가로지르는 것은 의도입니다.',
  'Big enough for the stores': '스토어에 맞는 크기',
  'Distributors ask for at least 3000 × 3000 px; the photo is 2400. The upscale model draws it twice as large with real detail, and the type and dots are drawn again at the new size.':
    '유통사는 최소 3000 × 3000 px을 요구하는데 사진은 2400입니다. 업스케일 모델이 실제 디테일을 그리며 2배로 키우고, 글자와 망점은 새 크기로 다시 그립니다.',
  'Checked again: the name clears the edge, the title reads in its corner, and at 4800 px the cover prints at 400 dpi on a 12-inch sleeve. The only thing left is the name over the sun, which is the design.':
    '다시 확인했습니다. 이름은 가장자리에서 떨어졌고, 제목은 구석에서 읽히며, 4800 px이라 12인치 슬리브에 400 dpi로 인쇄됩니다. 남은 것은 해 위의 이름뿐인데, 그것이 디자인입니다.',
  'A home magazine spread': '인테리어 잡지 펼침면',
  "We're Quiet Rooms, a small home magazine. Lay out a two-page A4 spread for this flat in Lisbon: the photo on the left page, the story on the right, colors taken from the room. It goes to print, so a PDF.":
    '저희는 작은 인테리어 잡지 Quiet Rooms예요. 리스본의 이 집으로 A4 두 쪽 펼침면을 짜 주세요. 왼쪽 쪽에는 사진, 오른쪽에는 기사를 넣고, 색은 방에서 가져와 주세요. 인쇄할 거라 PDF로 주세요.',
  'The spread': '펼침면',
  "Two A4 pages side by side at 200 ppi, named 48 and 49, on a warm paper color. The room's photo fills page 48 to the edges.":
    'A4 두 쪽을 200 ppi로 나란히 놓고 48, 49로 이름 붙인 뒤 따뜻한 종이색을 깝니다. 방 사진은 48쪽을 끝까지 채웁니다.',
  'Colors from the room': '방에서 가져온 색',
  "The eyedropper on the photo itself: the shelf's oak, the walnut of the throw's shadow, the olive of the pots, the sand of the wall, kept as four global swatches in a 'Room' group.":
    "사진 위에서 바로 스포이트로 색을 뽑습니다. 선반의 오크, 담요 그늘의 월넛, 화분의 올리브, 벽의 모래색을 'Room' 그룹의 전역 견본 넷으로 둡니다.",
  "A spaced olive kicker, 'Room to breathe' in DM Serif Display, an italic standfirst in Lora, an oak rule, and folios with the photo credit on both pages.":
    "넓게 띄운 올리브색 머리글, DM Serif Display로 쓴 'Room to breathe', Lora 기울임꼴의 리드문, 오크색 괘선, 그리고 두 쪽 모두에 사진 출처를 단 쪽 번호를 넣습니다.",
  'The story': '기사',
  'The story set in Lora, 9.7 pt on 14.5, in a first column threaded into a second, as Illustrator threads text: it runs on wherever the first one ends.':
    '기사는 Lora 9.7 pt, 행간 14.5로 첫 단에 짜고, 일러스트레이터의 텍스트 연결처럼 둘째 단으로 이어, 첫 단이 끝나는 곳부터 계속 흐르게 합니다.',
  'Paragraph styles': '단락 스타일',
  "Named styles, as Photoshop's: 'Body' with space after each paragraph, 'Crosshead' in olive Montserrat capitals with room above, and a 'Lead-in' character style on the opening words.":
    "포토샵처럼 이름 있는 스타일을 둡니다. 단락마다 뒤에 공백을 둔 'Body', 위에 여백을 둔 올리브색 Montserrat 대문자의 'Crosshead', 그리고 첫 낱말에 'Lead-in' 문자 스타일을 씁니다.",
  'Pull quote': '인용구',
  "Her line, in olive DM Serif, set into the second column with Text Wrap: the story's lines step around it.":
    '그녀의 한 줄을 올리브색 DM Serif로 둘째 단에 넣고 텍스트 감싸기를 겁니다. 기사의 줄이 그 둘레를 비켜 갑니다.',
  'Look again': '다시 보기',
  "Looking at the page: 'A corner for reading' was stranded at the foot of the first column, its paragraph in the next. The column made a line shorter carries the heading over; the quote's box fitted to its two lines.":
    "쪽을 살펴보니 'A corner for reading'이 첫 단 맨 아래에 홀로 남고, 그 단락은 다음 단에 있습니다. 단을 한 줄 짧게 해 제목을 넘기고, 인용구의 상자는 두 줄에 맞춥니다.",
  'Checked by its numbers: nothing past its frame, nothing over the type, every line readable on its paper.':
    '숫자로 확인했습니다. 틀을 넘는 것도, 글자를 가리는 것도 없고, 모든 줄이 종이 위에서 잘 읽힙니다.',
  'Print PDF': '인쇄용 PDF',
  'Exported as a PDF of two A4 pages, 210 × 297 mm, one per artboard: the type as vector outlines, the photo at full resolution.':
    'A4 두 쪽(210 × 297 mm)의 PDF로, 아트보드마다 한 쪽씩 내보냈습니다. 글자는 벡터 윤곽으로, 사진은 원래 해상도로 들어갑니다.',
  'A 3D esports logo': '3D e스포츠 로고',
  'Our esports team VOLT needs a logo: a shield with a lightning bolt and the name, then a 3D version with a glow for the stream overlay. Give me the overlay as a PNG with a clear background.':
    '저희 e스포츠 팀 VOLT의 로고가 필요해요. 번개가 들어간 방패와 팀 이름, 그리고 방송 오버레이에 쓸 빛나는 3D 버전까지요. 오버레이는 배경이 투명한 PNG로 주세요.',
  'A clear canvas': '투명한 캔버스',
  'A 2160 px square with a clear background, so the overlay file can sit over any stream.':
    '배경이 투명한 2160 px 정사각형을 만듭니다. 오버레이 파일을 어떤 방송 화면 위에도 올릴 수 있습니다.',
  'The flat logo': '평면 로고',
  'First the flat logo: a heater shield drawn with the pen in electric blue with a silver rim (the shield grown evenly all round, under it), a yellow bolt with a dark edge across it, and VOLT in Anton italic on a slanted banner at its foot. A navy backdrop behind, only to judge it on.':
    '먼저 평면 로고입니다. 펜으로 일렉트릭 블루의 방패를 그리고 은색 테두리(방패를 고르게 키워 그 아래에 둔 것)를 두릅니다. 어두운 외곽선의 노란 번개가 방패를 가로지르고, 아래의 기울어진 띠에 Anton 기울임꼴로 VOLT를 씁니다. 뒤의 남색 배경은 로고를 가늠하려고만 둡니다.',
  'Into 3D': '3D로',
  '3D and Materials: the silver rim extruded with a rounded bevel, the blue shield and the bolt mapped onto its front with Map Art, so both stay their own editable shapes. The banner is extruded with a classic bevel and VOLT mapped onto it, italic kept, at the same turn and light, so they read as one object.':
    '3D 및 재질: 은색 테두리를 둥근 경사로 돌출시키고, 파란 방패와 번개는 아트 매핑으로 앞면에 입혀 둘 다 따로 고칠 수 있는 도형으로 남깁니다. 띠는 클래식 경사로 돌출시키고 VOLT를 기울임꼴 그대로 입혀, 같은 회전과 빛으로 하나의 물체처럼 보이게 합니다.',
  'The badge and the name go into one layer, Logo, and it gets an electric-blue outer glow: pale blue at the edge, deeper blue, then clear. At normal blend, so in the overlay file it stays a light of its own over the stream.':
    '방패와 이름을 Logo라는 한 레이어에 넣고 일렉트릭 블루의 외부 광선을 줍니다. 가장자리는 옅은 파랑, 그다음 짙은 파랑, 그리고 투명으로 사라집니다. 표준 블렌드라 오버레이 파일에서도 방송 화면 위에 자기만의 빛으로 남습니다.',
  "Checked by its numbers: nothing is cut off at the edges. The one overlap it names is the banner over the shield's foot, which is the design: the name crosses the tip as a badge's ribbon does. The logo sits in the middle of the square with room for the glow.":
    '숫자로 확인했습니다. 가장자리에서 잘린 것은 없습니다. 짚은 겹침 하나는 방패 끝 위의 띠인데, 배지의 리본처럼 이름이 끝을 가로지르는 디자인입니다. 로고는 빛이 퍼질 자리를 두고 정사각형 가운데에 있습니다.',
  'Backdrop off': '배경 끄기',
  'The navy backdrop was only there to judge the logo on; it is hidden, so what is left is the logo and its glow on clear.':
    '남색 배경은 로고를 가늠하려고 둔 것이라 숨깁니다. 이제 투명한 바탕 위에 로고와 그 빛만 남습니다.',
  'Overlay file': '오버레이 파일',
  "Saved as a PNG with a clear background, 2160 px square: the 3D faces, the bevels and the glow's soft edge kept, ready to drop over the stream.":
    '배경이 투명한 2160 px 정사각형 PNG로 저장했습니다. 3D 면과 경사, 빛의 부드러운 가장자리가 그대로 남아 방송 화면 위에 바로 올릴 수 있습니다.',
  'The brand on a takeout box': '포장 상자 위의 브랜드',
  'Our noodle bar Kettle & Knot is launching takeaway. Put the brand on this plain kraft box so it looks printed, front and side, for the menu site and to show the printer.':
    '저희 국수 가게 Kettle & Knot이 포장 판매를 시작해요. 이 무지 크라프트 상자의 앞면과 옆면에 브랜드를 인쇄한 것처럼 넣어 주세요. 메뉴 사이트에 쓰고 인쇄소에도 보여 줄 거예요.',
  'Open the box': '상자 사진 열기',
  'Opening your photo: a plain kraft takeout box with a wire handle, shot on a pale grey table, the front face turned to us and one side in shade.':
    '사진을 엽니다. 철사 손잡이가 달린 무지 크라프트 포장 상자가 옅은 회색 테이블 위에 있고, 앞면은 이쪽을 향하며 옆면 하나는 그늘져 있습니다.',
  'The front label': '앞면 라벨',
  "The label is laid out flat on one spot of the picture, the shape of the front face: a red seal with K&K, the name in Oswald, the line and the year small under it. Then that spot, the layer's own area as in a smart object, is pinned to the face's four corners in perspective, and the layer multiplies onto the kraft so the board's fibres and shading show through the ink.":
    '라벨은 그림의 한 곳에 앞면 모양대로 평평하게 짭니다. K&K가 든 빨간 인장, Oswald로 쓴 이름, 그 아래 작게 한 줄과 연도입니다. 그다음 고급 개체처럼 그 레이어만의 영역인 그곳을 앞면의 네 모서리에 원근으로 고정하고, 레이어를 크라프트 위에 곱하기로 얹어 판지의 섬유와 음영이 잉크 사이로 비치게 합니다.',
  'The side': '옆면',
  "The side face gets one line running up it, HOT · FRESH · HAND-PULLED, laid out the same way and pinned to that face's corners, which lean much harder away from us.":
    '옆면에는 면을 따라 올라가는 한 줄, HOT · FRESH · HAND-PULLED를 같은 방식으로 짜서 그 면의 모서리에 고정합니다. 이 면은 훨씬 크게 기울며 멀어집니다.',
  'Warm it': '따뜻하게',
  'The table and wall lean cold blue next to the kraft, so I warm the whole picture a little and lift the contrast so the box reads as the warm thing in a calm room.':
    '크라프트 옆에서 테이블과 벽이 차가운 파란빛을 띠므로, 사진 전체를 조금 따뜻하게 하고 대비를 올려 차분한 공간 속에서 상자가 따뜻하게 돋보이게 합니다.',
  'Crop for the menu': '메뉴용 자르기',
  "Then a 4:5 crop round the box for the menu site's product tiles. The labels stay on the box's faces: the crop changes the frame, not where they sit.":
    '그다음 메뉴 사이트의 상품 타일에 맞게 상자 둘레를 4:5로 자릅니다. 라벨은 상자 면에 그대로 붙어 있습니다. 자르기는 프레임을 바꿀 뿐 라벨의 자리는 바꾸지 않습니다.',
  "I check the result by its numbers, reading each line where it lands on the box. Nothing overlaps and the name reads, but the small lines don't: the red tagline is only 1.3:1 on this mid-brown kraft, the year 3.4:1, the side line 2.8:1. Small red type on kraft is the classic trap; on press it would come out muddy.":
    '결과를 숫자로 확인하며, 줄마다 상자 위에 놓인 자리에서 읽어 봅니다. 겹친 것은 없고 이름은 잘 읽히지만 작은 줄은 그렇지 않습니다. 빨간 태그라인은 이 중간 갈색 크라프트 위에서 1.3:1, 연도는 3.4:1, 옆면 줄은 2.8:1뿐입니다. 크라프트 위의 작은 빨간 글자는 흔한 함정이라, 인쇄하면 탁하게 나옵니다.',
  'Fix the small lines': '작은 줄 고치기',
  'On kraft, small type needs the darkest ink and a little more size. The tagline and the year move to the near-black ink of the name, set in its condensed face and larger, so they read without crowding it, and the side line goes to the same ink. Red stays only on the seal, which is big enough to carry it.':
    '크라프트 위의 작은 글자에는 가장 진한 잉크와 조금 더 큰 크기가 필요합니다. 태그라인과 연도를 이름과 같은 검정에 가까운 잉크로 바꾸고 이름의 좁은 서체로 더 크게 짜서, 이름을 답답하게 하지 않으면서 읽히게 합니다. 옆면 줄도 같은 잉크로 바꿉니다. 빨강은 그 색을 감당할 만큼 큰 인장에만 남깁니다.',
  'Checked again: every line now reads where it sits on the box, and nothing overlaps or crowds the edges of the faces. The labels are still live type on their own layers, flat as designed, so the artwork can go to the printer as it is.':
    '다시 확인했습니다. 이제 모든 줄이 상자 위 제자리에서 읽히고, 겹치거나 면의 가장자리에 붙은 것도 없습니다. 라벨은 여전히 자기 레이어에서 디자인한 그대로 평평한, 고칠 수 있는 글자라 작업물을 그대로 인쇄소에 보낼 수 있습니다.',
  'A pencil portrait as a tour poster': '연필 초상화로 만든 투어 포스터',
  'This is my pencil portrait. Our band wants it as the tour poster, screen printed in three inks, and the printer needs a vector file. Keep it looking like my drawing.':
    '제 연필 초상화예요. 저희 밴드가 이걸 투어 포스터로 쓰고 싶어 해요. 잉크 세 가지로 실크스크린 인쇄를 하는데, 인쇄소에서 벡터 파일이 필요하대요. 제 그림 느낌은 그대로 살려 주세요.',
  'Opening your scan: a shaded pencil portrait on a sketchbook page, photographed at an angle, with the rings at the top and a grey cast on the paper.':
    '스캔을 엽니다. 스케치북 한 장에 음영을 넣은 연필 초상화이고, 비스듬히 찍혀 위쪽에 스프링이 보이며 종이에 회색 기운이 돕니다.',
  'Straighten the page': '페이지 바로 세우기',
  "The page leans about 8°. I level it along the sketchbook's top edge, as with the ruler tool, and crop off the empty corners the turn leaves.":
    '페이지가 8° 정도 기울어 있습니다. 눈금자 도구처럼 스케치북 위쪽 가장자리를 따라 수평을 맞추고, 돌리면서 생긴 빈 모서리를 잘라 냅니다.',
  'Crop to the drawing': '그림에 맞춰 자르기',
  'A square crop round the portrait, losing the rings and the page edge; the hair runs off the sides, as it will on the poster.':
    '초상화 둘레를 정사각형으로 잘라 스프링과 페이지 가장자리를 덜어 냅니다. 머리카락은 포스터에서처럼 양옆 밖으로 이어집니다.',
  'Poster shape': '포스터 비율',
  "Then the poster's shape: the canvas grows to 4:5 below the drawing, leaving a band of paper at the foot for the band's name and the date.":
    '그다음 포스터 비율입니다. 그림 아래로 캔버스를 4:5까지 늘려, 밴드 이름과 날짜를 넣을 종이 띠를 아래에 남깁니다.',
  'Clean the scan': '스캔 정리',
  "Before tracing, the scan becomes clean ink on white: the paper's grey taken out, the paper set to white and the pencil darker, and the pencil's grain smoothed so the trace follows your strokes instead of every speck of graphite.":
    '추적하기 전에 스캔을 흰 종이 위의 깨끗한 잉크로 만듭니다. 종이의 회색을 빼고, 종이는 흰색으로, 연필은 더 진하게 하며, 연필의 결을 매끄럽게 해서 추적이 흑연 티끌 하나하나가 아니라 그린 선을 따라가게 합니다.',
  'Trace to vector': '벡터로 추적',
  "Image Trace turns the drawing into flat vector shapes in four tones, paper, light, mid and dark, one compound path each, the way a screen printer separates a drawing into inks. The strokes keep the drawing's hand.":
    '이미지 추적으로 그림을 종이, 밝은 톤, 중간 톤, 어두운 톤의 네 가지 평평한 벡터 모양으로 바꿉니다. 톤마다 복합 패스 하나씩이고, 실크스크린 인쇄소가 그림을 잉크별로 나누는 방식과 같습니다. 선에는 그린 손맛이 그대로 남습니다.',
  'Paper is the stock': '종이는 용지 색으로',
  "The paper isn't an ink, so I take the traced paper shape out and put a cream stock color under the drawing as its own layer: the file now holds only the inks, over the paper they print on.":
    '종이는 잉크가 아니므로 추적한 종이 모양을 빼고, 그림 아래에 크림색 용지 색을 별도 레이어로 깝니다. 이제 파일에는 인쇄될 종이 위의 잉크만 남습니다.',
  'Three inks': '잉크 세 가지',
  'Recolor Artwork maps the light, mid and dark tones to three inks, coral, deep teal and navy, so the poster prints as three screens on cream stock.':
    '아트워크 다시 칠하기로 밝은 톤, 중간 톤, 어두운 톤을 코럴, 딥 틸, 네이비 세 잉크에 맞춰, 포스터가 크림색 용지 위에 판 세 장으로 인쇄되게 합니다.',
  'The type': '글자',
  'In the band at the foot: SALT STATIC in Anton, wide-spaced in the navy ink, and the tour line under it in Montserrat in the teal, so the type prints with the same screens and adds no fourth ink.':
    '아래 띠에 SALT STATIC을 Anton으로 넓게 띄워 네이비 잉크로 넣고, 그 아래 투어 문구를 Montserrat로 틸 잉크로 넣습니다. 글자도 같은 판으로 인쇄되어 네 번째 잉크가 생기지 않습니다.',
  'Checked by its numbers: the type sits clear of the drawing and the edges, both lines read on the cream, and the only colors are the stock and the three inks.':
    '숫자로 확인했습니다. 글자는 그림과 가장자리에서 떨어져 있고, 두 줄 모두 크림색 위에서 잘 읽히며, 색은 용지 색과 잉크 세 가지뿐입니다.',
  'Vector file for the printer': '인쇄소에 보낼 벡터 파일',
  'The printer gets a PDF/X-4 with no pixels in it: the stock, the three inks and the type are all vector paths, so it prints sharp at any poster size from this one file, and each ink is a flat color to separate onto its own screen.':
    '인쇄소에는 픽셀이 하나도 없는 PDF/X-4를 보냅니다. 용지 색, 잉크 세 가지, 글자가 모두 벡터 패스라 이 파일 하나로 어떤 포스터 크기에서도 선명하게 인쇄되고, 잉크마다 평평한 단색이라 각자의 판으로 분리됩니다.',
  'A double-exposure book cover': '이중 노출 책 표지',
  'Design the cover for our novel The Quiet Woods: a double exposure of this profile portrait and the misty forest, on a pale paper cover, the title in a quiet serif.':
    '우리 소설 The Quiet Woods의 표지를 디자인해 주세요. 이 옆모습 인물 사진과 안개 낀 숲을 이중 노출로 겹치고, 연한 종이 표지에 제목은 차분한 세리프로 넣어 주세요.',
  'Opening the profile portrait: black and white, her hair long and dark against a grey wall.':
    '옆모습 인물 사진을 엽니다. 흑백이고, 길고 어두운 머리카락이 회색 벽 앞에 있습니다.',
  'Open the forest': '숲 사진 열기',
  'Opening the misty forest: dark pines rising out of low cloud. It goes inside her silhouette.':
    '안개 낀 숲 사진을 엽니다. 낮은 구름 위로 어두운 소나무가 솟아 있습니다. 이 숲이 그녀의 실루엣 안에 들어갑니다.',
  'Pale paper': '연한 종이',
  "The grey wall becomes the cover's pale paper: a cream fill on a layer masked to everywhere she is not, her silhouette from the subject model turned inside out. Round her hair its edge is worked out again strand by strand with Select and Mask, so no grey of the old wall is left as a glow round her head; on the light sweater against the light wall it is left as the model drew it.":
    '회색 벽을 표지의 옅은 종이로 바꿉니다. 피사체 모델이 찾은 실루엣을 뒤집은 마스크, 곧 그녀가 아닌 모든 곳에 크림색을 채웁니다. 머리카락 둘레는 선택 및 마스크로 가닥가닥 가장자리를 다시 구해, 머리 둘레에 옛 벽의 회색이 번진 테두리로 남지 않게 합니다. 밝은 벽 앞의 밝은 스웨터는 색으로 가를 수 없어 모델이 그린 그대로 둡니다.',
  'The forest inside her': '그녀 안의 숲',
  'The forest goes in turned round, so its tall dark pines stand in her hair and the mist drifts toward her face. Its layer screens it over her: her dark hair shows the forest, her light skin stays. Its live mask is her silhouette from the subject model, minus her face from the people model, so her profile stays clear.':
    '숲을 좌우로 뒤집어 넣어, 키 큰 어두운 소나무는 머리카락 속에 서고 안개는 얼굴 쪽으로 흐르게 합니다. 숲의 레이어는 스크린으로 겹쳐, 어두운 머리카락에는 숲이 보이고 밝은 피부는 그대로입니다. 살아 있는 마스크는 피사체 모델의 실루엣에서 사람 모델이 찾은 얼굴을 뺀 것이라 옆얼굴은 깨끗하게 남습니다.',
  'Fade into the paper': '종이로 스며들기',
  'Her sweater and the ends of her hair dissolve downward into the paper: the same cream on a layer whose mask is a gradient, full at the foot and gone by the top of her sweater, so the figure floats on the cover.':
    '스웨터와 머리카락 끝이 아래로 갈수록 종이에 녹아듭니다. 같은 크림색을 그라디언트 마스크의 레이어에 채워, 아래 끝에서는 가득하고 스웨터 위쪽에서는 사라지게 하니 인물이 표지 위에 떠 있습니다.',
  'One palette': '하나의 색감',
  'A colour grade ties the two photos into one: deep pine green in the shadows, a soft moss in the midtones and a warm cream in the highlights, matching the paper.':
    '컬러 그레이딩으로 두 사진을 하나로 묶습니다. 섀도에는 짙은 소나무 초록, 중간 톤에는 부드러운 이끼색, 하이라이트에는 종이와 맞는 따뜻한 크림색을 넣습니다.',
  'Set the title': '제목 넣기',
  'The title goes in the open paper above her head in Cormorant Garamond, a light serif that keeps the cover quiet, the same deep green as the pines; A NOVEL sits small and widely spaced at the foot.':
    '제목은 머리 위 빈 종이에, 표지를 차분하게 지키는 가는 세리프 Cormorant Garamond로, 소나무와 같은 짙은 초록으로 넣습니다. 맨 아래에는 A NOVEL을 작고 넓게 띄워 둡니다.',
  "A last look: both lines of type sit inside the cover on the open paper and read clearly. The check notes the forest's box under the title, but the forest only shows inside her; and it points at three edges in her hair, which up close are the pines themselves showing through it, with no grey rim where she meets the paper.":
    '마지막으로 확인합니다. 두 줄의 글자는 표지 안의 빈 종이 위에 있고 또렷이 읽힙니다. 검사가 제목 아래에 숲 그림의 상자가 겹친다고 하지만, 숲은 그녀 안에서만 보입니다. 머리카락 속 가장자리 세 곳도 짚었는데, 확대해 보니 머리카락 사이로 보이는 소나무 자체이고 그녀가 종이와 만나는 곳에 회색 테두리는 없습니다.',
  'A concert flyer for print': '인쇄용 공연 전단',
  "We run a free summer concert at the old pier lighthouse. Make an A5 flyer for the print shop with this photo: the name big, the date, the line-up and the details in two columns, and a 'free entry' badge. They want a PDF/X-4 with 3 mm bleed.":
    "옛 부두 등대에서 무료 여름 공연을 열어요. 이 사진으로 인쇄소에 보낼 A5 전단을 만들어 주세요. 이름은 크게, 날짜, 출연진과 안내는 두 단으로, 그리고 'free entry' 배지도요. 인쇄소는 3 mm 도련이 있는 PDF/X-4를 원해요.",
  'The page and the photo': '쪽과 사진',
  'An A5 page at 300 ppi with 3 mm bleed on every side, a two-column grid 8 mm inside the trim, and the lighthouse photo placed in a frame that runs out to the bleed at the top.':
    '300 ppi의 A5 쪽에 사방 3 mm 도련을 두고, 재단선 8 mm 안쪽에 두 단 격자를 잡은 뒤, 등대 사진을 위쪽 도련까지 이어지는 프레임에 넣습니다.',
  'The name and the date': '이름과 날짜',
  'The name set big in Playfair Display, deep navy against the pale sky; a spaced kicker above it; the date, time and place in Montserrat capitals under the photo, with a short amber rule.':
    '이름은 Playfair Display로 크게, 옅은 하늘을 배경으로 짙은 남색으로 씁니다. 그 위에 넓게 띄운 작은 윗글을, 사진 아래에는 Montserrat 대문자로 날짜와 시간, 장소를 넣고 짧은 앰버색 선을 긋습니다.',
  'The story in two columns': '두 단의 본문',
  'The copy as one story in Lora: it fills the left column and runs on into the right one (threaded text). The line-up sits on a tab stop, so the acts line up after their bold times and a line that wraps hangs under its act.':
    '본문은 Lora로 쓴 하나의 이야기로, 왼쪽 단을 채우고 오른쪽 단으로 이어집니다(연결된 텍스트). 출연진은 탭 정지에 맞춰 굵은 시간 뒤에 공연 이름이 한 줄로 서고, 줄이 넘치면 그 공연 이름 아래로 들어갑니다.',
  'The badge': '배지',
  "A round amber 'Free entry' badge on the photo, in the open water left of the pier, tilted a little like a sticker, so it leaves the type alone.":
    "둥근 앰버색 'Free entry' 배지를 사진 위, 방파제 왼쪽의 빈 바다에 스티커처럼 살짝 기울여 둡니다. 그래서 글자를 가리지 않습니다.",
  'The foot': '하단',
  'A navy band out to the bleed at the foot, with the address and what to know in one line.':
    '하단에 도련까지 이어지는 남색 띠를 두고, 주소와 알아 둘 것을 한 줄에 넣습니다.',
  "Looked at the columns: two paragraphs end on one word alone, 'lamp.' and 'crew.'. Their last words are set to No Break, so each takes its neighbours down to the last line with it.":
    "두 단을 살펴보니 두 단락이 'lamp.'와 'crew.' 한 단어만 남긴 채 끝납니다. 마지막 단어들에 분리 안 함을 주어, 각 단어가 앞 단어들을 데리고 마지막 줄로 내려갑니다.",
  'No word alone': '외톨이 단어 없애기',
  'Checked by its numbers: the whole story fits its two columns, nothing runs off the page or into the bleed, and the type reads clearly on its ground. Nothing to fix.':
    '숫자로 확인했습니다. 본문이 두 단에 모두 들어가고, 페이지 밖이나 재단 여백으로 나가는 것이 없으며, 글자가 바탕 위에서 또렷하게 읽힙니다. 고칠 것이 없습니다.',
  'PDF/X-4 for the printer': '인쇄소용 PDF/X-4',
  'Saved as PDF/X-4: the type and shapes as vectors, the photo as an image, sRGB with the output intent set, the trim box 3 mm inside the bleed.':
    'PDF/X-4로 저장했습니다. 글자와 도형은 벡터로, 사진은 그림으로 들어가고, sRGB에 출력 의도를 설정했으며, 재단 상자는 도련보다 3 mm 안쪽입니다.',
  'One post per trip': '여행마다 게시물 하나',
  "We're a small travel company, Wander Lines. Our spring campaign needs one Instagram post per trip: Paris, the desert, the forest cabins and the city nights, each with its own photo, name and price. Same design for all four, and check they all read well.":
    '저희는 작은 여행사 Wander Lines예요. 봄 캠페인에 여행마다 인스타그램 게시물이 하나씩 필요해요. 파리, 사막, 숲속 오두막, 도시의 밤이고, 각각 자기 사진과 이름, 가격이 들어가요. 네 개 모두 같은 디자인으로 만들고, 모두 잘 읽히는지도 확인해 주세요.',
  'The template': '템플릿',
  "A 1080 × 1350 post: the trip's photo over the top two thirds, fading into a navy panel for the words. The four trip photos are opened beside it.":
    '1080 × 1350 게시물입니다. 위쪽 3분의 2는 여행 사진이고, 아래로 갈수록 글이 들어갈 남색 판으로 녹아듭니다. 여행 사진 네 장을 옆에 열어 둡니다.',
  'The words': '글',
  "The brand in spaced capitals at the top; on the panel a sun-yellow kicker, the trip's name in DM Serif Display, the price line, and a yellow 'Book by 31 May' button.":
    "맨 위에는 넓게 띄운 대문자로 브랜드를, 판 위에는 햇살 같은 노란색의 작은 머리글, DM Serif Display로 쓴 여행 이름, 가격 줄, 노란 'Book by 31 May' 버튼을 넣습니다.",
  'Make it a template': '템플릿으로 만들기',
  "Three variables, as Photoshop's Image › Variables: the photo is a picture variable, the name and price text variables. Your trip sheet pasted in makes a data set a row; here the desert one is applied.":
    '포토샵의 이미지 › 변수처럼 변수 세 개를 둡니다. 사진은 그림 변수, 이름과 가격은 텍스트 변수입니다. 붙여 넣은 여행 표는 한 줄이 데이터 세트 하나가 되고, 여기에는 사막 세트를 적용했습니다.',
  'Check every version': '모든 버전 확인',
  'Each data set applied in turn and checked by its numbers: on three of the four the white brand name sits on a bright sky, at 1.2 to 2 to 1 contrast, too faint to read.':
    '데이터 세트를 차례로 적용하며 숫자로 확인했습니다. 네 개 중 세 개에서 흰색 브랜드 이름이 밝은 하늘 위에 있어, 대비가 1.2:1에서 2:1밖에 되지 않아 읽기에는 너무 옅습니다.',
  'Shade the name': '이름 뒤에 그늘',
  'A soft navy shade down from the top edge, under the brand and over the photo, the same in every version: the sky still shows through it.':
    '위쪽 가장자리에서 내려오는 부드러운 남색 그늘을 브랜드 아래, 사진 위에 모든 버전에 똑같이 넣습니다. 그 사이로 하늘은 여전히 비칩니다.',
  'All four versions checked again: nothing to fix, every line of type reads on its photo.':
    '네 버전을 다시 확인했습니다. 고칠 것이 없고, 모든 글자가 그 사진 위에서 잘 읽힙니다.',
  'Exported as Data Sets as Files: four 1080 × 1350 PNGs in one ZIP, one per trip, each named after its data set.':
    '데이터 세트를 파일로 내보냈습니다. 여행마다 하나씩, 데이터 세트 이름을 붙인 1080 × 1350 PNG 네 개가 ZIP 하나에 담깁니다.',
  'A year in coffee, in charts': '그래프로 본 커피의 한 해',
  "Here are our 2026 numbers from the spreadsheet: 184,250 cups in total, cups by month, where the beans came from, and oat milk's share by quarter. Make an Instagram infographic for our year in coffee, in our colors: espresso brown, burnt orange and teal on cream.":
    '스프레드시트에 있는 2026년 숫자예요. 모두 184,250잔, 월별 잔 수, 원두 산지, 분기별 오트 밀크 비율이요. 우리 커피의 한 해를 담은 인스타그램 인포그래픽을 우리 색으로 만들어 주세요. 크림색 바탕에 에스프레소 브라운, 번트 오렌지, 틸이에요.',
  'A post to fill': '채울 게시물',
  "An Instagram portrait post, 1080 × 1350, on a warm cream like the cafés' cups.":
    '카페 컵처럼 따뜻한 크림색으로 인스타그램 세로 게시물(1080 × 1350)을 만듭니다.',
  "OUR 2026 IN COFFEE in Archivo Black across the top, the roaster's name under it in wide-spaced burnt orange, and the handle at the foot.":
    '위쪽 가득 Archivo Black으로 OUR 2026 IN COFFEE를 넣고, 그 아래에 로스터리 이름을 번트 오렌지로 넓게 띄워 넣고, 맨 아래에는 계정 이름을 둡니다.',
  'The big number': '큰 숫자',
  "The year's headline number first, 184,250 in burnt orange as large as the width allows, with what it counts beside it.":
    '먼저 한 해를 대표하는 숫자 184,250을 번트 오렌지로 폭이 허락하는 만큼 크게 넣고, 무엇을 센 숫자인지 옆에 적습니다.',
  'Cups a month': '월별 잔 수',
  'The months go in as a column graph straight from the pasted sheet: a value over every column, written as typed, so September reads 16.0 like the rest, and the axis in four even steps.':
    '붙여 넣은 표에서 바로 월별 세로 막대 그래프를 만듭니다. 막대마다 위에 값을 입력한 그대로 적어 9월도 다른 달처럼 16.0으로 읽히고, 축은 고른 네 칸입니다.',
  'Where the beans came from': '원두 산지',
  "The origins as a pie in the brand's colors, each share written on its wedge; on the dark brown and teal wedges the numbers turn white so they read.":
    '산지는 브랜드 색의 파이 그래프로 그리고, 조각마다 비율을 적습니다. 진한 브라운과 틸 조각에서는 숫자가 흰색으로 바뀌어 잘 읽힙니다.',
  'Oat milk': '오트 밀크',
  "Oat milk's share as a teal line rising quarter by quarter, its axis set by hand from 0 to 40% so the climb isn't exaggerated.":
    '오트 밀크 비율은 분기마다 올라가는 틸색 선으로 그립니다. 오름세가 부풀려 보이지 않도록 축을 0부터 40%까지 직접 정합니다.',
  'Checked by its numbers: nothing runs out of its box or crowds an edge and nothing covers anything, but four small lines are too faint for their size: the orange roaster line reads at 3:1 and the grey section labels at 4.4:1, where small type needs 4.5:1.':
    '숫자로 확인했습니다. 상자를 넘치거나 가장자리에 붙은 것도, 무언가를 가리는 것도 없지만, 작은 글 네 줄이 크기에 비해 너무 옅습니다. 주황색 로스터리 줄은 3:1, 회색 섹션 라벨은 4.4:1인데, 작은 글자는 4.5:1이 필요합니다.',
  'Deepen the small type': '작은 글자 진하게',
  'The lines the check named go a shade deeper in the same families: the orange line to a deep rust (5:1), the labels to a darker taupe (5.2:1). The big number keeps its bright orange; at its size 3:1 is plenty.':
    '확인에서 짚은 줄을 같은 계열에서 한 단계 진하게 바꿉니다. 주황색 줄은 짙은 녹슨 색(5:1)으로, 라벨은 더 어두운 토프(5.2:1)로 바꿉니다. 큰 숫자는 밝은 주황을 그대로 둡니다. 그 크기에서는 3:1로 충분합니다.',
  "Checked again: no findings. Every word reads on the cream, the graphs' numbers included.":
    '다시 확인했습니다. 고칠 것이 없습니다. 그래프의 숫자까지 모든 글자가 크림색 위에서 잘 읽힙니다.',
  'Ready to post': '게시 준비 완료',
  "Saved at 1080 × 1350, Instagram's own portrait size, so it is posted as it is, not scaled.":
    '인스타그램의 세로 크기 그대로 1080 × 1350으로 저장해, 줄어들지 않고 그대로 게시됩니다.',
  'A repeat pattern for takeout paper': '포장지용 반복 패턴',
  'Kettle & Knot needs a repeat pattern for its takeout paper and tote bags: little bowls of noodles, chopsticks, star anise, in our red, ink and kraft. Cream paper for the takeout, the colors reversed for the totes. The printer wants a seamless tile of each at 300 ppi.':
    'Kettle & Knot의 포장지와 토트백에 쓸 반복 패턴이 필요해요. 작은 국수 그릇, 젓가락, 팔각을 저희 빨강, 먹색, 크라프트색으로요. 포장지는 크림색 종이에, 토트백은 색을 반대로 해 주세요. 인쇄소에서는 각각 300 ppi의 이음매 없는 타일을 원해요.',
  'Two tiles': '타일 두 장',
  'Two 2400 px square pages with a gap between them, one per colorway; at 300 ppi each is an 8-inch tile.':
    '2400 px 정사각형 페이지 두 장을 사이를 띄워, 배색마다 한 장씩 둡니다. 300 ppi에서 각각 8인치 타일입니다.',
  'The motif': '모티프',
  "The motif, drawn in vector: two red bowls cut from circles, a big one and a small one turned the other way so the repeat doesn't march in rows, each with chopsticks lifting wavy noodles and a curl of steam, and star anise, scallion rings and dots spread round them. It all sits inside a 600 px square of the paper's color, so one repeat is exactly that square and nothing is cut at its edge.":
    '모티프를 벡터로 그립니다. 원에서 잘라 낸 빨간 그릇 둘, 큰 것과 반대로 기운 작은 것을 두어 반복이 줄지어 행진하지 않게 하고, 그릇마다 물결치는 국수를 집어 올린 젓가락과 김 한 줄기, 둘레에 흩어진 팔각과 송송 썬 파, 점을 둡니다. 모두 종이 색의 600 px 정사각형 안에 있어서 반복 한 번이 정확히 그 정사각형이고, 가장자리에서 잘리는 것이 없습니다.',
  'Reverse colorway': '반대 배색',
  'For the totes, a copy on the second page with Recolor Artwork swapping red and cream: cream bowls on red, the ink and kraft kept.':
    '토트백용으로 두 번째 페이지에 사본을 두고, 아트워크 다시 칠하기로 빨강과 크림색을 맞바꿉니다. 빨강 위에 크림색 그릇이 되고, 먹색과 크라프트색은 그대로입니다.',
  'Make the patterns': '패턴 만들기',
  'Each motif becomes a pattern swatch and fills its page, tiled brick by row, half a tile along, so the big bowls never stack in columns. 2400 px holds four repeats across and four rows down, two full brick periods, so each page tiles seamlessly.':
    '모티프마다 패턴 견본이 되어 그 페이지를 채웁니다. 행 단위 벽돌로 반 타일씩 어긋나게 놓아 큰 그릇이 세로로 쌓이지 않습니다. 2400 px에 가로 네 번, 세로 네 줄로 벽돌 두 주기가 꼭 맞으므로 페이지마다 이음매 없이 이어집니다.',
  'Name and resolution': '이름과 해상도',
  'Each page is named for its colorway and the document is set to 300 ppi, so the files say they are 8 inches square.':
    '페이지마다 배색 이름을 붙이고 문서를 300 ppi로 정해, 파일에 8인치 정사각형이라고 적히게 합니다.',
  "Checked by its numbers: no findings, and only the brand's red, cream, ink and kraft in the pages, with the grey of the gap between them.":
    '숫자로 확인했습니다. 문제는 없고, 페이지에는 브랜드의 빨강, 크림, 잉크, 크라프트와 그 사이 틈의 회색만 있습니다.',
  'Tiles for the printer': '인쇄소에 보낼 타일',
  'One export gives both tiles, a 2400 × 2400 PNG per colorway at 300 ppi. Measured: each repeats pixel for pixel every 600 px across and 1200 px down, and its right edge runs on into its left, its bottom into its top, so it tiles with no seam at any size the printer runs.':
    '한 번 내보내 두 타일을 받습니다. 배색마다 300 ppi의 2400 × 2400 PNG입니다. 재어 보니 각각 가로 600 px, 세로 1200 px마다 픽셀 하나까지 똑같이 반복되고, 오른쪽 끝은 왼쪽 끝으로, 아래 끝은 위 끝으로 이어지므로 인쇄소가 어떤 크기로 찍어도 이음매가 없습니다.',
  'Shop photos on white': '흰 배경의 상품 사진',
  'I sell handmade mugs online as Hearth & Glaze. These are three phone shots on my table at home. The marketplace wants square photos on pure white, the product about 85% of the frame. Make all three match, and set it up so I can do the next batch myself.':
    'Hearth & Glaze라는 이름으로 손으로 만든 머그를 온라인에서 팔아요. 이건 집 테이블에서 휴대폰으로 찍은 세 장이에요. 마켓에서는 순백 배경의 정사각형 사진에 상품이 화면의 85% 정도를 차지해야 한대요. 세 장을 똑같이 맞춰 주시고, 다음 묶음은 제가 직접 할 수 있게 준비해 주세요.',
  'The shots': '사진 세 장',
  'The three mugs opened, and a line-up sheet beside them that shows each listing photo as it changes: wood tables, a plant, a wall, all at different sizes.':
    '머그 세 장을 열고, 그 옆에 상품 사진마다 바뀌는 모습을 보여 주는 정리 시트를 둡니다. 나무 테이블, 화분, 벽이 보이고 크기도 모두 다릅니다.',
  'Record: start': '기록: 시작',
  "An action named 'Shop listing, white' starts recording on the speckled mug: every edit from here is kept as a step to play on the other photos and on the next batch.":
    "점무늬 머그에서 '상품 사진, 흰 배경'이라는 액션의 기록을 시작합니다. 여기부터의 모든 편집이 다른 사진과 다음 묶음에서 재생할 단계로 남습니다.",
  'Onto white': '흰 배경으로',
  "The on-device model finds the mug, looking again up close since it is small in the shot, and fills everything else with pure white. Its edge is snapped to the photo's own edges and cleaned of the old background, so the rim and handle come out clean; a soft contact shadow keeps it standing.":
    '기기의 모델이 머그를 찾습니다. 사진 속에서 작으니 가까이 한 번 더 보고, 나머지를 모두 순백으로 채웁니다. 가장자리를 사진의 실제 경계에 맞추고 예전 배경의 흔적을 지워 테두리와 손잡이가 깔끔하고, 부드러운 바닥 그림자가 머그를 서 있게 합니다.',
  'Square, 85%': '정사각형, 85%',
  'Center subject makes the frame a square around the mug with a 7.5% margin on every side, so the mug fills 85% of it, standing on the bottom margin so every mug sits on the same line.':
    '피사체 가운데에 레이어가 머그 둘레로 모든 변에 7.5% 여백을 둔 정사각형 화면을 만들어 머그가 화면의 85%를 채우고, 아래 여백 위에 세워 모든 머그가 같은 선에 놓이게 합니다.',
  'Sharp at full size': '원래 크기에서도 선명하게',
  "Framed tight, this phone shot is only 955 px square. Upscale 2× runs on the device and draws real glaze and speckle detail, so the 2000 px listing isn't a blur.":
    '꽉 맞춰 자르니 이 휴대폰 사진은 955 px 정사각형뿐입니다. 기기에서 도는 2× 업스케일이 유약과 점무늬의 디테일을 실제로 그려 내므로, 2000 px 상품 사진이 흐릿하지 않습니다.',
  'Keep the action': '액션 저장',
  'Recording stopped: the action keeps three steps, Cutout, Center subject and Upscale, on this device for every batch to come.':
    '기록을 멈췄습니다. 액션에는 배경 제거, 피사체 가운데에, 업스케일의 세 단계가 남아, 앞으로의 모든 묶음을 위해 이 기기에 저장됩니다.',
  'Play it on the rest': '나머지 사진에 재생',
  'The action played on the floral and the black mug, each one edit you can undo. The model finds each mug, so the same three steps fit three different photos.':
    '꽃무늬 머그와 검은 머그에 액션을 재생했습니다. 각각 되돌릴 수 있는 편집 하나입니다. 모델이 머그마다 찾으므로 같은 세 단계가 서로 다른 세 사진에 맞습니다.',
  'Check the white': '흰색 확인',
  'Measured, not eyeballed: every corner and side of all three reads #ffffff, 255 255 255. Only the middle of the bottom edge reads 254, where the soft shadow under the mug fades out, which marketplaces allow.':
    '눈대중이 아니라 재서 봤습니다. 세 장 모두 모든 모서리와 변이 #ffffff, 255 255 255입니다. 아래 변의 가운데만 254인데, 머그 아래 부드러운 그림자가 사라지는 자리이고 마켓에서 허용됩니다.',
  'Listing files': '상품 사진 파일',
  'Exported the three mugs the same way: 2000 × 2000 JPEG, sRGB, sharpened for screen, named hearth-glaze-01 to 03, in one ZIP.':
    '머그 세 장을 같은 방식으로 내보냈습니다. 2000 × 2000 JPEG, sRGB, 화면용 선명하게, 이름은 hearth-glaze-01부터 03까지, ZIP 하나에 담았습니다.',
  'A wedding album': '웨딩 앨범',
  'I shoot weddings. These are my four favourite frames from this season, from four different couples. Give them one signature look so they sit together, credit them to my studio, Juno Park Photography, and lay them out as a square photo book I can send to the lab.':
    '웨딩 사진을 찍어요. 이번 시즌 네 커플의 사진에서 가장 좋아하는 컷을 한 장씩 골랐어요. 한데 어울리도록 시그니처 룩 하나로 맞추고, 제 스튜디오 Juno Park Photography로 크레딧을 넣고, 인화소에 보낼 정사각형 포토북으로 배치해 주세요.',
  'The four picks': '고른 네 장',
  'Opening the four frames from the shoot folder, and a proof sheet that places each one as a live image, so the whole set is seen together as the look goes on.':
    '촬영 폴더에서 네 장을 열고, 각 사진을 살아 있는 이미지로 배치한 교정 시트도 만들어 룩을 입히는 동안 전체를 함께 봅니다.',
  'Base on the manor': '저택 사진을 기준으로',
  'The look is built on the manor frame, the most neutral light of the four: the Portraits profile for skin, contrast eased, highlights brought down to keep the lace, shadows opened, and the blacks lifted for a soft matte film finish.':
    '룩은 네 장 중 빛이 가장 중립적인 저택 사진에서 만듭니다. 피부를 위해 인물 프로필을 쓰고, 대비를 누그러뜨리고, 레이스가 살도록 하이라이트를 내리고, 섀도를 열고, 검정을 올려 부드러운 무광 필름 느낌을 냅니다.',
  'The color': '색',
  'Color mixer: greens turned toward olive and quieted, yellows and blues held back, so lawns and trees stop shouting. Color grading: cool teal in the shadows, warm cream in the highlights, a touch of warmth through the midtones.':
    '색 혼합으로 초록은 올리브 쪽으로 돌려 차분하게, 노랑과 파랑은 눌러 잔디와 나무가 튀지 않게 합니다. 컬러 그레이딩으로 섀도에는 차가운 청록, 하이라이트에는 따뜻한 크림, 중간 톤에는 온기를 살짝 더합니다.',
  'The finish': '마무리',
  'A soft rounded vignette to hold the eye on the couple, and fine gray grain, as film would leave it.':
    '부드럽고 둥근 비네팅으로 시선을 커플에 머물게 하고, 필름이 남긴 듯한 고운 회색 그레인을 더합니다.',
  'Sync the set': '세트 동기화',
  'Sync Settings from the manor frame to the other three: profile, tone, presence, white balance, color and effects, never the crop. Each photo takes it as its own change, one undo each.':
    '저택 사진의 설정을 나머지 세 장에 동기화합니다. 프로필, 톤, 외관, 화이트 밸런스, 색, 효과만 옮기고 자르기는 옮기지 않습니다. 사진마다 자기 편집으로 받아 실행 취소도 하나씩입니다.',
  'One by eye': '한 장은 눈으로',
  "The palm frame was shot later at dusk and sits darker than the rest; on it alone, exposure up a third of the way and the shadows opened a little more, so the couple's faces read beside the others.":
    '야자수 사진은 해 질 녘에 따로 찍어 다른 사진보다 어둡습니다. 이 사진에만 노출을 3분의 1만큼 올리고 섀도를 조금 더 열어, 커플의 얼굴이 다른 사진들 옆에서도 잘 보이게 합니다.',
  'Credit the studio': '스튜디오 크레딧',
  'Creator and copyright set to Juno Park Photography on all four, with keywords, so every file exported from them carries the credit.':
    '네 장 모두 만든 이와 저작권을 Juno Park Photography로 정하고 키워드도 넣어, 이 사진들로 내보내는 모든 파일에 크레딧이 들어갑니다.',
  'The book': '포토북',
  'A 12 × 12 inch square book at 300 ppi for the lab: the veil frame across the cover with the title in light italic Cormorant Garamond on the bright veil, the studio name in small tracked capitals at its foot; one photo to a page inside, on the same warm paper as the proof sheet.':
    '인화소에 보낼 12 × 12인치 정사각형 책을 300 ppi로 만듭니다. 표지는 베일 사진을 가득 채우고, 밝은 베일 위에 가는 기울임꼴 Cormorant Garamond로 제목을, 아래에는 스튜디오 이름을 작은 대문자로 자간을 넓혀 둡니다. 안쪽은 한 쪽에 사진 한 장씩, 교정지와 같은 따뜻한 종이색 위에 놓습니다.',
  'Proof the book': '책 교정',
  'The PDF saved beside the photos and opened back: each page comes in as it will print. Laid out as the lab will bind it, the cover on its own and then the pages as open spreads, to check the cover type, the margins and the paper colour together before it is sent.':
    '사진 옆에 저장한 PDF를 다시 엽니다. 쪽마다 인쇄될 모습 그대로 들어옵니다. 표지는 따로, 안쪽은 펼친 면으로 제본될 모습대로 늘어놓고, 보내기 전에 표지 글자와 여백, 종이색을 함께 확인합니다.',

  // The pop home and samples pages (the design canvas, 930, 940)
  'Free photo editor for Mac and Windows': 'Mac·Windows 무료 사진 편집기',
  Just: '그냥',
  'say it.': '말하세요.',
  'A photo editor and design app with layers, masks, retouching, type and vectors. Ask an AI, and it builds the same layers you would, so you can open each one and change it.':
    '레이어, 마스크, 리터치, 글자, 벡터를 갖춘 사진 편집·디자인 앱입니다. AI에게 말하면 사람이 만들 때와 같은 레이어로 만들어, 하나하나 열어 고칠 수 있습니다.',
  'See the samples': '샘플 보기',
  'How it works': '쓰는 법',
  Site: '사이트',
  'The layers': '레이어',
  'Layers · tap one': '레이어 · 눌러 보기',
  'Layer {n} / {count}': '레이어 {n} / {count}',
  '{title}, layer {n} of {count}: {name}':
    '{title}, 레이어 {count}개 중 {n}번째: {name}',
  'Make it graphic: two-tone, a printed texture, bold type.':
    '그래픽하게 만들어 주세요. 두 가지 색, 인쇄한 질감, 굵은 글자로요.',
  'Clear them off the path so it reads as a quiet early morning.':
    '길에서 사람들을 지워 조용한 이른 아침처럼 보이게 해 주세요.',
  'Make us a logo and a brand sheet.': '로고와 브랜드 시트를 만들어 주세요.',
  'Make all three match, and set it up so I can do the next batch myself.':
    '세 장을 똑같이 맞춰 주시고, 다음 묶음은 제가 직접 할 수 있게 준비해 주세요.',
  Masks: '마스크',
  'Type on a path': '패스 위 글자',
  Vectors: '벡터',
  'Image Trace': '이미지 추적',
  LUTs: 'LUT',
  RAW: 'RAW',
  PSD: 'PSD',
  'Blend modes': '블렌드 모드',
  'Heal and clone': '복구와 복제',
  'Gradient maps': '그라데이션 맵',
  Denoise: '노이즈 제거',
  'SVG out': 'SVG 내보내기',
  'Shape builder': '셰이프 빌더',
  'Print and books': '인쇄와 포토북',
  'Clear the crowd.': '사람은 지우고,',
  'Keep the tower.': '탑은 그대로.',
  steps: '단계',
  photos: '사진',
  'Posters, logos and charts.': '포스터, 로고, 차트.',
  'Vector to the last point.': '마지막 점까지 벡터로.',
  'One look': '모든 사진을',
  'across every shot.': '하나의 톤으로.',
  '{title}, photo {n} of {count}, {side}':
    '{title}, {count}장 중 {n}번째 사진, {side}',
  'Samples made by AI': 'AI가 만든 샘플',
  'Photos, designs and sets of photos an AI made in Toollyst Photo, every step recorded. Pick one to replay it.':
    'AI가 Toollyst Photo에서 만든 사진, 디자인, 여러 장의 사진입니다. 모든 단계를 기록했습니다. 하나를 골라 다시 보세요.',
  'Ask an AI in the app, and it builds the same layers you would. The app is almost ready for Mac and Windows.':
    '앱에서 AI에게 말하면 사람이 만들 때와 같은 레이어로 만듭니다. Mac·Windows 앱이 곧 나옵니다.',
  'every sample, to pick one and replay it': '모든 샘플, 하나를 골라 다시 보기',
  All: '전체',
  'Surprise me': '아무거나',
  'Every step recorded': '모든 단계 기록',
  'Made in the app by an AI. Pick one to replay it.':
    'AI가 앱에서 만들었습니다. 하나를 골라 다시 보세요.',
  '{count} samples': '샘플 {count}개',
  '{count} steps': '{count}단계',
  '{title}, {count} steps': '{title}, {count}단계',
};
