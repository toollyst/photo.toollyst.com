import type { Messages } from './messages';

// packages/site: the pages' chrome. Their writing is in the site, beside the English.
export const site: Messages = {
  // Home (pages/home)
  'Send feedback': '피드백 보내기',
  Questions: '자주 묻는 질문',

  // The home (pages/home): the Mac app
  'Edit by hand. Or just say it.': '손으로 고치거나, 말로 시키세요.',
  'Toollyst Photo for Mac has layers, masks, retouching, text and shapes. Pair Claude and it sets the same layers, so you can open every one and change it.':
    'Mac용 Toollyst Photo에는 레이어, 마스크, 리터치, 글자, 도형이 있습니다. Claude를 연결하면 같은 레이어를 대신 설정하므로, 하나하나 열어 고칠 수 있습니다.',
  Sections: '섹션',
  'The app': '앱',
  'Pair Claude': 'Claude 연결',
  'Every layer by hand': '모든 레이어를 손으로',
  'Layers, masks, blend modes, retouching, text, shapes and paths, with Photoshop’s keys.':
    '레이어, 마스크, 블렌드 모드, 리터치, 글자, 도형, 경로를 Photoshop과 같은 단축키로 다룹니다.',
  'Claude sets the layers': 'Claude가 설정하는 레이어',
  'Say what you want. Claude adds the same layers you would, and you can open and change each one.':
    '원하는 것을 말하세요. Claude가 사람이 쓰는 것과 같은 레이어를 더하고, 하나하나 열어 고칠 수 있습니다.',
  'Open photos, .psd and .svg with Open With, the Dock or ⌘O, and save each result where you choose.':
    '사진과 .psd, .svg를 다음으로 열기, Dock, ⌘O로 열고, 결과마다 원하는 위치에 저장하세요.',
  'Stays on your Mac': 'Mac에 남는 사진',
  'No ads. Photos leave your Mac only when a Claude you paired asks to look at one.':
    '광고가 없습니다. 연결한 Claude가 보겠다고 요청할 때만 사진이 Mac을 벗어납니다.',
  'Claude Desktop or Claude Code connects to the app on your Mac. You choose what it may do: look only, suggest changes you keep or discard, or make changes.':
    'Claude Desktop이나 Claude Code가 내 Mac의 앱에 연결됩니다. 보기만 할지, 남기거나 버릴 변경을 제안할지, 바로 고칠지 직접 고르세요.',
  'Yes. The app is free and shows no ads.':
    '네. 앱은 무료이고 광고가 없습니다.',
  'Can I edit in my browser?': '브라우저에서 편집할 수 있나요?',
  'Not right now. The editor is in the Mac app; this site shows what it does.':
    '지금은 안 됩니다. 편집기는 Mac 앱에 있고, 이 사이트는 앱이 하는 일을 보여 줍니다.',

  // Shared
  Home: '홈',
  Tools: '도구',

  // The Mac app (pages/home)
  'Toollyst Photo for Mac: a free photo editor app with Photoshop-like layers and masks, no ads, and Claude editing your photos with you over MCP.':
    'Mac용 Toollyst Photo는 Photoshop 같은 레이어와 마스크를 갖춘 무료 사진 편집 앱입니다. 광고가 없고, Claude가 MCP로 함께 편집합니다.',
  'Free photo editor app for Mac': 'Mac용 무료 사진 편집 앱',
  'Download for Mac': 'Mac용 다운로드',
  'Coming soon for Mac': 'Mac용 출시 예정',
  'Your photos, from Finder': 'Finder에서 바로 여는 사진',
  'Mac app': 'Mac 앱',
  'Connect Claude to Toollyst Photo for Mac':
    'Mac용 Toollyst Photo에 Claude 연결하기',
  'In the app, choose Start with AI on Home, or open Settings › AI.':
    '앱의 홈에서 Start with AI를 누르거나 설정 › AI를 여세요.',
  'Pick Claude Desktop or Claude Code, and what it may do: look only, suggest changes, or make changes.':
    'Claude Desktop이나 Claude Code를 고르고, 할 수 있는 일을 고르세요. 보기만, 변경 제안, 바로 변경 중에서 선택합니다.',
  'Click Install in Claude Desktop, or paste the line it gives you into Claude Code.':
    'Install in Claude Desktop을 누르거나, 앱이 알려 주는 한 줄을 Claude Code에 붙여넣으세요.',
  'Ask Claude, for example: “Make the open photo warmer and add a caption.”':
    'Claude에게 요청하세요. 예: "열려 있는 사진을 더 따뜻하게 만들고 캡션을 넣어 줘."',
  'Is the Mac app free?': 'Mac 앱은 무료인가요?',
  'What does Claude see when I connect it?':
    'Claude를 연결하면 무엇을 보게 되나요?',
  'Only what you allow and what it asks for: the open photos’ names, layers and settings, and a picture of a photo when it asks to look. That picture goes to Claude and its provider. Nothing else leaves your Mac.':
    '허용한 것과 Claude가 요청한 것만 봅니다. 열려 있는 사진의 이름, 레이어, 설정, 그리고 보겠다고 요청했을 때의 사진 이미지입니다. 그 이미지는 Claude와 그 제공업체로 전송됩니다. 그 밖의 것은 Mac을 벗어나지 않습니다.',
  'Which agents can connect?': '어떤 에이전트를 연결할 수 있나요?',
  'Claude Desktop, through an extension the app installs, and Claude Code. They connect to the app on your Mac only, with a token made when you pair them, and you can remove one at any time.':
    '앱이 설치해 주는 확장으로 Claude Desktop을, 그리고 Claude Code를 연결할 수 있습니다. 연결할 때 만든 토큰으로 내 Mac의 앱에만 접속하며, 언제든지 삭제할 수 있습니다.',
  'Is there a Windows version?': 'Windows 버전도 있나요?',
  'Not yet. The app is for Mac first.':
    '아직 없습니다. 앱은 Mac용으로 먼저 나옵니다.',
  '{name} for Mac': 'Mac용 {name}',

  // llms.txt and structured data (shared/lib)
  'Key facts:': '핵심 정보:',
  'A photo and design editor app for Mac. Free, with no ads. No sign-up or account.':
    'Mac용 사진·디자인 편집 앱입니다. 무료이고 광고가 없습니다. 가입이나 계정이 필요 없습니다.',
  "Photos stay on the user's Mac. One leaves it only when a paired Claude asks to look at it.":
    '사진은 사용자의 Mac에 남습니다. 연결한 Claude가 보겠다고 요청한 사진만 Mac을 벗어납니다.',
  'Opens JPEG, PNG, HEIC, WebP, PSD and SVG. Layers, masks, retouching, text, shapes and paths.':
    'JPEG, PNG, HEIC, WebP, PSD, SVG를 엽니다. 레이어, 마스크, 리터치, 글자, 도형, 경로가 있습니다.',
  'Claude Code and Claude Desktop edit photos in the app over MCP, with the same layers a person uses.':
    'Claude Code와 Claude Desktop이 MCP로 앱에서 사진을 편집하며, 사람이 쓰는 것과 같은 레이어를 씁니다.',
  'The website has no editor. The editor is the Mac app.':
    '웹사이트에는 편집기가 없습니다. 편집기는 Mac 앱입니다.',
  'the Mac app, and how to pair Claude': 'Mac 앱과 Claude 연결 방법',
  Pages: '페이지',
  Sitemap: '사이트맵',
  Language: '언어',
};
