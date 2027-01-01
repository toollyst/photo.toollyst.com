# 해 보는 법

만든 기능을 직접 눌러 보는 곳입니다. 새 것이 위입니다. 항목을 끝낼 때 여기에 적습니다.

## 켜기

Node와 pnpm이 있는 컴퓨터에서:

```bash
git clone https://github.com/toollyst/photo.toollyst.com && cd photo.toollyst.com
pnpm install
pnpm --filter @photo/desktop dev
```

받아 둔 것이 있으면 `git pull && pnpm install` 뒤 마지막 줄만 하면 됩니다. 앱의 글은 영어입니다. 기능은 ⌘K(Ctrl+K)에서 이름을 쳐서 찾을 수 있습니다.

## 기능

### N-31 부채꼴, 접선, 그림 막대, DXF, 불꽃·나무·액자

1. U를 누르고 타원을 그린 뒤 V를 누릅니다. 오른쪽 끝의 점을 테두리를 따라 끌면 부채꼴이 됩니다. 오른쪽 칸의 "The other piece"로 나머지 조각이 되고, 점을 두 번 누르면 다시 온 원입니다.
2. 원을 하나 두고 P로 바깥을 누른 뒤 원의 옆으로 다가갑니다. "Touches the curve"가 보이는 곳에서 누르면 접선입니다. 원의 가운데를 보고 다가가면 "At a right angle"입니다.
3. 작은 별을 하나 그리고, 추가(+)에서 Graph를 넣습니다. 오른쪽의 "Columns made of"에서 그 별을 고릅니다. 아래 값에서 쌓기, 늘이기, 가운데만 늘이기와 하나가 얼마인지를 바꿔 봅니다. "One for each series"로 계열마다 다른 그림을 고릅니다.
4. 아무 DXF 파일이나 엽니다(⌘O). 선과 글이 레이어로 들어오고, 자를 켜면 도면의 단위 그대로입니다. DWG를 열면 무엇을 하라는지 말합니다.
5. 도형이나 경로를 고른 채 추가에서 `burning line`을 칩니다. 그 모양이 탑니다. 아무것도 고르지 않고 `candle`을 쳐도 됩니다. 불꽃의 점은 사진 위에서 끕니다.
6. 추가의 Filters에서 "Trees & frames"를 누릅니다. 나무와 액자를 넣고 "Variation"의 번호를 바꿉니다. SVG로 내보내면 윤곽입니다.
7. 영역을 고르고 "As path"를 누릅니다. 펜(A)으로 그 점을 고칩니다. 피사체를 고른 것도 됩니다.
8. 별과 원을 함께 고르고 Blend를 누릅니다. 사이가 이어집니다. 별과 글자를 고르면 까닭이 나옵니다.

### N-28 여러 나라의 글, 목록, 글꼴의 글자

1. 텍스트(T)로 `Milk`를 쓰고 오른쪽의 "Numbered list"를 누릅니다. Enter로 다음 항목, Tab으로 한 단 안으로, 빈 항목에서 Enter면 목록이 끝납니다. ⇧Enter는 같은 항목의 새 줄입니다. 번호의 모양(가., ①, a.)도 바꿔 봅니다.
2. 아랍어나 히브리어 글을 붙여넣습니다(`السلام عليكم`, `שלום עולם`). 오른쪽에서 시작합니다. 낱말의 가운데 글자만 골라 색을 바꿔도 이어진 채입니다. 양쪽 맞춤으로 바꾸면 글자 사이가 늘어납니다.
3. "Letters of the font"(Ω)를 누르고 갈래를 Arrows로 바꿔 화살표를 누릅니다. 커서 자리에 들어갑니다. 아래 "Spaces and breaks"에는 줄을 바꾸지 않는 공백 같은 것이 이름으로 있습니다.
4. 글을 쓰는 중에 "Show spaces and breaks"(¶)를 켭니다.
5. 빈 글 상자를 고르고 Aa 단추에서 "Fill with Latin words"나 "Fill with Korean words"를 누릅니다. 같은 곳에서 숫자를 아랍 숫자로 바꿀 수 있습니다.
6. 이 컴퓨터에만 있는 글꼴로 글을 쓰고 프로젝트로 내보낸 뒤 다른 컴퓨터에서 엽니다. 없는 글꼴의 이름이 나오고 "Pick others"에서 바꿉니다.
7. 이모지가 든 글을 PNG와 PDF로 내보내 견줍니다.

### N-21 별색 인쇄

1. 도형을 넣고 칠을 견본으로 만든 뒤, 오른쪽의 견본을 눌러 "Spot color"를 켭니다. 잉크의 이름을 적고, "Add a tint"로 옅은 농도의 견본도 만들어 다른 도형에 칠합니다.
2. ⇧Y로 인쇄 미리보기를 켜고 Inks를 누릅니다. C·M·Y·K 옆에 그 잉크가 나옵니다. 하나씩 켜고 꺼서 그 판만 봅니다.
3. 별색 도형을 다른 도형 위에 놓고, 그 레이어의 ⋯에서 "Overprint"를 누릅니다. 미리보기에서 아래 색이 파이지 않고 비칩니다. 인쇄기의 칸에는 "Overprint black"과 "Overlap of spot colors"가 있습니다.
4. Export에서 PDF로 내보내 Acrobat의 출력 미리보기나 인쇄소 프로그램에서 열면 판에 그 이름이 있습니다. PSD와 CMYK TIFF는 포토샵의 채널에서 봅니다.
5. PDF를 내보낼 때 "Password to open it"을 적고, 나온 파일을 열어 봅니다.
6. 홈에서 사진을 고르고 ⌘P의 Print에서 "Across sheets"를 고른 뒤 붙인 너비를 적습니다. 나온 쪽을 겹치는 폭만큼 겹쳐 붙입니다.
7. 물건의 윤곽을 펜으로 그리고 그 레이어의 ⋯에서 "Files cut out by it"을 누릅니다. 내보낸 JPEG나 TIFF를 InDesign이나 포토샵에서 열면 그 경로가 있습니다.
8. 인쇄 미리보기의 막대에서 "Printed on"을 누르고 More를 펼친 뒤 "Keep whites and blacks to them"을 누릅니다.

### N-20 렌즈 데이터

1. 렌즈 프로필 파일(`.lcp`)이 있으면 창에 끌어다 놓습니다. Adobe의 프로그램이 깔려 있으면 Mac의 `/Library/Application Support/Adobe/CameraRaw/LensProfiles`에 있습니다. 그 렌즈로 찍은 RAW를 열고 오른쪽의 Lens에서 Lens profile을 켜면 스스로 찾습니다. 렌즈를 말하지 않는 사진은 Change…에서 이름으로 고르고, 넣은 렌즈는 그 아래에서 지웁니다.
2. 요즘 카메라나 휴대전화의 JPEG를 열고 Lens를 펼치면 카메라가 이미 편 것이 적혀 있습니다. Lens profile을 켜도 그 부분은 그대로이고, "Undo it all the same"을 누르면 그것까지 폅니다.
3. 설정(⌘,)의 On this device 맨 아래 "Lens data"에서 Download를 누르고 네트워크를 끊은 뒤, 사진의 렌즈를 찾아 봅니다.

### N-19 글꼴 섞기

1. 글자 도구(T)로 "봄맞이 Spring Sale, 50%"를 적고, 오른쪽의 글꼴 아래 "Other fonts for Latin, numbers…"를 엽니다. Latin letters의 글꼴로 Inter나 EB Garamond를 고르면 영문과 숫자만 바뀌고 크기가 저절로 맞습니다.
2. Raise와 Size를 끌어 높낮이와 크기를 고쳐 봅니다. Numbers를 눌러 숫자만 다른 글꼴로 해 봅니다. 글을 더 쳐 넣어도 종류대로 따라갑니다.
3. 아래에 이름을 적고 Keep it을 누른 뒤, 새 글의 글꼴 목록을 열면 "Mixed fonts"에 그 이름이 있습니다. 처음부터 있는 짝 여섯 개도 골라 봅니다.

### N-27 들여오기의 나머지

1. BMP, Targa(.tga), JPEG XL(.jxl), JPEG 2000(.jp2), DICOM(.dcm) 파일을 앱에 놓거나 가져옵니다. JPEG XL과 JPEG 2000은 처음 한 번 디코더를 받습니다.
2. 사진 여러 장을 올려 한 번에 스캔한 파일을 가져온 뒤, 홈에서 그 사진을 오른쪽 단추로 누르고 "Split a scan…"을 누릅니다. 찾은 사진마다 테두리가 보입니다. 테두리를 누르면 끌고 돌릴 수 있고, 빈 곳을 끌면 새 테두리가 생기고, Delete로 뺍니다. "Make … photos"를 누르면 사진마다 바로 선 새 사진이 최근에 생깁니다.
3. 홈의 Import를 누르고 "Watch a folder…"로 폴더를 고릅니다. 모음과 키워드를 정하고 Watch를 누른 뒤, Finder에서 그 폴더에 사진을 복사해 넣으면 1~2초 뒤 최근에 나옵니다. 앱을 끄고 넣은 뒤 켜 봐도 됩니다. 왼쪽 칸(B)의 Watched folders에서 설정을 바꾸거나 그만둡니다.
4. 설정(⌘,)의 Your work에서 "Write .xmp files beside my photos"를 켜고 홈에서 사진에 별을 줍니다. 그 사진의 폴더에 `.xmp` 파일이 생기고, 다른 프로그램(Bridge, darktable, ExifTool)에서 별이 읽힙니다.
5. 외장 디스크나 USB의 사진을 가져온 뒤 오른쪽 단추에서 "Keep small copies"를 누릅니다. 디스크를 빼고 그 사진을 열면 작은 사본으로 열리고, 고칠 수 있습니다(RAW는 밝기와 화이트 밸런스까지). 디스크를 다시 꽂으면 "… is here again"이 나오고, 누르면 원본에 같은 편집이 놓입니다.
6. 홈의 Import › "Export the library…"를 누르고 "The photos themselves too"를 켠 뒤 폴더를 고릅니다. 다른 컴퓨터(또는 앱 데이터 폴더를 비운 같은 컴퓨터)에서 Import › "A library’s file…"로 그 `.toollyst-photos` 파일을 열고 Bring in을 누른 다음, "Look in a folder…"에서 그 폴더를 고르면 편집, 별, 모음, 기록이 그대로 이어집니다. 사진 몇 장만은 골라서 오른쪽 단추의 "Export as a library…"로 합니다.
7. 사진의 폴더를 옮긴 뒤 Import › "Find missing photos…"를 누르고 그 폴더나 디스크를 고릅니다. 이름과 크기로 한 번에 다시 찾습니다.

### N-26 여러 장 맞추기

1. 홈에서 사진을 여러 장 고르고 D를 누릅니다(또는 오른쪽 단추의 "Change a little…"). Exposure의 `>`를 누를 때마다 사진마다 지금 밝기에서 ⅓스톱씩 밝아집니다. ⌘Z는 한 번씩, 창을 닫으면 나오는 Undo는 모두를 되돌립니다.
2. 사진 둘을 열어 하나를 고친 뒤 다른 사진으로 가서 ⌥⌘V를 누릅니다. 앞 사진의 편집이 붙습니다.
3. 편집한 사진에서 Y를 누르고, 위의 막대에서 "As opened"를 눌러 "As it is now"(지금을 "전"으로)와 "Swap before and after"를 해 봅니다.

4. 홈에서 B를 눌러 왼쪽 칸을 열고, 사진을 고른 뒤 Collections의 + 로 모음을 만듭니다. 그 옆의 단추로 묶음(New set)을 만들고 모음을 묶음 위로 끌어 넣습니다. 모음 안에서는 사진을 끌어 차례를 정합니다.
5. ⌥⌘K로 칠하기를 켜고 키워드나 별을 고른 뒤 사진 위를 끌고 지나갑니다. ⌥를 누르고 끌면 뗍니다.
6. I를 눌러 정보 칸을 열고 키워드를 적은 뒤, 아래의 책갈피 단추로 묶음에 둡니다. 다른 사진에서 ⌥1, ⌥2 … 로 붙입니다. 왼쪽 칸 Keywords의 ⋯에서 라이트룸의 키워드 파일을 가져오거나 저장합니다.

7. 홈의 Find photos에 "a dog on a beach"나 "해 질 녘 바닷가"를 적습니다. 처음에는 모델(607 MB)을 받으라는 칸이 나오고, 받으면 사진을 한 번씩 본 뒤 가까운 차례로 보입니다.
8. 사진 몇 장과 그것을 줄이거나 다시 저장한 파일을 함께 가져온 뒤, 홈에서 ⌘A로 모두 고르고 ⋯에서 "Find photos kept twice…"를 누릅니다. 같은 것끼리 나란히 나오고, 남길 것을 바꿔 봅니다.
9. 사진을 여러 장 고르고 ⋯에서 "Rename…"을 누릅니다. 이름 칸의 단추로 번호나 찍은 날을 넣으면 바뀔 이름이 모두 미리 보입니다.
10. 사진을 내보낼 때 폴더를 고르고 "Keep up with this folder…"를 켭니다. 홈의 왼쪽 칸(B)에 그 폴더가 생깁니다. 사진 하나를 고친 뒤 폴더를 누르면 고친 수가 나오고, 단추로 그것만 다시 내보냅니다. 폴더의 파일을 다른 앱으로 고쳐 두면 덮기 전에 묻습니다.

### N-25 적은 색과 고른 색

1. 사진을 열고 Add(+)에서 "few colors"를 쳐 넣습니다. 오른쪽에 색 표가 나옵니다.
2. "How many colors"를 끌어 봅니다. 색 표의 칸을 누르고 왼쪽 동그라미에서 다른 색이나 None으로 바꿔 봅니다.
3. "Drawn in"을 Two로 바꾸면 먹과 종이 두 색입니다. "Level"을 끌어 봅니다.
4. Export의 "More settings…"에서 Format을 PNG로 하고 "Few colors (PNG-8)"을 켜 내보낸 뒤, 파일이 보이던 것과 같은지 봅니다.
5. 도형을 넣고 칠을 그라디언트로 한 뒤 파랑과 노랑을 고르고 "Between colors"를 Even to the eye로 바꿔 가운데 색을 견줍니다.
6. 웹 사이트의 CSS 파일을 창에 놓으면 색이 견본으로 들어옵니다.

### N-24 문지르는 붓

1. 리터치 도구 묶음에서 Rubbing을 집고 밀기(Smudge), 흐림, 선명을 골라 경계를 문질러 봅니다.
2. 붓 묶음의 Pattern brush로 무늬를 칠한 뒤, 그 레이어의 무늬와 크기를 바꿔 봅니다.

### 그 전의 것

[items](items)의 항목마다 "사람이 하는 순서"가 그대로 해 보는 법입니다.
