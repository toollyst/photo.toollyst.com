# 사용자가 할 일

여기서는 할 수 없어 사용자를 기다리는 것만 모읍니다. 끝난 것은 지웁니다. 하고 나면 결과를 대화에 올리거나 "했어"라고만 말하면 됩니다.

## 1. M1 Pro Mac에서 새 엔진의 속도 재기 (사용자가 나중에 하기로 함, 2026-12-25)

**왜**: 새 엔진(WebGPU)을 앱에 합치려면(E-05) 실제 Mac의 GPU로 잰 값이 있어야 합니다. E-04, E-17부터 E-22까지와 E-25가 이 한 번을 기다리고, 그 뒤의 E-05, E-07, E-08, S-19도 기다립니다.

1. 다른 앱을 모두 닫고 전원을 연결합니다. 빈 메모리 8 GB가 필요하고, 모자라면 스스로 멈추고 말합니다. Node, pnpm, 인터넷이 필요합니다.
2. 터미널에 붙여 넣고 끝날 때까지 Mac을 쓰지 않습니다. 새 폴더 `~/photo-bench`에서만 돕니다. 걸리는 시간은 재 보지 못했습니다(GitHub의 Mac에서 일부를 빼고 약 43분).

   ```bash
   cd ~ && git clone --branch feat/gpu-engine https://github.com/toollyst/photo.toollyst.com photo-bench && cd photo-bench && bash scripts/bench-engine.sh
   NOBUILD=1 PERF_FILE="$PWD/bench-engine/asks.json" PERF_ONLY=asks PERF_PASSES=1 PERF_SIZES=24mp PERF_ROWS='3D star 1000 revolved; graph; heal 100 spots' bash scripts/bench-engine.sh
   ```

3. `~/photo-bench/bench-engine`의 `results.json`, `results.md`, `asks.json`을 대화에 올립니다. 그 뒤 `~/photo-bench`는 지워도 됩니다.

## 2. 1을 할 때 이어서 하면 좋은 것

- **HDR을 눈으로 보기**(E-09 기준 13): HDR 화면이 있는 Mac에서 파일 셋을 열어 봅니다. 순서는 `feat/gpu-engine`의 `docs/build/items/E-09.md` "기준 13". 파일은 하실 때 대화로 드립니다.
- **선택 다듬기의 속도를 실제 Mac에서 한 번 재기**(S-22, 이 값이 있어야 끝남): Mac 화면과 같은 배율 2의 창에서, 맞춤과 100%(사진 픽셀 하나 = 화면 픽셀 하나)로 잽니다. GitHub의 가상 Mac(코어 3개)은 목표 100 ms를 넘어 실제 Mac으로 봐야 합니다. 다른 앱을 닫고 전원을 연결한 뒤 터미널에 붙여 넣고, 끝날 때까지 Mac을 쓰지 않습니다. Node, pnpm, 인터넷이 필요하고 새 폴더 `~/photo-s22`에서만 돕니다. 같은 것을 세 번 재며, GitHub의 가상 Mac에서 한 번이 9분쯤이라 25–30분으로 봅니다(실제 Mac에서는 재 보지 못함).

  ```bash
  cd ~ && git clone --depth 1 https://github.com/toollyst/photo.toollyst.com photo-s22 && cd photo-s22 && bash scripts/s22-speed.sh
  ```

  끝나면 `~/photo-s22/s22-speed/table.md`를 대화에 올립니다. 그 뒤 `~/photo-s22`는 지워도 됩니다. 목표를 넘는 것이 있으면 셈을 고칩니다.
- **선택으로 하는 일의 속도를 실제 Mac에서 한 번 재기**(S-23, 이 값이 있어야 끝남, 급하지 않음): 바로 위의 S-22를 잰 뒤 `~/photo-s22`를 지우기 전에 이어서 붙여 넣습니다. GitHub의 빈 리눅스에서 세 부분이 6분, 6분, 3분 걸렸으니 만드는 시간까지 20분쯤으로 봅니다(실제 Mac에서는 재 보지 못함).

  ```bash
  cd ~/photo-s22 && git pull && BENCH=1 WORKERS=1 caffeinate -dims bash scripts/e2e-web.sh bench/area-work --project=bench --reporter=line | tee s23-speed.txt
  ```

  끝나면 `~/photo-s22/s23-speed.txt`를 대화에 올립니다. 앱에서 사진 속 물건 하나를 올가미(L)로 두르고 ⌫를 눌러, 모델을 받은 뒤 그림이 바뀌기까지 몇 초인지도 말해 주시면 좋습니다(그 명령은 모델 없이 잽니다). 색으로 고른 곳에 무엇을 하면 첫 그림이 1초를 넘는데, 실제 Mac에서도 그런지 보고 새 엔진(E-04)에서 줄입니다.
- **말로 사진 찾기가 바로 나오는지 보기**(N-26, 급하지 않음): 홈의 찾기 칸에 아직 쓰지 않은 말을 적고(처음에는 모델 607 MB를 받음) 멈춘 뒤 사진이 나오기까지 얼마나 걸리는지 말해 주세요. GPU가 없는 여기에서는 새 말 하나에 1초가 걸렸고, GPU가 있으면 0.3초 안을 바랍니다.
- **마스크에 칠하는 속도를 실제 Mac에서 한 번 재기**(S-24, 급하지 않음): 바로 위의 것에 이어서 붙여 넣습니다. 다른 앱을 닫아 두고, 이 Linux에서 다섯 가지가 5분쯤 걸렸습니다(실제 Mac에서는 재 보지 못함).

  ```bash
  cd ~/photo-s22 && git pull && BENCH=1 WORKERS=1 caffeinate -dims bash scripts/e2e-web.sh bench/mask-paint --project=bench --reporter=line | tee s24-speed.txt
  ```

  끝나면 `~/photo-s22/s24-speed.txt`를 대화에 올립니다. 앱에서는 보정 레이어를 고르고 Q를 눌러 하늘을 더하고 사람을 뺀 뒤 붓으로 이어 칠해 보고, 손을 바로 따라오지 않으면 말해 주세요.
- **문질러 고르는 붓의 속도를 실제 Mac에서 한 번 재기**(S-25, 급하지 않음): 바로 위의 것에 이어서 붙여 넣습니다. 이 Linux에서 1분쯤 걸렸습니다(실제 Mac에서는 재 보지 못함).

  ```bash
  cd ~/photo-s22 && git pull && BENCH=1 WORKERS=1 caffeinate -dims bash scripts/e2e-web.sh bench/area-brush --project=bench --reporter=line | tee s25-speed.txt
  ```

  끝나면 `~/photo-s22/s25-speed.txt`를 대화에 올립니다. 앱에서는 K를 눌러 큰 사진의 물건을 길게 문질러 보고, 칠이 손을 바로 따라오지 않으면 말해 주세요.
- **메뉴의 키를 실제 Mac의 앱에서**(S-90): 레이어를 고르고 ⌘J를 한 번 눌러 하나만 복제되는지, 숫자 칸에서 ⌘Z가 그 글자만 되돌리는지 봅니다.
- **다른 앱과 복사하고 붙이기를 실제 Mac에서**(S-93): 레이어를 ⌘C로 복사해 키노트나 미리보기에 붙여 보고, 거기서 그림과 글을 복사해 앱에 ⌘V로 붙여 봅니다.
- **똑똑한 선택을 실제 Mac의 앱에서**(S-21): 앱에서 물체·사람·하늘을 골라 보고 칠과 결과가 맞는지 봅니다.
- **전후 비교와 기록을 실제 Mac의 앱에서**(S-18): 100%의 새 뜻(S-26)이 `main`에 들어가 있어 지금 하면 한 번으로 됩니다. 카메라의 RAW 하나와 큰 JPEG 하나로 봅니다.
  1. 노출을 올리고 AI 노이즈 제거(AI noise reduction)를 켭니다. JPEG에는 크기 키우기(Upscale)도. `\`를 누르고 있으면 연 그대로의 그림이, 값의 이름을 누르고 있으면 그 값만 뺀 그림이 바로 보이는지. 그동안 모델이 다시 돌지 않아야 하고, 못 보이면 까닭이 나와야 합니다.
  2. 상단 바의 비교 단추(Compare)를 짧게 눌러 나눈 선을 끌고, Y로 나란히 놓고, 100%로 확대해 옮깁니다. 두 그림의 자리가 맞고 손을 바로 따라오는지.
  3. 레이어 옆 History 탭의 한 칸에서 ⋯ "Paint this back"을 눌러 사진에 칠합니다. 칠한 곳이 그때의 그림이고 가장자리가 자연스러운지.
- **100%에서 끄는 동안의 가운데 네모를 이대로 둘지**(S-26, 급하지 않음, 바로 위를 할 때 함께): 잔결이 많은 큰 사진(나뭇잎, 머리카락)에서 "View at 100%"를 누르고 선명도(Sharpening)를, 그다음 노이즈의 광도를 아주 세게 끌어 봅니다. 끄는 동안 가운데가 먼저 바뀌고 둘레는 손을 멈추면 채워져서, 센 값에서는 가운데에 네모가 보일 수 있습니다. 거슬리는지 말해 주세요. 보이는 곳 전체를 늘 한 번에 그리면 네모는 없지만 그릴 픽셀이 네 배라 끌 때 그만큼 늦게 따라옵니다.
- **리터치 붓을 실제 Mac의 앱에서**(S-30, 급하지 않음): 큰 사진에서 복구(⇧J)로 얼룩을 이어 누르고, 닷지(D)로 문지르고, 하늘의 전선을 지우기(J)로 끝에서 끝까지 칠해 봅니다. 손을 바로 따라오는지, 전선이 몇 초 만에 없어지는지 말해 주세요. 여기서는 GPU가 없어 전선 하나에 몇 분이 걸렸습니다. 아이패드의 펜이 있으면 누르는 힘으로 굵기가 달라지는지도 봅니다.
- **브러시를 진짜 펜으로**(S-74, 급하지 않음): 아이패드나 와콤이 있으면 브러시(B)로 살살, 세게, 눕혀서 그어 봅니다. 굵기와 진하기가 손을 따르는지, 너무 세게 눌러야 하는지 말해 주세요. 느낌은 "브러시 고치기"의 펜 곡선에서 바꿉니다.
- **실제 프린터로 한 장**(S-46, 급하지 않음): 앱에서 사진을 골라 ⌘P를 누르고 종이를 프린터에 든 크기로 맞춰 "Print…"를 누릅니다. 시스템의 인쇄 창에 같은 종이 크기가 떠 있는지, 나온 종이의 여백이 화면과 같은지 말해 주세요. 여기서는 Linux의 가상 프린터로만 봤습니다(6 × 4 in 종이가 그대로 감). 프린터 드라이버가 스스로 줄이는 것은 실제 프린터에서만 보입니다.
- **자르기와 원근을 실제 Mac의 앱에서**(S-15, 급하지 않음): 큰 사진을 열어 자르기(C)의 틀과 눈금자, 원근 자르기(⇧C)의 모서리를 끌어 보고, 손을 바로 따라오지 않거나 놓은 뒤 오래 걸리면 말해 주세요. 여기서는 GPU 없는 컴퓨터에서만 쟀습니다.

## 3. 출시 전에

- **Apple 개발자 계정**(R-08, 해마다 99달러): 개인으로 할지 회사로 할지 정하고 가입합니다. 순서는 [items/R-08.md](items/R-08.md) "사용자가 준비할 것". 비밀은 대화에도 저장소에도 넣지 않습니다.
- **특허 확인**: 특허에 가까운 셈은 우리 방법으로 바꾸고(R-14, 2026-12-25에 정하심), 그 표를 변리사에게 물어봅니다. 첫 공개(R-12) 전. 표는 R-14가 끝날 때 드립니다.

## 4. 사용자가 직접 만들기로 한 것

- **AI 에이전트**(A-01과 그 뒤, 2026-12-23): 다시 말할 때까지 시작하지 않습니다.
- **얼굴과 몸을 끄는 속도를 실제 Mac에서 한 번 재기**(S-32, 급하지 않음): 바로 위의 것에 이어서 붙여 넣습니다. 이 Linux에서 2분쯤 걸렸습니다(실제 Mac에서는 재 보지 못함).

  ```bash
  cd ~/photo-s22 && git pull && BENCH=1 WORKERS=1 caffeinate -dims bash scripts/e2e-web.sh bench/reshape-people --project=bench --reporter=line | tee s32-speed.txt
  ```

  끝나면 `~/photo-s22/s32-speed.txt`를 대화에 올립니다. 앱에서는 ⇧⌘X 다음 얼굴 도구를 눌러 인물 사진의 턱과 눈을 끌어 보고, 손을 바로 따라오지 않거나 곁의 배경이 휘면 말해 주세요.
- **수천 장을 훑고 가져오는 속도를 실제 Mac에서 한 번 재기**(S-40, 급하지 않음): 바로 위의 것에 이어서 붙여 넣습니다. 이 Linux에서 2분쯤 걸렸습니다(실제 Mac에서는 재 보지 못함).

  ```bash
  cd ~/photo-s22 && git pull && BENCH=1 WORKERS=1 caffeinate -dims bash scripts/e2e-web.sh bench/library --project=bench --reporter=line | tee s40-speed.txt
  ```
- **수백 장을 넘기며 고르는 속도를 실제 Mac에서 한 번 재기**(S-41, 급하지 않음): 바로 위의 것에 이어서 붙여 넣습니다. 이 Linux에서 30초쯤 걸렸습니다(실제 Mac에서는 재 보지 못함).

  ```bash
  cd ~/photo-s22 && git pull && BENCH=1 WORKERS=1 caffeinate -dims bash scripts/e2e-web.sh bench/look --project=bench --reporter=line | tee s41-speed.txt
  ```

  앱에서는 홈의 사진에서 스페이스를 누르고 → 로 넘겨 보고, 늦거나 깜빡이면 말해 주세요.

## 5. 특허의 청구항 원문 (A-07 그림자와 반사까지 지우기)

특허 사이트가 자동으로 여는 것을 거절해 여기서는 읽지 못합니다. 아래 넷을 브라우저로 열고, Claims 칸의 글을 복사해 대화에 붙여 주시면 이어서 만듭니다. 다 해서 몇 분이면 됩니다. 급하지 않고, 그동안 다른 것을 만듭니다.

- [US12462519](https://patents.google.com/patent/US12462519B2/en) 물체와 그림자의 짝 찾기
- [US12395722](https://patents.google.com/patent/US12395722B2/en) 방해되는 물체 지우기
- [US12045963](https://patents.google.com/patent/US12045963B2/en) 물체의 관계에 따라 고치기
- [US9430715](https://patents.google.com/patent/US9430715B1/en) 드리운 그림자 찾기
- [US8345114](https://patents.google.com/patent/US8345114) 얼굴의 잡티(A-08. 이미 만들었고, 원문으로 한 번 더 봄)
- [US12175574](https://patents.google.com/patent/US12175574B2/en) 그림의 글자와 모양을 다시 만들어 레이어로(A-12. 만드는 중이고, 원문으로 한 번 더 봄)
- [US12277688](https://patents.google.com/patent/US12277688B2/en) 글자를 지우고 배경 메우기(A-12)
- [US12505596](https://patents.google.com/patent/US12505596B2/en) 옮기면 소실점에 맞춰 물체의 크기를 바꾸기(A-10. 이 방식은 쓰지 않을 것이고, 원문으로 한 번 더 봄)
- [US12354214](https://patents.google.com/patent/US12354214B2/en) 깊이로 사진 고치기(A-10)
- [US9299188](https://patents.google.com/patent/US9299188B2/en) 사진에서 땅과 빛을 짐작해 물체 넣기(A-10)

## 6. 목업의 사진 틀을 넣을지 (N-05, 급하지 않음)

지금은 자기 사진의 물건에 얹습니다. 사진이 없는 사람을 위해 셔츠, 컵, 간판 같은 틀을 함께 내놓으려면, 상업적으로 쓸 수 있는 사진을 골라 공개 저장소 `toollyst/assets`에 올려야 합니다. "틀도 넣어"라고 하시면 후보와 라이선스를 먼저 보여 드리고, 고르신 것만 올립니다.
