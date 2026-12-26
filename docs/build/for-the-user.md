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
- **똑똑한 선택을 실제 Mac의 앱에서**(S-21): 앱에서 물체·사람·하늘을 골라 보고 칠과 결과가 맞는지 봅니다.
- **전후 비교와 기록을 실제 Mac의 앱에서**(S-18): 100%의 뜻을 바꾸는 S-26이 끝난 뒤에 하면 한 번으로 됩니다. 카메라의 RAW 하나와 큰 JPEG 하나로 봅니다.
  1. 노출을 올리고 AI 노이즈 제거(AI noise reduction)를 켭니다. JPEG에는 크기 키우기(Upscale)도. `\`를 누르고 있으면 연 그대로의 그림이, 값의 이름을 누르고 있으면 그 값만 뺀 그림이 바로 보이는지. 그동안 모델이 다시 돌지 않아야 하고, 못 보이면 까닭이 나와야 합니다.
  2. 상단 바의 비교 단추(Compare)를 짧게 눌러 나눈 선을 끌고, Y로 나란히 놓고, 100%로 확대해 옮깁니다. 두 그림의 자리가 맞고 손을 바로 따라오는지.
  3. 레이어 옆 History 탭의 한 칸에서 ⋯ "Paint this back"을 눌러 사진에 칠합니다. 칠한 곳이 그때의 그림이고 가장자리가 자연스러운지.
- **자르기와 원근을 실제 Mac의 앱에서**(S-15, 급하지 않음): 큰 사진을 열어 자르기(C)의 틀과 눈금자, 원근 자르기(⇧C)의 모서리를 끌어 보고, 손을 바로 따라오지 않거나 놓은 뒤 오래 걸리면 말해 주세요. 여기서는 GPU 없는 컴퓨터에서만 쟀습니다.

## 3. 출시 전에

- **Apple 개발자 계정**(R-08, 해마다 99달러): 개인으로 할지 회사로 할지 정하고 가입합니다. 순서는 [items/R-08.md](items/R-08.md) "사용자가 준비할 것". 비밀은 대화에도 저장소에도 넣지 않습니다.
- **특허 확인**: 특허에 가까운 셈은 우리 방법으로 바꾸고(R-14, 2026-12-25에 정하심), 그 표를 변리사에게 물어봅니다. 첫 공개(R-12) 전. 표는 R-14가 끝날 때 드립니다.

## 4. 사용자가 직접 만들기로 한 것

- **AI 에이전트**(A-01과 그 뒤, 2026-12-23): 다시 말할 때까지 시작하지 않습니다.
