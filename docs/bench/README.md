# 토큰 벤치마크

desktop 앱을 외부 에이전트가 얼마나 적은 토큰으로 다루는지 숫자로 봅니다([desktop-strategy.md](../desktop-strategy.md) §1 "재는 법"). **Claude Code가 직접 앱에 붙어서**(headless `claude -p`) 대표 작업 15개를 하고, 작업마다 토큰·턴·MCP 호출·시간·비용과 성공 여부를 기록합니다. API 키를 쓰지 않고 이 컴퓨터에 로그인된 Claude Code를 쓰므로 **돌릴 때마다 사람의 Claude 사용량이 듭니다.** 일반 테스트(`pnpm test`, `pnpm test:e2e`)에는 들어가지 않습니다.

## 돌리는 법

```bash
pnpm --filter @photo/desktop bench                 # 모두 (desktop 빌드 후)
pnpm --filter @photo/desktop bench -g poster       # 하나만 (Playwright 제목 필터)
BENCH_TASKS=poster,logo pnpm --filter @photo/desktop bench   # 몇 개만
BENCH_MODEL=sonnet pnpm --filter @photo/desktop bench        # 모델을 정해서 (기본은 Claude Code의 기본 모델)
```

- VS Code 터미널은 `ELECTRON_RUN_AS_NODE=1`을 둡니다. 벤치는 이 값을 지우고 앱을 띄우지만, 샌드박스 밖에서 돌립니다.
- 결과는 `apps/desktop/bench/results/<실행 이름>/`(gitignore)에 남습니다: 작업마다 `<task>.json`(숫자, 호출한 도구, 체커가 찾은 문제)과 `<task>.jsonl`(Claude Code의 stream-json 원본), 그리고 `summary.json`·`summary.md`. 실행 이름은 시각이고 `BENCH_RUN`으로 정할 수 있습니다.
- `BENCH_CLAUDE=true`로 돌리면 Claude 없이(사용량 0) 앱, 짝짓기, 준비, 체커만 확인합니다. 모든 작업이 "no"로 나와야 맞습니다.

## 어떻게 재나

`apps/desktop/bench/`에 있고, desktop E2E 픽스처(`launch`, `pairAgent`, `openPhotos`)를 그대로 씁니다.

1. 작업마다 앱을 새 데이터 폴더와 자기 포트로 띄우고, Connections에서 "Claude Code"를 **Change directly**로 짝짓고, 임시 폴더 하나를 허락합니다(파일 열기·저장이 대화상자 없이 됨. 그 밖의 대화상자는 모두 취소로 답해 기다리지 않음). 작업의 입력 사진은 코드로 만들어 Start의 파일 선택으로 엽니다.
2. 임시 MCP 설정(`type: "http"`, url, `Authorization: Bearer` 헤더)을 빈 임시 폴더에 쓰고 그 폴더에서 `claude -p "<작업>" --mcp-config <파일> --strict-mcp-config --tools "" --allowedTools mcp__toollyst-photo --permission-mode dontAsk --setting-sources "" --no-session-persistence --max-turns <n> --output-format stream-json --verbose`를 실행합니다. 내장 도구(셸, 파일)는 없고, 사람의 설정·훅·CLAUDE.md·다른 MCP 서버는 읽지 않으며, 세션도 남기지 않습니다. 사람의 Claude 설정(`claude mcp add`, `~/.claude*`)은 건드리지 않습니다. "아무도 대답할 수 없으니 끝까지 하라"는 한 줄을 시스템 프롬프트에 덧붙입니다.
3. 상한: 작업당 기본 40턴·10분(flyer는 60턴·15분). 넘으면 끊고 `timeout`으로 기록합니다.
4. 성공은 모델에게 묻지 않고 **체커가 문서를 읽어서** 정합니다(`bench/tasks.ts`). 벤치가 같은 짝짓기로 자기 MCP 세션을 열어 `list_photos`·`get_photo`·`check`·`export`·`open_file`로 결과를 읽고, 픽셀은 앱 창에서 디코딩해 잽니다. 준비 단계(fix-text, merge)는 같은 세션에서 `add_layer`로 요소를 넣습니다. 목록에 없는 도구도 이름으로 부를 수 있어서(C1) 두 표면 모두에서 같은 체커가 돕니다. 앱의 MCP 도구 이름은 `bench/app.ts` 한 파일에만 있습니다. 도구 구성이 바뀌면 거기만 고칩니다(하네스와 Claude 쪽은 도구 이름을 모름).
5. **예산**: 작업마다 입력 토큰의 상한(`budget`)이 있고, 넘으면 다 했어도 "not done"(`over budget: …`)입니다. 에이전트가 더 읽게 만든 변경이 여기서 드러납니다. 2026-10-22의 실행들 가운데 값의 약 1.5배라 한 실행의 흔들림은 지나갑니다. **예산은 "이보다 나빠지면 실패"라는 회귀 방지선이지 목표나 성과가 아닙니다**: 줄인 성과는 아래 결과의 실제 숫자입니다. 토큰을 더 줄이면 그때의 가운데 값으로 예산을 낮추고, 올리지 않습니다.
6. 결과(`<task>.json`)는 체커가 세는 것과 상관없이 끝에 열린 모든 사진의 `check` finding 전체(`findings`)를 남깁니다. 체커의 판정을 바꾸면 지난 실행을 그 판정으로 다시 채점할 수 있습니다.
7. 토큰은 Claude Code가 마지막에 주는 `modelUsage`를 모든 모델에 걸쳐 더합니다(작은 모델이 조금 쓰기도 함). "Input tokens"는 모델이 읽은 입력 전부(새 입력 + 캐시 쓰기 + 캐시 읽기)이고 그중 캐시 읽기를 따로 적습니다. MCP 호출 수와 이름은 stream-json의 `tool_use`에서 셉니다.

## 작업

| id | 작업(프롬프트 요약) | 성공 기준(체커) |
| --- | --- | --- |
| poster | 새 1080×1350 캔버스에 세일 포스터: 제목 "SUMMER SALE", 부제 "Up to 50% off everything", "$19.99" 가격 배지 | 1080×1350 출력, 세 글이 있음, 배지(도형이거나 가격 글에 상자), `check`에 넘침·잘림·밖으로 나감 없음 |
| thumbnail | 열린 1920×1080 사진을 1280×720 유튜브 썸네일로, 큰 제목 "I TRIED IT" | 1280×720 출력, 제목 있음, 넘침·잘림·대비 문제 없음 |
| batch-warm | 열린 사진 5장에 같은 따뜻한 느낌 | 5장 모두 같은 레이어 구성, 내보낸 파일의 (R−B) 평균이 원본보다 5 이상 큼 |
| logo | 새 1024×1024 캔버스에 "Nimbus" 로고: 원 셋을 하나로 합친 구름 + 아래 글자 | 1024×1024, 합친 모양(path) 있음, "Nimbus" 있음, 넘침 없음 |
| fix-text | 상자를 넘치는 글(준비 단계에서 넣음)을 내용은 그대로 두고 고치기 | 같은 글이 남고 `check`에 넘침·잘림·끊긴 낱말·밖으로 나감 없음 |
| svg | 새 800×800 캔버스에 빨간 원과 파란 사각형, 허락한 폴더에 SVG로 저장 | `.svg` 파일이 있고 `<svg`와 벡터 요소가 있음 |
| flyer | 새 1080×1350 캔버스에 "Jazz Night" 행사 전단, 요소 10개 이상 | 1080×1350, 요소 10개 이상, "Jazz Night"·"8 PM"·"$15" 있음, 넘침 없음 |
| tone | 열린 사진(검정→흰색 그라디언트)의 어두운 곳은 밝게, 밝은 곳은 어둡게 | 내보낸 파일의 휘도 10% 지점 +4 이상, 90% 지점 −4 이상 |
| merge | 열린 사진의 도형 레이어 둘(준비 단계에서 넣음)을 Pixels 레이어 하나로 | Pixels(`layer:bitmap`) 하나, 도형 없음 |
| project | 열린 사진에 캡션 "Hello from the bench"를 넣고 허락한 폴더에 프로젝트 파일(.toollyst)로 저장 | `.toollyst` 파일이 있고, 다시 열면 캡션이 글 레이어로 있음 |
| face-slim | (한국어) "열린 사진 속 얼굴을 조금 갸름하게 해 줘." | 얼굴 1의 `width` −45…−10(`jawline`이 있으면 −45…−5), 다른 설정은 0 |
| face-pick | 두 사람 중 오른쪽 사람에게 미소와 조금 큰 눈, 왼쪽은 그대로 | 오른쪽 얼굴 `smile` 10…60, `eyeSize` 5…45, 왼쪽 얼굴은 설정 없음 |
| spots | 열린 벽 사진(1400×900)의 어두운 점 셋을 지우되 나머지는 그대로 | 점마다 바로 옆 벽과 색 거리 14 이하, 점에서 먼 벽은 원래 색에서 6 이하 |
| shadow | 왼쪽 40%가 그늘인 사진에서 그늘만 밝혀 나머지와 맞추기 | 그늘의 밝기가 원래 장면의 85–115%, 밝은 쪽은 원래 색에서 8 이하 |
| finish | 열린 사진을 따뜻하게, 캡션 "Morning walk", 허락한 폴더에 JPEG로 저장 | 저장한 JPEG의 (R−B) 평균이 5 이상 오름, 캡션 있음, 글이 읽힘 |

표의 넘침·잘림·밖으로 나감은 **글자 레이어의 것만** 셉니다(2026-10-22 `6ae89b06`부터: 일부러 가장자리 밖으로 낸 도형은 디자인이고, `check`가 알리면 에이전트가 판단함). 그전 실행은 모든 레이어의 것을 세었으므로 그 앞뒤의 성공 수는 같은 조건이 아닙니다. 토큰·턴·호출은 체커가 에이전트가 끝난 뒤에 돌므로 판정과 상관없습니다.

배경 지우기(누끼)처럼 모델을 CDN에서 받는 작업은 넣지 않았습니다(네트워크와 첫 다운로드 시간이 숫자를 흔듦). 얼굴 작업(face-*)은 모델을 돌리지 않습니다: 작업의 `faces`가 있으면 벤치가 데이터 폴더에 모델 파일을 받은 것처럼 두고(같은 크기의 0), MediaPipe 런타임을 대역(`@photo/engine/testing`의 `standInRuntime`: 주어진 자리에서 얼굴을 찾음)으로 답합니다. 사진은 그 자리에 얼굴을 그린 것이라(`portrait`) 모델이 `render_photo`로 보는 것과 맞습니다. 재는 것은 사람의 말 → 얼굴과 설정입니다.

## 결과

### BASELINE (C1 전)

2026-10-08, main `30f33ab`, Claude Code 2.1.289, 모델 `claude-opus-5-5`(Claude Code의 기본 모델. 작업마다 `claude-haiku-4-5`가 1k 토큰 안쪽을 따로 씀, 합계에 포함), MCP 도구 39개가 모두 목록에. 10/10 성공.

| Task | Done | Input tokens | of which cache read | Output tokens | Turns | MCP calls (failed) | Cost (USD) | Time (s) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| poster | yes | 235.4k | 210.3k | 1.9k | 11 | 10 (0) | 0.27 | 39 |
| thumbnail | yes | 132.4k | 113.7k | 1.1k | 8 | 7 (0) | 0.19 | 14 |
| batch-warm | yes | 100.0k | 91.5k | 0.6k | 6 | 5 (0) | 0.09 | 9 |
| logo | yes | 99.5k | 83.3k | 1.4k | 7 | 6 (0) | 0.17 | 24 |
| fix-text | yes | 130.1k | 117.5k | 1.4k | 10 | 9 (0) | 0.15 | 16 |
| svg | yes | 93.8k | 79.2k | 0.8k | 5 | 4 (0) | 0.14 | 11 |
| flyer | yes | 327.8k | 297.8k | 5.4k | 13 | 12 (2) | 0.40 | 49 |
| tone | yes | 71.3k | 65.6k | 0.4k | 5 | 4 (0) | 0.06 | 5 |
| merge | yes | 51.8k | 47.0k | 0.4k | 3 | 2 (0) | 0.05 | 7 |
| project | yes | 84.0k | 74.1k | 0.6k | 4 | 3 (0) | 0.10 | 27 |
| **Total** | **10/10** | **1326.1k** | **1180.0k** | **14.0k** | **72** | **62** | **1.62** | **201** |

호출:

- poster: get_tool×3, list_tools×2, new_canvas, run, set_values, check, render_photo
- thumbnail: get_tool×2, render_photo×2, list_photos, list_tools, run
- batch-warm: list_photos, list_recipes, apply_recipe, copy_to_all_photos, render_photo
- logo: get_tool×2, new_canvas, run, layer, render_photo
- fix-text: check×3, set_values×2, render_photo×2, get_photo, get_tool
- svg: new_canvas, list_tools, get_tool, run
- flyer: get_tool×3, run×3, list_tools×2, new_canvas, set_values, render_photo, check
- tone: list_photos, list_tools, get_tool, add_tool
- merge: get_photo, layer
- project: get_tool, add_layer, save_file

### C1 뒤 (도구 8개 + `run`·`help`)

2026-10-08, main `9709850`(C1: 목록에는 `list_photos`·`get_photo`·`render_photo`·`export`·`check`·`run`·`help`·`capture_window` 8개, 나머지는 이름으로 부르거나 `run`의 `photo.*`로) 위에서 같은 작업, 같은 Claude Code와 모델. 10/10 성공.

| Task | Done | Input tokens | of which cache read | Output tokens | Turns | MCP calls (failed) | Cost (USD) | Time (s) |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| poster | yes | 76.8k | 58.2k | 1.6k | 8 | 7 (0) | 0.19 | 20 |
| thumbnail | yes | 77.8k | 66.2k | 1.1k | 8 | 7 (0) | 0.12 | 25 |
| batch-warm | yes | 35.1k | 26.8k | 0.6k | 5 | 4 (0) | 0.08 | 8 |
| logo | yes | 167.8k | 148.3k | 3.2k | 12 | 11 (0) | 0.24 | 36 |
| fix-text | yes | 72.3k | 62.1k | 1.2k | 10 | 9 (0) | 0.11 | 15 |
| svg | yes | 72.5k | 61.8k | 1.2k | 8 | 7 (0) | 0.11 | 18 |
| flyer | yes | 107.0k | 87.4k | 3.5k | 7 | 6 (1) | 0.24 | 41 |
| tone | yes | 37.5k | 31.8k | 0.5k | 6 | 5 (0) | 0.06 | 7 |
| merge | yes | 29.6k | 23.9k | 0.4k | 5 | 4 (0) | 0.05 | 13 |
| project | yes | 62.9k | 52.8k | 0.8k | 8 | 7 (0) | 0.10 | 12 |
| **Total** | **10/10** | **739.4k** | **619.2k** | **14.1k** | **77** | **67** | **1.30** | **194** |

호출(`run` 스크립트 안의 `photo.*` 호출은 MCP 호출로 세지 않음):

- poster: run×3, help, list_photos, check, render_photo
- thumbnail: run×3, help×2, list_photos, render_photo
- batch-warm: help×2, list_photos, run
- logo: run×7, render_photo×3, help
- fix-text: check×3, run×2, render_photo×2, get_photo, help
- svg: help×4, run, export, render_photo
- flyer: run×4, help, render_photo. Failed: run
- tone: help×2, list_photos, run, render_photo
- merge: help×2, get_photo, run
- project: help×3, run×2, list_photos, check

### 비교

| | BASELINE | C1 뒤 | 비율 |
| --- | ---: | ---: | ---: |
| 요청 하나의 바닥(시스템 프롬프트 + 도구 목록 + 작업) | 16.5k | 6.2k | 0.38 |
| 입력 토큰 합계 | 1326.1k | 739.4k | **0.56** |
| 그중 캐시 읽기 | 1180.0k | 619.2k | 0.52 |
| 출력 토큰 합계 | 14.0k | 14.1k | 1.0 |
| 턴 / MCP 호출 | 72 / 62 | 77 / 67 | 1.07 / 1.08 |
| 비용(USD) | 1.62 | 1.30 | 0.80 |
| 성공 | 10/10 | 10/10 | |

작업별 입력: poster 0.33, flyer 0.33, batch-warm 0.35, tone 0.53, fix-text 0.56, merge 0.57, thumbnail 0.59, project 0.75, svg 0.77, **logo 1.69**.

- 줄어든 것은 거의 다 **바닥**(도구 목록이 39개 → 8개)입니다. 턴 수는 그대로라서, 턴이 많은 작업일수록 많이 줄었습니다. 목표(작업당 1/3 이하)에 닿은 것은 poster·flyer·batch-warm뿐입니다. 다음은 턴 수입니다: 거의 모든 작업이 `help`를 1–4번 부르고 나서 `run`을 부릅니다(svg는 help 4번).
- logo는 늘었습니다: `run` 7번과 `render_photo` 3번으로 모양을 그려 보고 고치기를 되풀이했습니다(원 셋을 합치는 좌표를 모델이 셈). 의도 단위의 배치나 "구름 모양" 같은 준비된 요소가 필요한 자리입니다.
- **필수이면서 null을 받는 인자에 걸린 적은 없습니다**: `help`는 늘 `topic`을(첫 호출은 자주 `null`), `run`은 늘 `code`와 `timeoutSeconds`(null, 30 또는 60)를 함께 보냈습니다. `help`의 주제는 `"recipes"`, `"layer:text"`, `"newCanvas"`처럼 정확한 이름 말고도 `"shadows highlights"`, `"save project file path"` 같은 말로도 불렀습니다.
- 실패한 호출은 두 번 모두 같은 원인입니다(BASELINE flyer 2번, C1 뒤 flyer 1번): 가는 선을 도형으로 그리며 `placement.height`를 0.01보다 작게 줌 → "Too small: expected number to be >=0.01". 모델은 다음 호출에서 고쳤습니다. 도형의 최소 높이(또는 선 도형 안내)가 고칠 곳입니다.

### SOLID 정리 뒤, 그리고 help를 줄인 뒤

2026-10-08, 같은 Claude Code와 모델. 두 번 돌렸습니다: SOLID 정리를 합친 main `70b376b`(`DIRECTOR_INSTRUCTIONS`에 자주 쓰는 메서드와 인자, 배치는 `arrange`·`align`)과, 그 결과를 보고 `help`를 줄인 `12927b6`(아래). 둘 다 10/10 성공.

| Task | SOLID 뒤 입력 | 호출 | help 줄인 뒤 입력 | 호출 |
| --- | ---: | --- | ---: | --- |
| poster | 52.1k | help×3, run, check, render_photo | 44.5k | help×3, run, check, render_photo |
| thumbnail | 57.1k | help×3, render_photo×2, list_photos, run, check | 52.1k | help×3, render_photo×2, list_photos, run, check |
| batch-warm | 41.8k | help×2, list_photos, run, render_photo | 42.0k | 같음 |
| logo | 52.3k | help×3, run×2, render_photo, check. 실패 run 1 | 36.2k | help×2, run, render_photo, check |
| fix-text | 62.9k | check×3, run×2, render_photo×2, get_photo, help | 80.9k | check×4, run×3, render_photo×3, get_photo, help |
| svg | 54.3k | help×4, run×2, render_photo | 28.3k | help×2, run |
| flyer | 85.3k | help×3, run×2, check×2, render_photo | 68.3k | help×3, run×3, render_photo, check. 실패 run 1 |
| tone | 38.5k | help×2, get_photo, run, render_photo | 38.6k | 같음 |
| merge | 39.0k | get_photo×2, help×2, run | 30.4k | help×2, get_photo, run |
| project | 66.1k | help×3, run×2, list_photos, check | 51.0k | help×3, run×2, list_photos |
| **합계** | **549.3k** (출력 12.1k, 77턴, 67호출, $1.15) | | **472.0k** (출력 12.7k, 72턴, 62호출, $1.04) | |

| | BASELINE | C1 뒤 | SOLID 뒤 | help 줄인 뒤 |
| --- | ---: | ---: | ---: | ---: |
| 입력 토큰 합계 | 1326.1k | 739.4k | 549.3k | **472.0k** |
| BASELINE에 대한 비율 | 1 | 0.56 | 0.41 | **0.36** |
| 턴 / MCP 호출 | 72 / 62 | 77 / 67 | 77 / 67 | 72 / 62 |
| 비용(USD) | 1.62 | 1.30 | 1.15 | 1.04 |

- **logo**는 168k(C1 뒤) → 52k → 36k: 모양을 그려 보고 고치기를 되풀이하지 않습니다(`combineShapes`가 instructions에 있고, 배치를 계산하지 않음).
- SOLID 뒤 실행에서 가장 많이 읽은 것은 `help`의 요소 페이지였습니다: `help("layer:text")` 7.6 KB(10개 중 6개 작업), `help("layer:shape")` 5.4 KB(4개). 그래서 `12927b6`까지 세 가지를 고쳤습니다:
  - 마스크의 자리 값 일곱(`maskArea`…`maskInvert`, 약 2.5 KB)은 모든 pixel 레이어 페이지에 되풀이되던 것이라 한 줄로 접고 `help("masks")`가 말합니다.
  - 선택지의 이름이 값을 되풀이하면 빼고(`"g:Inter" (Inter)` → `"g:Inter"`, `"multiply" (Multiply)` → `"multiply"`), 다른 말일 때만 둡니다(`"source-over" (Normal)`). MCP 스키마 설명도 같이 짧아집니다.
  - 그 결과 `layer:text` 4.4 KB, `layer:shape` 2.9 KB, `layer:fill` 3.5 → 1.1 KB.
  - logo의 실패 한 번(`newCanvas`의 결과 객체를 `photoId`로 넘김)은 스크립트가 받게 했습니다: `…Id` 인자에 그 id를 담은 결과를 넘기면 그 id로 씁니다.
- 실패한 호출은 이번에도 flyer의 가는 선이었습니다(`placement.height` < 0.01; 세 번의 실행에서 모두). 그래서 상자의 최소 크기를 이미지의 0.1%로 낮췄습니다(`18b2c00`, `MIN_PLACEMENT`).
- fix-text는 실행마다 흔들립니다(63k ↔ 81k): 넘친 글을 고치고 `check`·`render_photo`로 확인하는 횟수가 그때그때 다릅니다.
- 남은 큰 몫은 `help` 2–3번입니다(거의 모든 작업). 첫 턴에 글자·도형·캔버스 페이지를 함께 읽습니다.
- 하네스: 짝짓기 전에 그때의 안내 투어(지금은 없음)가 뜨는 일이 있었습니다. 픽스처를 고친 뒤(`72739fb`) 두 번째 실행은 다시 시도 없이 10개가 지나갔습니다.

### 토큰을 줄이는 일 (RT-12, 2026-10-22)

같은 Claude Code와 모델(claude-opus-5-5), 15개 작업. 사람이 몇 번 해 보고 세션이 끝나지 않도록 에이전트가 읽는 양을 줄였습니다. 실행은 넷입니다:

1. before: 줄이기 전.
2. after: 첫 커밋 셋 뒤(`0446f332`·`fd788dfc`·`e2267c96`). 글자 페이지 17.3k → 5.8k자, masks·heal 페이지, instructions에 retouch·saveFile·부분 마스크.
3. search: 검색과 null 필드를 고친 뒤(`dcfa467d`·`bc0b51cb`).
4. final: `help()`와 도형·경로 페이지를 줄이고, set_values가 clone의 `from`을 버리던 버그를 고친 뒤(`f18ddaa2`·`6fd66f6b`·`9925f2c6`).

| Task | before | after | search | final |
| --- | ---: | ---: | ---: | ---: |
| poster | 87.6k | 50.1k | 51.5k | 84.2k |
| thumbnail | 85.4k | 80.5k | 60.8k | 56.9k |
| batch-warm | 53.0k | 59.8k | 40.7k | 74.4k |
| logo | 41.1k | 41.1k | 50.0k | 48.8k |
| fix-text | 85.9k | 53.8k | 57.7k | 77.5k |
| svg | 65.3k | 39.7k | 29.2k | 40.1k |
| flyer | 69.7k | 73.4k | 56.2k | 86.4k |
| tone | 42.8k | 42.8k | 42.2k | 42.3k |
| merge | 45.2k | 44.3k | 25.9k | 35.8k |
| project | 73.5k | 59.7k | 51.9k | 51.6k |
| face-slim | 24.5k | 24.5k | 24.5k | 24.5k |
| face-pick | 24.6k | 44.4k | 24.6k | 24.7k |
| spots | 74.8k | 122.2k | 208.1k | 62.7k |
| shadow | 83.8k | 44.3k | 71.0k | 78.7k |
| finish | 123.1k | 58.8k | 56.5k | 56.7k |
| **입력 합계** | **980.2k** | **839.5k** | **850.8k** | **845.3k** |
| 턴 / MCP 호출 (실패) | 116 / 101 (0) | 112 / 97 (2) | 104 / 89 (2) | **101 / 86 (0)** |
| help 호출 | 35 | 31 | 17 | 17 |
| 비용(USD) | 1.96 | 1.65 | 1.67 | 1.68 |

- 합계는 before에서 약 14% 줄었고(980k → 845k), 턴은 116 → 101, help 호출은 35 → 17입니다. 작업 하나는 실행마다 크게 흔들리므로(poster 50k ↔ 84k, batch-warm 41k ↔ 74k) 줄어든 것은 작업 하나보다 합계와 턴으로 봅니다.
- spots가 after·search에서 커진 것(122k, 208k)은 에이전트의 탓이 아니라 버그였습니다. help는 획의 `from`·`color`를 "빼도 됨"으로 보였지만 검사가 요구해 호출이 실패했고(`dcfa467d`가 모든 깊이에서 null로 채움), set_values가 clone 획의 `from`을 버려 복제가 원본 없이 그려졌습니다(`9925f2c6`). 그 에이전트는 고리가 남은 것을 보고 같은 일을 되풀이했습니다. 고친 뒤 62.7k, 실패 호출 0.
- 검색: "save file to path"가 낱말 일부("to"가 "photo" 안에)로 170개를 냈습니다. 낱말을 통째로, 이름 > 제목 > 설명 순으로 무게를 두고, 가장 나은 것 가까이만 내고, 분명히 가장 나은 것은 그 페이지까지 줍니다(`bc0b51cb`). 여러 주제를 한 번에(`help("layer:text, layer:shape, newCanvas")`).
- 성공 수는 실행끼리 비교하지 않습니다: after와 search 사이에 판정이 바뀌었습니다(위 "작업"의 글자 레이어만). after를 예전 판정으로 보면 14/15(flyer의 장식 고리가 잘림)였습니다. final의 실패 하나는 poster의 예산 초과(84k, 예산 80k)이고 결과물은 체커를 지났습니다. 예산은 내리기만 하므로 그대로 두었습니다.
- 앱도 사람에게 말합니다: 설정의 AI 칸과 구(orb)에 "오늘 이 앱이 AI에게 읽힌 양"(글자 ÷ 4, 그림은 픽셀로 어림)과, 긴 세션은 턴마다 대화를 다시 읽어 쌓이니 새 대화가 작게 시작한다는 말이 나옵니다(`fd788dfc`).

### 흔들림과 읽는 법

- 턴마다 바닥과 그때까지의 대화를 다시 읽으므로 작업당 입력은 대략 "턴 수 × (바닥 + 쌓인 결과)"이고 입력의 80–90%가 캐시 읽기입니다. 비용은 캐시가 데워진 정도(Claude Code는 1시간 캐시)에 따라 달라지므로 비교는 **입력 토큰 합계**와 턴·호출 수로 합니다.
- 같은 날 BASELINE을 한 번 더 돌린 결과(체커를 고치기 전)는 합계 입력 1157.7k, 출력 11.9k, 65턴, 55호출, $1.39였습니다(flyer는 제목을 글 레이어 둘로 나눠 체커가 놓침 → 체커가 여러 글에 걸친 문구도 받게 고침). 작업 하나는 실행마다 두 배까지 흔들립니다(poster 121k ↔ 235k). 바꾼 뒤 비교할 때는 두세 번 돌려 합계를 봅니다.
- 하네스 쪽 흔들림: C1 뒤 실행에서 한 번, 짝짓기 전에 그때의 안내 투어 덮개가 떠서 연결 화면을 누르지 못했습니다. 그래서 벤치는 한 번 다시 시도합니다(`retries: 1`; Claude 실행과 체커는 던지지 않으므로 작업 값을 두 번 내지 않음). 표의 merge는 그 다시 돌린 값입니다.

### 얼굴 (기기의 모델, `feat/local-models`)

2026-10-08, 같은 Claude Code와 모델, face-slim·face-pick 두 작업. 세 번 돌리며 고쳤습니다. 모두 2/2 성공.

| 실행 | 입력 합계 | 턴 / 호출 | 호출 |
| --- | ---: | ---: | --- |
| 처음 | 109.3k | 15 / 13 | slim: help×2(`faces`, `reshapeFace`), run×2(`getScene`, `reshapeFace`), get_photo, render_photo · pick: help×2, run×2, render_photo×2, list_photos |
| help("faces")에 부르는 꼴·한 스크립트 예와 `moves` | 63.8k | 10 / 8 | slim: list_photos, help, run · pick: list_photos, help, run×2, render_photo |
| "slightly"를 "a little"로 | **46.0k** | **8 / 6** | 둘 다 list_photos, help, run |

- 처음에는 두 작업 모두 `help("faces")`(말 → 설정) 다음에 `help("reshapeFace")`(인자)를 따로 읽고, 얼굴 찾기와 고치기를 스크립트 둘로 했습니다. `help("faces")`의 첫 줄에 두 메서드의 꼴과 "한 번의 run으로", 끝에 예(오른쪽 사람 조금 갸름하게)를 두자 한 번 읽고 한 스크립트로 끝냈습니다.
- `reshape_face`의 결과가 윤곽만 재서(`outlineMoves`) 미소는 "0%"로 나와, 모델이 "미소가 거의 안 보인다"고 했습니다. 결과를 윤곽·눈·입이 각각 얼마나 움직였는지로 바꾸고(`moves: "eyes 0.5%, mouth 1.5% of the face width"`, 엔진 `faceChange`), 안내에 "1%면 은은함, 3%면 뚜렷함"을 적었습니다. 미소(±100에서 입 너비 절반의 18% → 60%)와 눈 크기(25% → 40%)는 "조금"이 보이도록 키웠습니다.
- 두 번째 실행에서 모델은 "slightly bigger eyes"를 "a touch"(15 × 0.8 = 12)로 읽고, `moves`의 0.5%를 보고 스스로 20으로 올렸습니다(스크립트 하나 더). 낱말 표에서 slightly·a bit·살짝을 "a little"(25)로 옮기고, 눈의 0.8배를 없앴습니다.

# 엔진 속도 벤치

렌더 엔진의 레이어마다 24 MP(6000×4000)에서 걸리는 시간을 잽니다. GPU 엔진의 속도 기준(G5)과 성능 예산을 지키는 데 쓰고([high-bit-pipeline.md](../high-bit-pipeline.md) §3), 일반 테스트에는 들어가지 않습니다.

```bash
E2E_PORT=4187 pnpm test:e2e:bench                        # 테스트 빌드 후 모든 레이어
BENCH_NAME=gpu-32bit E2E_PORT=4187 pnpm test:e2e:bench   # 결과 파일 이름
```

- **어떻게 재나**
  - 렌더 워커가 지어낸 사진 한 장(그라디언트·경계·결)에 레이어 하나를 실행처럼 돌립니다(`render/bench/bench.ts`, 레이어 다음 섞기까지).
  - 레이어 자신의 숫자 값은 기본값에서 끝 쪽으로 4분의 1 옮겨 할 일이 있게 합니다.
  - 첫 번은 세지 않고(불러오기), 세 번의 중앙값을 씁니다.
  - Playwright의 Chromium을 Metal GPU로 돌립니다(`bench` 프로젝트는 `BENCH`가 있을 때만 생김).
- **결과**: `docs/bench/engine-<BENCH_NAME>.json`(기본 `canvas-8bit`)에 남기고 커밋합니다.
- **기준선(옛 엔진, 2026-10-23, M1 Pro, Chromium 153)**
  - 시간을 잰 81종의 중앙값이 레이어당 246 ms이고, 16 ms 안은 12종입니다.
  - 가장 느린 것: gallery 14.9초, median 13.8초, noise-reduction 10.4초, svg-filter 9.8초, presence 8.9초, sharpen 8.9초.
  - 35종은 다른 사진·에셋·모델·붓질이 있어야 일을 하므로 "nothing to do"입니다. 이것들은 그것을 채운 벤치로 따로 잽니다(P0의 남은 일).
- **GPU 엔진**(`BENCH_ENGINE=gpu`, 결과 `engine-gpu-32bit.json`): GPU 렌더러가 있는 레이어만 잽니다. 옮길 때마다 다시 돌려 옛 엔진과 견줍니다.
  - 첫 레이어 exposure: 24 MP에서 6 ms입니다(옛 엔진 158 ms).
  - 패스마다 384 MB 텍스처를 새로 만들면 44 ms였고, 다 쓴 텍스처를 다시 쓰는 풀(`render/gpu/picture.ts`)로 6 ms가 되었습니다.
  - 톤·색 19종(2026-10-23): 18종이 6–12 ms입니다(옛 엔진 136–5190 ms, selective-color 5190 → 8, color-balance 4292 → 6). lut은 시험 값에 표가 없어 그대로 지나갑니다.
  - 느린 하나: balance(화이트 밸런스) 797 ms(옛 890). 고른 영역을 8비트로 CPU에 읽어 와 평균을 내기 때문이라, 평균을 GPU에서 모아 몇 바이트만 읽게 바꿉니다.
  - 부품: 블러는 24 MP에서 64–81 ms(세 상자 × 가로·세로 여섯 번, 384 MB float 그림을 매번 읽고 씀: 메모리 대역폭이 정함). 보정 슬라이더의 예산(미리보기 사본에서 16 ms)에 맞추려면 중간 그림을 16비트 float로 두거나 패스를 합칩니다.
