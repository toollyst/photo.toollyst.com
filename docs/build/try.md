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

### N-26 여러 장 맞추기 (만드는 중)

1. 홈에서 사진을 여러 장 고르고 D를 누릅니다(또는 오른쪽 단추의 "Change a little…"). Exposure의 `>`를 누를 때마다 사진마다 지금 밝기에서 ⅓스톱씩 밝아집니다. ⌘Z는 한 번씩, 창을 닫으면 나오는 Undo는 모두를 되돌립니다.
2. 사진 둘을 열어 하나를 고친 뒤 다른 사진으로 가서 ⌥⌘V를 누릅니다. 앞 사진의 편집이 붙습니다.
3. 편집한 사진에서 Y를 누르고, 위의 막대에서 "As opened"를 눌러 "As it is now"(지금을 "전"으로)와 "Swap before and after"를 해 봅니다.

4. 홈에서 B를 눌러 왼쪽 칸을 열고, 사진을 고른 뒤 Collections의 + 로 모음을 만듭니다. 그 옆의 단추로 묶음(New set)을 만들고 모음을 묶음 위로 끌어 넣습니다. 모음 안에서는 사진을 끌어 차례를 정합니다.
5. ⌥⌘K로 칠하기를 켜고 키워드나 별을 고른 뒤 사진 위를 끌고 지나갑니다. ⌥를 누르고 끌면 뗍니다.
6. I를 눌러 정보 칸을 열고 키워드를 적은 뒤, 아래의 책갈피 단추로 묶음에 둡니다. 다른 사진에서 ⌥1, ⌥2 … 로 붙입니다. 왼쪽 칸 Keywords의 ⋯에서 라이트룸의 키워드 파일을 가져오거나 저장합니다.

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
